import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient
import app
from cloud_engine import CLOUD_MODELS, ENDPOINT, cloud_payload

SOL = 'openai:gpt-6.2-sol'
REAL_CLIENT = httpx.AsyncClient


def sse(*events):
    return ''.join('data: ' + json.dumps(event) + '\n\n' for event in events)


class CloudIntegration(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.old_db, self.old_token = app.DB, app.TOKEN
        app.DB = Path(self.directory.name) / 'cloud.sqlite'
        app.TOKEN = 'test-token-for-cloud-integration'
        self.client = TestClient(app.app)
        self.env = patch.dict('os.environ', {'OPENAI_API_KEY': 'mock-key-only'})
        self.env.start()
        self.headers = {'Authorization': 'Bearer ' + app.TOKEN}
        self.calls = []
        self.url = '/api/conversations/' + self.client.post('/api/conversations', headers=self.headers).json()['id']

    def tearDown(self):
        self.client.close()
        self.env.stop()
        app.DB, app.TOKEN = self.old_db, self.old_token
        self.directory.cleanup()

    def mock_http(self, reply):
        def handler(request):
            self.calls.append(request)
            return reply(request)
        transport = httpx.MockTransport(handler)
        return patch('httpx.AsyncClient', side_effect=lambda **kw: REAL_CLIENT(transport=transport, **kw))

    def request(self, **extra):
        return self.client.post(self.url + '/chat', headers=self.headers, json={'model': SOL, 'cloud_ack': True, 'message': 'Hello', **extra})

    def test_consent_and_key(self):
        with self.mock_http(lambda req: self.fail('No provider call expected')):
            self.assertEqual(self.request(cloud_ack=False).status_code, 400)
            self.assertEqual(self.request(model='openai:unknown').status_code, 400)
            with patch.dict('os.environ', {'OPENAI_API_KEY': ''}):
                self.assertEqual(self.request().status_code, 503)
        self.assertFalse(self.calls)

    def test_success_and_usage(self):
        self.client.put('/api/preferences', headers=self.headers, json={'style':'Clear', 'memory':'note'})
        def reply(req):
            self.assertEqual(str(req.url), ENDPOINT)
            self.assertEqual(req.headers['Authorization'], 'Bearer mock-key-only')
            data = json.loads(req.content)
            self.assertEqual(data['model'], 'gpt-6.2-sol')
            self.assertEqual(data['reasoning'], {'effort': 'low'})
            self.assertFalse(data['store'])
            self.assertNotIn('tools', data)
            self.assertIn('actual attachment', data['input'][-1]['content'])
            self.assertIn('note', data['input'][0]['content'])
            return httpx.Response(200, text=sse(
                {'type':'response.output_text.delta','delta':'Hello '},
                {'type':'response.output_text.delta','delta':'there'},
                {'type':'response.completed','response':{'usage':{'input_tokens':10,'output_tokens':4}}},
            ))
        with self.mock_http(reply):
            result = self.request(attachment='actual attachment')
        events = [json.loads(line) for line in result.text.splitlines()]
        self.assertEqual(events[-1]['usage']['output_tokens'], 4)
        self.assertTrue(events[-1]['done'])
        self.assertFalse(events[-1]['truncated'])
        stored = self.client.get(self.url, headers=self.headers).json()
        self.assertEqual(stored[-1]['content'], 'Hello there')
        self.assertEqual(len(self.calls), 1)

    def test_cloud_available_without_ollama(self):
        with self.mock_http(lambda req: httpx.Response(503)):
            data = self.client.get('/api/status', headers=self.headers).json()
        self.assertFalse(data['online'])
        self.assertEqual({m['id'] for m in data['cloud_models']}, set(CLOUD_MODELS))
        self.assertNotIn('mock-key-only', json.dumps(data))

    def test_truncated_and_refusal(self):
        def reply(req):
            self.assertEqual(json.loads(req.content)['reasoning']['effort'], 'high')
            return httpx.Response(200, text=sse(
                {'type':'response.refusal.delta','delta':'I cannot assist with that.'},
                {'type':'response.incomplete','response':{'incomplete_details':{'reason':'max_output_tokens'}}}
            ))
        with self.mock_http(reply):
            result = self.request(deep=True)
        events = [json.loads(line) for line in result.text.splitlines()]
        self.assertEqual(events[0]['delta'], 'I cannot assist with that.')
        self.assertTrue(events[-1]['truncated'])

    def test_errors_no_autoretry(self):
        with self.mock_http(lambda req: httpx.Response(429)):
            result = self.request()
        self.assertIn('usage limit', result.text)
        self.assertEqual(len(self.calls), 1)
        self.assertEqual(self.client.get(self.url, headers=self.headers).json(), [])
        with self.mock_http(lambda req: httpx.Response(200, text=sse({'type':'response.output_text.delta','delta':'partial'}))):
            result = self.request()
        self.assertIn('before completion', result.text)
        self.assertEqual(self.client.get(self.url, headers=self.headers).json(), [])

    def test_payload_keeps_cloud_context_bounded(self):
        history = [{'role':'user','content':'x'*30000}, {'role':'assistant','content':'recent'}]
        payload = cloud_payload(SOL, history, 'question', 'y'*20000, {}, False)
        self.assertEqual(len(payload['input']),2)
        self.assertEqual(payload['input'][0]['content'],'recent')
        self.assertTrue(payload['input'][-1]['content'].endswith('y'*20000))
