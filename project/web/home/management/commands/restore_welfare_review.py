"""V1 가져오기 후 실행. 검증 기록만 복원하고 승인·계정·규칙은 건드리지 않는다."""
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from home.models import Review, Scope, ServiceSource
from home.publication import DATA, ENTRIES, GUIDES
from .import_welfare import SHA256


class Command(BaseCommand):
    help = '2026 일반정보 검증 기록 복원. 기본 미리보기, --apply로 저장'

    def add_arguments(self, parser):
        parser.add_argument('--apply', action='store_true')

    @transaction.atomic
    def handle(self, *args, **options):
        if (DATA['마스터SHA256'] != SHA256 or len(ENTRIES) != 50
                or set(GUIDES) != set(ENTRIES)):
            raise CommandError('검증 파일 버전 또는 식별자 오류')
        sources = ServiceSource.objects.select_related('service').in_bulk(ENTRIES)
        if set(sources) != set(ENTRIES):
            raise CommandError('V1을 먼저 가져오세요. 참조 사업 누락')
        count = 0
        for key, entry in ENTRIES.items():
            source = sources[key]
            row = source.service
            info = entry['검사기록']
            if (source.digest != SHA256 or source.provider != entry['출처']
                    or source.external_id != entry['외부ID'] or source.url != entry['주소']
                    or row.name != entry['사업명'] or row.year != entry['기준연도']
                    or entry['기본검사'] != Review.PASSED or entry['범위'] != Scope.NATIONAL
                    or info['보류사유'] or info['개인정보패턴'] != '탐지 없음'
                    or not entry['범위근거'] or not entry['이용조건']):
                raise CommandError(f'{key} 원본 또는 근거 불일치')
            if row.approved or row.review != Review.PENDING:
                continue
            if (row.basic == Review.PASSED and row.scope == Scope.NATIONAL
                    and row.scope_basis == entry['범위근거'] and source.raw.get('기본검사') == info
                    and source.terms == entry['이용조건']):
                continue
            if (row.basic != Review.PENDING or row.scope != Scope.UNKNOWN or row.scope_basis
                    or source.terms or '기본검사' in source.raw):
                raise CommandError(f'{key} 기존 검사 결과와 충돌. 덮어쓰기 중지')
            count += 1
            if options['apply']:
                source.raw = {**source.raw, '기본검사': info}
                source.terms = entry['이용조건']
                source.save(update_fields=['raw', 'terms'])
                row.basic, row.scope = Review.PASSED, Scope.NATIONAL
                row.scope_basis = entry['범위근거']
                row.save(update_fields=['basic', 'scope', 'scope_basis'])
        action = '복원' if options['apply'] else '복원 예정'
        self.stdout.write(f'{action} {count}건 · 기존 유지 {len(ENTRIES)-count}건 · 공개 승인 변경 없음')
