from django.db import models


class Scope(models.TextChoices):
    UNKNOWN = 'unknown', '구분 미확인'
    NATIONAL = 'national', '전국 공통'
    LOCAL = 'local', '지역 한정'


class Review(models.TextChoices):
    PENDING = 'pending', '미확인'
    PASSED = 'passed', '통과'
    HOLD = 'hold', '보류'


class WelfareService(models.Model):
    id = models.CharField(primary_key=True, max_length=64)
    name = models.CharField('사업명', max_length=500, db_index=True)
    year = models.CharField('관리연도', max_length=4)
    summary = models.TextField('요약', blank=True)
    category = models.CharField('분야', max_length=200, blank=True)
    target = models.TextField('지원 대상', blank=True)
    criteria = models.TextField('선정 기준', blank=True)
    benefit = models.TextField('지원 내용', blank=True)
    method = models.TextField('신청 절차', blank=True)
    period = models.TextField('신청 기간', blank=True)
    office = models.TextField('접수기관 원문', blank=True)
    documents = models.TextField('구비서류 원문', blank=True)
    scope = models.CharField('적용 범위', max_length=12, choices=Scope, default=Scope.UNKNOWN)
    scope_basis = models.TextField('범위 확인 근거', blank=True)
    basic = models.CharField('기본 검사', max_length=10, choices=Review, default=Review.PENDING,
                             help_text='출처·적용 연도·이용조건·필수 정보·개인정보를 확인한 후 통과 처리')
    review = models.CharField('정밀 검증', max_length=10, choices=Review, default=Review.PENDING)
    approved = models.BooleanField('일반 정보 공개 승인', default=False, editable=False)

    @classmethod
    def eligible(cls):
        return cls.objects.filter(basic=Review.PASSED, scope=Scope.NATIONAL,
                                  source__isnull=False).exclude(scope_basis__regex=r'^\s*$')

    @classmethod
    def public(cls):
        return cls.eligible().filter(approved=True)

    def __str__(self):
        return self.name


class ServiceSource(models.Model):
    service = models.OneToOneField(WelfareService, primary_key=True, related_name='source',
                                    on_delete=models.PROTECT)
    provider = models.CharField('출처', max_length=20)
    external_id = models.CharField('외부 ID', max_length=64)
    url = models.TextField('공식 주소', blank=True)
    agency = models.TextField('소관기관', blank=True)
    agency_code = models.CharField('기관 코드', max_length=64, blank=True)
    contact = models.TextField('문의처', blank=True)
    terms = models.TextField('이용조건', blank=True)
    digest = models.CharField('마스터 SHA256', max_length=64)
    raw = models.JSONField('출처 원문')
    local_queue = models.BooleanField('지자체 소관 후순위 후보')

    class Meta:
        constraints = [models.UniqueConstraint(fields=['provider', 'external_id'], name='unique_source_key')]


class ServiceLink(models.Model):
    id = models.CharField(primary_key=True, max_length=64)
    card_id = models.CharField('카드 ID', max_length=64, blank=True, db_index=True)
    government = models.ForeignKey(WelfareService, null=True, blank=True, related_name='government_links',
                                   on_delete=models.PROTECT)
    welfare = models.ForeignKey(WelfareService, null=True, blank=True, related_name='welfare_links',
                               on_delete=models.PROTECT)
    status = models.CharField('후보 상태', max_length=100)
    raw = models.JSONField('후보 원문')
    confirmed = models.BooleanField('연결 확인', default=False)
    basis = models.TextField('확인 근거', blank=True)


class ServiceRegion(models.Model):
    service = models.ForeignKey(WelfareService, on_delete=models.PROTECT)
    region = models.CharField('지역', max_length=200)
    basis = models.TextField('근거')
    verified = models.BooleanField('확인', default=False)


class VerifiedRule(models.Model):
    service = models.ForeignKey(WelfareService, on_delete=models.PROTECT)
    basis = models.TextField('공식 근거', blank=True)
    verified = models.BooleanField('규칙 검증 완료', default=False)
    conditions = models.JSONField('판단 조건', default=dict)

    class Meta:
        abstract = True

    @classmethod
    def usable(cls):
        return cls.objects.filter(service__in=WelfareService.public(), verified=True).exclude(
            basis__regex=r'^\s*$').exclude(conditions={})


class EligibilityRule(VerifiedRule):
    kind = models.CharField('조건 종류', max_length=100)
    start = models.DateField('시행일', null=True, blank=True)
    end = models.DateField('종료일', null=True, blank=True)


class DocumentRule(VerifiedRule):
    name = models.CharField('서류명', max_length=300)
    kind = models.CharField('서류 유형', max_length=1, choices=[
        ('A', '공식 신청서식'), ('B', '기관 발급'), ('C', '개인 보유'), ('D', '담당기관 확인')])
    form_ref = models.CharField('공통 서식 참조', max_length=100, blank=True)
    omission = models.TextField('제출 생략 근거', blank=True)
