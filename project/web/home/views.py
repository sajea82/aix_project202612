import json
import re
from datetime import date
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

from django.conf import settings
from django.http import FileResponse, Http404
from django.shortcuts import render
from django.urls import reverse
from django.core.paginator import Paginator
from django.core.exceptions import PermissionDenied
from django.shortcuts import get_object_or_404
from django.views.decorators.cache import never_cache

from . import publication, services
from django.views.decorators.http import require_GET


# 첫 화면에 표시할 분류명과 그림만 관리한다.
SECTIONS = [
    {
        'title': '전국 대표',
        'accent': '#1d6822',
        'description': '대한민국 팔도 모든 시민이 꼭 챙겨야 할 2026년 핵심 대표 복지혜택을 한눈에 확인하세요.',
        'image': 'images/05-1-all.webp',
        'sample_count': 13,
    },
    {
        'title': '생애주기별',
        'accent': '#2c4a96',
        'description': '아동부터 청소년, 청년, 임신·출산, 중장년, 어르신까지 생애 단계별 맞춤 지원입니다.',
        'items': [
            ('아동', 'images/06-2-1.webp'),
            ('청소년', 'images/07-2-2.webp'),
            ('대학생·청년', 'images/08-2-3.webp'),
            ('혼인·임신·출산·보육·여성', 'images/09-2-4.webp'),
            ('중장년', 'images/10-2-5.webp'),
            ('노인', 'images/11-2-6.webp'),
        ],
    },
    {
        'title': '전연령',
        'accent': '#1d5a8a',
        'description': '연령에 관계없이 위기 상황이나 일상 속 도움이 필요한 대한민국 국민 누구나 이용할 수 있습니다.',
        'image': 'images/12-3-all.webp',
        'sample_count': 8,
    },
    {
        'title': '통합돌봄',
        'accent': '#882c96',
        'description': '2026년 3월 27일 전국 전면 시행! 살던 집에서 의료·요양·돌봄을 원스톱으로 연계하는 통합돌봄입니다.',
        'items': [
            ('건강관리·예방', 'images/13-4-1.webp'),
            ('보건·의료', 'images/14-4-2.webp'),
            ('일상생활·돌봄', 'images/15-4-3.webp'),
            ('장기요양', 'images/16-4-4.webp'),
            ('주거·복지', 'images/17-4-5.webp'),
            ('기타', 'images/18-4-6.webp'),
        ],
    },
    {
        'title': '관심주제별',
        'accent': '#ab6125',
        'description': '1인가구, 가족, 경제, 보훈, 장애인, 주거 등 나에게 꼭 필요한 관심 주제별로 모아보세요.',
        'items': [
            ('1인가구', 'images/19-5-1.webp'),
            ('가족', 'images/20-5-2.webp'),
            ('경제', 'images/21-5-3.webp'),
            ('문화·교육', 'images/22-5-4.webp'),
            ('법률·금융', 'images/23-5-5.webp'),
            ('보훈', 'images/24-5-6.webp'),
            ('안전·돌봄', 'images/25-5-7.webp'),
            ('의료·건강', 'images/26-5-8.webp'),
            ('일자리·취업·자영업', 'images/27-5-9.webp'),
            ('장애인', 'images/28-5-10.webp'),
            ('주거', 'images/29-5-11.webp'),
        ],
    },
]


def index(request):
    return render(request, 'index.html', {'sections': SECTIONS})


# 원본 시안의 목록 표시용 자료만 사용한다. 실제 복지사업이나 회원 정보와 무관하다.
SAMPLES = json.loads(Path(__file__).with_name('sample.json').read_text(encoding='utf-8'))
CATEGORIES = {'1-all': '전국 핵심 대표 복지서비스', '3-all': '전연령 복지서비스'}
for group, section in enumerate(SECTIONS, 1):
    for number, (label, image) in enumerate(section.get('items', []), 1):
        CATEGORIES[f'{group}-{number}'] = label


def _book_context(request):
    category = request.GET.get('category')
    keyword = request.GET.get('q', '').strip()[:80]
    group = 1
    items = SAMPLES
    title = '전국 전체'
    subtitle = '복지서비스'
    notice = '검증되지 않은 원본 시안의 예시입니다. 실제 신청 안내가 아닙니다.'

    if category:
        if category not in CATEGORIES:
            raise Http404('등록되지 않은 카테고리입니다.')
        group = int(category.split('-')[0])
        title = CATEGORIES[category]
        subtitle = f"{group}. {SECTIONS[group - 1]['title']}"
        items = [item for item in SAMPLES if category in item['categories']]
    elif request.GET.get('mode') == 'ai':
        title = 'AI 맞춤 검색'
        notice = 'AI 분석이나 개인별 추천을 수행하지 않은 화면 확인용 예시입니다.'
    elif 'q' in request.GET:
        title = f'“{keyword}” 검색 결과' if keyword else '간단 검색'
        subtitle = '간단 검색'
        items = []
        if keyword:
            for item in SAMPLES:
                labels = [CATEGORIES[key] for key in item['categories']]
                text = ' '.join([item['title'], item['highlight'], *item['tags'], *labels])
                if keyword.casefold() in text.casefold():
                    items.append(item)

    return {
        'title': title, 'subtitle': subtitle, 'notice': notice,
        'items': items, 'total': len(SAMPLES), 'category': category,
        'background': f'images/{29 + group}-sec{group}.webp',
        'preview': not category, 'all_items': not (category or 'q' in request.GET or request.GET.get('mode') == 'ai'),
    }


def can_preview(user):
    return user.is_active and user.is_staff and user.has_perm('home.view_welfareservice')


@never_cache
@require_GET
def catalog(request, pk=None):
    preview = request.GET.get('preview') == '1'
    if preview and not can_preview(request.user):
        raise PermissionDenied
    rows = services.records(preview)
    params = request.GET.copy()
    params.pop('page', None)
    context = {'preview': preview, 'can_preview': can_preview(request.user),
               'filters': params.urlencode(), 'card': params.get('card', '')}
    if pk:
        item = get_object_or_404(rows, pk=pk)
        source = item.source
        raw = source.raw
        info = raw.get('기본검사', {})
        official = services.source_url(source)
        portal = PORTALS.get(source.provider)
        related = set(services.related_cards(item, preview))
        fields = [
            ('사업 소개', item.summary), ('지원 대상', item.target),
            ('선정 기준', item.criteria), ('지원 내용', item.benefit),
            ('신청 기간', item.period), ('신청 방법', item.method),
            ('접수기관', item.office), ('담당기관', source.agency),
            ('문의처', source.contact), ('기본 필요서류 원문', item.documents),
        ]
        guide = publication.display(item)
        if guide:
            # 금액·연령·모집일이 섞인 원본 요약을 검토한 설명과 함께 노출하지 않는다.
            intro = item.summary if not any(c.isdigit() for c in item.summary) else ''
            if guide.get('기준임대료'):
                intro = guide['안내']
            fields = ([('사업 소개', intro)] if intro else []) + [
                ('지원 대상', guide['대상']),
                ('선정 기준', guide.get('선정기준', '세부 요건은 아래 공식 출처에서 확인하세요.')),
                ('지원 내용', guide.get('기준임대료') or guide['안내']),
                ('신청 기간', guide.get('기간', '접수 일정은 담당기관에 확인하세요.')),
                ('신청 방법·접수기관', guide['경로']), ('담당기관', source.agency),
                ('문의처', source.contact), ('필요서류 안내', guide.get('서류안내',
                    '신청 유형과 가구 상황에 따라 다릅니다. 접수기관에 필요한 서류를 확인하세요.')),
            ]
            # 다른 출처가 공개되지 않았으면 해당 주소나 이름도 전달하지 않는다.
            alternatives = rows.filter(pk__in=guide['출처순서']).exclude(pk=item.pk)
            context['alternatives'] = [(other.source.provider, services.source_url(other.source))
                                       for other in alternatives if services.source_url(other.source)]
            context['guide'] = guide
        # 개인 연락처 의심 자료는 내부 화면에서도 본문 노출을 제한한다.
        if info.get('개인정보패턴') == '검토 필요':
            fields, official = [], ''
        application = ''
        if guide:
            for label, url in {**PORTALS, '홈택스': 'https://www.hometax.go.kr/'}.items():
                if label in guide['경로']:
                    application = url
                    context['portal_name'] = label
                    break
        elif isinstance(raw.get('신청방법'), dict):
            address = (raw['신청방법'].get('신청URL') or '').rstrip('/')
            for label, url in PORTALS.items():
                if address == url.rstrip('/'):
                    application = url
                    context['portal_name'] = label
                    break
        context.update(item=item, source=source, fields=fields, info=info,
                       ref=official or portal, direct=bool(official),
                       year=raw.get('복지사업', {}).get('기준연도') or info.get('기준연도'),
                       updated=raw.get('사업출처연결', {}).get('수정일시'),
                       housing=source.external_id in services.HOUSING,
                       ministry=services.MINISTRY,
                       apply_url=application,
                       cards=[s for s in SAMPLES if s['id'] in related])
    else:
        rows = services.search(rows, params, preview)
        context['page'] = Paginator(rows, 20).get_page(request.GET.get('page'))
        for row in context['page']:
            publication.display(row)
    return render(request, 'catalog.html', context)


@never_cache
@require_GET
def service_list(request):
    category = request.GET.get('category')
    # 분류 근거가 없는 세부 책자는 기존 예시 전용으로 유지한다.
    if request.GET.get('mode') in ('sample', 'ai') or (category and category != '1-all'):
        return render(request, 'list.html', _book_context(request))

    keyword = request.GET.get('q', '').strip()[:80]
    params = {'q': keyword}
    rows = services.search(services.records(False), params, False)
    if 'q' in request.GET and not keyword:
        rows = rows.none()
    items = services.public_book(rows)
    return render(request, 'list.html', {
        'title': f'“{keyword}” 검색 결과' if keyword else '전국 공통 복지정보',
        'subtitle': '전국 공통 복지정보', 'category': category,
        'background': 'images/30-sec1.webp', 'items': items, 'total': len(items),
        'notice': f'공공자료 기반 일반 안내 · {len(items)}개 사업 · 최종 지원 여부는 담당기관에서 확인하세요.',
        'public_book': True,
    })


# 원본 시안과 예시에 명시된 기관 홈페이지. 접수·다운로드 주소가 아니다.
PORTALS = {
    '복지로': 'https://www.bokjiro.go.kr/',
    '정부24': 'https://www.gov.kr/',
    '고용24': 'https://www.work24.go.kr/',
    '국민건강보험공단': 'https://www.nhis.or.kr/',
    '국민연금공단': 'https://www.nps.or.kr/',
    '기금e든든': 'https://enhuf.molit.go.kr/',
    '마이홈포털': 'https://www.myhome.go.kr/',
    '문화누리': 'https://www.mnuri.kr/',
    '아이돌봄서비스': 'https://www.idolbom.go.kr/',
    'e보건소': 'https://www.e-health.go.kr/',
    '국민재난안전포털': 'https://www.safekorea.go.kr/',
    '소상공인24': 'https://www.sbiz24.kr/',
}

# 원본 그림안내의 공통 항목만 예시로 제시한다. 사업별 필수 기재 항목이 아니다.
FORM_GUIDE = [
    ('성명', '홍길동', '신청인과 대리인 칸이 구분되어 있는지 확인하고 해당하는 사람의 이름을 적습니다.'),
    ('거주지 주소', '○○시 ○○구 ○○로 …', '서식에서 요구하는 주소의 기준을 먼저 확인합니다. 상세 주소 칸이 있으면 나누어 적습니다.'),
    ('정보 수신', '☑ 문자  ☐ 우편', '안내를 받을 방법을 고르는 칸이 있다면 서식에 표시된 선택지 중에서 고릅니다.'),
    ('신청일과 서명', '____년 __월 __일   (서명)', '날짜와 서명란의 명의를 확인합니다. 대리 신청의 경우 서명 주체는 담당 기관에 확인하세요.'),
]


# 관할까지 확인된 실제 접수 지점만 등록한다. 운영 기관명으로 연결하지 않는다.
RECEPTION_OFFICES = {}  # 지점 ID → 기관 정보
SERVICE_OFFICES = {}  # 사업 ID → 관할·접수 근거가 확인된 지점 및 업무 정보


def reception_office(service_id):
    route = SERVICE_OFFICES.get(service_id)
    # 주소나 운영 기관 정보만으로는 이 사업을 접수하는지 알 수 없다.
    if not isinstance(route, dict) or route.get('verified') is not True:
        return None
    key = route.get('office_id')
    office = RECEPTION_OFFICES.get(key)
    if not key or not office or office.get('verified') is not True:
        return None
    if not all(office.get(field) for field in ('name', 'address', 'source', 'verified_on')):
        return None
    if not all(route.get(field) for field in ('source', 'verified_on')):
        return None
    # 지점 ID는 물리적 장소 ID가 따로 없는 경우에만 장소 구분에 사용한다.
    return {
        **office, 'id': key, 'location_id': office.get('location_id') or key,
        'department_id': route.get('department_id'),
        'department': route.get('department') or office.get('department'),
        'counter_id': route.get('counter_id'), 'counter_name': route.get('counter_name'),
        'reception_group_id': route.get('reception_group_id'),
        'combined_verified': route.get('combined_verified') is True,
        'separate_verified': route.get('separate_verified') is True,
        'source': route['source'], 'verified_on': route['verified_on'],
    }


# 공개 정적 파일 경로 밖에 보관한다. 서식 ID와 버전당 한 항목에 사업 ID들을 연결한다.
FORM_ROOT = Path(settings.BASE_DIR).parent / 'data' / 'service' / 'forms'
OFFICIAL_FORMS = {}  # (서식 ID, 버전) → title, services, filename, allowed


def guide_pages(form):
    """등록 순서대로 페이지와 항목을 제공한다. x, y는 원본 왼쪽 위 기준 백분율이다."""
    pages = []
    for page in form.get('pages', []):
        fields = []
        for field in page.get('fields', []):
            if not all(isinstance(field.get(k), (int, float)) and 0 <= field[k] <= 100
                       for k in ('x', 'y')):
                continue
            fields.append({k: field.get(k) for k in ('number', 'x', 'y', 'label', 'description')})
        pages.append({'image': page.get('image'), 'fields': fields})
    return pages


def available_forms():
    root = FORM_ROOT.resolve()
    for (identifier, version), record in OFFICIAL_FORMS.items():
        if record.get('allowed') is not True:
            continue
        if not all(re.fullmatch(r'[A-Za-z0-9_-]+', part) for part in (identifier, version)):
            continue
        filename = record['filename']
        if not re.fullmatch(r'[\w -]+\.(pdf|hwp|hwpx|docx)', filename, re.I):
            continue
        path = root / filename
        if path.is_symlink() or path.resolve().parent != root or not path.is_file():
            continue
        if not path.stat().st_size:
            continue
        token = f'{identifier}.{version}'
        yield token, path, record


@require_GET
def download_forms(request):
    tokens = list(dict.fromkeys(request.GET.getlist('form')))
    registered = {key: path for key, path, _ in available_forms()}
    if not tokens or set(request.GET) != {'form'} or any(k not in registered for k in tokens):
        raise Http404('다운로드 가능한 서식이 없습니다.')
    try:
        if len(tokens) == 1:
            path = registered[tokens[0]]
            return FileResponse(path.open('rb'), as_attachment=True, filename=path.name)
        archive = BytesIO()
        with ZipFile(archive, 'w') as bundle:
            for key in tokens:
                path = registered[key]
                bundle.write(path, arcname=f'{key}_{path.name}')
        archive.seek(0)
        return FileResponse(archive, as_attachment=True, filename='신청서식.zip')
    except OSError as error:
        raise Http404('서식 파일을 확인할 수 없습니다.') from error


# 증빙서류 원본은 (기존 서류 ID, 버전)으로 참조한다. 공식 신청 서식과 분리한다.
EVIDENCE_DOCUMENTS = {}
# 사업 ID → 신청 방법 → 규칙 목록. subject_ref는 실명 대신 대상별 고유 슬롯(예: child-1).
# alternatives는 대안별 서류 조합 목록. 한 조합 안의 (ID, 버전)은 함께 필요하다.
EVIDENCE_RULES = {}
ROUTE_FIELDS = ('location_id', 'office_id', 'department_id', 'counter_id', 'reception_group_id')


def evidence_verified(record):
    try:
        date.fromisoformat(record.get('verified_on'))
    except (ValueError, TypeError):
        return False
    return record.get('verified') is True and evidence_known(record.get('source'))


def evidence_known(value):
    return isinstance(value, str) and value.strip() not in (
        '', '-', '미확인', '미정', '확인 필요', '알 수 없음',
    )


def evidence_key(value):
    return evidence_known(value) or (type(value) is int and value >= 0)


def evidence_document(identifier, version):
    record = EVIDENCE_DOCUMENTS.get((identifier, version), {})
    verified = evidence_verified(record) and evidence_known(record.get('name'))
    document = {field: record.get(field) for field in ('name', 'source', 'verified_on')}
    document.update(id=identifier, version=version, verified=verified)
    if verified:
        for field in ('issuer', 'online', 'visit', 'kiosk', 'fee', 'guide_url'):
            document[field] = record.get(field)
    return document


def submission_spec(record):
    """허용과 의무를 분리한다. 누락·오류 수량은 미확인으로 남긴다."""
    spec = {}
    for field in ('original_show', 'original_submit', 'copy_allowed', 'copy_required',
                  'electronic_allowed', 'electronic_required'):
        value = record.get(field)
        spec[field] = value if isinstance(value, bool) else None
    for field in ('original_count', 'copy_count', 'electronic_count'):
        value = record.get(field)
        spec[field] = value if type(value) is int and value > 0 else None
    spec['submission_mode'] = record.get('submission_mode')
    if spec['submission_mode'] == 'one_of':
        spec['original_submit'] = spec['copy_required'] = None
    spec['conflict'] = bool(
        (spec['original_submit'] is False and spec['original_count'])
        or (spec['submission_mode'] == 'one_of' and spec['copy_allowed'] is not True)
        or any((spec[f'{kind}_required'] and spec[f'{kind}_allowed'] is not True)
               or (spec[f'{kind}_count'] and (spec[f'{kind}_required'] is False
                                             or spec[f'{kind}_allowed'] is False))
               for kind in ('copy', 'electronic'))
    )
    return spec


def evidence_rule(rule, office):
    identifier = rule.get('document_id', rule.get('id'))
    version = rule.get('document_version', rule.get('version'))
    document = evidence_document(identifier, version)
    scope = rule.get('scope') or {}
    # 적용 범위가 명시된 규칙은 관할 정보가 일치해야만 사용한다.
    actual = {**(office or {}), 'office_id': (office or {}).get('id')}
    if any(k not in ROUTE_FIELDS or not v or actual.get(k) != v for k, v in scope.items()):
        return None
    item = {field: rule.get(field) for field in (
        'rule_id', 'rule_version', 'source', 'verified_on', 'subject', 'subject_ref',
        'subject_label', 'condition', 'validity', 'condition_key',
    )}
    item.update(document=document, name=document.get('name') or rule.get('name') or '서류명 확인 필요',
                scope=scope, verified=False, requirement=None)
    # 개인별 실제 발급일과 조건 충족 여부는 공통 규칙에 저장하지 않는다.
    verified = (document['verified'] and evidence_verified(rule)
                and all(evidence_key(key) for key in (identifier, version, item['rule_id'], item['rule_version']))
                and all(evidence_known(rule.get(k)) for k in ('subject', 'subject_ref', 'condition', 'validity')))
    if verified:
        item['verified'] = True
        if rule.get('requirement') in ('필수', '조건부'):
            item['requirement'] = rule['requirement']
        item.update(submission_spec(rule))
        for field in ('sharing_allowed', 'admin_access_allowed', 'consent_required',
                      'sharing_verified', 'sharing_condition_met', 'waiver_applicable', 'validity_required',
                      'alternative_unconditional'):
            value = rule.get(field)
            item[field] = value if isinstance(value, bool) else None
        value = rule.get('validity_value')
        item['validity_value'] = value if type(value) is int and value > 0 else None
        for field in ('submission_condition', 'electronic_condition', 'sharing_scope',
                      'sharing_group_id', 'sharing_condition', 'sharing_source', 'admin_access_condition',
                      'sharing_scope_code', 'sharing_calculation', 'waiver_basis',
                      'waiver', 'alternative', 'alternative_condition', 'validity_unit',
                      'validity_basis', 'validity_condition'):
            item[field] = rule.get(field)
        if item['conflict']:
            item['verified'] = False
            item['requirement'] = None
        item['alternatives'] = []
        for combination in rule.get('alternatives') or []:
            if not combination or not all(isinstance(ref, (tuple, list)) and len(ref) == 2
                                          and all(evidence_key(key) for key in ref) for ref in combination):
                item.update(verified=False, requirement=None)
                continue
            # 대체 서류는 각각의 근거와 제출 수량을 사용한다. 기본 서류 수량을 상속하지 않는다.
            option = []
            for ref in combination:
                alternative = evidence_document(*ref)
                spec = (rule.get('alternative_rules') or {}).get(tuple(ref), {})
                if alternative['verified'] and evidence_verified(spec):
                    alternative['submission'] = submission_spec(spec)
                    alternative['submission_source'] = spec['source']
                    alternative['submission_verified_on'] = spec['verified_on']
                option.append(alternative)
            item['alternatives'].append(option)
    # 같은 조건은 한 줄로 표시하되, 사업별 근거와 규칙 ID는 links에 각각 남긴다.
    criteria = {k: v for k, v in item.items() if k not in ('rule_id', 'source', 'verified_on', 'scope')}
    item['revision'] = sha256(json.dumps(criteria, sort_keys=True).encode()).hexdigest()
    # 같은 접수 범위의 동일 규칙에서 사업별 부수만 다르면 함께 집계할 수 있다.
    pool = {k: v for k, v in criteria.items() if k not in ('copy_count', 'original_count', 'electronic_count')}
    item['pool_revision'] = sha256(json.dumps(pool, sort_keys=True).encode()).hexdigest()
    return item


def evidence_rules(service_id):
    result = {}
    office = reception_office(service_id)
    for method, rules in EVIDENCE_RULES.get(service_id, {}).items():
        result[method] = []
        identities = {}
        for rule in rules:
            if rule.get('kind') != 'evidence':
                continue
            item = evidence_rule(rule, office if method == 'visit' else None)
            if item is not None:
                identity = (item['rule_id'], item['rule_version'], item['subject_ref'])
                identities.setdefault(identity, []).append(item)
                result[method].append(item)
        for entries in identities.values():
            if len({entry['revision'] for entry in entries}) > 1:
                for entry in entries:
                    entry.update(verified=False, requirement=None)
    return result


def application_guide(request, service_id):
    book = _book_context(request)
    item = next((s for s in book['items'] if s['id'] == service_id), None)
    if item is None:
        raise Http404('선택한 목록에 없는 복지사업입니다.')

    query = {k: request.GET[k] for k in ('category', 'q', 'mode') if k in request.GET}
    if not query.get('category') or query['category'] == '1-all':
        query.setdefault('mode', 'sample')
    single = request.GET.get('view') == 'single'
    fragment = service_id + ('-single' if single else '')
    # 예시 문구에 명시된 방법만 제공한다. 기관명이나 URL로 접수 여부를 추론하지 않는다.
    choices = []
    # 현재 결과는 선택 범위만 제한한다. 이전 목록의 선택도 같은 ID로 복원한다.
    current_ids = {service['id'] for service in book['items']}
    for service in SAMPLES:
        route = service.get('howToApply') or ''
        choices.append({
            'service': service,
            'current': service['id'] in current_ids,
            'online': '온라인' in route or '앱·웹' in route,
            'visit': '방문' in route,
            'portals': [(name, url) for name, url in PORTALS.items() if name in route],
        })

    visits = {c['service']['id']: c['service'] for c in choices if c['visit']}
    visit_data = {
        'benefits': {s['id']: s.get('highlight') for s in book['items']},
        'offices': {key: reception_office(key) for key in visits},
        'operators': {key: s.get('department') for key, s in visits.items()},
        'forms': [
            {'token': key, 'title': form['title'], 'version': key.split('.')[1],
             'pages': guide_pages(form), 'verified_on': form.get('verified_on'),
             'services': sorted(visits.keys() & set(form['services']))}
            for key, _, form in available_forms() if visits.keys() & set(form['services'])
        ],
    }
    return render(request, 'application_guide.html', {
        'visit_data': visit_data,
        'evidence': {s['id']: evidence_rules(s['id']) for s in SAMPLES},
        **book, 'item': item, 'choices': choices,
        'guide': FORM_GUIDE, 'book_url': reverse('service_list', query=query, fragment=fragment),
    })
