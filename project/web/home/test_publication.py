import os
from unittest import skipUnless

from django.core.management import call_command
from django.db import connection
from django.test import TestCase

from .models import WelfareService
from .publication import ENTRIES, PAIRS


@skipUnless(os.getenv('WELFARE_TEST_MASTER'), '통합 마스터 경로 필요')
class PublicationTests(TestCase):
    def test_restore_and_display(self):
        self.assertIn('memory', str(connection.settings_dict['NAME']))
        call_command('import_welfare', os.environ['WELFARE_TEST_MASTER'], '--apply')
        call_command('restore_welfare_review')
        self.assertFalse(WelfareService.eligible().exists())
        call_command('restore_welfare_review', '--apply')
        call_command('restore_welfare_review', '--apply')
        self.assertEqual(set(WelfareService.eligible().values_list('pk', flat=True)), set(ENTRIES))
        self.assertEqual(len(ENTRIES), 50)
        self.assertFalse(WelfareService.public().exists())
        housing = '/welfare/W-bf794183bb6d5906/'
        self.assertEqual(self.client.get(housing).status_code, 404)
        WelfareService.eligible().update(approved=True)
        ids = []
        for page in range(1, 4):
            result = self.client.get('/welfare/', {'page': page})
            ids.extend(row.pk for row in result.context['page'])
        self.assertEqual(len(ids), 43)
        self.assertEqual(set(ids), set(ENTRIES) - {b for a, b in PAIRS})
        for key in ENTRIES:
            response = self.client.get(f'/welfare/{key}/')
            self.assertTrue(response.context['guide'])
            self.assertNotContains(response, '정밀 검증')
        result = self.client.get(housing)
        for value in ['381,000', '3,117,474', '복지로 공식 출처']:
            self.assertContains(result, value)
        for value in ['부양의무자', '제적등본']:
            self.assertNotContains(result, value)
        WelfareService.objects.filter(pk='W-bf794183bb6d5906').update(approved=False)
        self.assertEqual(self.client.get(housing).status_code, 404)
        result = self.client.get('/welfare/', {'q': '주거급여'})
        self.assertIn('W-fd651c0a12d75b61', [r.pk for r in result.context['page']])
        self.assertNotContains(self.client.get('/welfare/W-fd651c0a12d75b61/'), '정부24 공식 출처')
