from django.shortcuts import render


# 첫 화면에 표시할 분류명과 그림만 관리한다.
SECTIONS = [
    ('생애주기별', [
        ('아동', 'images/06-2-1.webp'),
        ('청소년', 'images/07-2-2.webp'),
        ('대학생·청년', 'images/08-2-3.webp'),
        ('임신·출산', 'images/09-2-4.webp'),
        ('중장년', 'images/10-2-5.webp'),
        ('노인', 'images/11-2-6.webp'),
    ]),
    ('지원 분야별', [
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
    ]),
]


def index(request):
    return render(request, 'index.html', {'sections': SECTIONS})
