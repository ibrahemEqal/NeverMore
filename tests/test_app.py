import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
import app

class FakeResponse:
    def raise_for_status(self):
        pass
    async def aiter_lines(self):
        yield json.dumps({'message': {'content': 'Hello '}})
        yield json.dumps({'message': {'content': 'there'}, 'done': True})
    async def __aenter__(self):
        return self
    async def __aexit__(self, *args):
        pass

class FakeClient:
    def __init__(self, **kwargs):
        pass
    async def __aenter__(self):
        return self
    async def __aexit__(self, *args):
        pass
    def stream(self, *args, **kwargs):
        assert kwargs['json']['stream'] is True
        assert kwargs['json']['model'] == 'qwen3:14b' and kwargs['json']['think'] is True
        assert 'test memory' in kwargs['json']['messages'][0]['content']
        return FakeResponse()

class TestApp(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.old_db, self.old_token = app.DB, app.TOKEN
        app.DB = Path(self.temp.name) / 'test.sqlite'
        app.TOKEN = 'test-token-at-least-24-characters'
        self.client = TestClient(app.app)
        self.headers = {'Authorization': 'Bearer ' + app.TOKEN}

    def tearDown(self):
        self.client.close()
        app.DB, app.TOKEN = self.old_db, self.old_token
        self.temp.cleanup()

    def test_auth(self):
        self.assertEqual(self.client.get('/api/conversations').status_code, 401)
        self.assertEqual(self.client.get('/api/conversations', headers=self.headers).status_code, 200)
        self.assertEqual(self.client.get('/', headers={'host': 'evil.example'}).status_code, 403)
        self.assertEqual(self.client.post('/api/conversations', headers={**self.headers, 'origin': 'http://evil.example'}).status_code, 403)

    def test_conversation(self):
        self.assertEqual(self.client.put('/api/preferences', headers=self.headers, json={'style': 'Clear', 'memory': 'test memory'}).status_code, 200)
        key = self.client.post('/api/conversations', headers=self.headers).json()['id']
        path = '/api/conversations/' + key
        with patch('app.httpx.AsyncClient', FakeClient):
            response = self.client.post(path + '/chat', headers=self.headers, json={'model':'qwen3:14b', 'deep':True, 'message': 'Hello', 'attachment': 'sample document'})
        events = [json.loads(line) for line in response.text.splitlines()]
        self.assertTrue(events[-1]['done'])
        messages = self.client.get(path, headers=self.headers).json()
        self.assertIn('sample document', messages[0]['content'])
        self.assertEqual(messages[1]['content'], 'Hello there')
        self.assertEqual(self.client.get('/api/conversations', headers=self.headers).json()[0]['title'], 'Hello')
        self.assertEqual(self.client.delete(path, headers=self.headers).status_code, 200)
        self.assertEqual(self.client.get(path, headers=self.headers).status_code, 404)

    def test_static(self):
        response = self.client.get('/')
        self.assertEqual(response.status_code, 200)
        self.assertIn('NeverMore', response.text)
        self.assertIn('Content-Security-Policy', response.headers)

if __name__ == '__main__':
    unittest.main()
