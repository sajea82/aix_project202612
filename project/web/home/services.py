"""공개 목록과 내부 검토 목록에 적용할 공통 조회 기준."""
from urllib.parse import parse_qs, urlsplit

from django.db.models import Case, Q, Value, When
from django.urls import reverse

from .models import ServiceLink, WelfareService
from .publication import ENTRIES, GUIDES, PAIRS, guide_for

PROVIDERS = {
    '정부24': ('plus.gov.kr', 'svcId', '15113968/openapi.do'),
    '복지로': ('www.bokjiro.go.kr', 'wlfareInfoId', '15083323/fileData.do'),
}
HOUSING = {'336000000096', 'WLF00003201'}
MINISTRY = ('https://www.mohw.go.kr/gallery.es?act=view&bid=0003&list_no=379603'
            '&mid=a10605040000')
TAX = 'https://www.nts.go.kr/nts/cm/cntnts/cntntsView.do?cntntsId=7784&mi=2451'


def source_url(source):
    """공식 상세 주소의 형식과 외부 ID만 확인한다. 접속 검사는 별도이다."""
    host, key, _ = PROVIDERS.get(source.provider, ('', '', ''))
    try:
        parts = urlsplit(source.url)
        if (host and parts.scheme == 'https' and parts.netloc == host
                and not any(c.isspace() for c in source.url)
                and parse_qs(parts.query).get(key) == [source.external_id]):
            return source.url
    except ValueError:
        pass
    return ''


def records(preview):
    if preview:
        rows = WelfareService.objects.filter(source__local_queue=False)
    else:
        rows = WelfareService.public()
    return rows.select_related('source')


def public_book(rows):
    """공개 가능한 검증 안내만 기존 전자책의 항목 형식으로 전달한다."""
    peers = {key for pair in PAIRS for key in pair}
    sources = {r.pk: r.source for r in records(False).filter(pk__in=peers) if guide_for(r)}
    items = []
    for row in rows.filter(pk__in=GUIDES):
        guide = guide_for(row)
        if not guide or row.source.raw.get('기본검사', {}).get('개인정보패턴') == '검토 필요':
            continue
        links = []
        for key in guide['출처순서']:
            source = row.source if key == row.pk else sources.get(key)
            if source and source_url(source):
                links.append({'name': source.provider, 'url': source_url(source)})
        items.append({
            'id': row.pk, 'title': guide['사업명'], 'summary': f'{row.year}년 전국 공통 복지사업',
            'detailUrl': reverse('catalog_detail', args=[row.pk]),
            'target': guide['대상'], 'criteria': guide.get('선정기준', '공식 출처에서 세부 요건을 확인하세요.'),
            'highlight': guide['안내'],
            'benefit': guide.get('기준임대료') or f"보건복지부 「2026 나에게 힘이 되는 복지서비스」 {guide['근거쪽']}쪽",
            'howToApply': guide['경로'], 'applicationPeriod': guide.get('기간', '접수기관 확인 필요'),
            'documentGuidance': guide.get('서류안내', '상황에 따라 달라지므로 접수기관에 확인하세요.'),
            'department': row.source.agency, 'phone': row.source.contact,
            'sources': links, 'sourceMeta': {
                'officialSource': ' · '.join(link['name'] for link in links),
                'applicableYear': row.year, 'checkedAt': ENTRIES[row.pk]['확인일'],
            },
        })
    return items


def search(rows, params, preview):
    keyword = params.get('q', '').strip()[:80]
    def matches(value, *keys):
        return [pk for pk, guide in GUIDES.items()
                if any(value.casefold() in guide[key].casefold() for key in keys)]

    if keyword:
        rows = rows.filter(Q(name__icontains=keyword) | Q(target__icontains=keyword)
                           | Q(category__icontains=keyword) | Q(summary__icontains=keyword)
                           | Q(pk__in=matches(keyword, '사업명', '대상', '안내')))
    for field in ('target', 'category'):
        value = params.get(field, '').strip()[:80]
        if value:
            condition = Q(**{field + '__icontains': value})
            if field == 'target':
                condition |= Q(pk__in=matches(value, '대상'))
            rows = rows.filter(condition)
    card = params.get('card', '')[:64]
    if card:
        links = ServiceLink.objects.filter(card_id=card)
        if not preview:
            links = links.filter(confirmed=True).exclude(basis__regex=r'^\s*$')
        rows = rows.filter(Q(pk__in=links.values('government_id')) |
                           Q(pk__in=links.values('welfare_id')))
    if not preview:
        # 승인된 쌍만 묶고, 한쪽만 승인된 경우 그 출처를 그대로 노출한다.
        peers = {key for pair in PAIRS for key in pair}
        visible = set(WelfareService.public().filter(pk__in=peers).values_list('pk', flat=True))
        hits = set(rows.filter(pk__in=peers).values_list('pk', flat=True))
        for primary, other in PAIRS:
            if primary in visible and other in hits:
                hits.discard(other)
                hits.add(primary)
        rows = WelfareService.public().filter(
            Q(pk__in=rows.exclude(pk__in=peers).values('pk')) | Q(pk__in=hits)
        ).select_related('source')
    # 사업명이 일치하는 결과를 대상·요약 문구 속 일치보다 먼저 표시한다.
    if keyword:
        rank = Case(When(name__iexact=keyword, then=Value(0)),
                    When(name__icontains=keyword, then=Value(1)), default=Value(2))
        return rows.order_by(rank, 'name', 'pk')
    return rows.order_by('name', 'pk')


def related_cards(item, preview):
    links = ServiceLink.objects.filter(Q(government=item) | Q(welfare=item)).exclude(card_id='')
    if not preview:
        links = links.filter(confirmed=True).exclude(basis__regex=r'^\s*$')
    return links.values_list('card_id', flat=True).distinct()
