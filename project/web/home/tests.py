import json
from html.parser import HTMLParser
from unittest.mock import patch

from django.test import TestCase
from django.urls import reverse

from . import views


class BookItemsParser(HTMLParser):
    """목록 화면의 JavaScript에 전달되는 JSON만 읽는다."""

    def __init__(self):
        super().__init__()
        self.reading = False
        self.parts = []

    def handle_starttag(self, tag, attrs):
        self.reading = tag == 'script' and dict(attrs).get('id') == 'book-items'

    def handle_data(self, data):
        if self.reading:
            self.parts.append(data)

    def handle_endtag(self, tag):
        self.reading = False


class HomepageTests(TestCase):
    def test_home_and_category_links(self):
        response = self.client.get('/')
        self.assertTemplateUsed(response, 'index.html')
        self.assertContains(response, '모두의 복지')
        self.assertContains(response, 'name="q"')
        for category in views.CATEGORIES:
            with self.subTest(category=category):
                self.assertContains(response, f'href="/list/?category={category}"')

    def test_current_sample_list(self):
        response = self.client.get('/list/?mode=sample')
        self.assertEqual(response.status_code, 200)
        self.assertTemplateUsed(response, 'list.html')
        self.assertTrue(views.SAMPLES)
        self.assertEqual(response.context['total'], len(views.SAMPLES))
        parser = BookItemsParser()
        parser.feed(response.content.decode(response.charset))
        self.assertEqual(json.loads(''.join(parser.parts)), views.SAMPLES)


class ServiceTests(TestCase):
    def setUp(self):
        self.items = [
            {'id': 'demo-a', 'title': '새싹 지원', 'highlight': 'Alpha',
             'tags': ['가상태그'], 'categories': ['1-all', '2-1']},
            {'id': 'demo-b', 'title': '나무 지원', 'highlight': 'Beta',
             'tags': [], 'categories': ['2-1']},
            {'id': 'demo-c', 'title': '바다 사업', 'highlight': 'Gamma',
             'tags': [], 'categories': ['3-all']},
        ]
        samples = patch.object(views, 'SAMPLES', self.items)
        samples.start()
        self.addCleanup(samples.stop)
        self.list_url = reverse('service_list')

    def assert_results(self, params, expected_ids):
        response = self.client.get(self.list_url, {'mode': 'sample', **params})
        self.assertEqual(response.status_code, 200)
        self.assertTemplateUsed(response, 'list.html')
        self.assertCountEqual(
            [item['id'] for item in response.context['items']], expected_ids
        )
        if not expected_ids:
            self.assertContains(response, '검색 결과가 없습니다.')
        return response

    def test_unfiltered_list(self):
        response = self.assert_results({}, ['demo-a', 'demo-b', 'demo-c'])
        self.assertTrue(response.context['all_items'])

    def test_categories_include_only_members(self):
        for key, ids in [('1-all', ['demo-a']), ('2-1', ['demo-a', 'demo-b']),
                         ('3-all', ['demo-c']), ('2-2', [])]:
            with self.subTest(category=key):
                response = self.assert_results({'category': key}, ids)
                self.assertEqual(response.context['title'], views.CATEGORIES[key])

    def test_unknown_category(self):
        response = self.client.get(self.list_url, {'category': 'unknown'})
        self.assertEqual(response.status_code, 404)

    def test_search_fields(self):
        # 가상 데이터로 현재 문자열 검색만 확인한다. 실제 사업의 동의어 기준은 별도 검증한다.
        for query, ids in [('  지원  ', ['demo-a', 'demo-b']), ('ALPHA', ['demo-a']),
                           ('가상태그', ['demo-a']), (views.CATEGORIES['2-1'], ['demo-a', 'demo-b'])]:
            with self.subTest(query=query):
                self.assert_results({'q': query}, ids)

    def test_blank_search(self):
        for query in ['', '   ']:
            with self.subTest(query=query):
                self.assert_results({'q': query}, [])

    def test_unmatched_search(self):
        self.assert_results({'q': '없는검색어987'}, [])

    def test_special_characters_are_escaped(self):
        response = self.assert_results({'q': '<demo>'}, [])
        self.assertContains(response, '&lt;demo&gt;')
        self.assertNotContains(response, '<demo>')

    def test_application_guide(self):
        response = self.client.get('/apply/demo-a/', {'category': '1-all'})
        self.assertTemplateUsed(response, 'application_guide.html')
        self.assertContains(response, 'data-service="demo-a"')
        self.assertContains(response, '신청 안내 | 새싹 지원')
        self.assertEqual(response.context['item'], self.items[0])
        self.assertEqual(response.context['book_url'], '/list/?category=1-all&mode=sample#demo-a')

    def test_unknown_service(self):
        self.assertEqual(self.client.get('/apply/unknown/').status_code, 404)

    def test_service_outside_selected_category(self):
        response = self.client.get('/apply/demo-b/', {'category': '1-all'})
        self.assertEqual(response.status_code, 404)


class DownloadTests(TestCase):
    @patch.object(views, 'OFFICIAL_FORMS', {})
    def test_block_unregistered_downloads(self):
        for params in [{}, {'form': ''}, {'form': 'unknown.v1'},
                       {'form': ['unknown.v1', 'unknown.v2']}]:
            with self.subTest(params=params):
                response = self.client.get('/forms/download/', params)
                self.assertEqual(response.status_code, 404)
                self.assertNotIn('Content-Disposition', response)
                self.assertFalse(response.streaming)
