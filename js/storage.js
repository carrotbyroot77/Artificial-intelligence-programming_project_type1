// localStorage 읽기·쓰기(PLAN.md 7번). 키 하나(salmal.v1)에 JSON으로 저장한다({ wage, sound, music, seq, cases }).
// 읽기에 실패하거나 데이터가 깨져 있어도 앱이 멈추지 않게 빈 상태로 돌아간다.
import { QUESTIONS } from './judge.js';

const KEY = 'salmal.v1';
const MAX_CASES = 100;
const NAME_MAX = 20;
const PRICE_MAX = 99_999_999;
export const WAGE_MAX = 9_999_999; // 시급(원)
const VERDICT_VALUES = ['allow', 'hold', 'reject'];
const QUESTION_KEYS = QUESTIONS.map((q) => q.key);

// 배경 음악(6-6): 잔잔한 곡 · 긴박한 곡 · 꺼짐
const MUSIC_STYLES = ['calm', 'tense', 'off'];

const emptyStore = () => ({ wage: null, sound: true, music: 'calm', seq: 0, cases: [] });

// 저장소에 쓰지 못했을 때만 쓰는 임시 보관. 화면을 닫으면 사라진다.
let fallback = null;

const isText = (value) => typeof value === 'string';
const isWholeBetween = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

function makeId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

// 사건 하나를 검사해 쓸 수 있는 모양으로 돌려준다. 깨져 있으면 null.
function cleanCase(raw) {
  if (raw === null || typeof raw !== 'object') return null;

  const item = isText(raw.item) ? raw.item.trim() : '';
  const answersOk =
    Array.isArray(raw.answers) &&
    raw.answers.length === QUESTION_KEYS.length &&
    raw.answers.every((a) => a === 0 || a === 1 || a === 2);
  const ok =
    isText(raw.caseNo) &&
    raw.caseNo !== '' &&
    item !== '' &&
    [...item].length <= NAME_MAX &&
    isWholeBetween(raw.price, 1, PRICE_MAX) &&
    answersOk &&
    isWholeBetween(raw.score, 0, QUESTION_KEYS.length * 2) &&
    VERDICT_VALUES.includes(raw.verdict) &&
    QUESTION_KEYS.includes(raw.weakest) &&
    QUESTION_KEYS.includes(raw.strongest) &&
    isText(raw.closing) &&
    isText(raw.createdAt) &&
    !Number.isNaN(Date.parse(raw.createdAt));
  if (!ok) return null;

  return {
    id: isText(raw.id) && raw.id !== '' ? raw.id : makeId(),
    caseNo: raw.caseNo,
    item,
    price: raw.price,
    answers: [...raw.answers],
    score: raw.score,
    verdict: raw.verdict,
    weakest: raw.weakest,
    strongest: raw.strongest,
    closing: raw.closing,
    note: isText(raw.note) ? raw.note : '',
    appeal: raw.appeal === true, // 항소심 결과로 바뀐 기록(6-4). 예전 기록에는 값이 없다
    createdAt: raw.createdAt,
  };
}

// 저장된 값 전체를 검사한다. 전체가 깨졌으면 빈 상태, 사건 하나만 깨졌으면 그 사건만 버린다.
function cleanStore(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return emptyStore();

  const cases = Array.isArray(raw.cases)
    ? raw.cases.map(cleanCase).filter(Boolean).slice(-MAX_CASES)
    : [];
  const seq = isWholeBetween(raw.seq, 0, Number.MAX_SAFE_INTEGER) ? raw.seq : 0;
  const wage = isWholeBetween(raw.wage, 1, WAGE_MAX) ? raw.wage : null;

  // 효과음(6-6): 끈 적이 없으면 켠 것으로 본다
  const sound = raw.sound !== false;
  // 배경 음악(6-6): 고른 적이 없으면 잔잔한 곡이다. 예전에는 켬(true) · 끔(false)으로 저장했다
  const music = raw.music === false ? 'off' : MUSIC_STYLES.includes(raw.music) ? raw.music : 'calm';

  // 순번이 사건 수보다 작으면 사건번호가 겹칠 수 있으므로 맞춘다.
  return { wage, sound, music, seq: Math.max(seq, cases.length), cases };
}

function read() {
  // 마지막 쓰기에 실패했다면 저장소보다 임시 보관이 최신이다.
  if (fallback !== null) return JSON.parse(JSON.stringify(fallback));

  let text;
  try {
    text = globalThis.localStorage.getItem(KEY);
  } catch {
    return emptyStore(); // 저장소를 쓸 수 없는 환경
  }
  if (text === null) return emptyStore();
  try {
    return cleanStore(JSON.parse(text));
  } catch {
    return emptyStore(); // JSON이 깨져 있다
  }
}

function write(store) {
  try {
    globalThis.localStorage.setItem(KEY, JSON.stringify(store));
    fallback = null;
    return true;
  } catch {
    fallback = store; // 용량 초과나 사생활 보호 모드: 이 화면이 열려 있는 동안만 기억한다
    return false;
  }
}

// 2026-11-27T10:30:00+09:00 처럼 그 지역의 시각과 시차를 함께 적는다.
function toLocalIso(date) {
  const pad = (n) => String(Math.trunc(Math.abs(n))).padStart(2, '0');
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` +
    `${sign}${pad(offset / 60)}:${pad(offset % 60)}`
  );
}

/** 저장된 사건 전부. 오래된 것부터 차례로 들어 있다. */
export function listCases() {
  return read().cases;
}

/**
 * 새 판결을 저장하고, 사건번호와 선고 시각이 붙은 기록을 돌려준다.
 * draft: { item, price, answers, score, verdict, weakest, strongest, closing, note }
 * 기록에는 id, caseNo, appeal(항소심 여부), createdAt이 더 붙는다.
 */
export function addCase(draft, now = new Date()) {
  const store = read();
  store.seq += 1;

  const record = {
    id: makeId(),
    caseNo: `${now.getFullYear()}지름${String(store.seq).padStart(4, '0')}`,
    item: draft.item,
    price: draft.price,
    answers: [...draft.answers],
    score: draft.score,
    verdict: draft.verdict,
    weakest: draft.weakest,
    strongest: draft.strongest,
    closing: draft.closing,
    note: draft.note ?? '',
    appeal: false,
    createdAt: toLocalIso(now),
  };

  store.cases = [...store.cases, record].slice(-MAX_CASES); // 100건을 넘으면 오래된 것부터 지운다
  write(store);
  return record;
}

/**
 * 항소심(PLAN.md 6-4): 그 사건의 기록을 새 결과로 바꾸고 맨 뒤(최신)로 옮긴다. 사건번호는 그대로다.
 * 바뀐 기록을 돌려준다. 그 사건이 없으면(그사이 지워졌으면) null.
 */
export function replaceCase(id, draft, now = new Date()) {
  const store = read();
  const old = store.cases.find((record) => record.id === id);
  if (!old) return null;

  const record = {
    ...old,
    answers: [...draft.answers],
    score: draft.score,
    verdict: draft.verdict,
    weakest: draft.weakest,
    strongest: draft.strongest,
    closing: draft.closing,
    note: draft.note ?? '',
    appeal: true,
    createdAt: toLocalIso(now),
  };

  store.cases = [...store.cases.filter((other) => other.id !== id), record];
  write(store);
  return record;
}

/** 사건 목록과 순번을 처음으로 돌린다. 시급과 소리 설정은 지우지 않는다. */
export function clearCases() {
  const store = read();
  write({ ...store, seq: 0, cases: [] });
}

/** 기억해 둔 시급(원). 없으면 null */
export function getWage() {
  return read().wage;
}

/** 시급을 기억한다. 1~9,999,999의 정수가 아니면 잊는다(null). 기억한 값을 돌려준다. */
export function setWage(value) {
  const store = read();
  store.wage = isWholeBetween(value, 1, WAGE_MAX) ? value : null;
  write(store);
  return store.wage;
}

/** 효과음을 켜 두었는가(PLAN.md 6-6). 고른 적이 없으면 켜져 있다. */
export function getSound() {
  return read().sound;
}

/** 효과음을 켜거나 끈 것을 기억한다. */
export function setSound(value) {
  const store = read();
  store.sound = value !== false;
  write(store);
  return store.sound;
}

/** 고른 배경 음악(PLAN.md 6-6): 'calm' 잔잔한 곡 · 'tense' 긴박한 곡 · 'off' 꺼짐. 고른 적이 없으면 'calm' */
export function getMusic() {
  return read().music;
}

/** 고른 배경 음악을 기억한다. */
export function setMusic(value) {
  const store = read();
  store.music = MUSIC_STYLES.includes(value) ? value : 'calm';
  write(store);
  return store.music;
}

/** 보관함 상단의 요약: 기각으로 아낀 돈과 판결별 건수 */
export function summarize(cases = listCases()) {
  const counts = { allow: 0, hold: 0, reject: 0 };
  let saved = 0;
  for (const record of cases) {
    counts[record.verdict] += 1;
    if (record.verdict === 'reject') saved += record.price;
  }
  return { saved, counts, total: cases.length };
}
