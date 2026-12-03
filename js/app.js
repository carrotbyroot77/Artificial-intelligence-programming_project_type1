// 화면 전환과 상태. 입정 → 심문(방청석 반응) → 최후 변론 → 판결문(HTML)
import {
  QUESTIONS,
  REACTIONS,
  VERDICTS,
  judge,
  reasonFor,
  pickClosing,
  pickPlea,
  convertFood,
} from './judge.js';

const REACTION_MS = 1100; // 방청석 반응이 떠 있는 시간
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
  cardClosing: $('#card-closing'),
  cardDate: $('#card-date'),
  cardStamp: $('#card-stamp'),
  again: $('#btn-again'),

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
  seq: 0, // 사건 순번. 4단계에서 저장소(salmal.v1)로 옮긴다.
  touched: { name: false, price: false },
  priceBadChar: false,
  phase: 'asking', // asking(답을 기다림) → reacting(방청석 반응) → sentencing(변론·선고)
  reactionTimer: null,
  pleaTimer: null,
  skipAt: 0, // 이 시각 뒤에 누른 것만 "넘기기"로 친다
};

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const formatWon = (n) => n.toLocaleString('ko-KR');
const pad2 = (n) => String(n).padStart(2, '0');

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

/* ───────── 판결 ───────── */

function deliverVerdict() {
  state.phase = 'sentencing';
  const result = judge(state.answers);
  const now = new Date();
  state.seq += 1;

  const record = {
    caseNo: `${now.getFullYear()}지름${String(state.seq).padStart(4, '0')}`,
    item: state.item,
    price: state.price,
    answers: [...state.answers],
    ...result,
    closing: pickClosing(result.verdict),
    plea: pickPlea(),
    createdAt: now,
  };

  renderCard(record);
  if (reducedMotion.matches) {
    revealCard(); // 움직임 줄이기 설정이면 연출을 생략한다
  } else {
    playCeremony(record);
  }
}

function revealCard() {
  show('verdict');
  replay(el.card, 'is-revealed');
  el.cardHead.focus({ preventScroll: true });
}

function renderCard(record) {
  const verdict = VERDICTS[record.verdict];
  const date = record.createdAt;

  el.card.dataset.verdict = record.verdict;
  el.cardNo.textContent = record.caseNo;
  el.cardTitle.textContent = `${record.item} 구매 청구`;
  el.cardPrice.textContent = `${formatWon(record.price)}원`;
  el.cardFood.textContent = convertFood(record.price).text;
  el.cardOrder.textContent = verdict.order;
  el.cardReason.textContent = reasonFor(record);
  el.cardClosing.textContent = record.closing;
  el.cardDate.textContent = `${date.getFullYear()}. ${date.getMonth() + 1}. ${date.getDate()}.`;
  el.cardDate.dateTime = `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  el.cardStamp.firstElementChild.textContent = verdict.stamp;
  el.cardStamp.setAttribute('aria-label', `도장: ${verdict.stamp}`);
}

// 약 4초: 물건의 최후 변론(약 2.6초, 누르면 넘어감) → 선고(약 1.5초)
// 판결문은 막이 걷힐 때 보여 준다. 그 전에는 심문 화면이 막 뒤에 있다.
function playCeremony(record) {
  el.pleaWho.textContent = `${record.item}의 최후 변론:`;
  el.pleaQuote.textContent = `"${record.plea}"`;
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
el.ceremony.addEventListener('click', skipPlea);
document.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' || event.key === ' ' || event.key === 'Escape') skipPlea();
});
el.again.addEventListener('click', retry);

renderEntry();
