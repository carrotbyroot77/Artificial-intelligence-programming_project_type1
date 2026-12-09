// 화면 전환과 상태. 입정 → 심문(방청석 반응, 가끔 돌발 상황) → 최후 변론 → 판결문(HTML)
import {
  QUESTIONS,
  REACTIONS,
  VERDICTS,
  WITNESSES,
  INCIDENT_OUTCOMES,
  judge,
  reasonFor,
  pickClosing,
  pickPlea,
  pickTestimony,
  ruleObjection,
  incidentNote,
  convertFood,
} from './judge.js';
import { addCase, listCases, clearCases, summarize } from './storage.js';

const REACTION_MS = 1100; // 방청석 반응이 떠 있는 시간
// 6-5. 돌발 상황(증인 출석)
const INCIDENT_CHANCE = 0.7; // 재판 10번 중 7번꼴로 일어난다
const INCIDENT_INTRO_MS = 900; // "잠깐! 증인이 출석했습니다"
const INCIDENT_CHOICE_MS = 5000; // 피고가 대응할 수 있는 시간
const INCIDENT_GUARD_MS = 350; // 증언이 뜨자마자 눌린 손가락은 대응으로 치지 않는다
const OBJECTION_MS = 620; // "이의 있음!" 도장이 찍히는 시간
const INCIDENT_RULING_MS = 1900; // 재판부의 정리가 떠 있는 시간
const INCIDENT_OUT_MS = 200; // 막이 걷히는 시간
const PLEA_MS = 2600; // 물건의 최후 변론이 떠 있는 시간
const SKIP_GUARD_MS = 250; // 연달아 누른 손가락이 연출을 곧바로 넘기지 않게 막는 시간
const GAVEL_MS = 660; // "판결을 선고합니다"와 판사봉
const STAMP_MS = { allow: 760, hold: 1100, reject: 820 }; // 도장 찍는 시간(보류는 망설인다)
const CURTAIN_MS = 320; // 막이 걷히는 시간
const NAME_MAX = 20;
const PRICE_MAX = 99_999_999;
const PRICE_DIGITS = String(PRICE_MAX).length;
const EXAMPLE = { item: '무선 헤드폰', price: 389000 };
const ERR_NAME = '이름도 없는 물건은 못 삽니다';
const ERR_PRICE = '얼버무리지 말고 숫자로 대십시오';
// 입정 화면의 저울: 이 가격에서 수평, 10배마다 8도씩, 최대 16도까지 기운다
const SCALES_LEVEL_PRICE = 20_000; // 재판소 기준가: 치킨 1마리
const SCALES_DEG_PER_TENFOLD = 8;
const SCALES_MAX_DEG = 16;
const SCALES_ARM = 38; // 저울대 중심에서 접시 줄까지의 길이(SVG 단위)

const $ = (selector) => document.querySelector(selector);

const screens = {
  entry: $('#screen-entry'),
  exam: $('#screen-exam'),
  verdict: $('#screen-verdict'),
  archive: $('#screen-archive'),
};

const el = {
  form: $('#entry-form'),
  name: $('#item-name'),
  price: $('#item-price'),
  errName: $('#err-name'),
  errPrice: $('#err-price'),
  start: $('#btn-start'),
  example: $('#btn-example'),
  scales: $('.scales'),

  back: $('#btn-back'),
  progress: $('#exam-progress'),
  pips: [...document.querySelectorAll('#exam-pips li')],
  examCase: $('#exam-case'),
  bench: $('#exam-bench'),
  tag: $('#exam-tag'),
  question: $('#exam-question'),
  answers: $('#exam-answers'),
  choices: [...document.querySelectorAll('.btn-choice')],
  gallery: $('#gallery'),
  galleryLine: $('#gallery-line'),

  card: $('#card'),
  cardHead: $('#card-head'),
  cardNo: $('#card-no'),
  cardTitle: $('#card-title'),
  cardPrice: $('#card-price'),
  cardFood: $('#card-food'),
  cardOrder: $('#card-order'),
  cardReason: $('#card-reason'),
  cardIncident: $('#card-incident'),
  cardIncidentText: $('#card-incident-text'),
  cardClosing: $('#card-closing'),
  cardDate: $('#card-date'),
  cardStamp: $('#card-stamp'),
  again: $('#btn-again'),
  cardArchive: $('#btn-card-archive'),

  archiveOpen: $('#btn-archive'),
  archiveHome: $('#btn-archive-home'),
  archiveTitle: $('#archive-title'),
  archiveSaved: $('#archive-saved'),
  archiveCounts: $('#archive-counts'),
  archiveEmpty: $('#archive-empty'),
  archiveList: $('#archive-list'),
  archiveClear: $('#btn-archive-clear'),
  archiveConfirm: $('#archive-confirm'),
  archiveYes: $('#btn-archive-yes'),
  archiveNo: $('#btn-archive-no'),

  incident: $('#incident'),
  incidentTape: $('#incident-tape'),
  incidentQuote: $('#incident-quote'),
  incidentQuoteText: $('#incident-quote-text'),
  witness: $('#witness'),
  witnessName: $('#witness-name'),
  object: $('#btn-object'),
  admit: $('#btn-admit'),
  incidentRuling: $('#incident-ruling'),
  incidentRulingText: $('#incident-ruling-text'),

  ceremony: $('#ceremony'),
  ceremonyStamp: $('#ceremony-stamp'),
  pleaWho: $('#plea-who'),
  pleaQuote: $('#plea-quote'),
};

const state = {
  item: '',
  price: 0,
  answers: QUESTIONS.map(() => null),
  step: 0,
  touched: { name: false, price: false },
  priceBadChar: false,
  // asking(답을 기다림) → reacting(방청석 반응) → 가끔 incident(돌발 상황) → sentencing(변론·선고)
  phase: 'asking',
  incident: null, // 이번 재판의 돌발 상황. 없으면 null, 있으면 { step, done, witness, note }
  reactionTimer: null,
  incidentTimer: null,
  pleaTimer: null,
  skipAt: 0, // 이 시각 뒤에 누른 것만 "넘기기"로 친다
};

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const formatWon = (n) => n.toLocaleString('ko-KR');
const pad2 = (n) => String(n).padStart(2, '0');
const formatDate = (date) => `${date.getFullYear()}. ${date.getMonth() + 1}. ${date.getDate()}.`;

function show(name) {
  for (const [key, section] of Object.entries(screens)) section.hidden = key !== name;
  window.scrollTo(0, 0);
}

function replay(node, className) {
  node.classList.remove(className);
  void node.offsetWidth; // 같은 애니메이션을 다시 돌리기 위한 리플로우
  node.classList.add(className);
}

/* ───────── 입정 ───────── */

const readName = () => el.name.value.trim();
const readPrice = () => Number(el.price.value.replace(/\D/g, '')) || 0;

function validate() {
  const nameLength = [...readName()].length;
  const price = readPrice();
  return {
    nameOk: nameLength >= 1 && nameLength <= NAME_MAX,
    priceOk: price >= 1 && price <= PRICE_MAX,
  };
}

function renderEntry() {
  const { nameOk, priceOk } = validate();
  const nameError = state.touched.name && !nameOk;
  const priceError = state.priceBadChar || (state.touched.price && !priceOk);

  el.errName.textContent = nameError ? ERR_NAME : '';
  el.errPrice.textContent = priceError ? ERR_PRICE : '';
  el.name.setAttribute('aria-invalid', String(nameError));
  el.price.setAttribute('aria-invalid', String(priceError));
  el.start.setAttribute('aria-disabled', String(!(nameOk && priceOk)));
  renderScales(priceOk ? readPrice() : 0);
}

// 가격만큼 저울이 기운다. 싸면 살까(장바구니) 쪽이, 비싸면 말까(동전) 쪽이 내려간다.
// 꾸밈일 뿐이고 판결(judge)과는 무관하다.
function renderScales(price) {
  const weighed = price > 0;
  const raw = weighed ? Math.log10(price / SCALES_LEVEL_PRICE) * SCALES_DEG_PER_TENFOLD : 0;
  const deg = Math.max(-SCALES_MAX_DEG, Math.min(SCALES_MAX_DEG, raw));
  const rad = (deg * Math.PI) / 180;

  el.scales.classList.toggle('is-weighed', weighed);
  el.scales.style.setProperty('--lean', `${deg.toFixed(2)}deg`);
  el.scales.style.setProperty('--drop', `${(SCALES_ARM * Math.sin(rad)).toFixed(2)}px`);
  el.scales.style.setProperty('--pull', `${(SCALES_ARM * (1 - Math.cos(rad))).toFixed(2)}px`);
}

// 숫자만 남기고 천 단위 쉼표를 넣는다. 커서는 숫자 기준으로 제자리에 둔다.
function onPriceInput(event) {
  if (event.isComposing) return;
  const raw = el.price.value;
  const caret = el.price.selectionStart ?? raw.length;
  const digitsBeforeCaret = raw.slice(0, caret).replace(/\D/g, '').length;

  state.priceBadChar = /[^\d,\s]/.test(raw);
  const digits = raw.replace(/\D/g, '').replace(/^0+/, '').slice(0, PRICE_DIGITS);
  const formatted = digits ? formatWon(Number(digits)) : '';
  el.price.value = formatted;

  let position = 0;
  let seen = 0;
  while (position < formatted.length && seen < digitsBeforeCaret) {
    if (/\d/.test(formatted[position])) seen += 1;
    position += 1;
  }
  if (document.activeElement === el.price) el.price.setSelectionRange(position, position);

  state.touched.price = true;
  renderEntry();
}

function fillExample() {
  el.name.value = EXAMPLE.item;
  el.price.value = formatWon(EXAMPLE.price);
  state.touched = { name: true, price: true };
  state.priceBadChar = false;
  renderEntry();
  el.start.focus({ preventScroll: true });
}

function startTrial(event) {
  event.preventDefault();
  const { nameOk, priceOk } = validate();
  if (!(nameOk && priceOk)) {
    state.touched = { name: true, price: true };
    renderEntry();
    (nameOk ? el.price : el.name).focus();
    return;
  }
  state.item = readName();
  state.price = readPrice();
  state.answers = QUESTIONS.map(() => null);
  state.step = 0;
  state.phase = 'asking';
  state.incident = planIncident();
  el.examCase.textContent = `${state.item} 구매 청구 · ${formatWon(state.price)}원`;
  show('exam');
  renderQuestion();
}

function resetEntry() {
  el.form.reset();
  state.touched = { name: false, price: false };
  state.priceBadChar = false;
  renderEntry();
}

/* ───────── 심문 ───────── */

function renderQuestion() {
  const question = QUESTIONS[state.step];
  el.progress.textContent = `심문 ${state.step + 1}/${QUESTIONS.length}`;
  el.pips.forEach((pip, i) => {
    pip.classList.toggle('is-done', i < state.step);
    pip.classList.toggle('is-now', i === state.step);
  });
  el.tag.textContent = question.label;
  el.question.textContent = question.text;
  el.answers.classList.remove('is-answered');
  el.choices.forEach((button, score) => {
    button.textContent = question.options[score];
    button.setAttribute('aria-pressed', String(state.answers[state.step] === score));
    button.style.removeProperty('--lift');
  });
  replay(el.bench, 'is-enter');
  replay(el.answers, 'is-enter');
  el.question.focus({ preventScroll: true });
}

function choose(score) {
  if (state.phase !== 'asking') return;
  state.phase = 'reacting';
  state.answers[state.step] = score;
  el.choices.forEach((button, i) => button.setAttribute('aria-pressed', String(i === score)));

  // 고른 답만 남겨 맨 윗자리로 올리고, 비워진 아래쪽에 방청석 반응을 띄운다.
  const chosen = el.choices[score];
  el.answers.classList.remove('is-enter');
  chosen.style.setProperty('--lift', `${el.choices[0].offsetTop - chosen.offsetTop}px`);
  el.answers.classList.add('is-answered');

  el.galleryLine.textContent = REACTIONS[QUESTIONS[state.step].key][score];
  el.gallery.dataset.mood = String(score);
  el.gallery.classList.add('is-on');

  state.skipAt = performance.now() + SKIP_GUARD_MS;
  state.reactionTimer = window.setTimeout(advance, REACTION_MS);
}

function endReaction() {
  window.clearTimeout(state.reactionTimer);
  state.reactionTimer = null;
  el.gallery.classList.remove('is-on');
}

// 반응이 끝났거나 화면을 눌러 넘겼을 때
function advance() {
  if (state.phase !== 'reacting') return;
  endReaction();
  if (incidentDue()) {
    startIncident();
    return;
  }
  proceed();
}

// 다음 질문으로 간다. 마지막 질문이었으면 선고로 간다.
function proceed() {
  if (state.step < QUESTIONS.length - 1) {
    state.phase = 'asking';
    state.step += 1;
    renderQuestion();
  } else {
    deliverVerdict();
  }
}

function skipReaction(event) {
  if (state.phase !== 'reacting') return;
  if (event.target.closest('.exam-top')) return; // [이전]은 넘기지 않고 답을 물린다
  if (performance.now() < state.skipAt) return;
  advance();
}

function goBack() {
  if (state.phase === 'reacting') {
    // 방금 고른 답을 물리고 같은 질문에서 다시 고른다.
    endReaction();
    state.phase = 'asking';
    renderQuestion();
    return;
  }
  if (state.phase !== 'asking') return;
  if (state.step === 0) {
    show('entry');
    return;
  }
  state.step -= 1;
  renderQuestion();
}

/* ───────── 6-5. 돌발 상황: 증인 출석 ───────── */

// 재판을 시작할 때 일어날지와 어느 질문 뒤에 일어날지를 정한다. 판결에는 영향을 주지 않는다.
function planIncident(random = Math.random) {
  if (random() >= INCIDENT_CHANCE) return null;
  return { step: Math.floor(random() * QUESTIONS.length), done: false, witness: '', note: '' };
}

const incidentDue = () =>
  state.incident !== null && !state.incident.done && state.incident.step === state.step;

// "잠깐! 증인이 출석했습니다"
function startIncident() {
  const witness = WITNESSES[QUESTIONS[state.step].key];
  state.phase = 'incident';
  state.incident.done = true; // [이전]으로 돌아가 다시 답해도 또 일어나지 않는다
  state.incident.witness = witness.name;

  el.witness.dataset.who = witness.id;
  el.witnessName.textContent = `증인 · ${witness.name}`;
  el.incidentQuoteText.textContent = `"${pickTestimony(QUESTIONS[state.step].key)}"`;
  el.incidentRulingText.textContent = '';
  delete el.incident.dataset.outcome;
  el.incident.style.setProperty('--choice-ms', `${INCIDENT_CHOICE_MS}ms`); // 남은 시간 막대와 맞춘다
  el.incident.className = 'incident is-intro';
  el.incident.hidden = false;
  screens.exam.inert = true; // 막 뒤의 심문 화면은 잠시 건드릴 수 없다

  buzz(60);
  state.incidentTimer = window.setTimeout(openTestimony, INCIDENT_INTRO_MS);
}

// 진동을 지원하는 휴대폰만 짧게 떤다. 화면을 한 번도 누르지 않았으면 브라우저가 막으므로 건너뛴다.
function buzz(pattern) {
  if (reducedMotion.matches || !navigator.vibrate) return;
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  navigator.vibrate(pattern);
}

// 증인의 폭로와 피고의 대응 버튼
function openTestimony() {
  el.incident.classList.replace('is-intro', 'is-testimony');
  el.incidentQuote.focus({ preventScroll: true });
  state.skipAt = performance.now() + INCIDENT_GUARD_MS;
  // 움직임 줄이기 설정이면 남은 시간 막대가 보이지 않으므로 시간제한을 두지 않는다.
  state.incidentTimer = reducedMotion.matches
    ? null
    : window.setTimeout(() => respond('silent'), INCIDENT_CHOICE_MS);
}

// 피고의 대응: object(이의) / admit(인정) / silent(시간 초과)
function respond(action) {
  if (state.phase !== 'incident' || !el.incident.classList.contains('is-testimony')) return;
  if (action !== 'silent' && performance.now() < state.skipAt) return;
  window.clearTimeout(state.incidentTimer);

  if (action === 'object') {
    // 증언 위에 "이의 있음!" 도장이 찍히고 화면이 흔들린다. 받아들여질지는 재판부 마음이다.
    const outcome = ruleObjection();
    el.incident.classList.replace('is-testimony', 'is-objecting');
    el.incident.classList.add('has-objection');
    buzz([40, 30, 90]);
    state.incidentTimer = window.setTimeout(() => showRuling(outcome), OBJECTION_MS);
  } else {
    showRuling(action === 'admit' ? 'admitted' : 'silent');
  }
}

// 재판부의 정리 한 줄. 버튼이 있던 자리에 뜬다.
function showRuling(outcome) {
  state.incident.note = incidentNote(state.incident.witness, outcome);
  el.incident.dataset.outcome = outcome;
  el.incidentRulingText.textContent = INCIDENT_OUTCOMES[outcome].ruling;
  el.incident.classList.remove('is-testimony', 'is-objecting');
  el.incident.classList.add('is-ruling');
  el.incidentRuling.focus({ preventScroll: true });

  state.skipAt = performance.now() + SKIP_GUARD_MS;
  state.incidentTimer = window.setTimeout(endIncident, INCIDENT_RULING_MS);
}

function endIncident() {
  if (state.phase !== 'incident' || !el.incident.classList.contains('is-ruling')) return;
  window.clearTimeout(state.incidentTimer);
  state.incidentTimer = null;

  el.incident.classList.add('is-out');
  window.setTimeout(() => {
    el.incident.hidden = true;
  }, INCIDENT_OUT_MS);
  screens.exam.inert = false;
  proceed();
}

// 재판부의 정리가 떠 있는 동안 화면을 누르면 기다리지 않고 넘어간다.
function skipRuling() {
  if (state.phase !== 'incident' || performance.now() < state.skipAt) return;
  endIncident();
}

/* ───────── 판결 ───────── */

function deliverVerdict() {
  state.phase = 'sentencing';
  const result = judge(state.answers);

  // 판결을 보관함에 저장한다. 사건번호와 선고 시각은 저장소가 붙여 돌려준다.
  const record = addCase({
    item: state.item,
    price: state.price,
    answers: state.answers,
    ...result,
    closing: pickClosing(result.verdict),
    note: state.incident?.note ?? '', // 돌발 상황이 있었으면 특기 사항 한 줄
  });
  const plea = pickPlea();

  renderCard(record);
  if (reducedMotion.matches) {
    revealCard(); // 움직임 줄이기 설정이면 연출을 생략한다
  } else {
    playCeremony(record, plea);
  }
}

function revealCard() {
  show('verdict');
  replay(el.card, 'is-revealed');
  el.cardHead.focus({ preventScroll: true });
}

function renderCard(record) {
  const verdict = VERDICTS[record.verdict];
  const date = new Date(record.createdAt);

  el.card.dataset.verdict = record.verdict;
  el.cardNo.textContent = record.caseNo;
  el.cardTitle.textContent = `${record.item} 구매 청구`;
  el.cardPrice.textContent = `${formatWon(record.price)}원`;
  el.cardFood.textContent = convertFood(record.price).text;
  el.cardOrder.textContent = verdict.order;
  el.cardReason.textContent = reasonFor(record);
  el.cardIncident.hidden = !record.note;
  el.cardIncidentText.textContent = record.note;
  el.cardClosing.textContent = record.closing;
  el.cardDate.textContent = formatDate(date);
  el.cardDate.dateTime = `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  el.cardStamp.firstElementChild.textContent = verdict.stamp;
  el.cardStamp.setAttribute('aria-label', `도장: ${verdict.stamp}`);
}

// 약 4초: 물건의 최후 변론(약 2.6초, 누르면 넘어감) → 선고(약 1.5초)
// 판결문은 막이 걷힐 때 보여 준다. 그 전에는 심문 화면이 막 뒤에 있다.
function playCeremony(record, plea) {
  el.pleaWho.textContent = `${record.item}의 최후 변론:`;
  el.pleaQuote.textContent = `"${plea}"`;
  el.ceremonyStamp.textContent = VERDICTS[record.verdict].stamp;
  el.ceremony.style.setProperty('--plea-ms', `${PLEA_MS}ms`); // 남은 시간 막대와 맞춘다
  el.ceremony.dataset.verdict = record.verdict; // 도장이 찍힐 때부터 판결별 분위기가 드러난다
  el.ceremony.className = 'ceremony is-plea';
  el.ceremony.hidden = false;

  state.skipAt = performance.now() + SKIP_GUARD_MS;
  state.pleaTimer = window.setTimeout(pronounce, PLEA_MS);
}

// "판결을 선고합니다"(판사봉) → 도장 → 판결문 카드
function pronounce() {
  if (state.pleaTimer === null) return;
  window.clearTimeout(state.pleaTimer);
  state.pleaTimer = null;

  const stampEnd = GAVEL_MS + STAMP_MS[el.ceremony.dataset.verdict];
  el.ceremony.classList.replace('is-plea', 'is-on');
  window.setTimeout(() => el.ceremony.classList.add('is-stamp'), GAVEL_MS);
  window.setTimeout(() => {
    el.ceremony.classList.add('is-out');
    revealCard();
  }, stampEnd);
  window.setTimeout(() => {
    el.ceremony.hidden = true;
  }, stampEnd + CURTAIN_MS);
}

// 변론이 떠 있는 동안 화면을 누르면 기다리지 않고 선고로 넘어간다.
function skipPlea() {
  if (state.pleaTimer === null || performance.now() < state.skipAt) return;
  pronounce();
}

function retry() {
  resetEntry();
  show('entry');
  el.name.focus({ preventScroll: true });
}

/* ───────── 3-4. 기록 보관함 ───────── */

function openArchive() {
  renderArchive();
  show('archive');
  el.archiveTitle.focus({ preventScroll: true });
}

function renderArchive() {
  const cases = listCases();
  const { saved, counts } = summarize(cases);

  el.archiveSaved.textContent = `${formatWon(saved)}원`;
  el.archiveCounts.textContent = `허가 ${counts.allow} · 보류 ${counts.hold} · 기각 ${counts.reject}`;
  el.archiveEmpty.hidden = cases.length > 0;
  el.archiveClear.hidden = cases.length === 0;
  el.archiveConfirm.hidden = true;
  el.archiveList.replaceChildren(...[...cases].reverse().map(archiveRow)); // 최신순
}

// 목록의 한 줄: 판결 도장 · 물건 · 가격 / 사건번호 · 날짜 / (보류만) 재심 가능 시각
function archiveRow(record) {
  const part = (className, text) => {
    const span = document.createElement('span');
    span.className = className;
    span.textContent = text; // 물건 이름은 사용자가 적은 글이므로 글자로만 넣는다
    return span;
  };
  const date = new Date(record.createdAt);

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'case-row';
  button.dataset.verdict = record.verdict;
  button.append(
    part('case-stamp', VERDICTS[record.verdict].stamp),
    part('case-item', record.item),
    part('case-price', `${formatWon(record.price)}원`),
    part('case-meta', `${record.caseNo} · ${formatDate(date)}`),
  );
  if (record.verdict === 'hold') button.append(part('case-retry', retrialText(date)));
  button.addEventListener('click', () => showRecord(record));

  const row = document.createElement('li');
  row.append(button);
  return row;
}

// 보류는 선고 24시간 뒤부터 재심할 수 있다. 분이 있으면 다음 정시로 올린다.
function retrialText(sentencedAt) {
  const time = new Date(sentencedAt.getTime() + 24 * 60 * 60 * 1000);
  if (time.getMinutes() > 0 || time.getSeconds() > 0) time.setHours(time.getHours() + 1, 0, 0, 0);
  return `${time.getMonth() + 1}월 ${time.getDate()}일 ${time.getHours()}시 이후 재심 가능`;
}

// 보관함에서 고른 사건의 판결문을 다시 본다(선고 연출 없이).
function showRecord(record) {
  renderCard(record);
  revealCard();
}

function askClear() {
  el.archiveClear.hidden = true;
  el.archiveConfirm.hidden = false;
  el.archiveNo.focus({ preventScroll: true });
}

function cancelClear() {
  el.archiveConfirm.hidden = true;
  el.archiveClear.hidden = false;
  el.archiveClear.focus({ preventScroll: true });
}

function confirmClear() {
  clearCases();
  renderArchive();
  el.archiveTitle.focus({ preventScroll: true });
}

/* ───────── 이벤트 ───────── */

el.name.addEventListener('input', () => {
  state.touched.name = true;
  renderEntry();
});
el.name.addEventListener('blur', () => {
  state.touched.name = true;
  renderEntry();
});
el.name.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.isComposing) {
    event.preventDefault();
    el.price.focus();
  }
});
el.price.addEventListener('input', onPriceInput);
el.price.addEventListener('compositionend', onPriceInput);
el.price.addEventListener('blur', () => {
  state.touched.price = true;
  state.priceBadChar = false;
  renderEntry();
});
el.example.addEventListener('click', fillExample);
el.form.addEventListener('submit', startTrial);

el.back.addEventListener('click', goBack);
el.choices.forEach((button) => {
  button.addEventListener('click', () => choose(Number(button.dataset.score)));
});
screens.exam.addEventListener('click', skipReaction);
el.object.addEventListener('click', () => respond('object'));
el.admit.addEventListener('click', () => respond('admit'));
el.incident.addEventListener('click', skipRuling);
el.ceremony.addEventListener('click', skipPlea);
document.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' || event.key === ' ' || event.key === 'Escape') {
    skipRuling();
    skipPlea();
  }
});
el.again.addEventListener('click', retry);

el.archiveOpen.addEventListener('click', openArchive);
el.cardArchive.addEventListener('click', () => {
  resetEntry(); // 끝난 재판의 입력은 비워 둔다
  openArchive();
});
el.archiveHome.addEventListener('click', () => show('entry'));
el.archiveClear.addEventListener('click', askClear);
el.archiveYes.addEventListener('click', confirmClear);
el.archiveNo.addEventListener('click', cancelClear);

// "돌발 상황" 띠: 넓은 화면에서도 끊기지 않게 넉넉히 이어 붙인다(짝수 번이라야 매끄럽게 돈다).
el.incidentTape.textContent = '돌발 상황 · '.repeat(40);
renderEntry();
