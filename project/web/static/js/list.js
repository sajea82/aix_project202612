// WelfarePlus/web/app.js에서 안내책자 전용 로직만 이전. Django가 선택한 예시만 사용한다.
(() => {
const root = document.getElementById('appRoot');
const listItems = JSON.parse(document.getElementById('book-items').textContent);
if (!listItems.length) return;
const sub = {name: escFinderHtml(root.dataset.title)};
const getEbookList = () => listItems;
const getActiveEbookList = getEbookList;
const expanded = new Set();
const narrowPage = matchMedia('(max-width: 720px)');
const state = {
view: 'category', coverAnim: '',
ebookIndex: root.dataset.category ? -1 : 0,
ebookTocOpen: window.innerWidth >= 860,
ebookZoom: 100,
ebookShowThumbs: false,
ebookSpeaking: false,
flipDir: '', // '' | 'next' | 'prev'
flipSpread: true, // true: 양면 펼침 책 보기 (기본값), false: 1쪽 크게 보기
flipSound: true, // 책 넘김 사운드
flipAuto: false,
};
let toastTimer = null;
function showToast(msg) {
const el = document.getElementById('toast');
if (!el) return;
el.textContent = msg;
el.classList.remove('opacity-0');
el.classList.add('opacity-100');
if (toastTimer) clearTimeout(toastTimer);
toastTimer = setTimeout(() => {
el.classList.remove('opacity-100');
el.classList.add('opacity-0');
}, 2200);
}

function copyText(text, successMsg) {
if (navigator.clipboard && navigator.clipboard.writeText) {
navigator.clipboard.writeText(text).then(() => showToast(successMsg)).catch(() => fallbackCopy(text, successMsg));
} else {
fallbackCopy(text, successMsg);
}
}
function fallbackCopy(text, successMsg) {
const ta = document.createElement('textarea');
ta.value = text;
ta.style.position = 'fixed';
ta.style.opacity = '0';
document.body.appendChild(ta);
ta.select();
try {
document.execCommand('copy');
showToast(successMsg);
} catch (e) {
showToast('복사에 실패했습니다.');
}
document.body.removeChild(ta);
}

function escFinderHtml(str) {
return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function stopEbookTts() {
try { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); } catch (e) {}
state.ebookSpeaking = false;
}

function toggleEbookTts(s) {
if (!('speechSynthesis' in window)) { showToast('이 브라우저는 음성 읽기를 지원하지 않습니다.'); return; }
if (state.ebookSpeaking) { stopEbookTts(); render(); return; }
try {
window.speechSynthesis.cancel();
const ttsBody = s.isAppendix
? `${s.title}. ${s.highlight}.`
: s.shortSummary
? `${s.title}. ${s.shortSummary}. 지원대상은 ${s.targetSummary}. 핵심 혜택은 ${s.benefitHighlight}. ${s.benefitDetail}. 신청방법은 ${s.applyChannels}. 문의는 ${s.contactInfo}입니다.`
: `${s.title}. ${s.summary}. 지원대상은 ${s.target}. 지원내용은 ${s.benefit}. 신청방법은 ${s.howToApply}. 문의는 ${s.department} ${s.phone}입니다.`;
const u = new SpeechSynthesisUtterance(ttsBody);
u.lang = 'ko-KR';
u.onend = () => { state.ebookSpeaking = false; render(); };
u.onerror = () => { state.ebookSpeaking = false; render(); };
state.ebookSpeaking = true;
window.speechSynthesis.speak(u);
render();
} catch (e) { stopEbookTts(); }
}


let flipAutoTimer = null;
function stopFlipAuto() {
if (flipAutoTimer) { clearInterval(flipAutoTimer); flipAutoTimer = null; }
state.flipAuto = false;
}
function playPaperFlipSound() {
if (!state.flipSound) return;
try {
const AudioCtx = window.AudioContext || window.webkitAudioContext;
if (!AudioCtx) return;
const ctx = new AudioCtx();
const dur = 0.36;
const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
const data = buf.getChannelData(0);
for (let i = 0; i < data.length; i++) {
const t = i / data.length;
const env = Math.pow(Math.sin(t * Math.PI), 1.6);
data[i] = (Math.random() * 2 - 1) * env * 0.18;
}
const src = ctx.createBufferSource();
src.buffer = buf;
const flt = ctx.createBiquadFilter();
flt.type = 'bandpass';
flt.frequency.setValueAtTime(950, ctx.currentTime);
flt.frequency.exponentialRampToValueAtTime(1950, ctx.currentTime + dur * 0.65);
flt.frequency.exponentialRampToValueAtTime(800, ctx.currentTime + dur);
flt.Q.value = 0.9;
const gain = ctx.createGain();
gain.gain.setValueAtTime(0.005, ctx.currentTime);
gain.gain.linearRampToValueAtTime(0.20, ctx.currentTime + 0.12);
gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
src.connect(flt); flt.connect(gain); gain.connect(ctx.destination);
src.start();
setTimeout(() => { try { ctx.close(); } catch (e) {} }, 460);
} catch (e) {}
}

let _flipBusy = false;
// =========================================================================
// 8-SEGMENT CHAINED 3D CURVED REAL PAPER TURN & UP/DOWN FOLD ENGINE
// =========================================================================
function createCurvedPaperMesh(shellEl, opts) {
// Real Physical Conservation-of-Paper-Length Semicircular Fold Engine (Turn.js / Apple Books Grade)
// - Exact paper-length physics: (foldX - H) + (foldX - tipX) = H -> page genuinely folds BACK OVER itself!
// - Unbroken single surfaces (only 2 DOM clones) -> ZERO vertical stripes, ZERO angular creases, locked 60fps!
// - Wrapped in .flipbook-spread-grid.gm-flip-clone-host -> 100% pixel-identical text & padding (ZERO text jump on landing!).
// - Smooth cylindrical semicircular arch highlight & dual feathered cast shadows along the travelling fold crease.
const rect = shellEl.getBoundingClientRect();
const shellW = Math.max(320, Math.round(rect.width));
const shellH = Math.max(340, Math.round(Math.max(rect.height, shellEl.offsetHeight)));
const prevMinH = shellEl.style.minHeight;
const prevOverflow = shellEl.style.overflow;
shellEl.style.minHeight = shellH + 'px';
shellEl.style.overflow = 'hidden';

const isNext = opts.dir === 'next';
const isSpread = !!(opts.isSpread && opts.outLeftHtml && opts.outRightHtml);
const halfW = isSpread ? (shellW / 2) : shellW;

function wrapClone(html) {
return `<div class="flipbook-spread-grid gm-flip-clone-host">${html || ''}</div>`;
}

const stage = document.createElement('div');
stage.className = 'gm-flip-stage';
stage.style.cssText = 'position:absolute;inset:0;z-index:44;pointer-events:none;overflow:hidden;border-radius:10px;';

if (isSpread) {
// Layer 1 (Live drag only): Real incoming revealed half underneath
if (opts.showRevealHalf) {
const revealHalf = document.createElement('div');
revealHalf.style.cssText = `position:absolute;top:0;height:${shellH}px;width:${halfW}px;${isNext ? `left:${halfW}px;border-radius:0 10px 10px 0;` : 'left:0;border-radius:10px 0 0 10px;'}overflow:hidden;background:#fffdf9;z-index:1;`;
revealHalf.innerHTML = wrapClone(isNext ? opts.inRightHtml : opts.inLeftHtml);
stage.appendChild(revealHalf);
}

// Layer 2: Stationary outgoing half held completely still underneath until the folded back flap covers it
const holdHalf = document.createElement('div');
holdHalf.style.cssText = `position:absolute;top:0;height:${shellH}px;width:${halfW}px;${isNext ? 'left:0;border-radius:10px 0 0 10px;' : `left:${halfW}px;border-radius:0 10px 10px 0;`}overflow:hidden;background:#fffdf9;z-index:2;`;
holdHalf.innerHTML = wrapClone(isNext ? opts.outLeftHtml : opts.outRightHtml);
stage.appendChild(holdHalf);

// Layer 3: Outgoing turning half (progressively clipped from outer edge inward as foldX sweeps toward spine)
const outTurnMask = document.createElement('div');
outTurnMask.style.cssText = `position:absolute;top:0;height:${shellH}px;${isNext ? `left:${halfW}px;` : `right:${halfW}px;`}width:${halfW}px;overflow:hidden;background:#fffdf9;z-index:3;will-change:width;`;
const outTurnInner = document.createElement('div');
outTurnInner.style.cssText = `position:absolute;top:0;${isNext ? 'left:0;' : 'right:0;'}width:${halfW}px;height:${shellH}px;`;
outTurnInner.innerHTML = wrapClone(isNext ? opts.outRightHtml : opts.outLeftHtml);
const outCreaseShade = document.createElement('div');
outCreaseShade.style.cssText = `position:absolute;top:0;bottom:0;${isNext ? 'right:0;' : 'left:0;'}width:46px;pointer-events:none;z-index:5;`;
outTurnMask.appendChild(outTurnInner);
outTurnMask.appendChild(outCreaseShade);
stage.appendChild(outTurnMask);

// Layer 4: Cast shadow swept onto the newly revealed incoming half right behind the semicircular fold
const castReveal = document.createElement('div');
castReveal.style.cssText = `position:absolute;top:0;height:${shellH}px;left:0;width:64px;pointer-events:none;z-index:4;will-change:transform,width,opacity;`;
stage.appendChild(castReveal);

// Layer 5: Soft under-shadow cast by the leading edge of the folded-over flap onto the page below
const flapDropShadow = document.createElement('div');
flapDropShadow.style.cssText = `position:absolute;top:0;height:${shellH}px;left:0;width:44px;pointer-events:none;z-index:5;will-change:transform,width,opacity;`;
stage.appendChild(flapDropShadow);

// Layer 6: Folded-over BACK FLAP showing the REAL incoming opposite page (inLeftHtml / inRightHtml)
//          with a continuous smooth semicircular cylindrical highlight & edge shading along the fold crest!
const backFlap = document.createElement('div');
backFlap.style.cssText = `position:absolute;top:0;height:${shellH}px;left:0;width:0px;overflow:hidden;background:#fffdf9;z-index:7;will-change:transform,width;`;
const backInner = document.createElement('div');
backInner.style.cssText = `position:absolute;top:0;${isNext ? 'left:0;' : 'right:0;'}width:${halfW}px;height:${shellH}px;`;
backInner.innerHTML = wrapClone(isNext ? opts.inLeftHtml : opts.inRightHtml);
const backArchShade = document.createElement('div');
backArchShade.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:9;';
const spineEdgeLine = document.createElement('div');
spineEdgeLine.style.cssText = `position:absolute;top:0;bottom:0;${isNext ? 'right:0;' : 'left:0;'}width:3px;pointer-events:none;z-index:10;`;
backFlap.appendChild(backInner);
backFlap.appendChild(backArchShade);
backFlap.appendChild(spineEdgeLine);
stage.appendChild(backFlap);

shellEl.appendChild(stage);

return {
setProgress(p) {
const u = Math.max(0, Math.min(1, p));
const arc = Math.sin(Math.PI * u); // 0 at rest -> 1 at peak semicircular arch -> 0 at flat landing

if (isNext) {
// Exact conservation of paper length: tipX = W*(1-u), foldX = W - H*u, flapW = foldX - tipX = H*u
const tipX = shellW * (1 - u);
const foldX = shellW - halfW * u;
const flapW = Math.max(0, foldX - tipX);
const outRemainW = Math.max(0, foldX - halfW);

outTurnMask.style.width = outRemainW.toFixed(2) + 'px';
outCreaseShade.style.background = `linear-gradient(to left, rgba(15,23,42,${(arc * 0.22).toFixed(3)}), rgba(15,23,42,${(arc * 0.06).toFixed(3)}) 45%, rgba(15,23,42,0))`;

// Folded-over back flap (real incoming left page!)
backFlap.style.width = flapW.toFixed(2) + 'px';
backFlap.style.transform = `translate3d(${tipX.toFixed(2)}px, 0, 0)`;
// Organic subtle semicircular arch radius on the folded paper edge
const archRad = Math.round(arc * 16);
backFlap.style.borderRadius = `10px ${archRad}px ${archRad}px 10px / 10px 50% 50% 10px`;

// Continuous unbroken semicircular cylindrical paper highlight right along the folded crest (right side of flap)
const crestW = Math.min(92, Math.max(18, Math.round(flapW * 0.34)));
const crestPct = Math.max(12, Math.min(58, Math.round((crestW / Math.max(1, flapW)) * 100)));
const cLight = (arc * 0.34).toFixed(3);
const cShade = (arc * 0.22).toFixed(3);
const cLead = (arc * 0.10).toFixed(3);
backArchShade.style.background = `linear-gradient(to left, rgba(20,30,44,${cShade}) 0%, rgba(255,253,246,${cLight}) ${Math.round(crestPct * 0.38)}%, rgba(255,255,255,0) ${crestPct}%, rgba(15,23,42,0) 86%, rgba(15,23,42,${cLead}) 100%)`;
spineEdgeLine.style.background = `rgba(180,170,152,${(arc * 0.55).toFixed(3)})`;

// Cast shadow on newly revealed incoming right page (just to the right of foldX)
const castW = Math.max(16, Math.round(arc * 74));
castReveal.style.width = castW + 'px';
castReveal.style.transform = `translate3d(${foldX.toFixed(2)}px, 0, 0)`;
castReveal.style.background = `linear-gradient(to right, rgba(15,23,42,${(arc * 0.26).toFixed(3)}) 0%, rgba(15,23,42,${(arc * 0.08).toFixed(3)}) 44%, rgba(15,23,42,0) 100%)`;

// Soft shadow cast by leading edge of the folded flap onto the left/right page below
const dropW = Math.max(12, Math.round(arc * 48));
flapDropShadow.style.width = dropW + 'px';
flapDropShadow.style.transform = `translate3d(${Math.max(0, tipX - dropW + 2).toFixed(2)}px, 0, 0)`;
flapDropShadow.style.background = `linear-gradient(to left, rgba(15,23,42,${(arc * 0.18).toFixed(3)}) 0%, rgba(15,23,42,0) 100%)`;
} else {
// Mirror conservation of paper length for prev: tipX = W*u, foldX = H*u, flapW = tipX - foldX = H*u
const tipX = shellW * u;
const foldX = halfW * u;
const flapW = Math.max(0, tipX - foldX);
const outRemainW = Math.max(0, halfW - foldX);

outTurnMask.style.width = outRemainW.toFixed(2) + 'px';
outCreaseShade.style.background = `linear-gradient(to right, rgba(15,23,42,${(arc * 0.22).toFixed(3)}), rgba(15,23,42,${(arc * 0.06).toFixed(3)}) 45%, rgba(15,23,42,0))`;

backFlap.style.width = flapW.toFixed(2) + 'px';
backFlap.style.transform = `translate3d(${foldX.toFixed(2)}px, 0, 0)`;
const archRad = Math.round(arc * 16);
backFlap.style.borderRadius = `${archRad}px 10px 10px ${archRad}px / 50% 10px 10px 50%`;

const crestW = Math.min(92, Math.max(18, Math.round(flapW * 0.34)));
const crestPct = Math.max(12, Math.min(58, Math.round((crestW / Math.max(1, flapW)) * 100)));
const cLight = (arc * 0.34).toFixed(3);
const cShade = (arc * 0.22).toFixed(3);
const cLead = (arc * 0.10).toFixed(3);
backArchShade.style.background = `linear-gradient(to right, rgba(20,30,44,${cShade}) 0%, rgba(255,253,246,${cLight}) ${Math.round(crestPct * 0.38)}%, rgba(255,255,255,0) ${crestPct}%, rgba(15,23,42,0) 86%, rgba(15,23,42,${cLead}) 100%)`;
spineEdgeLine.style.background = `rgba(180,170,152,${(arc * 0.55).toFixed(3)})`;

const castW = Math.max(16, Math.round(arc * 74));
castReveal.style.width = castW + 'px';
castReveal.style.transform = `translate3d(${Math.max(0, foldX - castW).toFixed(2)}px, 0, 0)`;
castReveal.style.background = `linear-gradient(to left, rgba(15,23,42,${(arc * 0.26).toFixed(3)}) 0%, rgba(15,23,42,${(arc * 0.08).toFixed(3)}) 44%, rgba(15,23,42,0) 100%)`;

const dropW = Math.max(12, Math.round(arc * 48));
flapDropShadow.style.width = dropW + 'px';
flapDropShadow.style.transform = `translate3d(${Math.min(shellW, tipX - 2).toFixed(2)}px, 0, 0)`;
flapDropShadow.style.background = `linear-gradient(to right, rgba(15,23,42,${(arc * 0.18).toFixed(3)}) 0%, rgba(15,23,42,0) 100%)`;
}
},
destroy() {
stage.remove();
shellEl.style.minHeight = prevMinH;
shellEl.style.overflow = prevOverflow;
}
};
} else {
// Single-page / Cover-page mode: smooth unbroken semicircular page fold revealing the incoming page cleanly
const maskBg = opts.isCoverTurn ? '#f6f3eb' : '#fffdf9';
const outMask = document.createElement('div');
outMask.style.cssText = `position:absolute;top:0;height:${shellH}px;${isNext ? 'left:0;' : 'right:0;'}width:${shellW}px;overflow:hidden;background:${maskBg};z-index:3;will-change:width;`;
const outInner = document.createElement('div');
outInner.style.cssText = `position:absolute;top:0;${isNext ? 'left:0;' : 'right:0;'}width:${shellW}px;height:${shellH}px;`;
outInner.innerHTML = opts.outFullHtml || '';
outMask.appendChild(outInner);
stage.appendChild(outMask);

const curlFlap = document.createElement('div');
curlFlap.style.cssText = `position:absolute;top:0;height:${shellH}px;left:0;width:0px;pointer-events:none;z-index:6;will-change:transform,width;`;
stage.appendChild(curlFlap);

const castReveal = document.createElement('div');
castReveal.style.cssText = `position:absolute;top:0;height:${shellH}px;left:0;width:54px;pointer-events:none;z-index:4;will-change:transform,width;`;
stage.appendChild(castReveal);

shellEl.appendChild(stage);

return {
setProgress(p) {
const u = Math.max(0, Math.min(1, p));
const arc = Math.sin(Math.PI * u);
const foldX = isNext ? shellW * (1 - u) : shellW * u;
outMask.style.width = (isNext ? foldX : (shellW - foldX)).toFixed(2) + 'px';

const flapW = Math.round(Math.min(110, shellW * 0.18) * arc);
const flapLeft = isNext ? Math.max(0, foldX - flapW) : foldX;
curlFlap.style.width = flapW + 'px';
curlFlap.style.transform = `translate3d(${flapLeft.toFixed(2)}px, 0, 0)`;
curlFlap.style.borderRadius = isNext ? '16px 4px 4px 16px / 50% 6px 6px 50%' : '4px 16px 16px 4px / 6px 50% 50% 6px';
curlFlap.style.background = isNext
? 'linear-gradient(90deg, #e7dfd0 0%, #fffdf8 44%, #f3ecde 85%, #d6cbb8 100%)'
: 'linear-gradient(270deg, #e7dfd0 0%, #fffdf8 44%, #f3ecde 85%, #d6cbb8 100%)';
curlFlap.style.boxShadow = isNext
? `-10px 0 22px rgba(15,23,42,${(arc * 0.18).toFixed(3)})`
: `10px 0 22px rgba(15,23,42,${(arc * 0.18).toFixed(3)})`;

const castW = Math.max(12, Math.round(arc * 56));
castReveal.style.width = castW + 'px';
castReveal.style.transform = `translate3d(${(isNext ? foldX : Math.max(0, foldX - castW)).toFixed(2)}px, 0, 0)`;
castReveal.style.background = isNext
? `linear-gradient(to right, rgba(15,23,42,${(arc * 0.22).toFixed(3)}), rgba(15,23,42,0))`
: `linear-gradient(to left, rgba(15,23,42,${(arc * 0.22).toFixed(3)}), rgba(15,23,42,0))`;
},
destroy() {
stage.remove();
shellEl.style.minHeight = prevMinH;
shellEl.style.overflow = prevOverflow;
}
};
}
}

function runCurvedPaperTurn(shellEl, opts, startP, onDone) {
// Silky, unhurried 0.96s real semicircular paper-fold turn at locked 60fps
const DURATION = Math.round(960 * (1 - (startP || 0) * 0.58));
const mesh = createCurvedPaperMesh(shellEl, opts);
const fromP = startP || 0;
const startTs = performance.now();
function easeSilkyBook(t) {
return 0.5 - 0.5 * Math.cos(Math.PI * t);
}
function frame(now) {
const raw = Math.min(1, (now - startTs) / Math.max(220, DURATION));
const p = fromP + (1 - fromP) * easeSilkyBook(raw);
mesh.setProgress(p);
if (raw < 1) requestAnimationFrame(frame);
else {
mesh.destroy();
if (onDone) onDone();
}
}
mesh.setProgress(fromP);
requestAnimationFrame(frame);
}

function flipToIndex(nextIdx, dir, axisOverride, startP) {
const list = getActiveEbookList();
if (!list.length || _flipBusy) return;
const supportsCovers = (state.view === 'category' || (state.view === 'finder' && state.finderStep === 2));
const isSpreadActive = state.flipSpread && window.innerWidth > 720 && supportsCovers;
const minIdx = supportsCovers ? -1 : 0;
const maxIdx = supportsCovers ? list.length : list.length - 1;
let clamped = Math.max(minIdx, Math.min(maxIdx, nextIdx));
if (isSpreadActive && state.view === 'category' && clamped >= 0 && clamped < list.length && clamped % 2 === 1 && dir !== 'exact') {
clamped = clamped - 1;
}
if (clamped === state.ebookIndex) return;
stopEbookTts();
const prevIdx = state.ebookIndex;
const isCoverTransition = supportsCovers && (prevIdx === -1 || prevIdx === list.length || clamped === -1 || clamped === list.length);
if (isCoverTransition) {
const curShellEl = document.querySelector('#flipbookSwipeArea .flipbook-book-shell');
const outEl = curShellEl
? (curShellEl.querySelector('.book-hardcover-wrap') || curShellEl.querySelector('.flipbook-spread-grid') || curShellEl.querySelector('.ebook-sheet'))
: null;
const outFullHtml = outEl ? outEl.outerHTML : '';
const coverDir = (dir === 'prev' || dir === 'next') ? dir : (clamped > prevIdx ? 'next' : 'prev');

const keepScrollY = window.scrollY;
state.coverAnim = '';
state.flipDir = '';
state.ebookIndex = clamped;
playPaperFlipSound();
render();
if (Math.abs(window.scrollY - keepScrollY) > 6) {
window.scrollTo({ top: keepScrollY, behavior: 'instant' });
}

const nextShellEl = document.querySelector('#flipbookSwipeArea .flipbook-book-shell');
if (nextShellEl && outFullHtml) {
_flipBusy = true;
runCurvedPaperTurn(nextShellEl, {
axis: 'h',
dir: coverDir,
isSpread: false,
isCoverTurn: true,
outFullHtml
}, startP || 0, () => {
_flipBusy = false;
});
}
return;
}
state.coverAnim = '';
const direction = (dir === 'prev' || dir === 'next') ? dir : (clamped > state.ebookIndex ? 'next' : 'prev');
const axis = axisOverride || 'h';

const curShell = document.querySelector('#flipbookSwipeArea .flipbook-book-shell');
const curSpread = curShell ? curShell.querySelector('.flipbook-spread-grid') : null;
const curLeft = curShell ? curShell.querySelector('.flip-left-page') : null;
const curRight = curShell ? curShell.querySelector('.flip-right-page') : null;
const curSingle = curShell ? curShell.querySelector('.ebook-sheet') : null;

const outLeftHtml = curLeft ? curLeft.outerHTML : '';
const outRightHtml = curRight ? curRight.outerHTML : '';
const outFullHtml = curSpread ? curSpread.outerHTML : (curSingle ? curSingle.outerHTML : '');

const keepScrollY = window.scrollY;
state.flipDir = '';
state.ebookIndex = clamped;
playPaperFlipSound();
render();
if (Math.abs(window.scrollY - keepScrollY) > 2) {
window.scrollTo(0, keepScrollY);
}

const newShell = document.querySelector('#flipbookSwipeArea .flipbook-book-shell');
if (!newShell || !outFullHtml) return;

const newLeft = newShell.querySelector('.flip-left-page');
const newRight = newShell.querySelector('.flip-right-page');

_flipBusy = true;
runCurvedPaperTurn(newShell, {
axis,
dir: direction,
isSpread: isSpreadActive,
outLeftHtml,
outRightHtml,
outFullHtml,
inLeftHtml: newLeft ? newLeft.outerHTML : '',
inRightHtml: newRight ? newRight.outerHTML : ''
}, startP || 0, () => {
_flipBusy = false;
});
}
function inferLegalBasis(item) {
const t = `${item.title || ''} ${item.shortSummary || ''}`;
if (/기초생활|생계급여|주거급여|교육급여/.test(t)) return '국민기초생활 보장법 · 사회보장급여법';
if (/긴급복지/.test(t)) return '긴급복지지원법 제5조·제9조';
if (/재난적 의료비/.test(t)) return '재난적의료비 지원에 관한 법률';
if (/근로장려금|자녀장려금/.test(t)) return '조세특례제한법 제100조의2';
if (/기초연금/.test(t)) return '기초연금법 제3조·제5조';
if (/부모급여|아동수당|첫만남/.test(t)) return '아동수당법 · 저출산·고령사회기본법';
if (/에너지바우처/.test(t)) return '에너지법 제16조의2';
if (/전기요금|도시가스|통신/.test(t)) return '전기사업법 · 도시가스사업법 · 전기통신사업법';
if (/수도|하수도/.test(t)) return '전국 시·군·구 수도급수·하수도 사용 조례';
if (/장기요양|노인맞춤|노인일자리/.test(t)) return '노인장기요양보험법 · 노인복지법';
if (/청년월세|전세보증/.test(t)) return '주거기본법 · 청년기본법';
if (/보훈|국가유공/.test(t)) return '국가유공자 등 예우 및 지원에 관한 법률';
if (/장애인/.test(t)) return '장애인복지법 · 장애인연금법 · 장애인활동 지원법';
if (/한부모/.test(t)) return '한부모가족지원법 제12조';
if (/문화누리/.test(t)) return '문화예술진흥법 제15조의4';
if (/내일배움|취업지원/.test(t)) return '국민 평생 직업능력 개발법 · 구직자 취업촉진법';
return '사회보장급여의 이용·제공 및 수급권자 발굴에 관한 법률';
}
function getReal2026WelfareFacts(s) {
const title = (s.title || '').trim();
const highlight = s.benefitHighlight || s.highlight || '';
const benefit = s.benefitDetail || s.benefit || '';
const target = s.targetSummary || s.target || '';
const criteria = s.criteria || (s.eligibilities ? s.eligibilities.join(' · ') : '소득·재산·가구 유형별 공적자료 심사');
const apply = s.applyChannels || s.howToApply || '거주지 읍·면·동 행정복지센터 방문 또는 복지로(bokjiro.go.kr)·정부24(gov.kr) 온라인 신청';
const agency = s.agency || s.department || '보건복지부 · 전국 읍면동 행정복지센터';
const phone = s.contactInfo || (s.phone ? `${s.department || '담당기관'} · ☎ ${s.phone}` : '보건복지상담센터 ☎ 129');
const legal = (s.sourceMeta && s.sourceMeta.legalBasis) ? s.sourceMeta.legalBasis : (typeof inferLegalBasis === 'function' ? inferLegalBasis({ title, shortSummary: s.shortSummary || s.summary || '' }) : '사회보장급여의 이용·제공 및 수급권자 발굴에 관한 법률');

// Authentic 2026 Republic of Korea statutory figures by benefit type
let payoutMethod = '신청인 본인 명의 계좌 매월 정기 현금 지급 (또는 바우처·요금 자동감면)';
let incomeDetail = '2026년 확정 기준 중위소득(1인 2,564,238원 · 2인 4,199,292원 · 3인 5,359,036원 · 4인 6,494,738원)을 기준으로 가구 소득평가액과 재산의 소득환산액을 합산한 소득인정액을 행복e음 공적자료로 자동 산정합니다.';
let docsList = (s.docs && s.docs.length) ? s.docs : [
'신청인 신분증 (주민등록증·운전면허증·모바일 신분증)',
'사회보장급여 신청서 (행정복지센터 비치 또는 복지로 온라인 작성)',
'소득·재산·금융정보 등 제공 동의서 (가구원 서명)',
'본인 명의 지급 계좌 통장 사본 (압류방지 행복지킴이통장 가능)',
'가족관계증명서·임대차계약서 등 자격 증빙 (행정정보 공동이용 동의 시 생략 가능)'
];
let overlapRule = '타 법령에 따라 동일 목적의 국고보조금을 이미 수령 중인 경우 중복 지급이 제한될 수 있으며, 기초생활보장·지자체 감면 등 상호 보완 급여는 중복 수혜가 가능합니다.';
let scheduleNote = '접수 후 통상 14~30일 이내 심사·결정 통지(긴급복지 등 위기가구는 48시간 이내 선지원 후조사). 결정에 이의가 있을 경우 통지서를 받은 날로부터 90일 이내 처분청에 이의신청 가능.';

if (/수도요금|상·하수도/.test(title)) {
payoutMethod = '관할 수도사업소 전산 등록 후 익월 상·하수도 요금 고지서에서 매월 자동 감면';
incomeDetail = '기초생활수급자(생계·의료급여) 또는 만 18세 미만 다자녀(2자녀 이상) 가구 기준 적용. 수전번호(고객번호)와 세대주 주소 일치 여부를 확인합니다.';
overlapRule = '지자체 상·하수도 요금 감면(수급자·다자녀·장애인·독립유공자) 간 중복 적용은 불가하며 감면 폭이 가장 큰 1개 항목을 선택 적용합니다.';
} else if (/전기요금|도시가스|에너지바우처|통신/.test(title)) {
payoutMethod = /바우처/.test(title)
? '하절기(7~9월) 전기요금 고지서 자동 차감 · 동절기(10~익년 5월) 국민행복카드 결제 또는 요금 차감'
: '한국전력(☎123)·도시가스사·통신사 전산 연동 후 매월 청구 요금에서 자동 할인';
incomeDetail = '기초생활수급자(생계·의료·주거·교육), 차상위계층, 등록장애인, 다자녀·대가족, 기초연금 수급자 등 자격별 월 정액 또는 정률 감면 한도를 적용합니다.';
overlapRule = '전기·가스·통신 복지할인은 각각 별도 항목으로 모두 동시 중복 수혜가 가능합니다(단, 에너지바우처와 등유바우처·연탄쿠폰은 동절기 중복 제한).';
} else if (/기초생활보장/.test(title)) {
payoutMethod = '생계급여 매월 20일 본인(또는 행복지킴이) 계좌 입금 · 의료급여 병원 진료 시 본인부담 경감 · 주거급여 매월 20일 임차료 지급 · 교육급여 연 1회 바우처 지급';
incomeDetail = '2026년 기준 중위소득 대비 생계급여 32%(1인 820,556원·4인 2,078,316원), 의료급여 40%(1인 1,025,695원), 주거급여 48%(1인 1,230,834원), 교육급여 50%(1인 1,282,119원) 이하 가구 지원.';
overlapRule = '생계·의료·주거·교육 4대 급여는 가구 소득인정액 구간에 따라 통합 맞춤형으로 동시 수급하며, 전기·가스·수도·통신 6대 공공요금 감면까지 일괄 연계됩니다.';
} else if (/긴급복지/.test(title)) {
payoutMethod = '위기 상황 확인 즉시 48시간~72시간 이내 생계지원금 계좌 선지급 · 의료비 병원 직접 지급 후 사후 적정성 조사';
incomeDetail = '2026년 기준 중위소득 75% 이하(1인 1,923,178원·4인 4,871,053원) + 일반재산 대도시 2.41억·중소도시 1.52억·농어촌 1.30억 이하 + 금융재산 600만 원 이하(주거지원은 800만 원 이하).';
overlapRule = '국민기초생활보장 생계급여 등 타 법률에 따라 동일한 내용의 구호를 받고 있는 경우 중복 지원이 제한됩니다.';
} else if (/기초연금/.test(title)) {
payoutMethod = '매월 25일(주말·공휴일 시 직전 영업일) 어르신 본인 명의 계좌로 현금 정기 입금';
incomeDetail = '만 65세 이상 대한민국 국적·국내 거주 어르신 중 소득인정액이 보건복지부 고시 선정기준액 이하인 가구(소득하위 70%). 국민연금 수령액·부부감액(20%)에 따라 최종 지급액 산정.';
overlapRule = '공무원·사학·군인·별정우체국 직역연금 수급권자 및 그 배우자는 원칙적으로 제외되며, 노인일자리·장기요양·통신비 감면과는 중복 수혜 가능합니다.';
} else if (/부모급여|첫만남|아동수당|아이돌봄|임신|신생아/.test(title)) {
payoutMethod = '매월 25일(아동수당·부모급여) 본인 계좌 현금 입금 · 첫만남이용권 국민행복카드 포인트 바우처 지급 · 아이돌봄 정부지원금 자동 차감';
incomeDetail = '부모급여(만 0세 월 100만 원·만 1세 월 50만 원)·첫만남이용권(첫째 200만·둘째 이상 300만 원)·아동수당(월 10만 원)은 소득·재산 무관 보편 지급. 아이돌봄서비스는 기준 중위소득 250% 이하 차등 지원.';
overlapRule = '부모급여와 어린이집 보육료는 차액만 현금 지급되며, 첫만남이용권·아동수당·지자체 출산축하금은 모두 중복 수혜 가능합니다.';
} else if (/청년월세|청년내일저축|국민취업/.test(title)) {
payoutMethod = '매월 25일 청년 본인 계좌로 월세 현금 지급(최대 24개월·480만 원) 또는 저축계좌 정부 근로소득장려금 매칭 적립 / 구직촉진수당 월 50만 원 지급';
incomeDetail = '청년 본인 가구 소득·재산 및 원가구 소득 기준을 복지로·고용24에서 자동 검증합니다. 청년월세는 만 19~34세 무주택 청년(임차보증금 5천만 원·월세 70만 원 이하) 대상.';
overlapRule = '주거급여 수급자는 주거급여액을 차감한 금액만 지원되며, 지자체 자체 청년월세와 국토부 청년월세는 동일 기간 중복 수급 불가.';
} else if (/근로장려금|자녀장려금/.test(title)) {
payoutMethod = '국세청 홈택스·손택스 심사 완료 후 정기신청분 8~9월, 반기신청분 12월·6월 본인 계좌 현금 일괄 환급';
incomeDetail = '부부합산 연간 총소득 기준 단독 2,200만 원(최대 165만 원)·홑벌이 3,200만 원(최대 285만 원)·맞벌이 4,400만 원(최대 330만 원) 미만 + 가구원 재산 합계 2억 4,000만 원 미만(1.7억 이상 시 50% 감액). 자녀장려금은 부부합산 7,000만 원 미만 자녀 1인당 최대 100만 원.';
overlapRule = '기초생활 생계급여 수급자도 근로소득이 있으면 근로장려금 신청 가능하며, 자녀장려금은 생계급여 수급 여부와 별도로 자녀세액공제와 중복 공제 불가.';
} else if (/장애인연금|노인장기요양|노인맞춤돌봄|치매|재난적 의료비|마음투자/.test(title)) {
payoutMethod = /장기요양/.test(title)
? '국민건강보험공단 등급 판정(1~5등급·인지지원등급) 후 방문요양·주야간보호·복지용구(연 160만 원 한도) 이용 시 국비 85~100% 자동 지원'
: /맞춤돌봄/.test(title)
? '거주지 수행기관 생활지원사가 정기 방문·안부전화·가사지원·안전확인을 전액 무료로 직접 제공'
: '매월 20일 장애인연금 계좌 지급 / 마투자·재난적 의료비는 지정 기관 이용 시 본인부담금 경감 또는 사후 계좌 환급';
incomeDetail = /장기요양/.test(title)
? '소득·재산과 무관하게 만 65세 이상 또는 65세 미만 노인성 질병(치매·뇌혈관질환·파킨슨병 등)으로 6개월 이상 혼자 일상이 어려운 분 신청 가능(기초수급자 본인부담 0%, 차상위·저소득 40~60% 추가 경감).'
: /맞춤돌봄/.test(title)
? '만 65세 이상 국민기초생활수급자·차상위계층·기초연금 수급자 중 독거·조손·고령부부 가구 등 돌봄이 필요한 어르신 대상.'
: '장애인연금(만 18세 이상 중증장애인 소득하위 70%), 재난적 의료비(기준 중위소득 100% 이하 의료비 본인부담 10% 초과 시 최대 80%·연 5,000만 원 한도) 등 공적자료 기반 심사.';
overlapRule = '건강보험 본인부담상한제 환급금 및 민간 실손보험 수령액은 재난적 의료비 산정 시 차감되며, 노인맞춤돌봄과 노인장기요양등급자는 중복 이용이 제한됩니다(기초연금·통신감면과는 중복 가능).';
} else if (/전세보증금|안심전세|보증료/.test(title)) {
payoutMethod = '지자체 심사 완료 후 신청인 본인 계좌로 실제 납부한 전세보증금 반환보증 보증료 전액(최대 30만~40만 원 한도) 현금 환급';
incomeDetail = '전국 무주택 임차인 중 임차보증금 3억 원 이하, 연소득 청년(만 19~39세) 5,000만 원·일반 6,000만 원·신혼부부 합산 7,500만 원 이하(HUG·HF·SGI 보증 가입자).';
overlapRule = '타 지자체 전세보증료 지원과 중복 수혜 불가(생애 1회 또는 보증 갱신 시 기준 확인). 청년월세·버팀목 전세대출과는 중복 가능합니다.';
} else if (/일상돌봄|병원 안심동행|병원동행/.test(title)) {
payoutMethod = '국민행복카드 바우처 포인트 매월 자동 충전(재가돌봄·가사 월 12~72시간) 또는 병원 안심동행 매니저 배정 후 이용 요금 차감';
incomeDetail = '질병·부상·고립 등으로 혼자 일상생활이 어려운 청·중장년(19~64세), 가족돌봄청년(9~39세), 거동 불편 어르신·1인가구. 소득 제한 없이 누구나 신청 가능(기초·차상위 본인부담 무료~면제, 중위소득별 차등 부담).';
overlapRule = '노인장기요양·장애인활동지원 등 유사 국가 돌봄서비스 수급자는 기본 돌봄 중복이 제한되나, 병원 동행·식사영양 등 특화서비스는 지자체 기준에 따라 이용 가능합니다.';
} else if (/본인부담상한|환급금/.test(title)) {
payoutMethod = '국민건강보험공단(☎1577-1000)에서 매년 8월경 대상자 안내문 발송 후 정부24·The건강보험 앱·전화 신청 시 본인 계좌로 초과금 전액 현금 환급';
incomeDetail = '건강보험 가입자 누구나 연간 건강보험 급여 본인부담 총액이 소득분위별 상한액(1분위 약 89만 원 ~ 10분위 약 826만 원)을 초과하면 자동 대상자 선정(비급여·선별급여·임플란트·상급병실료 제외).';
overlapRule = '지급 안내일로부터 3년 이내 미청구 시 소멸되므로 반드시 신청해야 하며, 실손보험 가입자는 약관에 따라 환급분 정산 여부를 확인하세요.';
} else if (/문화누리/.test(title)) {
payoutMethod = '문화누리카드(농협카드)에 연간 지원금 자동 충전(전년도 3만 원 이상 이용·자격 유지 시 별도 신청 없이 자동 재충전)';
incomeDetail = '만 6세 이상 기초생활수급자 및 차상위계층 전원(소득 추가 심사 없이 자격 확인만으로 1인당 연간 지원금 지급, 세대 내 카드 합산 사용 가능).';
overlapRule = '기초생활급여·기초연금·에너지바우처 등 모든 복지급여와 100% 중복 수혜 가능하며, 전국 3만여 문화·여행·체육·기차(KTX·SRT)·시외버스 가맹점에서 사용 가능합니다.';
} else if (/정부양곡|나라미/.test(title)) {
payoutMethod = '매월 거주지 읍·면·동 행정복지센터 또는 복지로 신청 후 익월 초 가정 문 앞까지 무료 택배 배송(본인부담금은 계좌 자동이체 또는 생계급여 공제)';
incomeDetail = '기초생활수급자(생계·의료급여는 10kg당 약 90% 할인, 주거·교육급여 및 차상위계층은 약 60% 할인) 대상, 가구원 1인당 월 10kg 한도 신청 가능.';
overlapRule = '기초생활보장 급여 및 에너지바우처·각종 요금 감면과 모두 중복 수혜 가능하며, 매월 1~10일경(지자체별 마감일 상이) 신청 시 다음 달 초 배송됩니다.';
} else if (/K-패스|대중교통|기후동행/.test(title)) {
payoutMethod = '전국 시내버스·마을버스·지하철·신분당선·GTX 월 15회 이상(최대 60회) 이용 시 익월 결제 계좌 환급 또는 카드 대금 자동 차감';
incomeDetail = '만 19세 이상 전국 시민 누구나 소득 무관 가입 가능 — 일반 20% · 청년(만 19~34세) 30% · 저소득층(기초·차상위) 53% · 다자녀(2자녀 30%, 3자녀 이상 50%) 환급.';
overlapRule = '지자체별 추가 환급(경기 The경기패스·인천 I-패스·부산 동백패스 등)은 K-패스 카드 등록 시 주소지 기준으로 자동 연계 적용됩니다.';
} else if (/내일배움/.test(title)) {
payoutMethod = '고용24(work24.go.kr)에서 카드 발급 후 국비 훈련과정 수강 시 5년간 300만~500만 원 훈련비 자동 차감 + 140시간 이상 과정 출석률 80% 이상 시 월 최대 11.6만 원 훈련장려금 계좌 지급';
incomeDetail = '대한민국 국민 누구나 신청 가능(제외: 현직 공무원·사립학교 교직원·만 75세 이상·연매출 4억 이상 자영업자·월임금 300만 원 이상 대기업 근로자 등 일부). 기초수급자·차상위·국민취업지원제도 참여자는 자부담 0% 전액 국비.';
overlapRule = '국민취업지원제도·청년내일저축계좌·K-패스 등 타 복지·고용 지원과 중복 수혜 가능하며, 온라인·오프라인 IT·요양보호사·간호조무사·조리 등 전국 훈련기관에서 바로 사용할 수 있습니다.';
} else if (/임플란트|틀니/.test(title)) {
payoutMethod = '전국 모든 치과 병·의원 방문 시 별도 서류 없이 병원에서 건강보험 자격 확인 후 진료비의 70%를 건강보험에서 즉시 지원(본인부담 30%만 결제)';
incomeDetail = '만 65세 이상 건강보험 가입자(치아가 일부 남은 경우 임플란트 평생 2개, 완전·부분 틀니 7년마다 1회). 차상위 본인부담경감·의료급여 1종은 본인부담 10%, 2종은 20%로 추가 경감.';
overlapRule = '기초연금·노인일자리·노인맞춤돌봄과 모두 중복 가능하며, 지자체별 저소득 어르신 틀니·임플란트 본인부담금 추가 지원사업도 보건소에서 함께 문의해 보세요.';
} else if (/노인일자리/.test(title)) {
payoutMethod = '거주지 읍·면·동·시니어클럽·노인복지관 선발 후 매월 활동 실적에 따라 익월 어르신 본인 계좌로 활동비·급여 정기 입금';
incomeDetail = '공익활동형(만 65세 이상 기초연금·직역연금 수급자 등, 월 30시간·월 29만 원), 노인역량활용형(만 65세 이상, 일부 60세 이상, 월 60시간·월 63.4만~76.1만 원), 공동체사업단·취업알선형(만 60세 이상).';
overlapRule = '기초연금 수급과 100% 중복 가능(단, 국민기초생활보장 생계급여 수급자는 공익활동형 참여 시 소득 산정 여부를 동 주민센터와 사전 확인하세요).';
}

return {
title, highlight, benefit, target, criteria, apply, agency, phone, legal,
payoutMethod, incomeDetail, docsList, overlapRule, scheduleNote
};
}
function buildGmIcons() {
return {
target: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="7" r="3"/><path d="M7.5 18.5v-1.2A3.8 3.8 0 0 1 11.3 13.5h1.4a3.8 3.8 0 0 1 3.8 3.8v1.2"/><circle cx="5.5" cy="9.5" r="2.2"/><path d="M2.5 18.5v-1a2.8 2.8 0 0 1 2.5-2.8"/><circle cx="18.5" cy="9.5" r="2.2"/><path d="M21.5 18.5v-1a2.8 2.8 0 0 0-2.5-2.8"/></svg>',
benefit: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 9.5 12 13l7.5-3.5M4.5 9.5v8L12 21l7.5-3.5v-8M12 13v8"/><path d="M4.5 9.5 2.5 7 10 3.5l2 2.5-7.5 3.5Z"/><path d="M19.5 9.5 21.5 7 14 3.5l-2 2.5 7.5 3.5Z"/></svg>',
apply: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3.5" width="13" height="17" rx="1.8"/><path d="M7.5 8h6M7.5 12h6M7.5 16h3.5"/><path d="M18.5 8.5v9l1.2 2 1.2-2v-9a1.2 1.2 0 0 0-2.4 0Z"/></svg>',
contact: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16.5v2.8a1.9 1.9 0 0 1-2.1 1.9 18.8 18.8 0 0 1-8.2-2.9 18.4 18.4 0 0 1-5.7-5.7A18.8 18.8 0 0 1 2.1 4.3 1.9 1.9 0 0 1 4 2.2h2.8a1.9 1.9 0 0 1 1.9 1.6c.12.92.34 1.82.66 2.68a1.9 1.9 0 0 1-.43 2L7.7 9.7a15.2 15.2 0 0 0 5.7 5.7l1.2-1.2a1.9 1.9 0 0 1 2-.43c.86.32 1.76.54 2.68.66A1.9 1.9 0 0 1 21 16.5Z"/></svg>'
};
}

function buildGmCleanBlocks(d) {
const ic = buildGmIcons();
// 펼침 상태는 사업별로 분리하고 보기 방식이 바뀌어도 유지한다.
function row(key, label, color, summary, details) {
  const id = 'detail-' + d.id + '-' + key;
  const open = expanded.has(id);
  return `
  <section class="gm-sec-row ${key === 'contact' ? 'is-last-row' : ''}">
    <button type="button" class="gm-sec-label ${color}" data-action="toggle-detail"
            aria-controls="${id}" aria-expanded="${open}" title="${label} 상세 설명 펼치기/접기">
      ${ic[key]}<span>${label}</span>
    </button>
    <div class="gm-sec-body">
      <div class="gm-summary">${summary}</div>
      <ul class="gm-dl gm-detail" id="${id}" ${open ? '' : 'hidden'}>
        ${details.filter(Boolean).map(text => `<li><span class="gm-dl-dot">•</span><span>${text}</span></li>`).join('')}
      </ul>
    </div>
  </section>`;
}
const rawDocs = Array.isArray(d.docsList) ? d.docsList : [];
const docPills = rawDocs.map(doc => {
const plain = String(doc || '').replace(/<[^>]+>/g, '');
const isOmit = /등본|수급자|차상위|가족관계|생략|자동|공동이용/.test(plain);
const isCond = /해당 시|임대차|계약서|위임장|진단서|소견서/.test(plain);
const tag = isOmit ? '생략' : (isCond ? '해당시' : '필수');
const tagCls = isOmit
? 'bg-emerald-100 text-emerald-800 border-emerald-200'
: isCond
? 'bg-amber-100 text-amber-800 border-amber-200'
: 'bg-teal-100 text-teal-900 border-teal-200';
return `<span class="gm-doc-pill inline-flex items-center gap-1"><span class="px-1 rounded text-[9.5px] font-black border ${tagCls}">${tag}</span><span>${escFinderHtml(plain)}</span></span>`;
}).join('');


const targetRowHtml = row('target', '지원대상', 'teal', escFinderHtml(d.target),
  [d.criteria, d.incomeDetail].map(escFinderHtml));
const benefitRowHtml = row('benefit', '지원내용', 'navy',
  `<strong class="text-slate-900">${escFinderHtml(d.highlight)}</strong>`,
  [d.benefit, d.payoutMethod].map(escFinderHtml));
const applyRowHtml = row('apply', '신청방법', 'indigo', d.applyFull,
  [docPills && `구비서류: <span class="gm-doc-pills mt-1">${docPills}</span>`]);
const contactRowHtml = row('contact', '문 의', 'soft',
  `${d.agency} (<button type="button" data-action="copy-phone" data-phone="${d.phoneCopy}" class="gm-inline-phone-btn">☎ ${d.phoneShort}</button>)`,
  ['주소지 읍·면·동 행정복지센터 · 보건복지상담센터(☎ 129)']);

return { targetRowHtml, benefitRowHtml, applyRowHtml, contactRowHtml };
}
function buildBookFrontCoverHtml(opts) {
const animCls = '';
return `
<div class="book-hardcover-wrap">
<article class="book-hardcover is-front ${animCls}" data-action="ebook-next" role="button" tabindex="0" aria-label="책 표지 첫장 펼치기">
<div class="book-cover-accent-bar" aria-hidden="true"></div>
<div class="book-hardcover-frame">
<div>
<div class="flex items-center justify-between gap-2 pb-3 border-b border-slate-200/80">
<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-extrabold tracking-tight bg-teal-50 text-teal-800 border border-teal-200">
📘 2026 대한민국 전국 복지혜택 안내서
</span>
<span class="text-[11px] font-bold text-slate-400">표지 · 첫장</span>
</div>

<div class="mt-7 text-xs font-extrabold tracking-wide text-teal-700">${opts.eyebrow || '생애주기별 맞춤형 복지 안내서'}</div>
<h1 class="mt-2.5 text-2xl sm:text-[30px] font-black leading-snug tracking-tight text-slate-900">${opts.title}</h1>
<p class="mt-3 text-[13.5px] leading-relaxed text-slate-600">${opts.subtitle || '지원대상 · 지원내용 · 신청방법 · 문의처를 한눈에 보기 쉽게 정리했습니다.'}</p>

<div class="book-cover-meta-grid">
<div class="book-cover-meta-item">
<span class="book-cover-meta-label">수록 안내</span>
<span class="book-cover-meta-val">총 ${opts.total}쪽</span>
</div>
<div class="book-cover-meta-item">
<span class="book-cover-meta-label">적용 범위</span>
<span class="book-cover-meta-val">전국 17개 시·도 공통</span>
</div>
<div class="book-cover-meta-item col-span-2 pt-2 border-t border-teal-100/80">
<span class="book-cover-meta-label">핵심 수록 항목</span>
<span class="text-[12px] font-bold text-slate-700">지원대상 · 지원내용 · 신청방법 · 공식 문의처</span>
</div>
</div>
</div>

<div class="pt-5">
<button type="button" data-action="ebook-next" class="w-full py-3 rounded-xl font-black text-sm shadow-sm transition flex items-center justify-center gap-2 bg-teal-700 hover:bg-teal-800 text-white">
<span>📖 첫 페이지 펼치기 (1쪽부터 보기)</span>
<span>→</span>
</button>
<div class="mt-3.5 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
<span>2026 대한민국 전국 복지혜택 서비스</span>
<span class="font-bold text-slate-500">- 표지 -</span>
</div>
</div>
</div>
</article>
</div>`;
}

function buildBookBackCoverHtml(opts) {
const animCls = '';
return `
<div class="book-hardcover-wrap">
<article class="book-hardcover is-back ${animCls}" aria-label="책 맨 뒷장 표지">
<div class="book-cover-accent-bar" aria-hidden="true"></div>
<div class="book-hardcover-frame">
<div>
<div class="flex items-center justify-between gap-2 pb-3 border-b border-slate-200/80">
<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-slate-100 text-slate-700 border border-slate-200">
📘 안내서 맨 뒷장
</span>
<span class="text-[11px] font-extrabold text-teal-700">총 ${opts.total}쪽 열람 완료</span>
</div>

<h2 class="mt-7 text-2xl sm:text-[26px] font-black leading-snug text-slate-900">안내서를 모두 확인하셨습니다</h2>
<p class="mt-1.5 text-sm font-extrabold text-teal-700">${opts.title}</p>
<p class="mt-3 text-[13.5px] leading-relaxed text-slate-600">
꼭 필요한 복지혜택은 놓치지 말고 바로 신청해 보세요. 서류 준비부터 공식 신청까지 언제든 다시 펼쳐 확인하실 수 있습니다.
</p>

<div class="book-cover-meta-grid">
<div class="book-cover-meta-item col-span-2">
<span class="book-cover-meta-label">발행 안내</span>
<span class="text-[12.5px] font-extrabold text-slate-800">2026 대한민국 전국 복지혜택 서비스</span>
</div>
<div class="book-cover-meta-item">
<span class="book-cover-meta-label">보건복지상담센터</span>
<span class="book-cover-meta-val">☎ 129</span>
</div>
<div class="book-cover-meta-item">
<span class="book-cover-meta-label">정부민원안내</span>
<span class="book-cover-meta-val">☎ 110</span>
</div>
</div>
</div>

<div class="pt-5 space-y-2.5">
<button type="button" data-action="ebook-prev" class="w-full py-2.5 rounded-xl font-black text-xs shadow-sm transition bg-teal-700 hover:bg-teal-800 text-white">
◀ 마지막 쪽 다시 펼치기
</button>
<div class="grid grid-cols-2 gap-2">
<button type="button" data-action="ebook-first" class="py-2.5 rounded-xl font-extrabold text-xs transition bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200">
📖 표지 첫장으로
</button>
<button type="button" data-action="go-home" class="py-2.5 rounded-xl font-extrabold text-xs transition bg-white hover:bg-slate-50 text-slate-700 border border-slate-200">
🏠 메인으로
</button>
</div>
<div class="pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
<span>2026 대한민국 전국 복지혜택 서비스</span>
<span class="font-bold text-slate-500">- 맨 뒷장 -</span>
</div>
</div>
</div>
</article>
</div>`;
}

function buildCategoryPaperArticle(s, idx, total, sub, extraCls) {
if (!s) {
return `<article class="ebook-sheet ${extraCls || ''}" style="align-items:center;justify-content:center;text-align:center;">
<div class="text-4xl mb-3">📘</div>
<div class="text-sm font-black text-slate-700">안내서의 마지막 페이지입니다</div>
</article>`;
}
const pageNoStr = String(idx + 1).padStart(2, '0');
const f = getReal2026WelfareFacts(s);
const phoneLabel = s.contactInfo || `${s.department || '담당기관'} ${s.phone || '129'}`;
const deptLabel = s.agency || s.department || '담당기관';
const blocks = buildGmCleanBlocks({
id: s.id,
highlight: s.highlight,
agency: escFinderHtml(deptLabel),
agencyEsc: escFinderHtml(deptLabel),
applyShort: escFinderHtml(s.apply || f.apply),
applyFull: escFinderHtml(s.apply || f.apply),
phoneShort: escFinderHtml(s.phone || f.phone || '129'),
phoneCopy: escFinderHtml(phoneLabel),
overlapBadgeHtml: `<span class="inline-block px-2 py-0.5 rounded-full border border-teal-200 bg-teal-50 text-teal-800 text-[11px] font-extrabold">중복 기준 확인</span>`,
target: s.target,
criteria: s.criteria,
incomeDetail: f.incomeDetail,
overlapRule: f.overlapRule,
benefit: s.benefit,
payoutMethod: f.payoutMethod,
legal: f.legal,
docsList: f.docsList,
});

return `
<article class="ebook-sheet fixed-book-sheet ${extraCls || ''}">
<header class="gm-page-hdr">
<div class="flex items-start gap-3 min-w-0">
<div class="gm-page-num">${pageNoStr}</div>
<div class="min-w-0">
<div class="gm-page-eyebrow">${s.situation || sub.name}${s.scope === '숨은혜택' ? ' · ★ 숨은혜택' : ''}</div>
<h1 class="gm-page-title">${s.title}</h1>
<div class="gm-page-lead">${s.summary}</div>
</div>
</div>
</header>


<div class="text-xs font-bold text-teal-800" role="note">${escFinderHtml(root.dataset.notice)}</div>
<div class="gm-sections-stack">
${blocks.targetRowHtml}
${blocks.benefitRowHtml}
${blocks.applyRowHtml}
${blocks.contactRowHtml}
</div>

<footer class="gm-legal-foot">
<span>2026 대한민국 전국 복지혜택 안내서</span>
<span class="font-extrabold text-slate-700">- ${idx + 1} / ${total} -</span>
</footer>
</article>`;
}

function renderCategoryView() {
const list = getEbookList();
if (state.ebookIndex < -1) state.ebookIndex = -1;
if (state.ebookIndex > list.length) state.ebookIndex = list.length;
const isFrontCover = state.ebookIndex === -1;
const isBackCover = state.ebookIndex >= list.length && list.length > 0;
const isClosedCover = isFrontCover || isBackCover;
const s = (!isClosedCover && list[state.ebookIndex]) ? list[state.ebookIndex] : null;
const catBgUri = root.dataset.background;
const bgStyle = `background-image:url('${catBgUri}')`;
const animCls = state.coverAnim === 'open' ? 'book-anim-open' : (state.flipDir === 'next' ? 'flip-anim-next' : state.flipDir === 'prev' ? 'flip-anim-prev' : '');
const pct = isFrontCover ? 0 : isBackCover ? 100 : (list.length > 1 ? Math.round(((state.ebookIndex + 1) / list.length) * 100) : 100);

const tocItemsHtml = list.map((item, idx) => `
<button type="button" data-action="ebook-jump" data-idx="${idx}"
class="ebook-toc-item ${!isClosedCover && (idx === state.ebookIndex || (state.flipSpread && window.innerWidth > 720 && idx === state.ebookIndex + 1)) ? 'active' : ''}">
<span class="ebook-toc-no">${String(idx + 1).padStart(2, '0')}</span>
<span class="ebook-toc-title">${item.scope === '숨은혜택' ? '★ ' : ''}${item.title}</span>
</button>
`).join('');

const thumbsHtml = state.ebookShowThumbs ? `
<div class="ebook-thumbs-overlay" data-action="ebook-close-thumbs">
<div class="ebook-thumbs-box" onclick="event.stopPropagation()">
<div class="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
<strong class="text-sm font-black text-slate-800">📑 전체 페이지 한눈에 보기 (${list.length}쪽)</strong>
<button type="button" data-action="ebook-close-thumbs" class="px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700">✕ 닫기</button>
</div>
<div class="p-4 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
${list.map((item, idx) => `
<button type="button" data-action="ebook-jump" data-idx="${idx}"
class="text-left p-3 rounded-xl border-2 transition bg-white hover:border-teal-500 ${idx === state.ebookIndex ? 'border-teal-600 ring-2 ring-teal-100' : 'border-slate-200'}">
<div class="text-xs font-black text-teal-600">${String(idx + 1).padStart(2, '0')} ${item.scope === '숨은혜택' ? '· ★숨은혜택' : ''}</div>
<div class="text-xs font-bold text-slate-900 mt-1 line-clamp-2">${item.title}</div>
<div class="text-[11px] text-slate-500 mt-1 line-clamp-1">${item.highlight}</div>
</button>
`).join('')}
</div>
</div>
</div>
` : '';

const bookInnerHtml = isFrontCover
? buildBookFrontCoverHtml({
eyebrow: escFinderHtml(root.dataset.section),
title: sub.name,
subtitle: escFinderHtml(root.dataset.notice),
total: list.length
})
: isBackCover
? buildBookBackCoverHtml({
title: sub.name,
total: list.length,
isFinder: false
})
: (state.flipSpread && !narrowPage.matches
? `<div class="flipbook-spread-grid">
${buildCategoryPaperArticle(list[state.ebookIndex], state.ebookIndex, list.length, sub, 'flip-left-page')}
${buildCategoryPaperArticle(list[state.ebookIndex + 1] || null, state.ebookIndex + 1, list.length, sub, 'flip-right-page')}
<div class="open-book-spine" aria-hidden="true"></div>
</div>`
: buildCategoryPaperArticle(s, state.ebookIndex, list.length, sub, ''));

const hasPrev = state.ebookIndex > -1;
const hasNext = state.ebookIndex < list.length;

return `
<div class="ebook-stage">
<div class="ebook-bg-art ebook-bg-themed" style="${bgStyle}"></div>
<div class="ebook-layout">
<aside class="ebook-toc ${state.ebookTocOpen ? '' : 'closed'}" aria-label="복지 안내서 목차">
<div class="ebook-toc-head">
<div class="ebook-toc-head-top">
<span class="inline-flex items-center gap-2">☰ 목차 안내</span>
<button type="button" data-action="ebook-toggle-toc" class="text-slate-500 hover:text-slate-900 text-lg leading-none px-1.5" title="목차 닫기">✕</button>
</div>
</div>
<div class="ebook-toc-mode">
<button class="active" type="button" disabled>${sub.name} (${list.length})</button>
</div>
<div class="ebook-toc-list">${tocItemsHtml}</div>
</aside>

<div class="ebook-main">
<div class="ebook-topbar-pill">
<div class="flex items-center gap-2">
${!state.ebookTocOpen ? `<button type="button" data-action="ebook-toggle-toc" class="px-3 py-1.5 rounded-full bg-white/95 border border-teal-200 text-teal-800 text-xs font-extrabold shadow-sm hover:bg-teal-50">☰ 목차 열기</button>` : ''}
<button type="button" data-action="go-home" class="px-3.5 py-1.5 rounded-full bg-white/95 border border-slate-200 text-slate-700 text-xs font-extrabold shadow-sm hover:border-teal-400 hover:text-teal-800 inline-flex items-center gap-1.5">
← 25개 카테고리 메인
</button>
</div>
</div>

<div class="ebook-nav-btn left">
<button type="button" data-action="ebook-prev" class="ebook-arrow" title="이전 페이지 (←)" ${!hasPrev ? 'disabled' : ''}><span class="nav-sym">‹</span><span class="nav-lbl">이전</span></button>
<button type="button" data-action="ebook-first" class="ebook-arrow" title="맨 처음 페이지" ${!hasPrev ? 'disabled' : ''}><span class="nav-sym" style="font-size:14px;">|‹</span><span class="nav-lbl">처음</span></button>
</div>

<div class="ebook-sheet-wrap flipbook-stage-3d ${!isClosedCover && state.flipSpread && !narrowPage.matches ? 'flip-spread-active' : ''}" id="flipbookSwipeArea" style="--reading-zoom:${state.ebookZoom / 100}">
<div class="flipbook-book-shell ${!isClosedCover && state.flipSpread && !narrowPage.matches ? 'open-book-shell' : ''} ${animCls}">
${bookInnerHtml}
${state.flipDir ? `<div class="flip-leaf-overlay ${state.flipDir}"></div>` : ''}


</div>
</div>



<div class="ebook-nav-btn right">
<button type="button" data-action="ebook-next" class="ebook-arrow" title="다음 페이지 (→)" ${!hasNext ? 'disabled' : ''}><span class="nav-sym">›</span><span class="nav-lbl">다음</span></button>
<button type="button" data-action="ebook-last" class="ebook-arrow" title="맨 마지막 페이지" ${!hasNext ? 'disabled' : ''}><span class="nav-sym" style="font-size:14px;">›|</span><span class="nav-lbl">마지막</span></button>
</div>

<div class="ebook-bottom-bar">

<button type="button" data-action="ebook-toggle-toc" class="ebook-ico-btn ${state.ebookTocOpen ? 'active' : ''}" title="목차 열기/닫기">☰ 목차</button>
<button type="button" data-action="flip-toggle-spread" class="ebook-ico-btn ${state.flipSpread ? 'active' : ''}" title="1쪽 보기 / 양면 펼침 보기">${state.flipSpread ? '📄 1쪽' : '📖 양면'}</button>
<button type="button" data-action="flip-toggle-auto" class="ebook-ico-btn ${state.flipAuto ? 'active' : ''}" title="자동 페이지 넘김">${state.flipAuto ? '⏸ 정지' : '▶ 자동'}</button>
<button type="button" data-action="flip-toggle-sound" class="ebook-ico-btn ${state.flipSound ? 'active' : ''}" title="책 넘김 효과음">${state.flipSound ? '🔈 넘김음' : '🔇 음소거'}</button>
<button type="button" data-action="ebook-zoom" data-delta="-10" class="ebook-ico-btn" title="축소">－</button>
<span class="text-[11.5px] font-extrabold text-slate-600 min-w-[36px] text-center">${state.ebookZoom}%</span>
<button type="button" data-action="ebook-zoom" data-delta="10" class="ebook-ico-btn" title="확대">＋</button>
<button type="button" data-action="ebook-tts" class="ebook-ico-btn ${state.ebookSpeaking ? 'active' : ''}" title="음성 읽어주기">${state.ebookSpeaking ? '⏹ 중지' : '🔊 읽기'}</button>
<button type="button" data-action="print-page" class="ebook-ico-btn" title="인쇄">🖨</button>
</div>
</div>
</div>
${thumbsHtml}
</div>
`;
}

// 메뉴 높이(줄바꿈 포함)를 제외하고 원본의 최대 폭과 목차가 열린 실측 비율 사이에서 맞춘다.
function fitBook(main) {
  const style = getComputedStyle(main);
  const px = value => parseFloat(value) || 0;
  const availableWidth = main.clientWidth - px(style.paddingLeft) - px(style.paddingRight);
  let space = document.documentElement.clientHeight - px(style.paddingTop) - px(style.paddingBottom);
  for (const bar of main.querySelectorAll('.ebook-topbar-pill, .ebook-bottom-bar')) {
    const css = getComputedStyle(bar);
    space -= bar.offsetHeight + px(css.marginTop) + px(css.marginBottom);
  }
  const ratio = 1120 / 740;
  const openTocRatio = 1012 / 740;
  // 화면이 세로로 길거나 좁으면 글자를 줄이지 않고 세로 읽기 영역을 확보한다.
  const portrait = narrowPage.matches || availableWidth < 740 || matchMedia('(orientation: portrait)').matches;
  const height = Math.max(360, portrait ? space : Math.min(space, availableWidth / openTocRatio));
  main.style.setProperty('--book-height', Math.floor(height) + 'px');
  main.style.setProperty('--book-width', Math.floor(Math.min(availableWidth, height * ratio)) + 'px');
  main.style.setProperty('--book-top', main.querySelector('#flipbookSwipeArea').offsetTop + 'px');
}
const bookResize = new ResizeObserver(() => fitBook(root.querySelector('.ebook-main')));
window.addEventListener('resize', () => fitBook(root.querySelector('.ebook-main')));
narrowPage.addEventListener('change', render);
// 목차가 옆 칸에서 겹침 방식으로 바뀔 때 본문 버튼을 가리지 않도록 한다.
matchMedia('(min-width: 860px)').addEventListener('change', event => {
  state.ebookTocOpen = event.matches;
  render();
});

function render() {
 bookResize.disconnect();
 const scroll = root.querySelector('.ebook-toc-list')?.scrollTop || 0;
 root.innerHTML = renderCategoryView();
 const main = root.querySelector('.ebook-main');
 fitBook(main);
 for (const element of [main, main.querySelector('.ebook-topbar-pill'), main.querySelector('.ebook-bottom-bar')]) {
   bookResize.observe(element);
 }
 const toc = root.querySelector('.ebook-toc-list');
 toc.scrollTop = scroll;
 const current = toc.querySelector('.active');
 if (current && state.ebookTocOpen) {
   const item = current.getBoundingClientRect();
   const bounds = toc.getBoundingClientRect();
   if (item.top < bounds.top) toc.scrollTop += item.top - bounds.top;
   if (item.bottom > bounds.bottom) toc.scrollTop += item.bottom - bounds.bottom;
 }
}
document.addEventListener('click', (e) => {
const target = e.target.closest('[data-action]');
if (!target) return;
const action = target.getAttribute('data-action');

if (action === 'toggle-detail') {
  const row = target.closest('.gm-sec-row');
  const panel = row.querySelector('.gm-detail');
  const open = panel.hidden;
  if (open) expanded.add(panel.id);
  else expanded.delete(panel.id);
  target.setAttribute('aria-expanded', String(open));
  panel.hidden = !open;
  if (open) {
    const sheet = row.closest('.ebook-sheet');
    const box = sheet.getBoundingClientRect();
    const bounds = row.getBoundingClientRect();
    const scale = box.height / sheet.offsetHeight;
    if (bounds.bottom > box.bottom || bounds.top < box.top) {
      sheet.scrollTop += Math.min(bounds.top - box.top, bounds.bottom - box.bottom) / scale;
    }
  }
  return;
}
if (action === 'go-home') {
 location.assign(root.dataset.home);
} else if (action === 'print-page') {
 window.print();
} else if (action === 'copy-phone') {
 copyText(target.dataset.phone, '연락처를 복사했습니다.');
} else if (action === 'ebook-prev') {
stopFlipAuto();
const list = getActiveEbookList();
const isCatSpread = (state.flipSpread && window.innerWidth > 720 && state.view === 'category');
let targetIdx;
if (state.ebookIndex >= list.length) {
targetIdx = isCatSpread ? Math.max(0, list.length - (list.length % 2 === 0 ? 2 : 1)) : Math.max(0, list.length - 1);
} else if (state.ebookIndex === 0) {
targetIdx = -1;
} else {
targetIdx = state.ebookIndex - (isCatSpread ? 2 : 1);
}
flipToIndex(targetIdx, 'prev');
} else if (action === 'ebook-next') {
if (window._suppressNextCoverClick && (performance.now() - window._suppressNextCoverClick) < 350) return;
stopFlipAuto();
const list = getActiveEbookList();
const isCatSpread = (state.flipSpread && window.innerWidth > 720 && state.view === 'category');
let targetIdx;
if (state.ebookIndex === -1) {
targetIdx = 0;
} else {
const delta = isCatSpread ? 2 : 1;
targetIdx = (state.ebookIndex + delta >= list.length) ? list.length : (state.ebookIndex + delta);
}
flipToIndex(targetIdx, 'next', 'h');
} else if (action === 'ebook-fold-up') {
stopFlipAuto();
const list = getActiveEbookList();
const delta = (state.flipSpread && window.innerWidth > 720 && state.view === 'category') ? 2 : 1;
const targetIdx = state.ebookIndex === -1 ? 0 : (state.ebookIndex + delta >= list.length ? list.length : state.ebookIndex + delta);
flipToIndex(targetIdx, 'next', 'v');
} else if (action === 'ebook-fold-down') {
stopFlipAuto();
const list = getActiveEbookList();
const delta = (state.flipSpread && window.innerWidth > 720 && state.view === 'category') ? 2 : 1;
const targetIdx = state.ebookIndex >= list.length ? Math.max(0, list.length - 1) : (state.ebookIndex === 0 ? -1 : state.ebookIndex - delta);
flipToIndex(targetIdx, 'prev', 'v');
} else if (action === 'ebook-first') {
stopFlipAuto();
const supportsCovers = (state.view === 'category' || (state.view === 'finder' && state.finderStep === 2));
flipToIndex(supportsCovers ? -1 : 0, 'prev');
} else if (action === 'ebook-last') {
stopFlipAuto();
const list = getActiveEbookList();
const supportsCovers = (state.view === 'category' || (state.view === 'finder' && state.finderStep === 2));
flipToIndex(supportsCovers ? list.length : Math.max(0, list.length - 1), 'next');
} else if (action === 'ebook-jump') {
stopFlipAuto();
const nextI = parseInt(target.getAttribute('data-idx'), 10) || 0;
state.ebookShowThumbs = false;
if (window.innerWidth < 860) {
  state.ebookTocOpen = false;
  render();
}
flipToIndex(nextI, nextI >= state.ebookIndex ? 'next' : 'prev');
} else if (action === 'flip-toggle-spread') {
state.flipSpread = !state.flipSpread;
if (state.flipSpread && window.innerWidth > 720 && state.ebookIndex > 0 && state.ebookIndex < listItems.length) {
  state.ebookIndex -= state.ebookIndex % 2;
}
showToast(state.flipSpread ? '양면 펼침 책 보기 모드로 전환했습니다.' : '1쪽 크게 보기 모드로 전환했습니다.');
render();
} else if (action === 'flip-toggle-sound') {
state.flipSound = !state.flipSound;
if (state.flipSound) playPaperFlipSound();
showToast(state.flipSound ? '책 넘김 효과음을 켰습니다.' : '책 넘김 효과음을 껐습니다.');
render();
} else if (action === 'flip-toggle-auto') {
if (state.flipAuto) {
stopFlipAuto();
showToast('자동 넘김을 정지했습니다.');
render();
} else {
state.flipAuto = true;
showToast('5초마다 자동으로 책 페이지를 넘깁니다.');
render();
flipAutoTimer = setInterval(() => {
const list = getActiveEbookList();
const delta = (state.flipSpread && window.innerWidth > 720 && state.view === 'category') ? 2 : 1;
if (state.ebookIndex + delta < list.length) {
flipToIndex(state.ebookIndex + delta, 'next');
} else {
stopFlipAuto();
render();
}
}, 5000);
}
} else if (action === 'ebook-toggle-toc') {
state.ebookTocOpen = !state.ebookTocOpen; render();
} else if (action === 'ebook-zoom') {
const d = parseInt(target.getAttribute('data-delta'), 10) || 0;
state.ebookZoom = Math.max(80, Math.min(120, state.ebookZoom + d));
render();
} else if (action === 'ebook-open-thumbs') {
state.ebookShowThumbs = true; render();
} else if (action === 'ebook-close-thumbs') {
state.ebookShowThumbs = false; render();
} else if (action === 'ebook-tts') {
const list = getActiveEbookList();
if (list[state.ebookIndex]) toggleEbookTts(list[state.ebookIndex]);
}
});
function buildDragPreviewSpread(targetIdx, isSpread) {
const list = getActiveEbookList();
if (!list.length || targetIdx < 0 || targetIdx >= list.length) {
return { inLeftHtml: '', inRightHtml: '' };
}
try {
if (state.view === 'category') {
const leftHtml = buildCategoryPaperArticle(list[targetIdx], targetIdx, list.length, sub, 'flip-left-page');
const rightHtml = isSpread
? buildCategoryPaperArticle(list[targetIdx + 1] || null, targetIdx + 1, list.length, sub, 'flip-right-page')
: '';
return { inLeftHtml: leftHtml, inRightHtml: rightHtml };
}
} catch (_) {}
return { inLeftHtml: '', inRightHtml: '' };
}

let _dragCtx = null;
document.addEventListener('pointerdown', (e) => {
if (e.button !== 0 && e.pointerType === 'mouse') return;
const swipeArea = e.target.closest('#flipbookSwipeArea');
if (!swipeArea) return;
if (e.target.closest('button, a, input, select, textarea, label')) return;
const isFlipView = state.view === 'category' || (state.view === 'finder' && state.finderStep === 2);
if (!isFlipView || _flipBusy) return;
const shell = swipeArea.querySelector('.flipbook-book-shell');
if (!shell) return;
const spreadEl = shell.querySelector('.flipbook-spread-grid');
const leftEl = shell.querySelector('.flip-left-page');
const rightEl = shell.querySelector('.flip-right-page');
const singleEl = shell.querySelector('.ebook-sheet');
const coverWrapEl = shell.querySelector('.book-hardcover-wrap');
if (!spreadEl && !singleEl && !coverWrapEl) return;
_dragCtx = {
startX: e.clientX,
startY: e.clientY,
startTime: performance.now(),
shell,
rect: shell.getBoundingClientRect(),
isCoverPage: !!coverWrapEl,
outLeftHtml: leftEl ? leftEl.outerHTML : '',
outRightHtml: rightEl ? rightEl.outerHTML : '',
outFullHtml: coverWrapEl ? coverWrapEl.outerHTML : (spreadEl ? spreadEl.outerHTML : (singleEl ? singleEl.outerHTML : '')),
active: false,
axis: 'h',
dir: null,
delta: 1,
mesh: null,
targetP: 0,
curP: 0,
rafId: 0
};
});

function runDragLerpLoop() {
if (!_dragCtx || !_dragCtx.active || !_dragCtx.mesh) return;
_dragCtx.curP += (_dragCtx.targetP - _dragCtx.curP) * 0.24;
_dragCtx.mesh.setProgress(_dragCtx.curP);
_dragCtx.rafId = requestAnimationFrame(runDragLerpLoop);
}

document.addEventListener('pointermove', (e) => {
if (!_dragCtx) return;
const dx = e.clientX - _dragCtx.startX;
const dy = e.clientY - _dragCtx.startY;

if (!_dragCtx.active) {
if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
if (Math.abs(dy) > Math.abs(dx) * 1.15) { _dragCtx = null; return; }
const dir = dx < 0 ? 'next' : 'prev';
const list = getActiveEbookList();
const isSpread = state.flipSpread && window.innerWidth > 720 &&
(state.view === 'category' || (state.view === 'finder' && state.finderStep === 2));
const delta = (isSpread && state.view === 'category') ? 2 : 1;
let targetIdx;
if (dir === 'next') {
if (state.ebookIndex === -1) targetIdx = 0;
else if (state.ebookIndex >= list.length) { _dragCtx = null; return; }
else targetIdx = (state.ebookIndex + delta >= list.length) ? list.length : (state.ebookIndex + delta);
} else {
if (state.ebookIndex <= -1) { _dragCtx = null; return; }
else if (state.ebookIndex >= list.length) targetIdx = (isSpread && state.view === 'category') ? Math.max(0, list.length - (list.length % 2 === 0 ? 2 : 1)) : Math.max(0, list.length - 1);
else if (state.ebookIndex === 0) targetIdx = -1;
else targetIdx = Math.max(0, state.ebookIndex - delta);
}
const isCoverDrag = _dragCtx.isCoverPage || targetIdx === -1 || targetIdx === list.length;
const preview = isCoverDrag ? { inLeftHtml: '', inRightHtml: '' } : buildDragPreviewSpread(targetIdx, isSpread);
_dragCtx.active = true;
_dragCtx.dir = dir;
_dragCtx.targetIdx = targetIdx;
_dragCtx.delta = delta;
document.body.style.userSelect = 'none';
_dragCtx.shell.style.cursor = 'grabbing';
_dragCtx.mesh = createCurvedPaperMesh(_dragCtx.shell, {
axis: 'h',
dir,
isSpread: !isCoverDrag && isSpread,
isCoverTurn: isCoverDrag,
showRevealHalf: !isCoverDrag,
outLeftHtml: _dragCtx.outLeftHtml,
outRightHtml: _dragCtx.outRightHtml,
outFullHtml: _dragCtx.outFullHtml,
inLeftHtml: preview.inLeftHtml,
inRightHtml: preview.inRightHtml
});
_dragCtx.rafId = requestAnimationFrame(runDragLerpLoop);
}

if (_dragCtx.active && _dragCtx.mesh) {
const span = Math.max(260, _dragCtx.rect.width * 0.62);
const rawP = _dragCtx.dir === 'next' ? (-dx / span) : (dx / span);
_dragCtx.targetP = Math.max(0.015, Math.min(0.92, rawP));
}
});

function finishLiveDrag() {
if (!_dragCtx) return;
const ctx = _dragCtx;
_dragCtx = null;
if (ctx.rafId) cancelAnimationFrame(ctx.rafId);
document.body.style.userSelect = '';
if (ctx.shell) ctx.shell.style.cursor = '';

if (!ctx.active || !ctx.mesh) return;
const elapsed = Math.max(1, performance.now() - ctx.startTime);
const isQuickFlick = ctx.curP > 0.08 && elapsed < 260;

if (ctx.curP > 0.18 || isQuickFlick) {
const startP = ctx.curP;
ctx.mesh.destroy();
stopFlipAuto();
window._suppressNextCoverClick = performance.now();
const nextTarget = (typeof ctx.targetIdx === 'number') ? ctx.targetIdx : (state.ebookIndex + (ctx.dir === 'next' ? ctx.delta : -ctx.delta));
flipToIndex(nextTarget, ctx.dir, 'h', startP);
} else {
window._suppressNextCoverClick = performance.now();
// Gently unroll the lifted semicircular page back to 0° with soft spring physics (zero snap!)
const fromP = ctx.curP;
const mesh = ctx.mesh;
const t0 = performance.now();
const dur = Math.max(220, Math.round(fromP * 760));
_flipBusy = true;
function springBack(now) {
const r = Math.min(1, (now - t0) / dur);
const easeOut = 1 - Math.pow(1 - r, 3);
mesh.setProgress(fromP * (1 - easeOut));
if (r < 1) requestAnimationFrame(springBack);
else {
mesh.destroy();
_flipBusy = false;
}
}
requestAnimationFrame(springBack);
}
}
document.addEventListener('pointerup', finishLiveDrag);
document.addEventListener('pointercancel', () => {
if (_dragCtx) {
if (_dragCtx.rafId) cancelAnimationFrame(_dragCtx.rafId);
if (_dragCtx.mesh) _dragCtx.mesh.destroy();
if (_dragCtx.shell) _dragCtx.shell.style.cursor = '';
}
document.body.style.userSelect = '';
_dragCtx = null;
});

document.addEventListener('keydown', (e) => {
if (document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
if (state.modalServiceId) return;
const isFlipView = state.view === 'category' || (state.view === 'finder' && state.finderStep === 2);
if (!isFlipView) return;
const delta = (state.flipSpread && window.innerWidth > 720 && state.view === 'category') ? 2 : 1;
if (e.key === 'ArrowRight') { stopFlipAuto(); flipToIndex(state.ebookIndex + delta, 'next', 'h'); }
else if (e.key === 'ArrowLeft') { stopFlipAuto(); flipToIndex(state.ebookIndex - delta, 'prev', 'h'); }
else if (e.key === 'PageDown') { e.preventDefault(); stopFlipAuto(); flipToIndex(state.ebookIndex + delta, 'next', 'v'); }
else if (e.key === 'PageUp') { e.preventDefault(); stopFlipAuto(); flipToIndex(state.ebookIndex - delta, 'prev', 'v'); }
});

render();
})();
