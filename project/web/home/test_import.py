import json
import os
from pathlib import Path
from unittest import skipUnless
from unittest.mock import Mock

from django.contrib.admin import site
from django.core.management import call_command
from django.core.management.base import CommandError
from django.db import IntegrityError, connection
from django.test import TestCase

from .management.commands.import_welfare import SHA256, read_tables, register
from .models import (DocumentRule, EligibilityRule, Review, Scope, ServiceLink,
                     ServiceSource, WelfareService)


@skipUnless(os.getenv('WELFARE_TEST_MASTER'), 'V1 경로 지정 시 전체 가져오기 검사')
class WorkbookTests(TestCase):
    def test_v1(self):
        path = os.environ['WELFARE_TEST_MASTER']
        self.assertIn('memory', str(connection.settings_dict['NAME']))
        call_command('import_welfare', path, '--dry-run')
        self.assertFalse(WelfareService.objects.exists())
        call_command('import_welfare', path, '--apply')
        self.assertEqual(WelfareService.objects.count(), 11331)
        self.assertEqual(ServiceSource.objects.filter(provider='정부24').count(), 10870)
        self.assertEqual(ServiceSource.objects.filter(provider='복지로').count(), 461)
        self.assertEqual(ServiceSource.objects.filter(local_queue=True).count(), 7833)
        self.assertEqual(ServiceSource.objects.filter(local_queue=False).count(), 3498)
        self.assertEqual(ServiceLink.objects.count(), 514)
        cards = json.loads(Path(__file__).with_name('sample.json').read_text(encoding='utf8'))
        self.assertEqual(set(ServiceLink.objects.values_list('card_id', flat=True)) - {''},
                         {s['id'] for s in cards})
        self.assertEqual(WelfareService.objects.filter(scope=Scope.UNKNOWN).count(), 11331)
        self.assertFalse(WelfareService.objects.filter(approved=True).exists())
        self.assertFalse(WelfareService.public().exists())
        self.assertFalse(EligibilityRule.objects.exists())
        self.assertFalse(DocumentRule.objects.exists())
        housing = ServiceSource.objects.get(external_id='336000000096')
        self.assertEqual(housing.pk, 'W-bf794183bb6d5906')
        self.assertEqual(housing.raw['신청자격']['조건_JA0110'], '0')
        self.assertEqual(housing.raw['신청자격']['조건_JA0111'], '120')
        self.assertEqual(ServiceSource.objects.get(external_id='WLF00003201').pk, 'W-fd651c0a12d75b61')
        WelfareService.objects.filter(pk=housing.pk).update(review=Review.PASSED, approved=True)
        call_command('import_welfare', path, '--apply')
        self.assertEqual(WelfareService.objects.count(), 11331)
        self.assertEqual(ServiceSource.objects.count(), 11331)
        self.assertEqual(ServiceLink.objects.count(), 514)
        record = WelfareService.objects.get(pk=housing.pk)
        self.assertEqual(record.review, Review.PASSED)
        self.assertTrue(record.approved)
        self.assertFalse(WelfareService.public().exists())


class SafetyTests(TestCase):
    def source(self, key):
        return ServiceSource(service_id=key, provider='정부24', external_id='00' + key,
                             digest=SHA256, local_queue=False, raw={})

    def test_hash_rejected(self):
        with self.assertRaises(CommandError):
            read_tables(Path(__file__))

    def test_rollback_after_source_failure(self):
        # DB의 고유 제약으로 두 번째 출처 저장이 실패하면 앞서 저장한 사업도 취소한다.
        services = [WelfareService(id=k, name='가상', year='2026') for k in '12']
        first, second = self.source('1'), self.source('2')
        second.external_id = first.external_id
        with self.assertRaises(IntegrityError):
            register(services, [first, second], [], False)
        self.assertEqual(WelfareService.objects.count(), 0)
        self.assertEqual(ServiceSource.objects.count(), 0)

    def test_duplicate_name_and_source_conflict(self):
        services = [WelfareService(id=k, name='가상', year='2026') for k in '12']
        register(services, [self.source(k) for k in '12'], [], False)
        self.assertEqual(WelfareService.objects.count(), 2)
        conflict = self.source('3')
        conflict.external_id = '001'
        with self.assertRaises(CommandError):
            register([], [conflict], [], False)

    def test_approval_and_independent_rules(self):
        for key, scope, basic, basis in [
            ('1', Scope.NATIONAL, Review.PASSED, '가상 근거'),
            ('2', Scope.UNKNOWN, Review.PASSED, '가상 근거'),
            ('3', Scope.LOCAL, Review.PASSED, '가상 근거'),
            ('4', Scope.NATIONAL, Review.PENDING, '가상 근거'),
            ('5', Scope.NATIONAL, Review.PASSED, '  '),
        ]:
            WelfareService.objects.create(id=key, name='가상', year='2026', scope=scope,
                                          basic=basic, scope_basis=basis)
            self.source(key).save()
        self.assertFalse(WelfareService.public().exists())
        for model in (EligibilityRule, DocumentRule):
            model.objects.create(service_id='1', basis='가상 근거', conditions={'test': True})
        admin = site._registry[WelfareService]
        admin.approve_public(Mock(), WelfareService.objects.all())
        self.assertEqual(list(WelfareService.public().values_list('id', flat=True)), ['1'])
        self.assertEqual(WelfareService.objects.filter(approved=True).count(), 1)
        self.assertEqual(WelfareService.objects.get(pk='1').review, Review.PENDING)
        for model in (EligibilityRule, DocumentRule):
            self.assertFalse(model.usable().exists())
            model.objects.update(verified=True)
            self.assertEqual(model.usable().count(), 1)
        admin.withdraw(Mock(), WelfareService.objects.all())
        self.assertFalse(EligibilityRule.usable().exists())
