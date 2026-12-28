import unittest
from context_engine import context, excerpts

class Retrieval(unittest.TestCase):
    def test_arabic(self):
        rows = [{'role':'user', 'content':'ميزانية المشروع ٩٠٠'}] + [{'role':'assistant','content':'other'}]*30
        result = context(rows, 'كم ميزانية المشروع؟', '', True)
        self.assertIn('٩٠٠', result[0]['content'])

    def test_document(self):
        doc = 'ordinary text '*1000 + ' unique_keyword answer'
        result = excerpts(doc, 'unique_keyword', 4200)
        self.assertIn('answer', result)
        self.assertLessEqual(len(result),4200)

    def test_short(self):
        self.assertEqual(context([], 'hello', '', False), [{'role':'user','content':'hello'}])
