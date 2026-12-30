from django.urls import path
from . import views

urlpatterns = [
    path('', views.index, name='index'),
    path('welfare/', views.catalog, name='catalog'),
    path('welfare/<slug:pk>/', views.catalog, name='catalog_detail'),
    path('list/', views.service_list, name='service_list'),
    path('forms/download/', views.download_forms, name='download_forms'),
    path('apply/<slug:service_id>/', views.application_guide, name='application_guide'),
]
