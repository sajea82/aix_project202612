// 예시 서식이 별도 화면에 삽입된 경우에만 초기화한다.
function initFormExample() {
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
}

const chooser = document.querySelector('#chooser');
const panel = document.querySelector('#review-panel');
const internet = document.querySelector('#internet');
const heading = document.querySelector('h1');
const selectTitle = heading.textContent;
const review = document.querySelector('#review');
const entry = document.querySelector('main').dataset.service;
const services = [...chooser.querySelectorAll('[data-id]')].map(row => ({
  row,
  current: row.hasAttribute('data-current'),
  id: row.dataset.id,
  onlineRow: document.getElementById('online-' + row.dataset.id),
  title: row.querySelector('span').textContent,
  box: row.querySelector('input[type=checkbox]'),
  radios: [...row.querySelectorAll('input[type=radio]')],
  info: row.querySelector('template'),
}));

// 목록의 출처나 검색어와 무관하게 이 탭의 신청 준비 목록을 공유한다.
const storageKey = 'welfare:apply:v2';
let selectedOnly = false;
function renderSelection() {
  const count = services.filter(service => service.box.checked).length;
  for (const service of services) {
    service.row.hidden = selectedOnly ? !service.box.checked : !service.current;
  }
  byId('selected-count').textContent = count;
  byId('current-list').setAttribute('aria-pressed', String(!selectedOnly));
  byId('selected-list').setAttribute('aria-pressed', String(selectedOnly));
  byId('current-hint').hidden = byId('select-all').hidden = byId('clear-all').hidden = selectedOnly;
  byId('selected-hint').hidden = !selectedOnly || !count;
  byId('empty-plan').hidden = !selectedOnly || Boolean(count);
  byId('clear-plan').hidden = !selectedOnly || !count;
  chooser.querySelector('.pick-head').hidden = selectedOnly && !count;
}
const labels = {online: '인터넷 신청', visit: '방문 신청', unknown: '확인 필요'};
let groups;

function restore() {
  let saved;
  try {
    saved = JSON.parse(sessionStorage.getItem(storageKey));
    // 최초 전환 시 현재 열어 둔 결과의 기존 선택만 승계한다.
    if (saved === null) {
      const params = new URLSearchParams(location.search);
      const scope = ['category', 'mode', 'q'].map(key => params.get(key));
      const previous = 'welfare:apply:v1:' + JSON.stringify(scope);
      saved = JSON.parse(sessionStorage.getItem(previous));
    } else {
      const stored = JSON.parse(sessionStorage.getItem(readyKey));
      amounts = new Map((stored?.amounts || []).filter(([, v]) => Number.isSafeInteger(v) && v >= 0));
      choicesByRule = new Map(stored?.choices || []);
    }
    outputState = JSON.parse(sessionStorage.getItem(outputKey)) || {};
  } catch {
    document.querySelector('#storage-warning').hidden = false;
  }
  const choices = new Map(Array.isArray(saved) ? saved.map(choice => [choice?.id, choice]) : []);
  for (const service of services) {
    const choice = choices.get(service.id);
    service.box.checked = Array.isArray(saved) ? Boolean(choice) : service.id === entry;
    service.onlineDone = choice?.method === 'online' && choice.onlineDone === true;
    for (const radio of service.radios) {
      radio.checked = service.box.checked && radio.value === choice?.method;
    }
  }
  update();
  showPage();
}

function update() {
  groups = {online: [], visit: [], unknown: []};
  const selected = [];
  let pending = 0;
  for (const service of services) {
    const {id, box, radios} = service;
    if (!box.checked) {
      service.onlineDone = false;
      radios.forEach(radio => radio.checked = false);
      continue;
    }
    if (radios.length === 1) radios[0].checked = true;
    const method = radios.find(radio => radio.checked)?.value ?? null;
    // 선택 기록은 사업별 객체로 유지한다. 신청 순서 판단은 추후 별도로 추가한다.
    if (method !== 'online') service.onlineDone = false;
    selected.push({id, method, onlineDone: service.onlineDone});
    if (!method && radios.length) pending++;
    else groups[method ?? 'unknown'].push(service);
  }
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(selected));
  } catch {
    document.querySelector('#storage-warning').hidden = false;
  }
  const counts = {
    total: selected.length, online: groups.online.length, visit: groups.visit.length,
    unknown: groups.unknown.length, pending,
  };
  for (const [key, count] of Object.entries(counts)) {
    document.getElementById(key + '-count').textContent = count + '건';
  }
  document.querySelector('#notice').textContent = pending
    ? `신청 준비 목록에서 ${pending}개 사업의 신청 방법을 선택해 주세요.` : '';
  review.disabled = !selected.length || pending > 0;
  renderSelection();
  refreshEvidence();
}

// 검증한 사업별 자료가 생기면 {image, alt, text} 단계 목록을 등록한다.
const onlineGuides = new Map();
const exampleSteps = [
  {text: '예시 1. 담당 기관에서 해당 사업의 신청 기간과 접수 경로를 확인합니다.'},
  {text: '예시 2. 신청을 마친 뒤 접수 결과를 확인하고 이 화면에서 신청 완료를 체크합니다.'},
];
const dialog = document.querySelector('#walkthrough');
const back = dialog.querySelector('#step-back');
const forward = dialog.querySelector('#step-forward');

function openGuide(service) {
  const steps = onlineGuides.get(service.id) || exampleSteps;
  dialog.querySelector('h2').textContent = service.title + ' · 그림 안내';
  function render(index) {
    const step = steps[index];
    const image = dialog.querySelector('img');
    image.hidden = !step.image;
    image.alt = step.alt || '';
    if (step.image) image.src = step.image;
    else image.removeAttribute('src');
    dialog.querySelector('#missing-image').hidden = Boolean(step.image);
    dialog.querySelector('#step-copy').textContent = step.text;
    dialog.querySelector('#step-number').textContent = (index + 1) + ' / ' + steps.length;
    back.disabled = index === 0;
    forward.disabled = index === steps.length - 1;
    back.onclick = () => render(index - 1);
    forward.onclick = () => render(index + 1);
  }
  render(0);
  dialog.showModal();
}

function showInternet() {
  const total = groups.online.length;
  const done = groups.online.filter(service => service.onlineDone).length;
  document.querySelector('#target-total').textContent = total + '건';
  document.querySelector('#done-total').textContent = done + '건';
  document.querySelector('#left-total').textContent = (total - done) + '건';
  for (const service of services) {
    const row = service.onlineRow;
    if (!row) continue;
    row.hidden = !groups.online.includes(service);
    const check = row.querySelector('input');
    check.checked = service.onlineDone;
    check.onchange = () => {
      service.onlineDone = check.checked;
      update();
      showInternet();
    };
    row.querySelector('button').onclick = () => openGuide(service);
  }
  document.querySelector('#continue').href = groups.visit.length ? '#visit'
    : groups.unknown.length ? '#unknown' : '#summary';
}

const visitPanel = document.querySelector('#visit-panel');
const visitData = JSON.parse(document.querySelector('#visit-data').textContent);

function addText(parent, tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
  return node;
}

function officeCard({office, items, units = []}, index) {
  const card = document.querySelector('#office-template').content.cloneNode(true);
  const contact = card.querySelector('.contact');
  const extra = card.querySelector('.extra');
  const toggle = card.querySelector('button');
  extra.id = 'office-details-' + index;
  toggle.setAttribute('aria-controls', extra.id);
  toggle.onclick = () => {
    extra.hidden = !extra.hidden;
    toggle.setAttribute('aria-expanded', String(!extra.hidden));
    toggle.textContent = extra.hidden ? '상세 안내' : '상세 닫기';
  };
  function field(list, label, value) {
    addText(list, 'dt', label);
    return addText(list, 'dd', value || '미확인');
  }
  const offices = [...new Map(units.map(unit => [unit.office.id, unit.office])).values()];
  card.querySelector('h3').textContent = office
    ? offices.map(o => o.name).join(' / ') : '접수처 확인 필요';
  for (const item of items) addText(card.querySelector('ul'), 'li', item.title);
  if (office) {
    field(contact, '주소', office.address);
    for (const unit of units) {
      field(extra, '접수 ' + unit.number, [offices.length > 1 && unit.office.name,
        receptionLabel(unit), unit.items.map(item => item.title).join(' / ')].filter(Boolean).join(' · '));
    }
  }
  const map = card.querySelector('.location');
  if (office?.map_url?.startsWith('https://')) map.href = office.map_url;
  else map.setAttribute('aria-disabled', 'true');
  const phone = card.querySelector('.phone');
  if (offices.length === 1 && office?.phone && /^[0-9() -]+$/.test(office.phone)) {
    phone.href = 'tel:' + office.phone.replace(/\D/g, '');
  } else phone.setAttribute('aria-disabled', 'true');
  for (const o of offices) {
    if (offices.length > 1) field(extra, '기관', o.name);
    field(extra, '전화번호', o.phone);
    field(extra, '관할 조건', o.jurisdiction);
    field(extra, '운영시간', o.hours);
    field(extra, '방문 전 확인', o.notes || '방문 전 관할 접수처와 운영시간을 확인하세요.');
  }
  for (const item of items) {
    const route = visitData.offices[item.id];
    if (!office) {
      field(extra, '운영 기관', item.title + ' · ' + (visitData.operators[item.id] || '미확인') + ' (접수처 미확인)');
      continue;
    }
    const source = field(extra, '공식 출처', route.source);
    if (route.source.startsWith('https://')) {
      source.replaceChildren();
      const link = addText(source, 'a', '출처 열기 ↗');
      link.href = route.source;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
    source.append(' · ' + item.title + ' · ' + route.verified_on);
  }
  return card;
}

function showForms(prefix = '', targets = groups.visit) {
  const list = byId(prefix + 'form-list');
  const all = byId(prefix + 'all-forms');
  const selected = byId(prefix + 'download-selected');
  const downloadAll = byId(prefix + 'download-all');
  const covered = new Set();
  const boxes = [];
  function downloadUrl(selection) {
    const url = new URL(byId('download-all').dataset.url, location.origin);
    for (const box of selection) url.searchParams.append('form', box.value);
    return url.href;
  }
  list.replaceChildren();
  for (const form of visitData.forms) {
    const items = targets.filter(item => form.services.includes(item.id));
    if (!items.length) continue;
    items.forEach(item => covered.add(item.id));
    const line = addText(list, 'div', '');
    line.className = 'form-line';
    const label = addText(line, 'label', '');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.value = form.token;
    boxes.push(box);
    label.append(box);
    const title = addText(label, 'span', form.title + ' · ' + form.version);
    addText(title, 'small', items.map(item => item.title).join(' / '));
    const link = addText(line, 'a', '개별 다운로드');
    link.className = 'action';
    link.href = downloadUrl([box]);
  }
  const missing = targets.filter(item => !covered.has(item.id));
  byId(prefix + 'missing-forms').textContent = !boxes.length
    ? '공식 서식 확인 필요 · 현재 다운로드 가능한 서식이 없습니다.'
    : missing.length ? '공식 서식 확인 필요 · ' + missing.map(item => item.title).join(' / ') : '';
  const checked = () => boxes.filter(box => box.checked);
  function sync() {
    const count = checked().length;
    all.checked = count > 0 && count === boxes.length;
    all.indeterminate = count > 0 && count < boxes.length;
    selected.disabled = !count;
  }
  all.disabled = downloadAll.disabled = !boxes.length;
  all.onchange = () => {
    boxes.forEach(box => box.checked = all.checked);
    sync();
  };
  list.onchange = sync;
  selected.onclick = () => location.assign(downloadUrl(checked()));
  downloadAll.onclick = () => location.assign(downloadUrl(boxes));
  sync();
}

function receptionLabel(unit) {
  const {office, status} = unit;
  return [office.department || '담당 부서 확인 필요', office.counter_name || '창구 확인 필요', status].join(' · ');
}

function groupOffices(items, offices) {
  const places = new Map();
  const units = new Map();
  const byService = new Map();
  const unassigned = [];
  for (const item of items) {
    const office = offices[item.id];
    if (office?.verified !== true || !office.id || !office.location_id ||
        ![office.name, office.address, office.source, office.verified_on].every(known)) {
      unassigned.push({office: null, items: [item], key: 'unknown:' + item.id});
      continue;
    }
    const placeKey = JSON.stringify(['place', office.location_id]);
    if (!places.has(placeKey)) places.set(placeKey, {office, items: [], units: []});
    const place = places.get(placeKey);
    place.items.push(item);
    // 명칭이나 창구 일치만으로 합치지 않는다. 미확인 건은 사업별로 임시 분리한다.
    const identified = [office.department_id, office.reception_group_id].every(id =>
      id != null && known(String(id))) && (!known(office.counter_name) || Boolean(office.counter_id));
    const combined = identified && office.combined_verified === true && !office.separate_verified;
    const separate = identified && office.separate_verified === true && !office.combined_verified;
    const key = JSON.stringify(['unit', office.location_id, office.id, office.department_id,
      office.counter_id, office.reception_group_id, combined ? null : item.id]);
    if (!units.has(key)) {
      const unit = {office, key, items: [], number: place.units.length + 1,
        confirmed: combined || separate,
        status: combined ? '통합 접수' : separate ? '별도 접수' : '접수 방식 확인 필요'};
      units.set(key, unit);
      place.units.push(unit);
    }
    const unit = units.get(key);
    unit.items.push(item);
    byService.set(item.id, unit);
  }
  return {places, units, byService, unassigned};
}

function showVisit() {
  const {places, units, unassigned} = reception;
  const pending = [...units.values()].filter(unit => !unit.confirmed).length;
  document.querySelector('#visit-total').textContent = groups.visit.length + '건';
  byId('office-total').textContent = places.size + '개소';
  byId('unit-total').textContent = (units.size - pending) + '건';
  byId('pending-units').hidden = !pending;
  byId('pending-units').textContent = '접수 방식 미확인 ' + pending + '건은 집계에서 제외하고 사업별로 나누어 출력합니다.';
  document.querySelector('#unassigned-total').textContent = unassigned.length + '건';
  const cards = [...places.values()].map(officeCard);
  if (unassigned.length) cards.push(officeCard({items: unassigned.flatMap(g => g.items)}, cards.length));
  document.querySelector('#offices').replaceChildren(...cards);
  showForms();
  const remaining = document.querySelector('#remaining');
  remaining.replaceChildren();
  for (const [label, items] of [
    ['인터넷 신청 미완료', groups.online.filter(item => !item.onlineDone)],
    ['신청 방법 확인 필요', groups.unknown],
  ]) {
    if (!items.length) continue;
    addText(remaining, 'strong', label + ' ' + items.length + '건');
    addText(remaining, 'p', items.map(item => item.title).join(' / '));
  }
  remaining.hidden = !remaining.childElementCount;
  const backLink = document.querySelector('#visit-back');
  backLink.hidden = !groups.online.length;
  backLink.href = '#online';
}

const writing = document.querySelector('#writing-panel');
const choice = document.querySelector('#form-choice');
const sheet = document.querySelector('#page-sheet');
const viewport = document.querySelector('#page-window');
const emptyPage = document.querySelector('#page-empty');
const download = document.querySelector('#current-download');
const byId = id => document.getElementById(id);
let currentForm;
let pageIndex = 0;
let fieldIndex = -1;
let zoom = 100;
let fields = [];
let previousStep = 'visit';

function setZoom(value) {
  zoom = Math.min(300, Math.max(50, value));
  sheet.style.width = zoom + '%';
  byId('zoom-value').textContent = zoom + '%';
  byId('zoom-out').disabled = sheet.hidden || zoom === 50;
  byId('zoom-in').disabled = sheet.hidden || zoom === 300;
}

function selectField(index, reveal = false) {
  const field = fields[index];
  fieldIndex = field ? index : -1;
  if (field && field.page !== pageIndex) {
    renderPage(field.page, index, reveal);
    return;
  }
  byId('field-name').textContent = field ? field.number + '. ' + (field.label || '항목명 연결 예정') : '';
  byId('field-description').textContent = field?.description || '작성 안내 연결 예정';
  byId('field-count').textContent = fields.length ? (index + 1) + ' / ' + fields.length : '—';
  byId('field-prev').disabled = !fields.some(f => field ? f.index < index : f.page < pageIndex);
  byId('field-next').disabled = !fields.some(f => field ? f.index > index : f.page > pageIndex);
  for (const pin of sheet.querySelectorAll('button')) {
    const active = Number(pin.dataset.index) === index;
    pin.setAttribute('aria-pressed', String(active));
    if (active && reveal && !sheet.hidden) {
      viewport.scrollLeft = pin.offsetLeft - viewport.clientWidth / 2;
      viewport.scrollTop = pin.offsetTop - viewport.clientHeight / 2;
    }
  }
}

function renderPage(index, selectedIndex, reveal = false) {
  const pages = currentForm?.pages || [];
  const page = pages[index];
  pageIndex = index;
  const visible = fields.filter(f => f.page === index);
  byId('page-count').textContent = page ? (index + 1) + ' / ' + pages.length : '—';
  byId('page-prev').disabled = index === 0;
  byId('page-next').disabled = index + 1 >= pages.length;
  sheet.replaceChildren();
  sheet.hidden = true;
  emptyPage.hidden = false;
  setZoom(zoom);
  if (page?.image) {
    const image = new Image();
    image.alt = currentForm.title + ' ' + (index + 1) + '쪽';
    image.onload = () => {
      if (!sheet.contains(image)) return;
      sheet.hidden = false;
      emptyPage.hidden = true;
      setZoom(zoom);
      viewport.scrollTo(0, 0);
      selectField(fieldIndex, reveal);
    };
    sheet.append(image);
    // 원본 이미지와 같은 크기의 부모 안에 백분율 좌표로 번호를 배치한다.
    for (const field of visible) {
      const pin = addText(sheet, 'button', field.number);
      pin.dataset.index = field.index;
      pin.setAttribute('aria-label', field.number + '번 ' + (field.label || '작성 항목'));
      pin.style.left = field.x + '%';
      pin.style.top = field.y + '%';
      pin.onclick = () => selectField(field.index);
    }
    image.src = page.image;
  }
  selectField(selectedIndex ?? visible[0]?.index ?? -1);
}

function loadForm() {
  currentForm = visitData.forms.find(form => form.token === choice.value);
  download.removeAttribute('href');
  download.setAttribute('aria-disabled', String(!currentForm));
  if (currentForm) {
    const url = new URL(byId('download-all').dataset.url, location.origin);
    url.searchParams.set('form', currentForm.token);
    download.href = url.href;
  }
  fields = (currentForm?.pages || []).flatMap((page, i) =>
    page.fields.map(field => ({...field, page: i}))
  ).map((field, index) => ({...field, index, number: field.number ?? index + 1}));
  zoom = 100;
  renderPage(0);
}

function showWriting() {
  const forms = visitData.forms.filter(form => groups.visit.some(item => form.services.includes(item.id)));
  choice.replaceChildren();
  choice.disabled = !forms.length;
  if (!forms.length) choice.add(new Option('신청 서식 연결 예정', ''));
  for (const form of forms) choice.add(new Option(form.title + ' · ' + form.version, form.token));
  if (forms.includes(currentForm)) choice.value = currentForm.token;
  const backStep = previousStep === 'visit' && !groups.visit.length
    ? (groups.online.length ? 'online' : 'unknown') : previousStep;
  byId('writing-back').href = '#' + backStep;
  loadForm();
}

choice.onchange = loadForm;
byId('page-prev').onclick = () => renderPage(pageIndex - 1);
byId('page-next').onclick = () => renderPage(pageIndex + 1);
byId('field-prev').onclick = () => selectField(fieldIndex >= 0 ? fieldIndex - 1
  : fields.findLastIndex(f => f.page < pageIndex), true);
byId('field-next').onclick = () => selectField(fieldIndex >= 0 ? fieldIndex + 1
  : fields.findIndex(f => f.page > pageIndex), true);
byId('zoom-out').onclick = () => setZoom(zoom - 25);
byId('zoom-in').onclick = () => setZoom(zoom + 25);

const evidenceData = JSON.parse(byId('evidence-data').textContent);
const readyKey = storageKey + ':quantities:v1';
let checklist;
let reception;

function known(value) {
  return typeof value === 'string' && value.trim() !== '' &&
    !['미확인', '확인 필요', '미정', '알 수 없음', '-'].includes(value.trim());
}

function buildChecklist(selection, data, byService, confirmedContexts = new Map()) {
  const rows = new Map();
  const missing = [];
  const incomplete = selection.online.filter(s => !s.onlineDone);
  const included = {visit: selection.visit, online: incomplete, unknown: selection.unknown};
  for (const [method, services] of Object.entries(included)) {
    for (const service of services) {
      const rules = data[service.id]?.[method] || [];
      if (!rules.length) missing.push(service);
      for (const [index, rule] of rules.entries()) {
        const verified = rule.verified === true && known(rule.revision);
        const kind = verified && ['필수', '조건부'].includes(rule.requirement)
          ? rule.requirement : '확인 필요';
        // 불명확한 조건은 사업·방법·규칙별로 분리하고, 조건 변경 시 이전 체크를 재사용하지 않는다.
        const key = JSON.stringify([rule.pool_revision || rule.revision, kind,
          kind === '확인 필요' ? [service.id, method, index] : null]);
        const subject = known(rule.subject_label) ? rule.subject_label : rule.subject;
        const name = rule.name + (known(subject) ? ' · ' + subject : '');
        if (!rows.has(key)) rows.set(key, {key, kind, name, links: []});
        const unit = method === 'visit' ? byService.get(service.id) : null;
        const office = unit?.office;
        // 향후 사용자 확인을 거친 대상별 정보만 메모리로 연결한다. 자동 생략하지 않는다.
        const context = confirmedContexts.get(service.id)?.get(rule.subject_ref)?.get(rule.condition_key);
        rows.get(key).links.push({service, method, rule, context, unitConfirmed: unit?.confirmed, officeId: office?.id ?? null,
          locationId: office?.location_id, departmentId: office?.department_id,
          counterId: office?.counter_id, groupId: office?.reception_group_id, unitKey: unit?.key});
      }
    }
  }
  // 준비 상태는 표시 항목뿐 아니라 실제 적용 규칙과 접수 단위가 같을 때만 재사용한다.
  const indexed = new Map();
  for (const row of rows.values()) {
    row.key = JSON.stringify([row.key, row.links.map(({service, method, rule, unitKey}) =>
      [service.id, method, rule.rule_id, unitKey])]);
    indexed.set(row.key, row);
  }
  return {rows: indexed, missing, incomplete, unknown: selection.unknown};
}

// 이전 체크박스 기록은 부수를 증명하지 않는다. 선택과 실제 입력값만 탭에서 유지한다.
const quantityTypes = {
  show: ['원본 지참', '건'], original: ['원본 제출', '부'],
  copy: ['사본 제출', '부'], electronic: ['전자파일', '개'],
};
const channels = {visit: '방문', online: '인터넷 미완료', unknown: '신청 방법 미확인'};
let amounts = new Map();
let choicesByRule = new Map();
let quantityPlan;

function allocationLocation(link) {
  const unit = reception.units.get(link.unitKey);
  return unit ? unit.office.name + ' · 접수 ' + unit.number + ' · ' + receptionLabel(unit)
    : link.method === 'visit' ? '접수처 확인 필요' : channels[link.method];
}

function quantityPlanFor(list, choices, values) {
  const entries = new Map();
  const issues = [];
  const selectors = [];
  const skipped = [];
  const note = (row, link, text) => issues.push({row, link, text});
  function choose(row, link, key, label, options) {
    const value = choices.get(key);
    selectors.push({row, link, key, label, options});
    if (options.some(option => option[0] === value)) return value;
    note(row, link, label + ' 선택 필요');
    return null;
  }
  for (const row of list.rows.values()) {
    for (const link of row.links) {
      const {rule, method, service, unitKey, context} = link;
      const verifiedContext = context?.verified === true;
      const identity = [service.id, method, unitKey, rule.rule_id, rule.revision];
      if (!rule.verified || row.kind === '확인 필요' || method === 'unknown') {
        note(row, link, '제출 규칙 확인 필요');
        continue;
      }
      if (rule.requirement === '조건부') {
        if (!verifiedContext || typeof context.applicable !== 'boolean') {
          note(row, link, '제출 대상 확인 필요');
          continue;
        }
        if (!context.applicable) {
          skipped.push({row, link, text: '해당 없음'});
          continue;
        }
      }
      const waiver = rule.waiver_applicable !== false &&
        (rule.waiver_applicable || known(rule.waiver) || rule.admin_access_allowed === true);
      if (waiver) {
        const admin = rule.waiver_basis === 'admin';
        const permitted = admin ? rule.admin_access_allowed === true && context?.access_success === true &&
          (rule.consent_required === false || context?.consent === true) : rule.waiver_basis === 'official';
        if (known(rule.waiver) && permitted && verifiedContext && context.waiver_met === true) {
          skipped.push({row, link, text: '제출 생략 조건 충족'});
          continue;
        }
        if (!verifiedContext || context.waiver_met !== false) note(row, link, '생략 조건 확인 필요');
      }
      if (rule.validity_required !== false && !(verifiedContext && context.validity_met === true)) {
        note(row, link, '인정 기간 확인 필요');
      }
      if (method === 'visit' && !link.unitConfirmed) {
        note(row, link, unitKey ? '접수 단위 확인 필요' : '접수처 확인 필요');
      }
      let documents = [rule.document];
      let option = 'base';
      if (rule.alternatives.length) {
        const options = [['base', rule.name], ...rule.alternatives.map((group, i) =>
          [String(i), group.map(d => d.name || '대체 서류 확인 필요').join(' + ')])];
        option = choose(row, link, JSON.stringify([...identity, 'doc']), '제출 서류', options);
        if (option === null) continue;
        if (option !== 'base') {
          documents = rule.alternatives[Number(option)];
          if (!known(rule.alternative_condition) || (rule.alternative_unconditional !== true &&
              (!verifiedContext || context.alternative_met !== true))) {
            note(row, link, '대체 조건 확인 필요');
            continue;
          }
        }
      } else if (known(rule.alternative)) {
        note(row, link, '대체 규칙 확인 필요');
      }
      for (const doc of documents) {
        const spec = option === 'base' ? rule : doc.submission;
        if (!doc.verified || !spec || spec.conflict) {
          note(row, link, (doc.name || '대체 서류') + ' 제출 규칙 확인 필요');
          continue;
        }
        const docKey = [option, doc.id, doc.version];
        let mode = 'both';
        if (spec.submission_mode === 'one_of') {
          mode = choose(row, link, JSON.stringify([...identity, ...docKey, 'mode']),
            doc.name + ' 제출 방식', [['original', '원본'], ['copy', '사본']]);
        }
        const tasks = [
          ['show', spec.original_show, 1],
          ['original', mode === 'both' ? spec.original_submit : mode === 'original', spec.original_count],
          ['copy', mode === 'both' ? spec.copy_required : mode === 'copy', spec.copy_count],
          ['electronic', spec.electronic_required, spec.electronic_count],
        ];
        if (mode && tasks.every(([, required]) => required === false)) note(row, link, '제출 방식 확인 필요');
        for (const [type, required, quantity] of tasks) {
          if (required !== true) {
            if (required !== false && spec[type + '_allowed'] !== false) {
              note(row, link, quantityTypes[type][0] + ' 여부 확인 필요');
            }
            continue;
          }
          const need = Number.isSafeInteger(quantity) && quantity > 0 ? quantity : null;
          const unit = method === 'visit' && unitKey ? unitKey : service.id;
          const shared = rule.sharing_allowed === true && rule.sharing_verified === true &&
            known(rule.sharing_source) && known(rule.sharing_condition) && known(rule.sharing_group_id) &&
            (rule.sharing_condition_met === true || (verifiedContext && context.sharing_met === true)) &&
            rule.sharing_calculation === 'max' && method === 'visit' && unitKey && link.unitConfirmed &&
            (rule.sharing_scope_code === 'unit' || rule.sharing_scope_code === 'office');
          const unresolved = rule.sharing_allowed !== false && !shared;
          const scope = shared && rule.sharing_scope_code === 'office' ? ['office', link.locationId, link.officeId] : unit;
          const key = JSON.stringify([method, scope, rule.pool_revision, ...docKey, type, mode,
            shared ? rule.sharing_group_id : unresolved || type === 'show' ? identity : 'sum', need === null]);
          if (!entries.has(key)) entries.set(key, {
            key, row, method, type, doc, shared, unresolved, parts: [], need, value: values.get(key) ?? null,
          });
          const entry = entries.get(key);
          if (entry.parts.length && need !== null) {
            entry.need = shared ? Math.max(entry.need, need) : entry.need + need;
          }
          entry.parts.push({link, need});
          if (need === null) note(row, link, quantityTypes[type][0] + ' 수량 확인 필요');
          if (unresolved) note(row, link, '공동 사용 기준 확인 필요');
        }
      }
    }
  }
  return {entries: [...entries.values()], issues, selectors, skipped};
}

function saveQuantities() {
  try {
    sessionStorage.setItem(readyKey, JSON.stringify({amounts: [...amounts], choices: [...choicesByRule]}));
  } catch {
    byId('storage-warning').hidden = false;
  }
}

function recalculate() {
  quantityPlan = quantityPlanFor(checklist, choicesByRule, amounts);
  const active = new Set(quantityPlan.entries.map(e => e.key));
  for (const key of amounts.keys()) if (!active.has(key)) amounts.delete(key);
  const options = new Set(quantityPlan.selectors.map(s => s.key));
  for (const key of choicesByRule.keys()) if (!options.has(key)) choicesByRule.delete(key);
  saveQuantities();
}

function refreshEvidence(confirmedContexts = new Map()) {
  reception = groupOffices(groups.visit, visitData.offices);
  checklist = buildChecklist(groups, evidenceData, reception.byService, confirmedContexts);
  recalculate();
}

function shortage(entry) {
  return entry.need === null || entry.value === null || entry.unresolved ? null : Math.max(0, entry.need - entry.value);
}

function amountText(entry) {
  const [label, suffix] = quantityTypes[entry.type];
  const need = entry.need === null ? '미확인' : entry.need + suffix + (entry.unresolved ? ' (잠정)' : '');
  const value = entry.need === null || entry.unresolved ? '확인 필요'
    : entry.value === null ? '미입력' : entry.value + suffix;
  const left = shortage(entry);
  return label + ' · 필요 ' + need + ' / 준비 ' + value + ' / 부족 ' +
    (left === null ? '미확정' : left + suffix) + (entry.shared ? ' · 공동 사용' : '');
}

// 기관별 부족분을 먼저 계산한다. 다른 기관에 입력한 초과분은 차감하지 않는다.
function quantityTotals(entries) {
  const totals = new Map();
  for (const entry of entries) {
    const key = entry.method + ':' + entry.type;
    if (!totals.has(key)) totals.set(key, {type: entry.type, method: entry.method,
      need: 0, value: 0, left: 0, unknown: 0, blank: 0, known: 0, entered: 0, measured: 0});
    const t = totals.get(key);
    if (entry.need === null || entry.unresolved) {
      t.unknown++;
      continue;
    }
    t.need += entry.need;
    t.known++;
    if (entry.value === null) t.blank++;
    else { t.value += entry.value; t.entered++; }
    const left = shortage(entry);
    if (left !== null) { t.left += left; t.measured++; }
  }
  return [...totals.values()];
}

function totalCells(t) {
  const [label, suffix] = quantityTypes[t.type];
  return [label, t.known ? t.need + suffix + (t.unknown ? ' + 미확정' : '') : '미확정',
    t.entered ? t.value + suffix + (t.blank ? ' + 미입력' : '') : t.blank ? '미입력' : '확인 필요',
    t.measured ? t.left + suffix + (t.blank || t.unknown ? ' + 미확정' : '') : '미확정'];
}

function quantityTable(area, caption, totals) {
  if (!totals.length) return;
  const table = addText(area, 'table', '');
  addText(table, 'caption', caption);
  const head = table.createTHead().insertRow();
  for (const label of ['구분','필요','준비','부족']) addText(head, 'th', label);
  const body = table.createTBody();
  for (const t of totals) {
    const line = body.insertRow();
    totalCells(t).forEach((value, i) => addText(line, i ? 'td' : 'th', value));
  }
}

function updateProgress() {
  const {entries, issues} = quantityPlan;
  const pending = new Set(issues.map(i => i.link));
  const documents = new Set(entries.map(e => e.doc.id));
  for (const {row, link} of issues) {
    if (!entries.some(e => e.parts.some(part => part.link === link))) documents.add(link.rule.document.id ?? row.key);
  }
  const missing = checklist.missing.length;
  const ready = entries.filter(e => shortage(e) === 0).length;
  const left = entries.filter(e => shortage(e) > 0 || (e.value === null && e.need !== null && !e.unresolved)).length;
  byId('docs-total').textContent = documents.size ? documents.size + '종' : '—';
  byId('docs-ready').textContent = entries.length ? ready + '건' : '—';
  byId('docs-left').textContent = entries.length ? left + '건' : '—';
  byId('docs-pending').textContent = (pending.size + missing) + '건';
  const area = byId('quantity-totals');
  const wasOpen = area.querySelector('details')?.open;
  area.replaceChildren();
  const totals = quantityTotals(entries);
  for (const [method, name] of Object.entries(channels)) {
    const filtered = totals.filter(t => t.method === method);
    quantityTable(area, name + ' · 준비 수량', filtered);
  }
  const offices = new Map();
  for (const entry of entries) {
    if (entry.method !== 'visit') continue;
    const link = entry.parts[0].link;
    const key = JSON.stringify([link.locationId, link.officeId]);
    const office = reception.units.get(link.unitKey)?.office;
    if (!offices.has(key)) offices.set(key, {
      title: office ? office.name + ' · ' + office.address : '접수처 확인 필요', entries: [],
    });
    offices.get(key).entries.push(entry);
  }
  if (offices.size) {
    const details = addText(area, 'details', '');
    details.open = Boolean(wasOpen);
    addText(details, 'summary', '기관별 수량 상세 안내');
    for (const group of offices.values()) quantityTable(details, group.title, quantityTotals(group.entries));
    addText(details, 'p', '부족분은 접수 단위별로 계산합니다. 배분을 바꾸려면 서류별 상세 안내에서 각각 수정하세요.');
  }
}

function detailFields(container, heading, fields) {
  if (heading) addText(container, 'h4', heading);
  const dl = addText(container, 'dl', '');
  for (const [label, value, url] of fields) {
    addText(dl, 'dt', label);
    const dd = addText(dl, 'dd', '');
    if (url && typeof value === 'string' && value.startsWith('https://')) {
      const link = addText(dd, 'a', label + ' 열기 ↗');
      link.href = value;
      link.className = 'underline text-teal-800';
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    } else {
      dd.textContent = known(value) || typeof value === 'number' ? value : '확인 필요';
    }
  }
}

function submissionFields(rule) {
  const flag = (value, yes = '가능', no = '불가능') =>
    value === true ? yes : value === false ? no : '확인 필요';
  const needed = value => flag(value, '필요', '불필요');
  const count = value => Number.isInteger(value) && value > 0 ? value + '부' : '부수 확인 필요';
  const either = rule.submission_mode === 'one_of';
  function submission(required, quantity) {
    if (either) return '선택 시 ' + count(quantity);
    return required === true ? '필요 · ' + count(quantity) : needed(required);
  }
  return [
    ['원본 제시', needed(rule.original_show)],
    ['제출 방식', [either ? '원본 또는 사본 중 하나 선택' : '', rule.submission_condition].filter(known).join(' · ')],
    ['원본 제출', submission(rule.original_submit, rule.original_count)],
    ['사본 허용', flag(rule.copy_allowed)],
    ['사본 제출', rule.copy_allowed === false ? '불가능' : submission(rule.copy_required, rule.copy_count)],
    ['전자파일 제출', [flag(rule.electronic_allowed), rule.electronic_condition].filter(Boolean).join(' · ')],
    ['전자파일 필요', rule.electronic_required === true
      ? (rule.electronic_count ? rule.electronic_count + '개' : '파일 수 확인 필요') : needed(rule.electronic_required)],
  ];
}

function renderDetails(container, links) {
  const doc = links[0].rule.document;
  addText(container, 'h3', '서류 기본정보');
  const basic = [
    ['서류명', doc.name], ['서류 버전', doc.version], ['발급 기관', doc.issuer],
    ['인터넷 발급', doc.online], ['방문 발급', doc.visit], ['무인 발급', doc.kiosk],
    ['발급 비용', doc.fee], ['기본정보 출처', doc.source, true], ['검증일', doc.verified_on],
  ];
  if (doc.guide_url) basic.push(['발급 그림 안내', doc.guide_url, true]);
  detailFields(container, '', basic);
  for (const {service, rule, method, unitKey, context} of links) {
    addText(container, 'h3', service.title);
    const unit = reception.units.get(unitKey);
    if (method === 'visit') addText(container, 'p', unit
      ? unit.office.name + ' · 접수 ' + unit.number + ' · ' + receptionLabel(unit) : '접수처 확인 필요');
    detailFields(container, '제출 기준', [
      ['발급 대상자', rule.subject_label || rule.subject], ['제출 구분', rule.requirement],
      ['제출 조건', rule.verified ? rule.condition : null],
      ['규칙 버전', rule.rule_version], ['적용 근거', rule.source, true], ['검증일', rule.verified_on],
    ]);
    if (!rule.verified) {
      addText(container, 'p', '확인 필요 · 제출 기준이나 검증 근거가 불완전합니다. 담당 기관에 확인하세요.');
      continue;
    }
    detailFields(container, '제출 방법', submissionFields(rule));
    const shared = rule.sharing_allowed === true;
    const admin = rule.admin_access_allowed === true;
    detailFields(container, '서류 공동 사용', [
      ['공동 사용', shared ? (known(rule.sharing_scope) ? '가능' : '적용 범위 확인 필요')
        : rule.sharing_allowed === false ? '불가능' : null],
      ['적용 범위', rule.sharing_scope], ['적용 조건', rule.sharing_condition],
      ['공동 사용 근거', rule.sharing_source || rule.source, true],
    ]);
    detailFields(container, '행정정보 공동이용 및 제출 생략', [
      ['공동이용', admin ? '가능' : rule.admin_access_allowed === false ? '불가능' : null],
      ['이용 조건', rule.admin_access_condition],
      ['동의 필요', rule.consent_required === true ? '필요' : rule.consent_required === false ? '불필요' : null],
      ['제출 생략 조건', rule.waiver],
      ['생략 판단', context?.waiver_met === false ? '조건 미충족 · 제출 대상 유지'
        : context?.waiver_met === true && known(rule.waiver) ? '조건 충족 확인 · 생략 가능 여부는 기관에 확인'
        : '확인 필요 · 자동으로 생략하지 않습니다.'],
    ]);
    const alternatives = rule.alternatives.map(group => group.map(d =>
      d.verified ? d.name + ' (' + d.version + ')' : '대체 서류 확인 필요').join(' + '));
    const period = rule.validity_value && known(rule.validity_unit)
      ? rule.validity_value + rule.validity_unit : rule.validity;
    detailFields(container, '대체 서류 및 인정 기간', [
      ['대체 서류', alternatives.join(' 또는 ') || rule.alternative],
      ['대체 조건', rule.alternative_condition], ['실제 발급일', context?.issued_on],
      ['인정 기간', period], ['기준일', rule.validity_basis], ['기간 예외', rule.validity_condition],
    ]);
  }
}

function rowSummary(row, summary) {
  summary.replaceChildren();
  const entries = quantityPlan.entries.filter(e => e.row === row);
  for (const t of quantityTotals(entries)) {
    const [label, need, value, left] = totalCells(t);
    addText(summary, 'p', channels[t.method] + ' · ' + label + '　필요 ' + need + ' / 준비 ' + value + ' / 부족 ' + left);
  }
  const warnings = [...new Set(quantityPlan.issues.filter(i => i.row === row).map(i => i.text))];
  for (const item of quantityPlan.skipped.filter(i => i.row === row)) {
    addText(summary, 'p', item.link.service.title + ' · ' + item.text);
  }
  if (warnings.length) addText(summary, 'p', warnings.join(' · ')).className = 'quantity-warning';
}

function quantityInputs(container, row, summary) {
  container.replaceChildren();
  for (const selector of quantityPlan.selectors.filter(s => s.row === row)) {
    const label = addText(container, 'label', selector.link.service.title + ' · ' + selector.label);
    label.className = 'quantity-control';
    const select = addText(label, 'select', '');
    select.add(new Option('선택해 주세요', ''));
    for (const [value, name] of selector.options) select.add(new Option(name, value));
    select.value = choicesByRule.get(selector.key) || '';
    select.onchange = () => {
      if (select.value) choicesByRule.set(selector.key, select.value);
      else choicesByRule.delete(selector.key);
      recalculate();
      updateProgress();
      rowSummary(row, summary);
      // 재계산으로 모든 배분 객체가 교체되므로 다른 서류의 입력도 새 객체에 연결한다.
      for (const refresh of quantityEditors.values()) refresh();
    };
  }
  for (const issue of quantityPlan.issues.filter(i => i.row === row)) {
    addText(container, 'p', issue.link.service.title + ' · ' + issue.text).className = 'quantity-warning';
  }
  for (const entry of quantityPlan.entries.filter(e => e.row === row)) {
    const block = addText(container, 'section', '');
    block.className = 'quantity-entry';
    const locations = new Set(entry.parts.map(p => allocationLocation(p.link)));
    addText(block, 'strong', [...locations].join(' / '));
    addText(block, 'p', entry.parts.map(p => p.link.service.title).join(' / '));
    const hint = addText(block, 'p', entry.doc.name + ' · ' + amountText(entry));
    if (entry.need === null || entry.unresolved) continue;
    const label = addText(block, 'div', '');
    label.className = 'quantity-control';
    const [type, suffix] = quantityTypes[entry.type];
    const title = entry.doc.name + ' · ' + type + ' 준비';
    const input = document.createElement('input');
    input.autocomplete = 'off';
    input.setAttribute('aria-label', title + ' · ' + [...locations].join(' / '));
    function setAmount(value) {
      if (value === null) amounts.delete(entry.key);
      else amounts.set(entry.key, value);
      entry.value = value;
      saveQuantities();
      updateProgress();
      rowSummary(row, summary);
      hint.textContent = entry.doc.name + ' · ' + amountText(entry);
    }
    if (entry.type === 'show') {
      const caption = addText(label, 'label', '원본 지참 ');
      const select = addText(caption, 'select', '');
      for (const [value, name] of [['','미입력'],['0','미준비'],['1','지참 준비']]) {
        select.add(new Option(name, value));
      }
      select.value = entry.value ?? '';
      select.onchange = () => setAmount(select.value === '' ? null : Number(select.value));
    } else {
      input.type = 'text';
      input.inputMode = 'numeric';
      input.placeholder = '미입력';
      input.value = entry.value ?? '';
      const error = addText(block, 'p', '');
      error.className = 'quantity-warning';
      error.setAttribute('role', 'alert');
      input.oninput = () => {
        const raw = input.value;
        const invalid = raw !== '' && (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw)));
        error.textContent = invalid ? '0 이상의 정수를 입력하세요.' : '';
        input.setAttribute('aria-invalid', String(invalid));
        setAmount(invalid || raw === '' ? null : Number(raw));
      };
      function step(delta) {
        const btn = addText(label, 'button', delta < 0 ? '−' : '+');
        btn.type = 'button';
        btn.setAttribute('aria-label', title + (delta < 0 ? ' 감소' : ' 증가'));
        btn.onclick = () => {
          input.value = Math.max(0, (entry.value ?? 0) + delta);
          input.oninput();
        };
      }
      addText(label, 'strong', type + ' 준비');
      step(-1);
      label.append(input, suffix);
      step(1);
    }
  }
}

const quantityEditors = new Map();

function showChecklist() {
  quantityEditors.clear();
  const list = byId('evidence-list');
  const status = byId('evidence-status');
  list.replaceChildren();
  status.replaceChildren();
  updateProgress();
  const {rows, missing, incomplete, unknown} = checklist;
  byId('docs-note').textContent = rows.size
    ? '상세 안내에서 접수처별로 입력하세요. 미준비는 0, 미입력은 빈칸입니다. 수량이 충족돼도 인정 기간과 확인 사항을 살펴보세요.'
    : missing.length ? '서류 정보가 등록되기 전에는 준비 건수를 집계할 수 없습니다.'
      : '인터넷 신청을 완료한 사업은 준비 대상에서 제외됩니다.';
  for (const row of rows.values()) {
    const line = addText(list, 'div', '');
    line.className = 'evidence-row';
    addText(line, 'strong', row.name);
    const badge = addText(line, 'span', row.kind);
    badge.className = 'kind ' + (row.kind === '필수' ? 'required' : row.kind === '조건부' ? 'conditional' : '');
    const count = new Set(row.links.map(link => link.service.id)).size;
    addText(line, 'span', '사업 ' + count + '건');
    const toggle = addText(line, 'button', '상세 안내');
    const summary = addText(line, 'div', '');
    summary.className = 'quantity-summary';
    rowSummary(row, summary);
    const details = addText(list, 'section', '');
    details.id = 'evidence-details-' + list.childElementCount;
    details.className = 'details';
    details.hidden = true;
    toggle.setAttribute('aria-controls', details.id);
    toggle.setAttribute('aria-expanded', 'false');
    toggle.onclick = () => {
      if (!details.childElementCount) {
        const editor = addText(details, 'div', '');
        const refresh = () => quantityInputs(editor, row, summary);
        quantityEditors.set(row, refresh);
        refresh();
        renderDetails(details, row.links);
      }
      details.hidden = !details.hidden;
      toggle.setAttribute('aria-expanded', String(!details.hidden));
      toggle.textContent = details.hidden ? '상세 안내' : '상세 닫기';
    };
  }
  for (const [name, items] of [
    ['필요 서류 정보 확인 필요', missing],
    ['인터넷 신청 미완료', incomplete],
    ['신청 방법 확인 필요', unknown],
  ]) {
    if (!items.length) continue;
    const section = addText(status, 'section', '');
    addText(section, 'h3', name + ' · ' + items.length + '건');
    for (const item of items) addText(section, 'p', item.title);
  }
}

const printChoices = [...document.querySelectorAll('#print-options input')];
const officeFilter = byId('print-office');
const previewDialog = byId('output-preview');
const paper = byId('paper');
const outputKey = storageKey + ':output:v1';
let outputScope;
let outputSignature;
let outputState = {};

function saveOutputState() {
  try {
    sessionStorage.setItem(outputKey, JSON.stringify(outputState));
  } catch {
    byId('storage-warning').hidden = false;
  }
}

function documentRows(items) {
  const ids = new Set(items.map(s => s.id));
  return [...checklist.rows.values()].map(row => ({
    ...row, links: row.links.filter(link => ids.has(link.service.id)),
  })).filter(row => row.links.length);
}

function chooseScope() {
  const {places, units, unassigned} = reception;
  const key = officeFilter.value;
  const locations = !key ? [...units.values(), ...unassigned]
    : key === 'unassigned' ? unassigned
    : places.has(key) ? places.get(key).units
    : units.has(key) ? [units.get(key)] : [];
  const visits = locations.flatMap(group => group.items);
  const unknown = key ? [] : groups.unknown;
  const online = key ? [] : checklist.incomplete;
  const targets = [...visits, ...unknown];
  const forms = visitData.forms.filter(form =>
    visits.some(s => form.services.includes(s.id)) && form.pages.some(page => page.image));
  return {locations, visits, unknown, online, targets, forms};
}

// 자유 입력은 저장되는 outputState와 분리한다.
const requestDrafts = new Map();
const requestEditor = byId('request-editor');

function requestContext(service) {
  const benefit = visitData.benefits[service.id];
  const method = outputScope.unknown.includes(service) ? '신청 방법 확인' : '방문 신청';
  return {
    key: JSON.stringify([service.id, method]),
    title: service.title, method, benefit: known(benefit) ? benefit : '',
    // 향후 사용자가 확인한 조건만 사업별로 전달할 수 있는 자리
    confirmedConditions: [],
  };
}

const commonRequest = '지원 조건과 신청 절차, 이 기관의 담당 업무인지 확인해 주세요. ' +
  '다른 기관을 방문해야 한다면 기관명과 담당 부서, 방문 목적, 추가 서류를 알려 주세요.';

function defaultRequest({title, method, benefit, confirmedConditions}) {
  const support = benefit ? '안내된 지원 내용(' + benefit + ')' : '이용할 수 있는 지원 내용';
  return [
    '「' + title + '」 ' + method + '을 위해 방문했습니다. ' + support + '에 대해 상담을 받고 싶습니다.',
    ...confirmedConditions,
    commonRequest,
  ].join(' ');
}

function renderRequestFields() {
  const fields = byId('request-fields');
  fields.replaceChildren();
  for (const service of outputScope.targets) {
    const context = requestContext(service);
    const initial = defaultRequest(context);
    const label = addText(fields, 'label', context.title);
    label.className = 'block mt-4 font-bold';
    const input = addText(label, 'textarea', '');
    input.autocomplete = 'off';
    input.rows = 5;
    input.placeholder = initial;
    input.value = requestDrafts.get(context.key) ?? initial;
    input.oninput = () => {
      requestDrafts.set(context.key, input.value);
      outputState.last = null;
      updateOutput();
    };
    const reset = addText(fields, 'button', '기본 문장으로 복원');
    reset.type = 'button';
    reset.onclick = () => {
      input.value = initial;
      input.oninput();
      input.focus();
    };
  }
}

function updateOutput() {
  const types = printChoices.filter(box => box.checked && !box.disabled).map(box => box.value);
  requestEditor.hidden = !types.includes('summary');
  const {targets, online, unknown} = outputScope;
  outputState.office = officeFilter.value;
  outputState.types = printChoices.filter(box => box.checked).map(box => box.value);
  outputSignature = JSON.stringify([new Date().toLocaleDateString('ko-KR', {timeZone: 'Asia/Seoul'}),
    officeFilter.value, types, targets.map(s => s.id), outputScope.locations.map(g => g.key),
    unknown.map(s => s.id), online.map(s => s.id), [...amounts].sort(), [...choicesByRule].sort(),
    quantityPlan.entries.map(e => [e.key, e.need]),
    types.includes('personal') ? Object.values(groups).map(items => items.map(s => [s.id, s.onlineDone])) : null]);
  if (outputState.last !== outputSignature) {
    outputState.last = null;
    outputState.done = false;
  }
  byId('confirm-output').hidden = !outputState.last;
  byId('output-done').checked = Boolean(outputState.done);
  byId('scope-note').textContent = '개인 보관용은 기관 선택과 관계없이 전체 사업(인터넷 완료 포함)을 별도 페이지에 표시합니다. '
    + '기관별 자료 범위 · ' + officeFilter.selectedOptions[0].textContent;
  byId('print-status').textContent = types.length ? '' : '출력할 자료를 선택해 주세요.';
  for (const button of document.querySelectorAll('#print-actions button')) button.disabled = !types.length;
  saveOutputState();
  paper.replaceChildren();
}

function refreshScope() {
  outputScope = chooseScope();
  renderRequestFields();
  const {targets, visits, forms, online} = outputScope;
  const counts = {personal: groups.visit.length + groups.online.length + groups.unknown.length,
    summary: targets.length, offices: visits.length, documents: targets.length,
    guides: forms.length, online: online.length};
  for (const box of printChoices) {
    box.disabled = !counts[box.value];
    box.checked = !box.disabled && (outputState.types || ['summary','offices','documents']).includes(box.value);
    const hint = box.parentElement.querySelector('small');
    hint.textContent = box.disabled ? (box.value === 'guides' ? '자료 미등록' : '대상 없음')
      : box.value === 'documents' ? (documentRows(targets).length ? '' : '서류 확인 필요')
      : counts[box.value] + '건';
  }
  showForms('out-', visits);
  updateOutput();
}

function showOutput() {
  const done = groups.online.filter(item => item.onlineDone).length;
  const total = groups.online.length + groups.visit.length + groups.unknown.length;
  byId('out-total').textContent = total + '건';
  byId('out-done').textContent = done + '건';
  byId('out-target').textContent = (total - done) + '건';
  const {places, unassigned} = reception;
  officeFilter.replaceChildren(new Option('전체 사업', ''));
  for (const [key, place] of places) {
    const group = document.createElement('optgroup');
    group.label = place.office.name + ' · ' + place.office.address;
    group.append(new Option(group.label + ' · 장소 전체', key));
    for (const unit of place.units) {
      group.append(new Option(unit.office.name + ' · ' + unit.number + '. ' + receptionLabel(unit)
        + ' · ' + unit.items.length + '건', unit.key));
    }
    officeFilter.append(group);
  }
  if (unassigned.length) officeFilter.add(new Option('접수처 확인 필요', 'unassigned'));
  if (outputState.office && [...officeFilter.options].some(o => o.value === outputState.office)) {
    officeFilter.value = outputState.office;
  }
  byId('office-filter').hidden = !places.size && !unassigned.length;
  refreshScope();
}

function makeSheet(title, purpose = '상담용 참고자료') {
  const sheet = addText(paper, 'section', '');
  sheet.className = 'sheet';
  const date = new Date().toLocaleDateString('ko-KR', {timeZone: 'Asia/Seoul'});
  addText(sheet, 'div', '모두의 복지   /   예시 · ' + purpose + ' · 공식 신청서 아님   /   작성일 ' + date).className = 'stamp';
  addText(sheet, 'h2', title);
  return sheet;
}

function record(sheet, title, lines) {
  const block = addText(sheet, 'div', '');
  block.className = 'record';
  addText(block, 'strong', title);
  for (const line of lines.filter(Boolean)) addText(block, 'p', line);
  return block;
}

function officeContact(unit) {
  const {office} = unit;
  return [office.address, '접수 ' + unit.number, receptionLabel(unit),
    office.phone || '전화번호 확인 필요', '접수처 검증일 ' + office.verified_on].join(' · ');
}

function printEvidence(sheet, items, compact, includeNotes = true) {
  const selected = new Set(items);
  for (const entry of quantityPlan.entries) {
    const parts = entry.parts.filter(p => selected.has(p.link.service));
    if (!parts.length) continue;
    const {rule} = parts[0].link;
    const subject = rule.subject_label || rule.subject;
    const name = [entry.doc.name, subject, rule.condition].filter(known).join(' · ');
    // 다른 접수 단위와 공동 사용해도 이 단위의 요구량만 표시한다.
    const local = {...entry};
    if (entry.shared && entry.need !== null && parts.length !== entry.parts.length) {
      local.need = Math.max(...parts.map(p => p.need));
      if (entry.value !== null) local.value = Math.min(entry.value, local.need);
    }
    if (compact) addText(sheet, 'p', name + ' · ' + amountText(local));
    else record(sheet, name, [amountText(local), ...parts.map(({link}) =>
      link.service.title + ' · 검증일 ' + link.rule.verified_on)]);
  }
  if (!includeNotes) return;
  const notes = new Set();
  for (const {link, row, text} of [...quantityPlan.issues, ...quantityPlan.skipped]) {
    if (selected.has(link.service)) notes.add(row.name + ' · ' + text);
  }
  for (const note of notes) addText(sheet, 'p', note);
  const missing = checklist.missing.filter(s => selected.has(s));
  if (missing.length) addText(sheet, 'p', '서류 정보 미등록 · 확인 필요 — ' + missing.map(s => s.title).join(' / '));
}

function printMemo(sheet, unit) {
  const {office} = unit;
  const memo = addText(sheet, 'div', '');
  memo.className = 'memo';
  addText(memo, 'h3', '④ 상담 결과 및 메모' + (office
    ? ' · ' + office.name + ' · 접수 ' + unit.number + ' · ' + (office.department || '담당 부서 확인 필요') : ''));
  function row(lines, ...labels) {
    const parent = labels.length === 1 ? memo : addText(memo, 'div', '');
    if (parent !== memo) parent.className = 'memo-row';
    for (const label of labels) {
      const field = addText(parent, 'div', label);
      field.className = 'memo-field';
      for (let i = 0; i < lines; i++) addText(field, 'span', '').className = 'memo-line';
    }
  }
  row(1, '상담일', '상담 기관 및 담당 부서');
  row(1, '다음 방문 기관 및 담당 부서', '다음 방문 시기');
  row(2, '다음 방문 목적', '추가 필요 서류');
  row(3, '기타 상담 내용');
}

function printRequest(unit) {
  const {office, items} = unit;
  const sheet = makeSheet('복지 신청·상담 요청서', '기관 전달용');
  sheet.classList.add('request');
  addText(sheet, 'h3', '① 신청 및 상담 희망 복지');
  for (const service of items) {
    const {title, benefit} = requestContext(service);
    record(sheet, title, ['희망 지원 내용 · ' + (benefit || '상담 시 확인 필요')]);
  }
  addText(sheet, 'p', office ? '방문 기관 · ' + office.name + ' · ' + officeContact(unit)
    : '방문 기관 · 담당 부서 · 주소 · 연락처 확인 필요');
  addText(sheet, 'h3', '② 필요 서류 및 준비물');
  const forms = visitData.forms.filter(form => items.some(s => form.services.includes(s.id)));
  const titles = forms.map(form => form.title);
  if (items.some(s => !forms.some(form => form.services.includes(s.id)))) {
    titles.push(forms.length ? '일부 사업 서식 미등록' : '서식 미등록');
  }
  addText(sheet, 'p', '공식 신청 서식 · ' + titles.join(' / ') + ' (필요 여부 및 준비 상태 확인 필요)');
  if (items.every(item => checklist.missing.includes(item))) {
    addText(sheet, 'p', '개인별 증빙서류 · 서류 정보 미등록 (확인 필요)');
  } else {
    addText(sheet, 'strong', '개인별 증빙서류');
    printEvidence(sheet, items, true);
  }
  addText(sheet, 'p', '추가 준비물 · 담당자 확인 필요');
  addText(sheet, 'p', '지원 내용과 자격은 상담 시 확인하세요. 준비 수량은 제출 완료를 뜻하지 않습니다.').className = 'muted';
  addText(sheet, 'h3', '③ 담당자에게 전달할 상담 요청 내용');
  const messages = items.map(service => {
    const context = requestContext(service);
    const message = requestDrafts.get(context.key)?.trim() || defaultRequest(context);
    return items.length > 1 && !message.includes(context.title)
      ? context.title + ' — ' + message : message;
  });
  const shared = messages.length > 1 && messages.every(text => text.endsWith(' ' + commonRequest));
  for (const message of messages) {
    addText(sheet, 'p', shared ? message.slice(0, -commonRequest.length) : message);
  }
  if (shared) addText(sheet, 'p', commonRequest);
  printMemo(sheet, unit);
}

// 기관 필터와 독립적으로 5단계에서 확정한 계산 결과를 읽는다.
function personalDocuments(sheet) {
  const byDocument = new Map();
  for (const entry of quantityPlan.entries) {
    const {rule} = entry.parts[0].link;
    const subject = rule.subject_label || rule.subject;
    const key = JSON.stringify([entry.doc.id, entry.doc.version, entry.doc.name, rule.subject,
      subject, rule.condition, entry.method, entry.type]);
    if (!byDocument.has(key)) byDocument.set(key, []);
    byDocument.get(key).push(entry);
  }
  if (!byDocument.size) {
    addText(sheet, 'p', '집계할 서류 수량이 없습니다. 아래 확인 사항을 참고하세요.');
    return;
  }
  const table = addText(sheet, 'table', '');
  const head = table.createTHead().insertRow();
  for (const label of ['서류 · 신청 방법', '구분', '필요', '준비', '부족']) addText(head, 'th', label);
  const body = table.createTBody();
  for (const entries of byDocument.values()) {
    const first = entries[0];
    const {rule} = first.parts[0].link;
    const name = [first.doc.name, rule.subject_label || rule.subject, rule.condition,
      channels[first.method]].filter(known).join(' · ');
    const row = body.insertRow();
    addText(row, 'th', name);
    const [total] = quantityTotals(entries);
    for (const cell of totalCells(total)) addText(row, 'td', cell);
    if (total.left || total.blank || total.unknown) row.lastChild.className = 'attention';
  }
  addText(sheet, 'p', '부족량은 접수처별로 계산합니다. 다른 곳의 초과분은 차감하지 않습니다.').className = 'muted';
}

function printPersonal() {
  const sheet = makeSheet('복지 신청 종합 안내표', '개인 보관용 · 기관 전달 제외');
  sheet.classList.add('personal');
  const {visit, online, unknown} = groups;
  const units = [...reception.units.values(), ...reception.unassigned];
  const done = online.filter(item => item.onlineDone).length;
  const checks = new Set();
  for (const item of unknown) checks.add(item.title + ' · 신청 방법 확인 필요');
  for (const item of checklist.missing) checks.add(item.title + ' · 서류 정보 미등록');
  for (const {link, row, text} of quantityPlan.issues) checks.add(link.service.title + ' · ' + row.name + ' · ' + text);
  for (const unit of units) {
    const office = unit.office;
    if (!unit.confirmed || !known(office?.department) || !known(office?.phone)) {
      checks.add(unit.items.map(s => s.title).join(' / ') + ' · 접수처 정보와 접수 방식 확인 필요');
    }
  }
  addText(sheet, 'h3', '① 전체 신청 현황');
  addText(sheet, 'strong', '전체 ' + (visit.length + online.length + unknown.length) + '건 · 방문 ' + visit.length
    + '건 · 인터넷 완료 ' + done + '건 / 미완료 ' + (online.length - done) + '건 · 방법 미확인 ' + unknown.length + '건');
  addText(sheet, 'h3', '② 신청할 복지사업 및 신청 방법');
  for (const item of visit) addText(sheet, 'p', '□ 방문 신청 · ' + item.title);
  for (const item of online) addText(sheet, 'p', (item.onlineDone ? '인터넷 완료 표시' : '□ 인터넷 미완료') + ' · ' + item.title);
  for (const item of unknown) addText(sheet, 'p', '□ 방법 확인 필요 · ' + item.title);
  addText(sheet, 'p', '완료는 본인 기록 기준입니다. 신청 후 빈칸에 직접 표시하세요.').className = 'muted';
  addText(sheet, 'h3', '③ 전체 필요 서류와 준비 수량');
  if (done) addText(sheet, 'p', '인터넷 완료 표시 사업은 준비 수량에서 제외됩니다.').className = 'muted';
  personalDocuments(sheet);
  addText(sheet, 'h3', '④ 방문 기관 및 접수 단위별 준비 서류');
  if (!units.length) addText(sheet, 'p', '선택한 방문 사업이 없습니다.');
  const schedules = [];
  for (const unit of units) {
    const {office, items} = unit;
    const label = office ? office.name + ' · 접수 ' + unit.number + ' · ' + receptionLabel(unit)
      : '기관명·담당 부서 확인 필요';
    const titles = items.map(s => s.title).join(' / ');
    schedules.push(office ? label : titles + ' · 기관 확인 필요');
    addText(sheet, 'strong', label).className = 'unit-title';
    addText(sheet, 'p', '주소 ' + (office?.address || '확인 필요') + ' · 연락처 '
      + (known(office?.phone) ? office.phone : '확인 필요'));
    addText(sheet, 'p', '관련 사업 · ' + titles);
    if (quantityPlan.entries.some(entry => entry.parts.some(p => items.includes(p.link.service)))) {
      printEvidence(sheet, items, true, false);
    } else {
      addText(sheet, 'p', '집계된 서류 없음 · ⑤ 확인 사항 참조');
    }
  }
  addText(sheet, 'h3', '⑤ 추가 확인 사항');
  for (const check of checks) addText(sheet, 'p', '□ ' + check);
  for (const {link, row, text} of quantityPlan.skipped) addText(sheet, 'p', link.service.title + ' · ' + row.name + ' · ' + text);
  addText(sheet, 'p', '□ 제출 전 담당 기관에 서류 인정 기간과 제출 조건을 확인하세요.');
  addText(sheet, 'h3', '⑥ 방문 일정 및 개인 메모');
  for (const label of schedules) addText(sheet, 'p', '□ 방문 완료　____년 __월 __일　' + label);
  addText(sheet, 'div', '개인 메모').className = 'memo-line';
  addText(sheet, 'div', '').className = 'memo-line';
}

function buildPaper() {
  paper.replaceChildren();
  const include = key => outputState.types.includes(key);
  const {locations, unknown, forms, online} = outputScope;
  if (include('personal')) printPersonal();
  if (include('summary')) {
    for (const group of locations) printRequest(group);
    for (const service of unknown) printRequest({items: [service]});
  }
  if (include('offices') || include('documents')) {
    const sections = [...locations];
    if (unknown.length && include('documents')) sections.push({items: unknown});
    for (const unit of sections) {
      const {office, items} = unit;
      const sheet = makeSheet(office === undefined ? '신청 방법 확인 필요' : office?.name || '접수처 확인 필요');
      if (office) addText(sheet, 'p', officeContact(unit));
      if (include('offices') && office !== undefined) {
        addText(sheet, 'h3', '방문 신청 기관 안내');
        if (office) {
          addText(sheet, 'p', [office.jurisdiction, office.hours, office.notes].filter(Boolean).join(' · '));
          for (const item of items) {
            addText(sheet, 'p', item.title + ' · 출처 ' + visitData.offices[item.id].source).className = 'muted';
          }
        }
        for (const item of items) addText(sheet, 'p', '• ' + item.title);
      }
      if (include('documents')) {
        addText(sheet, 'h3', '필요 서류 체크리스트');
        addText(sheet, 'p', '준비 수량은 제출 완료를 뜻하지 않습니다. 미확정 사항은 담당 기관에 확인하세요.').className = 'muted';
        printEvidence(sheet, items, false);
      }
    }
  }
  if (include('guides')) {
    for (const form of forms) {
      form.pages.forEach((page, index) => {
        if (!page.image) return;
        const sheet = makeSheet('신청서 작성 그림 안내 · ' + form.title);
        addText(sheet, 'p', form.version + ' · ' + (index + 1) + '쪽 · 검증일 ' + (form.verified_on || '확인 필요'));
        const image = new Image();
        image.alt = '서식 이미지 확인 필요';
        image.src = page.image;
        const figure = addText(sheet, 'figure', '');
        figure.append(image);
        for (const field of page.fields) {
          if (field.number == null) continue;
          const marker = addText(figure, 'b', field.number);
          marker.style.left = field.x + '%';
          marker.style.top = field.y + '%';
        }
        for (const field of page.fields) record(sheet, [field.number, field.label].filter(Boolean).join('. '),
          [field.description || '작성 방법 확인 필요']);
      });
    }
  }
  if (include('online')) {
    const sheet = makeSheet('인터넷 신청 미완료 사업 안내');
    for (const item of online) {
      const links = [...item.info.content.querySelectorAll('a[href^="https://"]')];
      record(sheet, item.title, ['직접 신청 주소 확인 필요', ...links.map(a => a.textContent + ' ' + a.href)]);
    }
  }
}

officeFilter.onchange = refreshScope;
byId('print-options').onchange = updateOutput;
function selectPrintTypes(checked) {
  for (const box of printChoices) box.checked = checked && !box.disabled;
  updateOutput();
}
byId('print-all').onclick = () => selectPrintTypes(true);
byId('print-none').onclick = () => selectPrintTypes(false);
byId('preview-open').onclick = () => {
  buildPaper();
  previewDialog.showModal();
  previewDialog.scrollTop = 0;
};
byId('preview-close').onclick = () => previewDialog.close();
byId('output-done').onchange = event => {
  outputState.done = event.target.checked;
  saveOutputState();
};
window.addEventListener('beforeprint', () => {
  if (byId('output').hidden) return;
  if (!paper.childElementCount) buildPaper();
  document.body.classList.add('print-selection');
});
window.addEventListener('afterprint', () => document.body.classList.remove('print-selection'));
async function printSelection(pdf) {
  buildPaper();
  const signature = outputSignature;
  const images = [...paper.querySelectorAll('img')];
  try {
    await Promise.all(images.map(image => image.decode()));
  } catch {
    byId('print-status').textContent = '서식 이미지를 불러오지 못했습니다. 그림 안내 선택을 해제하거나 다시 시도하세요.';
    return;
  }
  if (signature !== outputSignature || byId('output').hidden) return;
  byId('print-status').textContent = pdf ? '인쇄 창의 대상에서 PDF로 저장을 선택하세요.' : '';
  window.print();
  outputState.last = signature;
  byId('confirm-output').hidden = false;
  saveOutputState();
}
byId('print-now').onclick = () => printSelection(false);
byId('save-pdf').onclick = () => printSelection(true);

function showPage() {
  if (dialog.open) dialog.close();
  const active = location.hash.slice(1);
  if (previewDialog.open) previewDialog.close();
  const preparing = !review.disabled && active === 'stage5';
  const publishing = !review.disabled && active === 'stage6';
  const summary = active === 'summary';
  const preview = !review.disabled && (preparing || publishing || summary || active === 'writing' ||
    (Object.hasOwn(groups, active) && groups[active].length > 0));
  const online = preview && active === 'online';
  chooser.hidden = preview;
  internet.hidden = !online;
  const visit = preview && active === 'visit';
  visitPanel.hidden = !visit;
  const isWriting = preview && active === 'writing';
  writing.hidden = !isWriting;
  panel.hidden = !preview || online || visit || isWriting || preparing || publishing;
  byId('checklist').hidden = !preparing;
  byId('stage-badge').textContent = preparing ? '5단계 · 서류 준비' : '4단계 · 신청 안내';
  byId('application-notice').hidden = preparing || publishing;
  byId('output').hidden = !publishing;
  if (publishing) {
    heading.textContent = '출력 및 전달';
    byId('stage-badge').textContent = '6단계 · 안내자료';
    showOutput();
    return;
  }
  if (preparing) {
    heading.textContent = '필요 서류 통합 체크리스트';
    showChecklist();
    return;
  }
  if (isWriting) {
    heading.textContent = '4-4 신청 서식 작성 안내';
    showWriting();
    return;
  }
  previousStep = preview ? active : 'visit';
  if (visit) {
    heading.textContent = '4-3 방문 신청 안내';
    showVisit();
    return;
  }
  if (online) {
    heading.textContent = '4-2 인터넷 신청 안내';
    showInternet();
    return;
  }
  heading.textContent = summary && preview ? '선택 내용 확인'
    : preview ? labels[active] + ' · 선택 확인' : selectTitle;
  if (!preview) return;
  const nav = document.querySelector('#methods');
  const list = document.querySelector('#selected');
  nav.replaceChildren();
  list.replaceChildren();
  for (const [key, items] of Object.entries(groups)) {
    if (!items.length) continue;
    const link = document.createElement('a');
    link.href = '#' + key;
    link.textContent = labels[key] + ' ' + items.length + '건';
    link.className = 'px-4 py-2 rounded-lg font-bold ' +
      (key === active ? 'bg-teal-700 text-white' : 'bg-slate-100');
    if (key === active) link.setAttribute('aria-current', 'page');
    nav.append(link);
  }
  const entries = summary ? Object.values(groups).flat() : groups[active];
  for (const service of entries) {
    const card = document.createElement('section');
    card.className = 'mt-4 border-t pt-4';
    const name = document.createElement('h2');
    name.className = 'font-bold';
    name.textContent = service.title;
    card.append(name);
    if (summary) {
      const status = groups.visit.includes(service) ? '방문 신청'
        : groups.unknown.includes(service) ? '신청 방법 확인 필요'
        : service.onlineDone ? '인터넷 신청 완료' : '인터넷 신청 미완료';
      card.append(status);
    }
    else card.append(service.info.content.cloneNode(true));
    list.append(card);
  }
}

function setCurrent(checked) {
  for (const service of services) {
    if (service.current) service.box.checked = checked;
  }
  update();
}

byId('current-list').onclick = () => { selectedOnly = false; renderSelection(); };
byId('selected-list').onclick = () => { selectedOnly = true; renderSelection(); };
byId('select-all').onclick = () => setCurrent(true);
byId('clear-all').onclick = () => setCurrent(false);
byId('clear-plan').onclick = () => {
  if (!window.confirm('모든 카테고리의 선택 사업과 신청 방법, 준비 상태를 해제할까요?')) return;
  for (const service of services) service.box.checked = false;
  requestDrafts.clear();
  update();
};

chooser.addEventListener('change', event => {
  if (event.target.type === 'radio') {
    event.target.closest('[data-id]').querySelector('input[type=checkbox]').checked = true;
  }
  update();
});
review.addEventListener('click', () => {
  location.hash = Object.keys(groups).find(key => groups[key].length);
});
window.addEventListener('hashchange', () => {
  showPage();
  heading.focus();
  window.scrollTo(0, 0);
});
window.addEventListener('pageshow', restore);
