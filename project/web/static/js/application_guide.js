// 원본 서식의 번호 선택과 이전·다음 동작을 현재 사업 화면 안에서만 처리한다.
const rows = [...document.querySelectorAll('[data-pin]')];
const steps = [...document.querySelectorAll('.guide-step')];
const previous = document.getElementById('previous');
const next = document.getElementById('next');
let current = 0;

function selectPin(index) {
  current = Math.max(0, Math.min(index, steps.length - 1));
  rows.forEach((row, i) => {
    row.classList.toggle('active-pin', current === i);
    row.querySelector('button').setAttribute('aria-pressed', String(current === i));
    steps[i].hidden = current !== i;
  });
  previous.disabled = current === 0;
  next.disabled = current === steps.length - 1;
}

rows.forEach((row, i) => row.addEventListener('click', () => selectPin(i)));
previous.addEventListener('click', () => selectPin(current - 1));
next.addEventListener('click', () => selectPin(current + 1));
selectPin(0);

// 선택 사업명과 작성 예시만 내려받는다. 실제 신청용 서식이나 개인정보는 포함하지 않는다.
document.getElementById('download').addEventListener('click', () => {
  const sheet = document.querySelector('.gov-form-paper').cloneNode(true);
  sheet.querySelectorAll('button').forEach(button => button.replaceWith(button.textContent));
  const title = document.querySelector('h1').outerHTML;
  const help = steps.map(step => step.innerHTML).join('<hr>');
  const html = `<!doctype html><html lang="ko"><meta charset="utf-8">
    <title>신청서 작성 예시 · 제출 불가</title>
    <style>body{max-width:46rem;margin:2rem auto;padding:1rem;font:1rem/1.6 sans-serif}
    table{width:100%;border-collapse:collapse}th,td{border:1px solid #888;padding:.5rem}</style>
    <body>${title}${sheet.innerHTML}<p>화면 확인용 공통 예시입니다. 실제 서식은 담당 기관에 확인하세요.</p>${help}</body></html>`;
  const url = URL.createObjectURL(new Blob([html], {type: 'text/html;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = document.querySelector('main').dataset.service + '_신청서_작성예시_제출불가.html';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
});
