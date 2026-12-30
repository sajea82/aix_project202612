"""2026년 기초자료 점검. 원문, 개별 판단 규칙, 공개 승인을 변경하지 않는다."""
import re
from collections import Counter

from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils.timezone import localdate

from home.management.commands.import_welfare import SHA256
from home.models import Review, Scope, ServiceLink, ServiceSource, WelfareService
from home.services import MINISTRY, PROVIDERS, TAX, source_url

# 2026년도 중앙생활보장위원회 급여별 공통 기준 및 국세청 장려금 제도.
# 수급 가능 여부와 지역별 금액은 이 표로 판단하지 않는다.
EVIDENCE = {}
for title, agencies, gov, bok in [
    ('생계급여', ('보건복지부',), 'WII000001410', 'WLF00001132'),
    ('의료급여', ('보건복지부',), '999000000043', 'WLF00000102'),
    ('주거급여', ('국토교통부',), '336000000096', 'WLF00003201'),
    ('교육급여', ('교육부',), '134200000003', 'WLF00001089'),
    ('근로·자녀장려금', ('국세청', '재정경제부'), '105100000001', 'WLF00001148'),
]:
    for provider, key in [('정부24', gov), ('복지로', bok)]:
        EVIDENCE[provider, key] = (title, agencies)

SENSITIVE = re.compile(
    r'(?<!\d)(?:\d{6}[- ]?[1-8]\d{6}|01[016789][ .-]?\d{3,4}[ .-]?\d{4})(?!\d)'
    r'|[\w.+-]+@[\w.-]+\.\w+|(?:계좌|예금주|주민번호)\s*[:：]?\s*\d{3,}'
)


def assess(source, duplicates):
    row = source.service
    record = source.raw['복지사업']
    label = (source.provider, source.external_id)
    basis = ''
    if label in EVIDENCE:
        name, agencies = EVIDENCE[label]
        if (row.name.startswith(name) and source.agency in agencies and '시범' not in row.name
                and (source.provider == '복지로' or
                     source.raw['사업출처연결']['소관기관유형'] == '중앙행정기관')):
            if name == '근로·자녀장려금':
                basis = '국세청 2026년 거주자 가구 대상 국세 장려금 제도 · ' + TAX
            else:
                basis = '보건복지부 2026년 기초생활보장 급여별 국가 선정기준 · ' + MINISTRY

    problems = []
    official = bool(source_url(source)) and source.digest == SHA256
    if not official:
        problems.append('출처 또는 상세주소 형식')
    year = record.get('기준연도') or ('2026' if basis else '')
    if year != '2026' or row.year != '2026':
        problems.append('적용연도 미확인')
    if not all(v.strip() for v in (row.name, row.summary, source.agency, source.external_id)):
        problems.append('사업명·요약·기관·ID 누락')
    text = '\n'.join([row.name, row.summary, row.target, row.criteria, row.benefit,
                      row.office, row.method, row.period, row.documents, row.category,
                      source.agency, source.contact, source.url])
    sensitive = bool(SENSITIVE.search(text))
    if sensitive:
        problems.append('개인정보 의심 패턴')
    if source.raw.get('지원내용', {}).get('유형대조', '').startswith('자료 충돌'):
        problems.append('지원유형 충돌')
    terms = ''
    if official and source.provider in PROVIDERS:
        terms = ('공공데이터포털 이용허락범위 제한 없음 · 데이터 한정 · https://www.data.go.kr/data/'
                 + PROVIDERS[source.provider][2])
    if not terms or (source.terms and source.terms != terms):
        problems.append('이용조건 별도 검토')
    info = {
        '확인일': localdate().isoformat(), '기준연도': year or '미확인',
        '공식주소형식': official, '실제접속': '미확인', '보류사유': problems,
        '개인정보패턴': '검토 필요' if sensitive else '탐지 없음',
        '중복후보': duplicates, '범위근거': basis or '미확인',
        '필수항목': '명칭·요약·기관·출처ID', '이용조건근거': terms,
    }
    return info, basis, terms


class Command(BaseCommand):
    help = '우선 검토 출처의 기본 정보만 검사합니다. --apply 없이 실행하면 미리보기입니다.'

    def add_arguments(self, parser):
        parser.add_argument('--apply', action='store_true')

    @transaction.atomic
    def handle(self, *args, **options):
        rows = ServiceSource.objects.filter(local_queue=False).select_related('service')
        names = Counter(rows.values_list('service__name', flat=True))
        pairs = ServiceLink.objects.filter(government__isnull=False, welfare__isnull=False)
        paired = {k for pair in pairs.values_list('government_id', 'welfare_id') for k in pair}
        services, updates = [], []
        counts = Counter()
        for source in rows.iterator(chunk_size=200):
            row = source.service
            if row.approved or row.basic != Review.PENDING or row.review != Review.PENDING:
                counts['기존검토보존'] += 1
                continue
            info, basis, terms = assess(source, names[row.name] > 1 or row.pk in paired)
            source.raw = {**source.raw, '기본검사': info}
            source.terms = source.terms or terms
            row.basic = Review.HOLD if info['보류사유'] else Review.PASSED
            if basis and row.scope == Scope.UNKNOWN and not row.scope_basis:
                row.scope = Scope.NATIONAL
                row.scope_basis = basis
            counts[row.basic] += 1
            counts[row.scope] += 1
            counts['중복후보'] += info['중복후보']
            counts.update(info['보류사유'])
            services.append(row)
            updates.append(source)
        if options['apply']:
            ServiceSource.objects.bulk_update(updates, ['terms', 'raw'], batch_size=80)
            WelfareService.objects.bulk_update(services, ['scope', 'scope_basis', 'basic'], batch_size=80)
        self.stdout.write(str(dict(counts)))
