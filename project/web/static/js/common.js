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
