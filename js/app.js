// 화면 전환과 상태. 입정 → 심문(방청석 반응, 가끔 돌발 상황) → 최후 변론 → 판결문(HTML)
import {
  QUESTIONS,
  REACTIONS,
  VERDICTS,
  WITNESSES,
  INCIDENT_OUTCOMES,
  UPROAR_TAPS,
  judge,
  reasonFor,
  pickClosing,
  lastWords,
  postscriptFor,
  pickIncidentKind,
  pickTestimony,
  ruleObjection,
  incidentNote,
  settleUproar,
  pickRareEvent,
  convertFood,
  convertWage,
} from './judge.js';
import { makeCardImage, deliverImage } from './card.js';
import {
  WAGE_MAX,
  addCase,
  replaceCase,
  listCases,
  clearCases,
  summarize,
  getWage,
  setWage,
  getSound,
  setSound,
  getMusic,
  setMusic,
} from './storage.js';
import { createSound } from './sound.js';

const REACTION_MS = 1100; // 방청석 반응이 떠 있는 시간
// 6-5. 돌발 상황(증인 출석 · 방청석 소란 · 희귀 사건)
const INCIDENT_CHANCE = 0.7; // 재판 10번 중 7번꼴로 일어난다
const INCIDENT_INTRO_MS = 900; // "잠깐!"과 사건 제목
const INCIDENT_CHOICE_MS = 5000; // 피고가 대응할 수 있는 시간
const INCIDENT_GUARD_MS = 350; // 무대가 뜨자마자 눌린 손가락은 대응으로 치지 않는다
const OBJECTION_MS = 620; // "이의 있음!" 도장이 찍히는 시간
const INCIDENT_RULING_MS = 1900; // 재판부의 정리가 떠 있는 시간
const UPROAR_GUARD_MS = 700; // 연타하던 손가락이 재판부의 정리를 곧바로 넘기지 않게 막는 시간
const INCIDENT_OUT_MS = 200; // 막이 걷히는 시간
const PLEA_MS = 2600; // 물건의 최후 변론이 떠 있는 시간
const SKIP_GUARD_MS = 250; // 연달아 누른 손가락이 연출을 곧바로 넘기지 않게 막는 시간
const GAVEL_MS = 660; // "판결을 선고합니다"와 판사봉
const STAMP_MS = { allow: 760, hold: 1100, reject: 820 }; // 도장 찍는 시간(보류는 망설인다)
const CURTAIN_MS = 320; // 막이 걷히는 시간
const STAGE_MS = 450; // 3D로 선고할 때 도장 뒤에 반응을 보여 주는 시간
const NAME_MAX = 20;
const PRICE_MAX = 99_999_999;
const PRICE_DIGITS = String(PRICE_MAX).length;
const EXAMPLE = { item: '무선 헤드폰', price: 389000 };
const ERR_NAME = '이름도 없는 물건은 못 삽니다';
const ERR_PRICE = '얼버무리지 말고 숫자로 대십시오';
// 8. 이미지 저장
const TOAST_MS = 2600; // 하단 버튼 위의 알림이 떠 있는 시간
const MSG_DOWNLOADED = '판결문을 내려받았습니다';
const MSG_IMAGE_FAILED = '이미지를 만들지 못했습니다. 다시 눌러 주십시오';
// 6-4. 항소
const APPEAL_ASK = '판결에 불복합니까? 항소는 사건당 한 번입니다.';
const APPEAL_DONE = '항소심 판결입니다. 더는 다툴 수 없습니다.';
// 6-6. 소리. 이름은 js/sound.js의 VOICES에 있는 것이다
const GAVEL_HIT_MS = 480; // 2D 선고에서 판사봉이 받침에 닿는 때(CSS의 gavel-strike 78%)
// 선고 막에 도장이 나타난 뒤 [도장이 찍히는 때, 판결 소리가 시작하는 때](ms). 보류는 도장이 망설이는 동안 소리가 먼저 난다
const VERDICT_SOUND_MS = { allow: [180, 230], hold: [800, 0], reject: [136, 200] };
const OBJECTION_HIT_MS = 160; // "이의 있음!" 도장이 찍히는 때
const VERDICT_TUNE_S = 1.4; // 판결문이 나타난 뒤 판결 가락이 끝나기를 기다렸다가 배경 음악을 잇는 시간(초)
// 음악 버튼: 누를 때마다 잔잔한 곡 → 꺼짐 → 긴박한 곡 → 잔잔한 곡
const MUSIC_NEXT = { calm: 'off', off: 'tense', tense: 'calm' };
const MUSIC_LABELS = { calm: '배경 음악: 잔잔한 곡', tense: '배경 음악: 긴박한 곡', off: '배경 음악: 꺼짐' };
const REACTION_SOUNDS = ['react0', 'react1', 'react2']; // 방청석 반응: 점수별
const GAVEL_SOUNDS = { knock: 'gavel', ruling: 'gavelBig' }; // 3D의 판사봉
const RARE_SOUNDS = { cat: 'meow', blackout: 'beep', courier: 'doorbell' }; // 희귀 사건의 불청객
const RULING_SOUNDS = {
  sustained: 'good',
  overruled: 'bad',
  admitted: 'note',
  silent: 'bad',
  calmed: 'hush',
  failed: 'bad',
  idle: 'bad',
  settled: 'good',
  missed: 'bad',
}; // 재판부의 정리: 결과별
// 제 소리가 따로 있는 버튼. 나머지 버튼은 누르면 "톡" 소리가 난다
const OWN_SOUND =
  '#btn-start, .btn-choice, #btn-gavel, #btn-object, #btn-save, #btn-appeal, #btn-archive, #btn-card-archive, #btn-archive-yes, [data-sound-toggle]';
// 시급(선택): 적는 대로 기억하고, 판결문에 "알바 N시간 분량"으로 환산한다
const WAGE_DIGITS = String(WAGE_MAX).length;
const WAGE_ASK = '시급도 밝히겠습니까? (선택)';
const WAGE_HINT = '밝히면 판결문에 알바 몇 시간 분량인지 적습니다. 다음 재판에도 기억합니다.';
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
  wageToggle: $('#btn-wage'),
  wageSummary: $('#wage-summary'),
  wageField: $('#wage-field'),
  wage: $('#item-wage'),
  wageHelp: $('#wage-help'),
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
  cardAppeal: $('#card-appeal'),
  cardPs: $('#card-ps'),
  cardTitle: $('#card-title'),
  cardPrice: $('#card-price'),
  cardFood: $('#card-food'),
  cardWage: $('#card-wage'),
  cardOrder: $('#card-order'),
  cardReason: $('#card-reason'),
  cardIncident: $('#card-incident'),
  cardIncidentText: $('#card-incident-text'),
  cardClosing: $('#card-closing'),
  cardDate: $('#card-date'),
  cardStamp: $('#card-stamp'),
  again: $('#btn-again'),
  save: $('#btn-save'),
  saveStatus: $('#save-status'),
  shot: $('#shot'),
  shotTitle: $('#shot-title'),
  shotImage: $('#shot-image'),
  shotClose: $('#btn-shot-close'),
  cardArchive: $('#btn-card-archive'),
  appeal: $('#btn-appeal'),
  appealNote: $('#appeal-note'),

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
  incidentTitle: $('#incident-title'),
  incidentStage: $('#incident-stage'),
  uproar: $('#uproar'),
  uproarGauge: $('#uproar-gauge'),
  gavel: $('#btn-gavel'),
  bang: $('#uproar-bang'),
  settle: $('#btn-settle'),
  incidentQuote: $('#incident-quote'),
  incidentQuoteText: $('#incident-quote-text'),
  witness: $('#witness'),
  witnessName: $('#witness-name'),
  object: $('#btn-object'),
  admit: $('#btn-admit'),
  incidentRuling: $('#incident-ruling'),
  incidentRulingText: $('#incident-ruling-text'),

  soundToggles: [...document.querySelectorAll('[data-sound-toggle]')],
  musicToggles: [...document.querySelectorAll('[data-music-toggle]')],

  ceremony: $('#ceremony'),
  ceremonyStage: $('#ceremony .scene-slot'),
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
  wageBadChar: false,
  // asking(답을 기다림) → reacting(방청석 반응) → 가끔 incident(돌발 상황) → sentencing(변론·선고)
  phase: 'asking',
  // 이번 재판의 돌발 상황. 없으면 null, 있으면 { step, kind, done, note }에 종류별 값이 붙는다
  // (증인 출석: witness / 방청석 소란: taps, openedAt / 희귀 사건: event)
  incident: null,
  reactionTimer: null,
  incidentTimer: null,
  pleaTimer: null,
  shown: null, // 지금 판결문 화면에 떠 있는 기록([이미지 저장]이 이것을 그린다)
  appeal: null, // 항소심이면 다시 다투는 사건의 기록. 첫 재판이면 null
  saving: false, // 이미지를 만드는 중에는 다시 누를 수 없다
  toastTimer: null,
  shotUrl: null, // 화면에 띄운 이미지의 주소. 닫을 때 지운다
  skipAt: 0, // 이 시각 뒤에 누른 것만 "넘기기"로 친다
  // 이어지는 소리: 대응을 기다리는 시계 · 최후 변론의 북 연타. 안 나는 중이면 null
  loops: { clock: null, roll: null },
};

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const formatWon = (n) => n.toLocaleString('ko-KR');
const pad2 = (n) => String(n).padStart(2, '0');
const formatDate = (date) => `${date.getFullYear()}. ${date.getMonth() + 1}. ${date.getDate()}.`;

function show(name) {
  for (const [key, section] of Object.entries(screens)) section.hidden = key !== name;
  window.scrollTo(0, 0);
  placeCourt();
  // 6-6. 배경 음악: 심문 곡은 질문이 뜰 때 건다(renderQuestion). 나머지 화면은 대기실 곡이다.
  // 판결문에서는 판결 가락이 끝난 뒤에 시작한다(대기실 곡이 이미 흐르고 있으면 그대로 둔다).
  if (name !== 'exam') sfx.setScene('lobby', name === 'verdict' ? VERDICT_TUNE_S : 0);
}

/* ───────── 6-6. 소리 ───────── */

// 소리를 낼 수 없는 기기나 꺼 둔 때에는 play · start · setScene이 아무 일도 하지 않는다.
const sfx = createSound({ enabled: getSound(), music: getMusic() });

// 이어지는 소리를 멈춘다.
function quiet(name) {
  state.loops[name]?.stop();
  state.loops[name] = null;
}

function renderSound() {
  for (const button of el.soundToggles) button.setAttribute('aria-pressed', String(sfx.isEnabled()));
  // 음악 버튼은 세 가지다(잔잔한 곡 · 긴박한 곡 · 꺼짐). 모양은 CSS가 data-music으로 가른다.
  const style = sfx.musicStyle();
  for (const button of el.musicToggles) {
    button.dataset.music = style;
    button.setAttribute('aria-pressed', String(style !== 'off'));
    button.setAttribute('aria-label', MUSIC_LABELS[style]);
    button.title = MUSIC_LABELS[style];
  }
}

function toggleSound() {
  const on = !sfx.isEnabled();
  sfx.setEnabled(on);
  setSound(on);
  renderSound();
  sfx.play('on'); // 켰을 때만 들린다
}

function toggleMusic() {
  const style = MUSIC_NEXT[sfx.musicStyle()];
  sfx.setMusic(style);
  setMusic(style);
  renderSound();
}

/* ───────── 9. 3D 법정 ───────── */

// 3D 장면. 불러오지 못했거나 WebGL을 못 쓰는 기기에서는 null로 남고, 2D 화면 그대로 동작한다.
let court = null;

// 지금 보이는 화면에 3D 자리가 있으면 캔버스를 그리로 옮기고, 없으면 거둔다.
// 3D로 선고하는 동안에는 막이 걷힐 때까지 선고 막에 둔다.
function placeCourt() {
  if (court === null) return;
  if (isStaged()) return;
  const screen = Object.values(screens).find((section) => !section.hidden);
  const slot = screen?.querySelector('.scene-slot') ?? null;
  if (slot) court.attach(slot);
  else court.detach();
}

// 선고 막이 3D 법정으로 떠 있는가
function isStaged() {
  return !el.ceremony.hidden && el.ceremony.classList.contains('is-staged');
}

// 첫 화면이 뜬 뒤에 Three.js와 장면을 불러온다.
async function loadCourt() {
  try {
    const { createCourt } = await import('./scene.js');
    // 3D의 판사봉이 받침에 닿는 순간에 소리를 맞춘다.
    court = createCourt({ still: reducedMotion.matches, onHit: (kind) => sfx.play(GAVEL_SOUNDS[kind]) });
  } catch {
    court = null;
  }
  if (court === null) return;
  document.documentElement.dataset.scene = 'on'; // 화면 배치가 3D 자리를 내어 준다
  court.setCase(state.item); // 불러오는 사이에 재판이 시작됐을 수도 있다
  placeCourt();
}

// 질문을 읽는 동안 법정(질문 카드)을 누르면 재판장이 판사봉을 내려친다.
function knockCourt() {
  if (state.phase !== 'asking') return;
  if (court?.knock()) buzz(18);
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

// 돈을 적는 칸: 숫자만 남기고 천 단위 쉼표를 넣는다. 커서는 숫자 기준으로 제자리에 둔다.
// 숫자가 아닌 글자가 섞여 있었으면 true를 돌려준다.
function formatMoneyInput(input, maxDigits) {
  const raw = input.value;
  const caret = input.selectionStart ?? raw.length;
  const digitsBeforeCaret = raw.slice(0, caret).replace(/\D/g, '').length;

  const digits = raw.replace(/\D/g, '').replace(/^0+/, '').slice(0, maxDigits);
  const formatted = digits ? formatWon(Number(digits)) : '';
  input.value = formatted;

  let position = 0;
  let seen = 0;
  while (position < formatted.length && seen < digitsBeforeCaret) {
    if (/\d/.test(formatted[position])) seen += 1;
    position += 1;
  }
  if (document.activeElement === input) input.setSelectionRange(position, position);

  return /[^\d,\s]/.test(raw);
}

function onPriceInput(event) {
  if (event.isComposing) return;
  state.priceBadChar = formatMoneyInput(el.price, PRICE_DIGITS);
  state.touched.price = true;
  renderEntry();
}

/* 시급(선택) */

const readWage = () => Number(el.wage.value.replace(/\D/g, '')) || null;

// 적는 대로 기억한다. 비우면 잊는다.
function onWageInput(event) {
  if (event.isComposing) return;
  state.wageBadChar = formatMoneyInput(el.wage, WAGE_DIGITS);
  setWage(readWage());
  renderWage();
}

function renderWage() {
  const wage = getWage();
  el.wageSummary.textContent = wage === null ? WAGE_ASK : `시급 ${formatWon(wage)}원 기억 중`;
  el.wageHelp.textContent = state.wageBadChar ? ERR_PRICE : WAGE_HINT;
  el.wageHelp.classList.toggle('is-error', state.wageBadChar);
  el.wage.setAttribute('aria-invalid', String(state.wageBadChar));
}

function toggleWage() {
  const open = el.wageField.hidden; // 접혀 있었으면 펼친다
  el.wageField.hidden = !open;
  el.wageToggle.setAttribute('aria-expanded', String(open));
  if (!open) return;
  el.wage.focus();
  el.wageHelp.scrollIntoView({ block: 'nearest' }); // 안내 글까지 하단 버튼 위로 올린다
}

// 기억해 둔 시급을 칸에 다시 적고 접어 둔다(처음 열 때와 새 재판을 시작할 때).
function restoreWage() {
  const wage = getWage();
  el.wage.value = wage === null ? '' : formatWon(wage);
  state.wageBadChar = false;
  el.wageField.hidden = true;
  el.wageToggle.setAttribute('aria-expanded', 'false');
  renderWage();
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
    sfx.play('error');
    state.touched = { name: true, price: true };
    renderEntry();
    (nameOk ? el.price : el.name).focus();
    return;
  }
  state.appeal = null;
  beginExam(readName(), readPrice());
}

// 6-4. 항소: 지금 떠 있는 판결문의 사건을 같은 물건으로 다시 심문한다. 사건당 한 번뿐이다.
function startAppeal() {
  const record = state.shown;
  if (record === null || record.appeal) return;
  state.appeal = record;
  beginExam(record.item, record.price);
}

// 심문을 첫 질문부터 시작한다(첫 재판과 항소심이 함께 쓴다).
function beginExam(item, price) {
  state.item = item;
  state.price = price;
  state.answers = QUESTIONS.map(() => null);
  state.step = 0;
  state.phase = 'asking';
  state.incident = planIncident();
  el.examCase.textContent = `${item} 구매 청구 · ${formatWon(price)}원`;
  court?.setCase(item);
  show('exam');
  renderQuestion();
  sfx.play(state.appeal ? 'appeal' : 'open');
}

function resetEntry() {
  el.form.reset(); // 시급 칸도 함께 비워지므로 아래에서 다시 적는다
  state.touched = { name: false, price: false };
  state.priceBadChar = false;
  renderEntry();
  restoreWage();
}

/* ───────── 심문 ───────── */

function renderQuestion() {
  sfx.setScene('exam'); // 이미 심문 곡이 흐르고 있으면 그대로 이어진다
  const question = QUESTIONS[state.step];
  el.progress.textContent = `${state.appeal ? '항소심' : '심문'} ${state.step + 1}/${QUESTIONS.length}`;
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
  court?.ask();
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
  court?.react(score);
  sfx.play(REACTION_SOUNDS[score]);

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
    if (state.appeal) {
      // 항소를 거둔다. 원래 판결문으로 돌아가고 항소 기회는 남는다.
      const record = state.appeal;
      state.appeal = null;
      showRecord(record);
      return;
    }
    show('entry');
    return;
  }
  state.step -= 1;
  renderQuestion();
}

/* ───────── 6-5. 돌발 상황: 증인 출석 · 방청석 소란 · 희귀 사건 ───────── */

// 재판을 시작할 때 일어날지, 어느 질문 뒤에 일어날지, 어떤 종류일지를 정한다. 판결에는 영향을 주지 않는다.
function planIncident(random = Math.random) {
  if (random() >= INCIDENT_CHANCE) return null;
  const step = Math.floor(random() * QUESTIONS.length);
  return { step, kind: pickIncidentKind(random), done: false, note: '' };
}

const incidentDue = () =>
  state.incident !== null && !state.incident.done && state.incident.step === state.step;

// 지금 그 종류의 돌발 상황에서 피고의 대응을 기다리는 중인가
const isActing = (kind) =>
  state.phase === 'incident' &&
  state.incident.kind === kind &&
  el.incident.classList.contains('is-acting');

// "잠깐!"과 사건 제목. 그동안 종류에 맞는 무대를 차려 둔다.
function startIncident() {
  const incident = state.incident;
  const { kind } = incident;
  state.phase = 'incident';
  incident.done = true; // [이전]으로 돌아가 다시 답해도 또 일어나지 않는다
  sfx.setScene(null); // 음악이 멎는다

  let title;
  let tape = '돌발 상황';
  delete el.incident.dataset.event;
  if (kind === 'witness') {
    const { key } = QUESTIONS[state.step];
    const witness = WITNESSES[key];
    incident.witness = witness.name;
    title = '증인이 출석했습니다';
    setStage(witness.id, `증인 · ${witness.name}`, `"${pickTestimony(key)}"`);
  } else if (kind === 'uproar') {
    incident.taps = 0;
    title = '방청석이 소란스럽습니다';
    renderUproar();
  } else {
    const event = pickRareEvent();
    incident.event = event;
    title = event.title;
    tape = '희귀 사건';
    el.incident.dataset.event = event.id;
    el.settle.textContent = event.action;
    setStage(event.id, event.tag, event.line);
  }

  el.incidentTitle.textContent = title;
  // 띠: 넓은 화면에서도 끊기지 않게 넉넉히 이어 붙인다(짝수 번이라야 매끄럽게 돈다).
  el.incidentTape.textContent = `${tape} · `.repeat(40);
  el.incidentStage.hidden = kind === 'uproar';
  el.uproar.hidden = kind !== 'uproar';
  el.object.hidden = kind !== 'witness';
  el.admit.hidden = kind !== 'witness';
  el.gavel.hidden = kind !== 'uproar';
  el.settle.hidden = kind !== 'rare';
  el.incidentRulingText.textContent = '';
  el.incident.dataset.kind = kind;
  delete el.incident.dataset.outcome;
  el.incident.style.setProperty('--choice-ms', `${INCIDENT_CHOICE_MS}ms`); // 남은 시간 막대와 맞춘다
  el.incident.className = 'incident is-intro';
  el.incident.hidden = false;
  screens.exam.inert = true; // 막 뒤의 심문 화면은 잠시 건드릴 수 없다

  buzz(60);
  sfx.play(incident.event?.id === 'blackout' ? 'powerDown' : 'sting'); // 정전은 "쾅" 대신 전기가 꺼진다
  state.incidentTimer = window.setTimeout(openResponse, INCIDENT_INTRO_MS);
}

// 증인석(희귀 사건에서는 불청객)과 말풍선
function setStage(who, tag, line) {
  el.witness.dataset.who = who;
  el.witnessName.textContent = tag;
  el.incidentQuoteText.textContent = line;
}

// 진동을 지원하는 휴대폰만 짧게 떤다. 화면을 한 번도 누르지 않았으면 브라우저가 막으므로 건너뛴다.
function buzz(pattern) {
  if (reducedMotion.matches || !navigator.vibrate) return;
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  navigator.vibrate(pattern);
}

// 무대가 열리고 피고의 대응을 기다린다.
function openResponse() {
  const incident = state.incident;
  el.incident.classList.replace('is-intro', 'is-acting');
  (incident.kind === 'uproar' ? el.gavel : el.incidentQuote).focus({ preventScroll: true });
  incident.openedAt = performance.now();
  state.skipAt = incident.openedAt + INCIDENT_GUARD_MS;
  // 움직임 줄이기 설정이면 남은 시간 막대가 보이지 않으므로 시간제한을 두지 않는다.
  state.incidentTimer = reducedMotion.matches ? null : window.setTimeout(timeUp, INCIDENT_CHOICE_MS);

  if (incident.kind === 'rare') sfx.play(RARE_SOUNDS[incident.event.id]);
  // 시간제한이 있으면 시계가 간다. 소란은 피고가 판사봉을 두드리는 소리로 채워지므로 뺀다.
  if (state.incidentTimer !== null && incident.kind !== 'uproar') {
    state.loops.clock = sfx.start('countdown', { seconds: INCIDENT_CHOICE_MS / 1000 });
  }
}

function timeUp() {
  const { kind } = state.incident;
  if (kind === 'witness') respond('silent');
  else if (kind === 'uproar') endUproar();
  else settle('missed');
}

// 증인 출석. 피고의 대응: object(이의) / admit(인정) / silent(시간 초과)
function respond(action) {
  if (!isActing('witness')) return;
  if (action !== 'silent' && performance.now() < state.skipAt) return;
  window.clearTimeout(state.incidentTimer);

  if (action === 'object') {
    // 증언 위에 "이의 있음!" 도장이 찍히고 화면이 흔들린다. 받아들여질지는 재판부 마음이다.
    const outcome = ruleObjection();
    el.incident.classList.replace('is-acting', 'is-objecting');
    el.incident.classList.add('has-objection');
    buzz([40, 30, 90]);
    quiet('clock');
    sfx.play('objection', { delay: OBJECTION_HIT_MS / 1000 });
    state.incidentTimer = window.setTimeout(() => ruleWitness(outcome), OBJECTION_MS);
  } else {
    ruleWitness(action === 'admit' ? 'admitted' : 'silent');
  }
}

function ruleWitness(outcome) {
  showRuling(outcome, {
    ruling: INCIDENT_OUTCOMES[outcome].ruling,
    note: incidentNote(state.incident.witness, outcome),
  });
}

// 방청석 소란. 판사봉을 한 번 두드린다.
function strike() {
  if (!isActing('uproar') || performance.now() < state.skipAt) return;
  const incident = state.incident;
  incident.taps += 1;
  renderUproar();

  // "탕!"은 두드릴 때마다 자리와 기울기를 조금씩 바꿔 튄다.
  el.bang.style.setProperty('--bang-x', `${Math.round(Math.random() * 70 - 35)}px`);
  el.bang.style.setProperty('--bang-tilt', `${Math.round(Math.random() * 28 - 14)}deg`);
  replay(el.gavel, 'is-struck');
  replay(el.uproar, 'is-hit');
  buzz(18);
  sfx.play('gavel');

  if (incident.taps >= UPROAR_TAPS) endUproar();
}

// 정숙 게이지와 방청석의 시끄러운 정도(--noise: 1이면 한창, 0이면 조용)
function renderUproar() {
  const { taps } = state.incident;
  const calm = Math.min(taps / UPROAR_TAPS, 1);
  el.incident.style.setProperty('--calm', calm);
  el.incident.style.setProperty('--noise', 1 - calm);
  el.uproarGauge.setAttribute('aria-valuenow', taps);
}

// 게이지가 가득 찼거나 시간이 다 됐다.
function endUproar() {
  if (!isActing('uproar')) return;
  window.clearTimeout(state.incidentTimer);
  const { taps, openedAt } = state.incident;
  const result = settleUproar(taps, performance.now() - openedAt);
  el.incident.style.setProperty('--noise', 0); // 누가 정리했든 방청석은 조용해진다
  showRuling(result.outcome, result, UPROAR_GUARD_MS);
}

// 희귀 사건. 버튼 하나로 수습한다: settled(피고가 누름) / missed(시간 초과)
function settle(outcome) {
  if (!isActing('rare')) return;
  if (outcome === 'settled' && performance.now() < state.skipAt) return;
  window.clearTimeout(state.incidentTimer);
  showRuling(outcome, state.incident.event[outcome]);
}

// 재판부의 정리 한 줄. 버튼이 있던 자리에 뜬다. note는 판결문의 특기 사항이 된다.
function showRuling(outcome, { ruling, note }, guardMs = SKIP_GUARD_MS) {
  state.incident.note = note;
  el.incident.dataset.outcome = outcome;
  el.incidentRulingText.textContent = ruling;
  el.incident.classList.remove('is-acting', 'is-objecting');
  el.incident.classList.add('is-ruling');
  el.incidentRuling.focus({ preventScroll: true });
  quiet('clock');
  sfx.play(state.incident.event?.id === 'blackout' ? 'powerUp' : RULING_SOUNDS[outcome]); // 정전은 불이 켜진다

  state.skipAt = performance.now() + guardMs;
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
  sfx.setScene(null); // 선고는 음악 없이 한다
  const result = judge(state.answers);

  // 판결을 보관함에 저장한다. 사건번호와 선고 시각은 저장소가 붙여 돌려준다.
  const draft = {
    item: state.item,
    price: state.price,
    answers: state.answers,
    ...result,
    closing: pickClosing(result.verdict),
    note: state.incident?.note ?? '', // 돌발 상황이 있었으면 특기 사항 한 줄
  };
  // 항소심이면 그 사건의 기록을 새 결과로 바꾼다. 그사이 기록이 지워졌으면 새 사건으로 남긴다.
  const record = (state.appeal && replaceCase(state.appeal.id, draft)) || addCase(draft);
  state.appeal = null;

  renderCard(record);
  if (reducedMotion.matches) {
    // 움직임 줄이기 설정이면 연출을 생략한다. 도장과 판결 소리만 낸다.
    sfx.play('stamp');
    sfx.play(record.verdict, { delay: 0.05 });
    revealCard();
  } else {
    playCeremony(record);
  }
}

function revealCard() {
  show('verdict');
  replay(el.card, 'is-revealed');
  sfx.play('paper');
  el.cardHead.focus({ preventScroll: true });
}

// 판결문에 적을 글. 화면의 카드와 저장하는 이미지가 같은 글을 쓴다.
function cardView(record) {
  const verdict = VERDICTS[record.verdict];
  // 시급을 기억하고 있으면 알바 시간도 함께 적는다. 다시 볼 때는 지금의 시급으로 계산한다.
  const wage = getWage();
  return {
    verdict: record.verdict,
    caseNo: record.caseNo,
    appeal: record.appeal === true, // 항소심 딱지
    title: `${record.item} 구매 청구`,
    price: `${formatWon(record.price)}원`,
    conversions: [
      convertFood(record.price).text,
      ...(wage === null ? [] : [convertWage(record.price, wage).text]),
    ],
    order: verdict.order,
    reason: reasonFor(record),
    note: record.note,
    closing: record.closing,
    date: new Date(record.createdAt),
    stamp: verdict.stamp,
    postscript: postscriptFor(record.item), // 추신(없으면 빈 글)
  };
}

function renderCard(record) {
  const view = cardView(record);
  const [food, hours = ''] = view.conversions;
  const { date } = view;
  state.shown = record;

  el.card.dataset.verdict = view.verdict;
  el.cardNo.textContent = view.caseNo;
  el.cardAppeal.hidden = !view.appeal;
  el.cardTitle.textContent = view.title;
  el.cardPrice.textContent = view.price;
  el.cardFood.textContent = food;
  el.cardWage.hidden = hours === '';
  el.cardWage.textContent = hours;
  el.cardOrder.textContent = view.order;
  el.cardReason.textContent = view.reason;
  el.cardIncident.hidden = !view.note;
  el.cardIncidentText.textContent = view.note;
  el.cardClosing.textContent = view.closing;
  el.cardDate.textContent = formatDate(date);
  el.cardDate.dateTime = `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  el.cardStamp.firstElementChild.textContent = view.stamp;
  el.cardStamp.setAttribute('aria-label', `도장: ${view.stamp}`);
  el.cardPs.hidden = !view.postscript;
  el.cardPs.textContent = view.postscript;
  // 항소는 사건당 한 번이다. 항소심 판결문에는 버튼 없이 안내만 남는다.
  el.appeal.hidden = view.appeal;
  el.appealNote.textContent = view.appeal ? APPEAL_DONE : APPEAL_ASK;
  notify(''); // 앞 판결문의 알림은 치운다
}

/* ───────── 8. 이미지 저장 ───────── */

// 공유 시트 → 다운로드 → 화면에 띄우기 순서로 넘긴다.
async function saveImage() {
  if (state.shown === null || state.saving) return;
  state.saving = true;
  el.save.setAttribute('aria-disabled', 'true');
  sfx.play('shutter');
  try {
    const view = cardView(state.shown);
    const blob = makeCardImage(view);
    const result = await deliverImage(blob, `살까말까재판소-${view.caseNo}.png`);
    if (result === 'downloaded') notify(MSG_DOWNLOADED);
    if (result === 'unsupported') openShot(blob);
  } catch {
    notify(MSG_IMAGE_FAILED);
  } finally {
    state.saving = false;
    el.save.setAttribute('aria-disabled', 'false');
  }
}

// 하단 버튼 위에 잠깐 뜨는 알림. 빈 글이면 치운다.
function notify(message) {
  window.clearTimeout(state.toastTimer);
  el.saveStatus.textContent = message;
  state.toastTimer = message ? window.setTimeout(() => notify(''), TOAST_MS) : null;
}

// 공유도 다운로드도 안 되는 기기: 이미지를 띄우고 길게 눌러 저장하게 한다.
function openShot(blob) {
  state.shotUrl = URL.createObjectURL(blob);
  el.shotImage.src = state.shotUrl;
  el.shot.hidden = false;
  screens.verdict.inert = true;
  el.shotTitle.focus({ preventScroll: true });
}

function closeShot() {
  if (el.shot.hidden) return;
  el.shot.hidden = true;
  el.shotImage.removeAttribute('src');
  URL.revokeObjectURL(state.shotUrl);
  state.shotUrl = null;
  screens.verdict.inert = false;
  el.save.focus({ preventScroll: true });
}

// 약 4초: 물건의 최후 변론(약 2.6초, 누르면 넘어감) → 선고(약 1.5초)
// 판결문은 막이 걷힐 때 보여 준다. 그 전에는 심문 화면이 막 뒤에 있다.
// 3D를 쓸 수 있으면 같은 차례를 3D 법정이 보여 준다(변론 plead → 판사봉 sentence → 판결 rule).
function playCeremony(record) {
  // 보통은 물건의 최후 변론이고, 1,000원 이하면 재판부가 대신 한마디 한다(6-4).
  const words = lastWords(record.item, record.price);
  el.pleaWho.textContent = words.who;
  el.pleaQuote.textContent = `"${words.quote}"`;
  el.ceremonyStamp.textContent = VERDICTS[record.verdict].stamp;
  el.ceremony.style.setProperty('--plea-ms', `${PLEA_MS}ms`); // 남은 시간 막대와 맞춘다
  el.ceremony.dataset.verdict = record.verdict; // 도장이 찍힐 때부터 판결별 분위기가 드러난다
  el.ceremony.className = 'ceremony is-plea';
  el.ceremony.classList.toggle('is-remark', words.byCourt);
  el.ceremony.hidden = false;
  // 3D를 쓸 수 있으면 막 전체가 법정이 되고(9번), 못 쓰면 2D 그림으로 선고한다.
  if (court?.attach(el.ceremonyStage)) {
    el.ceremony.classList.add('is-staged');
    court.plead(words.byCourt);
  } else {
    placeCourt(); // 캔버스를 제자리로 돌린다
  }

  // 북 연타가 선고를 기다린다. 재판부의 한마디는 헛기침으로 시작한다.
  if (words.byCourt) sfx.play('ahem');
  state.loops.roll = sfx.start('drumroll', { seconds: PLEA_MS / 1000 });

  state.skipAt = performance.now() + SKIP_GUARD_MS;
  state.pleaTimer = window.setTimeout(pronounce, PLEA_MS);
}

// "판결을 선고합니다"(판사봉) → 도장 → 판결문 카드
function pronounce() {
  if (state.pleaTimer === null) return;
  window.clearTimeout(state.pleaTimer);
  state.pleaTimer = null;

  const { verdict } = el.ceremony.dataset;
  const staged = isStaged();
  const stampEnd = GAVEL_MS + STAMP_MS[verdict] + (staged ? STAGE_MS : 0);
  el.ceremony.classList.replace('is-plea', 'is-on');
  quiet('roll');
  // 판사봉 소리: 3D는 장면이 닿는 순간을 알려 주고(loadCourt의 onHit), 2D는 그림의 박자에 맞춘다.
  if (staged) court.sentence();
  else sfx.play('gavelBig', { delay: GAVEL_HIT_MS / 1000 });
  window.setTimeout(() => {
    el.ceremony.classList.add('is-stamp');
    if (staged) court.rule(verdict);
    const [stampAt, tuneAt] = VERDICT_SOUND_MS[verdict];
    sfx.play('stamp', { delay: stampAt / 1000 });
    sfx.play(verdict, { delay: tuneAt / 1000 });
  }, GAVEL_MS);
  window.setTimeout(() => {
    el.ceremony.classList.add('is-out');
    revealCard();
  }, stampEnd);
  window.setTimeout(() => {
    el.ceremony.hidden = true;
    placeCourt(); // 선고 막에 있던 3D를 거둔다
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
  const saved = renderArchive();
  show('archive');
  el.archiveTitle.focus({ preventScroll: true });
  sfx.play('drawer');
  if (saved > 0) sfx.play('coin', { delay: 0.34 }); // 아낀 돈이 있으면 동전 소리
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
  return saved;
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
    part('case-meta', `${record.caseNo}${record.appeal ? ' 항소심' : ''} · ${formatDate(date)}`),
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
  sfx.play('tear');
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
el.wage.addEventListener('input', onWageInput);
el.wageToggle.addEventListener('click', toggleWage);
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
el.bench.addEventListener('click', knockCourt);
el.object.addEventListener('click', () => respond('object'));
el.admit.addEventListener('click', () => respond('admit'));
// 판사봉은 손가락이 닿는 순간 내려친다. 키보드로 누른 경우(detail 0)는 click으로 받는다.
el.gavel.addEventListener('pointerdown', (event) => {
  if (event.button === 0) strike();
});
el.gavel.addEventListener('click', (event) => {
  if (event.detail === 0) strike();
});
el.settle.addEventListener('click', () => settle('settled'));
el.incident.addEventListener('click', skipRuling);
el.ceremony.addEventListener('click', skipPlea);
document.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' || event.key === ' ' || event.key === 'Escape') {
    skipRuling();
    skipPlea();
  }
  if (event.key === 'Escape') closeShot();
});
el.again.addEventListener('click', retry);
el.appeal.addEventListener('click', startAppeal);

// 6-6. 소리: 브라우저는 화면을 누른 뒤에만 소리를 허락하므로 누를 때마다 깨운다.
for (const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) {
  window.addEventListener(type, sfx.wake, { capture: true, passive: true });
}
el.soundToggles.forEach((button) => button.addEventListener('click', toggleSound));
el.musicToggles.forEach((button) => button.addEventListener('click', toggleMusic));
document.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (button && !button.matches(OWN_SOUND)) sfx.play('tap');
});
el.save.addEventListener('click', saveImage);
el.shotClose.addEventListener('click', closeShot);

el.archiveOpen.addEventListener('click', openArchive);
el.cardArchive.addEventListener('click', () => {
  resetEntry(); // 끝난 재판의 입력은 비워 둔다
  openArchive();
});
el.archiveHome.addEventListener('click', () => show('entry'));
el.archiveClear.addEventListener('click', askClear);
el.archiveYes.addEventListener('click', confirmClear);
el.archiveNo.addEventListener('click', cancelClear);

renderEntry();
restoreWage();
renderSound();
sfx.setScene('lobby'); // 화면을 처음 누르면 대기실 곡이 시작한다

// 3D는 급하지 않다. 화면이 다 뜨고 한가할 때 불러온다.
reducedMotion.addEventListener('change', () => court?.setStill(reducedMotion.matches));
const whenIdle = window.requestIdleCallback ?? ((task) => window.setTimeout(task, 300));
const startCourt = () => whenIdle(loadCourt, { timeout: 1500 });
if (document.readyState === 'complete') startCourt();
else window.addEventListener('load', startCourt, { once: true });
