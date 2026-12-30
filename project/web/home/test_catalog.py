from django.contrib.auth.models import User
from django.test import TestCase

from .management.commands.check_welfare import assess
from .models import EligibilityRule, Review, Scope, ServiceLink, ServiceSource, WelfareService
from .services import source_url


class CatalogTests(TestCase):
    def setUp(self):
        self.staff = User.objects.create_superuser('demo', password=None)
        self.row = WelfareService.objects.create(
            id='W-test', name='테스트 주거', scope=Scope.NATIONAL, basic=Review.PASSED,
            scope_basis='테스트 근거', target='청년', category='주거', year='2026',
        )
        self.source = ServiceSource.objects.create(
            service=self.row, provider='정부24', external_id='001', local_queue=False,
            raw={'복지사업': {'기준연도': '2026'}}, digest='test', url='javascript:alert(1)',
        )
        self.detail = '/welfare/W-test/'

    def publish(self):
        self.row.approved = True
        self.row.save()

    def test_private(self):
        self.assertNotContains(self.client.get('/welfare/'), self.row.name)
        self.assertEqual(self.client.get(self.detail).status_code, 404)
        self.assertEqual(self.client.get('/welfare/?preview=1').status_code, 403)
        self.client.force_login(self.staff)
        self.assertEqual(self.client.get(self.detail).status_code, 404)
        self.assertContains(self.client.get(self.detail + '?preview=1'), self.row.name)

    def test_search(self):
        self.publish()
        for field, query in [('q', '테스트'), ('category', '주거'), ('target', '청년')]:
            self.assertContains(self.client.get('/welfare/', {field: query}), self.row.name)
            self.assertNotContains(self.client.get('/welfare/', {field: '일치없음'}), self.row.name)

    def test_pagination(self):
        self.client.force_login(self.staff)
        for n in range(20):
            row = WelfareService.objects.create(id=str(n), name='테스트', year='2026')
            ServiceSource.objects.create(service=row, provider='정부24', external_id=str(n),
                                         local_queue=False, raw={}, digest='test')
        page = self.client.get('/welfare/?preview=1&page=2').context['page']
        self.assertEqual((page.paginator.count, len(page)), (21, 1))

    def test_card_needs_confirmation(self):
        self.publish()
        link = ServiceLink.objects.create(id='M-1', card_id='kr-01', government=self.row, raw={})
        url = '/welfare/?card=kr-01'
        self.assertNotContains(self.client.get(url), self.row.name)
        self.client.force_login(self.staff)
        self.assertContains(self.client.get(url + '&preview=1'), self.row.name)
        link.confirmed, link.basis = True, '테스트 근거'
        link.save()
        self.assertContains(self.client.get(url), self.row.name)

    def test_missing_values_and_unsafe_link(self):
        self.publish()
        result = self.client.get(self.detail)
        self.assertContains(result, '자료 미확인')
        self.assertNotContains(result, 'javascript:')
        self.assertNotContains(result, '48%')
        self.assertFalse(source_url(self.source))

    def test_no_scope_inference(self):
        self.row.name = '전국 청년 시범사업'
        self.row.method = '주소지 주민센터 신청'
        self.row.scope = Scope.UNKNOWN
        self.publish()
        info, basis, terms = assess(self.source, False)
        self.assertFalse(basis)
        self.assertIn('출처 또는 상세주소 형식', info['보류사유'])
        self.assertEqual(self.client.get(self.detail).status_code, 404)

    def test_no_personal_decision(self):
        self.publish()
        EligibilityRule.objects.create(service=self.row, kind='청년', conditions={'age': 18})
        self.assertFalse(EligibilityRule.usable().exists())
        self.assertNotContains(self.client.get(self.detail), '신청 가능 확정')

    def test_existing_guide(self):
        result = self.client.get('/apply/kr-01/')
        for marker in ('data-id="kr-23"', 'id="checklist"', 'id="selected-list"', 'id="print-now"'):
            self.assertContains(result, marker)
