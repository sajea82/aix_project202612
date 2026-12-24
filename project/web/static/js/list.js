const toc = document.querySelector('#toc');
const openButton = document.querySelector('#open');
const closeButton = document.querySelector('#close');
const cover = document.querySelector('#cover');
const items = document.querySelector('#items');
const narrow = matchMedia('(max-width: 859px)');

function showToc(open) {
    toc.classList.toggle('closed', !open);
    toc.inert = !open;
    openButton.hidden = open;
    openButton.setAttribute('aria-expanded', open);
}

openButton.onclick = () => {
    showToc(true);
    closeButton.focus();
};
closeButton.onclick = () => {
    showToc(false);
    openButton.focus();
};
narrow.onchange = () => showToc(!narrow.matches);
showToc(!narrow.matches);

// 주소 끝의 예시 항목 번호로 목차와 카드를 연결하고 뒤로 가기도 지원한다.
function showPage() {
    const id = location.hash.slice(1);
    const selected = document.getElementById(id);
    const card = selected?.matches('.service') ? selected : null;
    const showCover = cover && !card && id !== 'items';
    if (cover) cover.hidden = !showCover;
    items.hidden = Boolean(showCover);
    for (const link of toc.querySelectorAll('.ebook-toc-item')) {
        link.classList.toggle('active', link.hash === location.hash);
    }
    if (narrow.matches) showToc(false);

    if (card) card.focus({preventScroll: true});
    if (card) card.scrollIntoView({block: 'center'});
    else window.scrollTo(0, 0);
}

if (cover) cover.onclick = () => { location.hash = 'items'; };
toc.onclick = event => {
    if (event.target.closest('a')?.hash === location.hash && location.hash) showPage();
};
window.addEventListener('hashchange', showPage);
showPage();
