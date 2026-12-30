"""2026 통합 마스터 V1 전용. 기존 레코드를 수정하지 않고 새 레코드만 추가한다."""
import hashlib
import json
from collections import Counter
from io import BytesIO
from itertools import zip_longest
from pathlib import Path
from zipfile import BadZipFile

from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction
from openpyxl import load_workbook

from home.models import ServiceLink, ServiceSource, WelfareService

SHA256 = 'eee9854afa9c0cb75f9c9b525860d27fde9dec7400186b439cf9013e1c1d6c91'
SHEETS = {
    '복지사업': '사업ID 사업명 출처 관리연도 요약 기준연도',
    '사업출처연결': '사업ID 외부사업ID 출처 소관기관유형 소관기관코드 출처URL 소관기관명 소관부처명 전화문의 대표문의',
    '사업분류': '사업ID 대분류',
    '신청자격': '사업ID 지원대상 선정기준',
    '지원내용': '사업ID 지원내용',
    '신청방법': '사업ID 신청절차 신청기간',
    '접수기관': '기관ID 기관명원문',
    '사업접수기관': '사업ID 기관ID',
    '필요서류조건': '사업ID 구비서류원문',
    '홈페이지카드연결': '후보ID 홈페이지ID 정부24사업ID 복지로사업ID 정부24ID 복지로ID 상태',
}


def require(valid, reason):
    if not valid:
        raise CommandError(reason)


def read_tables(path):
    content = path.read_bytes()
    require(hashlib.sha256(content).hexdigest() == SHA256, 'V1 SHA256 불일치')
    book = load_workbook(BytesIO(content), read_only=True, data_only=False)
    tables = {}
    try:
        for name, fields in SHEETS.items():
            require(name in book.sheetnames, name + ' 시트 누락')
            rows = book[name].values
            header = next(rows, ())
            require(set(fields.split()) <= set(header), name + ' 필수 열 누락')
            table = tables[name] = {}
            for values in rows:
                key = values[0]
                require(key and key not in table, name + ' 식별자 누락 또는 중복')
                # 읽기 전용 Excel은 행 끝의 빈 셀을 생략한다.
                table[key] = {k: '' if v is None else v for k, v in
                              zip_longest(header, values)}
    finally:
        book.close()
    return tables


def prepare(tables):
    records = tables['복지사업']
    sources = tables['사업출처연결']
    require(records.keys() == sources.keys(), '사업과 출처 참조 오류')
    services, origins, links = [], [], []
    external = {}
    for key, row in records.items():
        source = sources[key]
        provider = row['출처']
        eid = source['외부사업ID']
        require(provider == source['출처'] and eid and (provider, eid) not in external,
                '외부 식별자 또는 출처 오류')
        external[provider, eid] = key
        local = source['소관기관유형'] in ('시군구', '광역시도') and provider == '정부24'
        raw = {'복지사업': row, '사업출처연결': source}
        if provider == '정부24':
            for sheet in ['사업분류', '신청자격', '지원내용', '신청방법', '필요서류조건']:
                require(key in tables[sheet], sheet + ' 참조 오류')
                raw[sheet] = tables[sheet][key]
        if key in tables['사업접수기관']:
            ref = tables['사업접수기관'][key]
            raw['사업접수기관'] = ref
            raw['접수기관'] = tables['접수기관'][ref['기관ID']]
        # 소관기관 유형은 검토 순서에만 사용한다. 지역 범위와 승인 상태는 기본값 유지.
        services.append(WelfareService(
            id=key, name=row['사업명'], year=row['관리연도'], summary=row['요약'],
            category=raw.get('사업분류', {}).get('대분류', ''),
            target=raw.get('신청자격', {}).get('지원대상', ''),
            criteria=raw.get('신청자격', {}).get('선정기준', ''),
            benefit=raw.get('지원내용', {}).get('지원내용', ''),
            method=raw.get('신청방법', {}).get('신청절차', ''),
            period=raw.get('신청방법', {}).get('신청기간', ''),
            office=raw.get('접수기관', {}).get('기관명원문', ''),
            documents=raw.get('필요서류조건', {}).get('구비서류원문', ''),
        ))
        origins.append(ServiceSource(
            service_id=key, provider=provider, external_id=eid, digest=SHA256,
            url=source['출처URL'], agency=source['소관기관명'] or source['소관부처명'],
            agency_code=source['소관기관코드'], contact=source['전화문의'] or source['대표문의'],
            local_queue=local, raw=raw,
        ))

    for key, row in tables['홈페이지카드연결'].items():
        for provider in ['정부24', '복지로']:
            eid = row[provider + 'ID']
            expected = external.get((provider, eid)) if eid else ''
            require(expected == row[provider + '사업ID'], '카드 연결 참조 오류')
        links.append(ServiceLink(
            id=key, card_id=row['홈페이지ID'], government_id=row['정부24사업ID'] or None,
            welfare_id=row['복지로사업ID'] or None, status=row['상태'], raw=row,
        ))
    counts = Counter(s.provider for s in origins)
    require(counts == {'정부24': 10870, '복지로': 461} and len(links) == 514, 'V1 건수 불일치')
    cards = {s['id'] for s in json.loads(Path(__file__).parents[2].joinpath('sample.json').read_text(encoding='utf8'))}
    require({x.card_id for x in links if x.card_id} == cards and len(cards) == 35, '카드 ID 불일치')
    return services, origins, links


@transaction.atomic
def register(services, origins, links, preview):
    known = set(WelfareService.objects.values_list('pk', flat=True))
    rows = ServiceSource.objects.values_list('service_id', 'provider', 'external_id', 'digest')
    existing = {key: (provider, eid, digest) for key, provider, eid, digest in rows}
    used = {v[:2] for v in existing.values()}
    for item in origins:
        identity = (item.provider, item.external_id)
        if item.pk in known:
            require(existing.get(item.pk) == (*identity, item.digest), '기존 사업 출처 충돌')
        else:
            require(identity not in used, '외부 ID 충돌')
    old_links = dict(ServiceLink.objects.values_list('pk', 'raw'))
    for link in links:
        require(link.pk not in old_links or old_links[link.pk] == link.raw, '기존 연결 후보 충돌')
    new = [s for s in services if s.pk not in known]
    new_links = [s for s in links if s.pk not in old_links]
    if not preview:
        WelfareService.objects.bulk_create(new, batch_size=50)
        ServiceSource.objects.bulk_create([s for s in origins if s.pk not in known], batch_size=50)
        ServiceLink.objects.bulk_create(new_links, batch_size=50)
    return len(new), len(new_links)


class Command(BaseCommand):
    help = '2026 V1 등록. 기본은 미리보기이며 --apply 지정 시에만 저장합니다.'

    def add_arguments(self, parser):
        parser.add_argument('path', type=Path)
        mode = parser.add_mutually_exclusive_group()
        mode.add_argument('--dry-run', action='store_true')
        mode.add_argument('--apply', action='store_true')

    def handle(self, *args, **options):
        try:
            services, origins, links = prepare(read_tables(options['path']))
        except (BadZipFile, OSError, KeyError) as exc:
            raise CommandError('마스터 경로 또는 시트 참조 확인 필요') from exc
        preview = not options['apply']
        tables = set(connection.introspection.table_names())
        required = {model._meta.db_table for model in (WelfareService, ServiceSource, ServiceLink)}
        if preview and not required.intersection(tables):
            self.stdout.write('업무 테이블 미생성: 빈 DB 기준으로 미리봅니다.')
            added, linked = len(services), len(links)
        else:
            require(required <= tables, '업무 테이블 미준비. 등록 중지')
            added, linked = register(services, origins, links, preview)
        local = sum(s.local_queue for s in origins)
        label = '미리보기' if preview else '등록 결과'
        self.stdout.write(f'{label} 사업 {len(services)} 신규 {added} 기존 {len(services)-added} '
                          f'후보 {len(links)} 신규 {linked} 우선검토 {len(origins)-local} 지역보류 {local}')
