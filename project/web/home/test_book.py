from django.test import TestCase

from .models import Review, Scope, ServiceSource, WelfareService
from .publication import ENTRIES, GUIDES


class PublicBookTests(TestCase):
    def setUp(self):
        self.ids = GUIDES['W-bf794183bb6d5906']['출처순서']
        for key in self.ids:
            info = ENTRIES[key]
            row = WelfareService.objects.create(
                id=key, name=info['사업명'], year=info['기준연도'], scope=Scope.NATIONAL,
                basic=Review.PASSED, scope_basis=info['범위근거'], approved=True,
                documents='원문 비공개', summary='원문 비공개')
            ServiceSource.objects.create(
                service=row, provider=info['출처'], external_id=info['외부ID'],
                url=info['주소'], raw={}, digest='test', local_queue=False)

    def test_public_book(self):
        for url in ['/list/', '/list/?category=1-all', '/list/?q=주거급여']:
            response = self.client.get(url)
            self.assertTemplateUsed(response, 'list.html')
            self.assertNotContains(response, '원문 비공개')
            self.assertContains(response, 'data-public="1"')
            item, = response.context['items']
            self.assertEqual(item['id'], self.ids[0])
            self.assertEqual([s['url'] for s in item['sources']], [ENTRIES[k]['주소'] for k in self.ids])
            self.assertIn('381,000', item['benefit'])
        self.assertEqual(self.client.get('/list/?q=미등록검색어').context['total'], 0)
        self.assertEqual(self.client.get('/list/?mode=sample').context['total'], 35)

    def test_public_gate(self):
        WelfareService.objects.filter(pk=self.ids[0]).update(approved=False)
        item, = self.client.get('/list/?preview=1').context['items']
        self.assertEqual(item['id'], self.ids[1])
        self.assertEqual([s['url'] for s in item['sources']], [ENTRIES[self.ids[1]]['주소']])
        WelfareService.objects.update(scope=Scope.UNKNOWN)
        self.assertEqual(self.client.get('/list/').context['items'], [])
        WelfareService.objects.update(scope=Scope.NATIONAL, basic=Review.HOLD)
        self.assertEqual(self.client.get('/list/').context['items'], [])
