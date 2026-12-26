import json
from pathlib import Path

from django.http import Http404
from django.shortcuts import render
from django.urls import reverse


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
        'preview': not category, 'all_items': not request.GET,
    }


def service_list(request):
    return render(request, 'list.html', _book_context(request))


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


def application_guide(request, service_id):
    book = _book_context(request)
    item = next((s for s in book['items'] if s['id'] == service_id), None)
    if item is None:
        raise Http404('선택한 목록에 없는 복지사업입니다.')

    query = {k: request.GET[k] for k in ('category', 'q', 'mode') if k in request.GET}
    single = request.GET.get('view') == 'single'
    fragment = service_id + ('-single' if single else '')
    route = item.get('howToApply', '')
    portals = [(name, url) for name, url in PORTALS.items() if name in route]
    return render(request, 'application_guide.html', {
        'item': item, 'background': book['background'], 'portals': portals,
        'guide': FORM_GUIDE, 'book_url': reverse('service_list', query=query, fragment=fragment),
        'mentions_visit': '방문' in route,
        'mentions_online': '온라인' in route or '웹' in route,
        'mentions_phone': '☎' in route or 'ARS' in route,
    })
