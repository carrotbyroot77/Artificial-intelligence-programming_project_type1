// 화면 전환과 상태. 1단계: 입정 → 심문 → 판결문(HTML)
import { QUESTIONS, VERDICTS, judge, reasonFor, pickClosing } from './judge.js';

const NAME_MAX = 20;
const PRICE_MAX = 99_999_999;
const PRICE_DIGITS = String(PRICE_MAX).length;
const EXAMPLE = { item: '무선 헤드폰', price: 389000 };
const ERR_NAME = '물건 이름을 적어 주십시오';
const ERR_PRICE = '가격은 숫자로 적어 주십시오';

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

  back: $('#btn-back'),
  progress: $('#exam-progress'),
  pips: [...document.querySelectorAll('#exam-pips li')],
  examCase: $('#exam-case'),
  bench: $('#exam-bench'),
  tag: $('#exam-tag'),
  question: $('#exam-question'),
  answers: $('#exam-answers'),
  choices: [...document.querySelectorAll('.btn-choice')],

  card: $('#card'),
  cardHead: $('#card-head'),
  cardNo: $('#card-no'),
  cardTitle: $('#card-title'),
  cardPrice: $('#card-price'),
  cardOrder: $('#card-order'),
  cardReason: $('#card-reason'),
  cardClosing: $('#card-closing'),
  cardDate: $('#card-date'),
  cardStamp: $('#card-stamp'),
  again: $('#btn-again'),

  ceremony: $('#ceremony'),
  ceremonyStamp: $('#ceremony-stamp'),
};

const state = {
  item: '',
  price: 0,
  answers: QUESTIONS.map(() => null),
  step: 0,
  seq: 0, // 사건 순번. 4단계에서 저장소(salmal.v1)로 옮긴다.
  touched: { name: false, price: false },
  priceBadChar: false,
  busy: false,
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
  state.busy = false;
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
  el.choices.forEach((button, score) => {
    button.textContent = question.options[score];
    button.setAttribute('aria-pressed', String(state.answers[state.step] === score));
  });
  replay(el.bench, 'is-enter');
  replay(el.answers, 'is-enter');
  el.question.focus({ preventScroll: true });
}

function choose(score) {
  if (state.busy) return;
  state.busy = true;
  state.answers[state.step] = score;
  el.choices.forEach((button, i) => button.setAttribute('aria-pressed', String(i === score)));

  // 고른 답이 눌린 것을 잠깐 보여 주고 넘어간다. (3단계에서 방청석 반응 0.6초로 바뀐다)
  window.setTimeout(() => {
    state.busy = false;
    if (state.step < QUESTIONS.length - 1) {
      state.step += 1;
      renderQuestion();
    } else {
      deliverVerdict();
    }
  }, reducedMotion.matches ? 0 : 170);
}

function goBack() {
  if (state.busy) return;
  if (state.step === 0) {
    show('entry');
    return;
  }
  state.step -= 1;
  renderQuestion();
}

/* ───────── 판결 ───────── */

function deliverVerdict() {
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
    createdAt: now,
  };

  renderCard(record);
  show('verdict');
  playCeremony(record.verdict);
}

function renderCard(record) {
  const verdict = VERDICTS[record.verdict];
  const date = record.createdAt;

  el.card.dataset.verdict = record.verdict;
  el.cardNo.textContent = record.caseNo;
  el.cardTitle.textContent = `${record.item} 구매 청구`;
  el.cardPrice.textContent = `${formatWon(record.price)}원`;
  el.cardOrder.textContent = verdict.order;
  el.cardReason.textContent = reasonFor(record);
  el.cardClosing.textContent = record.closing;
  el.cardDate.textContent = `${date.getFullYear()}. ${date.getMonth() + 1}. ${date.getDate()}.`;
  el.cardDate.dateTime = `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  el.cardStamp.firstElementChild.textContent = verdict.stamp;
  el.cardStamp.setAttribute('aria-label', `도장: ${verdict.stamp}`);
}

// 약 1.5초: "판결을 선고합니다"(판사봉) → 도장 → 판결문 카드
function playCeremony(verdict) {
  if (reducedMotion.matches) {
    el.cardHead.focus({ preventScroll: true });
    return;
  }
  el.ceremonyStamp.textContent = VERDICTS[verdict].stamp;
  el.ceremony.className = 'ceremony';
  el.ceremony.hidden = false;
  void el.ceremony.offsetWidth;
  el.ceremony.classList.add('is-on');

  window.setTimeout(() => el.ceremony.classList.add('is-stamp'), 660);
  window.setTimeout(() => {
    el.ceremony.classList.add('is-out');
    replay(el.card, 'is-revealed');
  }, 1180);
  window.setTimeout(() => {
    el.ceremony.hidden = true;
    el.cardHead.focus({ preventScroll: true });
  }, 1500);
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
el.again.addEventListener('click', retry);

renderEntry();
