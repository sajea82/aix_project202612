import json
from pathlib import Path

from django.http import Http404
from django.shortcuts import render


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


def service_list(request):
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

    return render(request, 'list.html', {
        'title': title, 'subtitle': subtitle, 'notice': notice,
        'items': items, 'total': len(SAMPLES), 'category': category,
        'background': f'images/{29 + group}-sec{group}.webp',
        'preview': not category, 'all_items': not request.GET,
    })
