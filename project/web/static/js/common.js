// 선택한 탭과 연결된 영역만 보여 준다.
function selectTab(selected) {
    const buttons = selected.parentElement.querySelectorAll('button');
    for (const button of buttons) {
        const active = button === selected;
        button.setAttribute('aria-pressed', active);
        document.getElementById(button.getAttribute('aria-controls')).hidden = !active;
    }
}

for (const button of document.querySelectorAll('.tabs button')) {
    button.addEventListener('click', () => selectTab(button));
}

// 상단 검색 메뉴에서도 같은 탭을 사용한다.
for (const link of document.querySelectorAll('[data-search]')) {
    link.addEventListener('click', () => selectTab(document.getElementById(link.dataset.search)));
}

for (const button of document.querySelectorAll('.more')) {
    button.addEventListener('click', () => {
        const expanded = button.previousElementSibling.classList.toggle('expanded');
        button.setAttribute('aria-expanded', expanded);
        button.textContent = expanded ? '접기 −' : '더보기 ＋';
    });
}
