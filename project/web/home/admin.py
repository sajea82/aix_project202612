from django.contrib import admin

from .models import (DocumentRule, EligibilityRule, ServiceLink, ServiceRegion,
                     ServiceSource, WelfareService)


@admin.register(WelfareService)
class WelfareAdmin(admin.ModelAdmin):
    list_display = ('name', 'id', 'basic', 'scope', 'review', 'approved')
    list_filter = ('basic', 'scope', 'approved', 'review', 'source__local_queue', 'source__provider')
    search_fields = ('name', 'id', 'source__external_id', 'scope_basis')
    readonly_fields = ('id', 'approved')
    actions = ('approve_public', 'withdraw')

    def has_add_permission(self, request):
        return False

    def save_model(self, request, obj, form, change):
        if set(form.changed_data) - {'review'}:
            obj.approved = False
        super().save_model(request, obj, form, change)

    @admin.action(permissions=['change'], description='기본 검사 통과 및 전국 근거가 있는 일반 정보만 공개 승인')
    def approve_public(self, request, queryset):
        count = queryset.filter(pk__in=WelfareService.eligible(), approved=False).update(approved=True)
        self.message_user(request, f'일반 정보 신규 승인 {count}건. 맞춤 규칙은 변경하지 않았습니다.')

    @admin.action(permissions=['change'], description='선택한 일반 정보 승인 취소')
    def withdraw(self, request, queryset):
        queryset.update(approved=False)


@admin.register(ServiceSource)
class SourceAdmin(admin.ModelAdmin):
    list_display = ('service', 'provider', 'external_id', 'local_queue')
    list_filter = ('provider', 'local_queue')
    search_fields = ('external_id', 'service__name')
    readonly_fields = tuple(f.name for f in ServiceSource._meta.fields if f.name != 'terms')

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    def save_model(self, request, obj, form, change):
        if form.changed_data:
            WelfareService.objects.filter(pk=obj.pk).update(approved=False, basic='pending')
        super().save_model(request, obj, form, change)


@admin.register(ServiceLink)
class LinkAdmin(admin.ModelAdmin):
    list_display = ('id', 'card_id', 'status', 'confirmed')
    search_fields = ('id', 'card_id')
    readonly_fields = ('id', 'card_id', 'government', 'welfare', 'status', 'raw')

    def has_add_permission(self, request):
        return False


@admin.register(ServiceRegion, EligibilityRule, DocumentRule)
class RuleAdmin(admin.ModelAdmin):
    list_filter = ('verified',)
    search_fields = ('service__name',)
    autocomplete_fields = ('service',)
