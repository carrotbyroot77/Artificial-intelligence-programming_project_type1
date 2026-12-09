// 판결 규칙(순수 함수)과 문구. 문구는 PLAN.md 3-2, 4, 5, 6번 그대로다.

// 선택지의 순서가 곧 점수다(0점, 1점, 2점).
export const QUESTIONS = [
  {
    key: 'need',
    label: '필요',
    text: '피고, 이 물건이 없으면 당장 무슨 일이 생깁니까?',
    options: ['아무 일도 없습니다', '조금 불편합니다', '일상이 멈춥니다'],
  },
  {
    key: 'duplicate',
    label: '중복',
    text: '집에 비슷한 물건이 이미 있습니까?',
    options: ['있고 멀쩡합니다', '있지만 낡았습니다', '없습니다'],
  },
  {
    key: 'usage',
    label: '사용',
    text: '한 달 뒤 이 물건은 어디에 있겠습니까?',
    options: ['서랍 속', '가끔 꺼내 씁니다', '매일 손에 있습니다'],
  },
  {
    key: 'maturity',
    label: '숙성',
    text: '이 물건을 언제부터 알고 지냈습니까?',
    options: ['방금 만났습니다', '며칠 됐습니다', '한 달 넘게 지켜봤습니다'],
  },
  {
    key: 'wallet',
    label: '지갑',
    text: '결제 후 통장 잔고를 볼 자신이 있습니까?',
    options: ['못 봅니다', '실눈 뜨고 봅니다', '당당합니다'],
  },
];

// 6-1. 방청석 반응: REACTIONS[질문 key][점수]
export const REACTIONS = {
  need: ['방청석에서 웃음이 터집니다', '방청석이 고개를 갸웃합니다', '방청석이 숙연해집니다'],
  duplicate: ['"또?" 하는 소리가 들립니다', '방청석이 수군거립니다', '방청석이 고개를 끄덕입니다'],
  usage: ['누군가 서랍 닫는 시늉을 합니다', '방청석이 반신반의합니다', '방청석이 감탄합니다'],
  maturity: ['방청석에서 "헉" 소리가 납니다', '방청석이 술렁입니다', '방청석이 박수를 칩니다'],
  wallet: ['방청석에서 한숨이 새어 나옵니다', '누군가 실눈을 뜹니다', '방청석이 부러워합니다'],
};

// 6-2. 치킨 환산: 재판소 기준가. 비싼 단위부터 맞춰 본다.
const FOOD_UNITS = [
  { name: '치킨', counter: '마리', price: 20000 },
  { name: '아메리카노', counter: '잔', price: 4500 },
  { name: '삼각김밥', counter: '개', price: 1200 },
];

/** 가격을 먹을 것 단위로 바꾼다. 예: 389000 → "치킨 19.5마리 분량" */
export function convertFood(price) {
  const unit = FOOD_UNITS.find((u) => price >= u.price) ?? FOOD_UNITS[FOOD_UNITS.length - 1];
  // 소수 첫째 자리까지. 정수 계산으로 반올림해 19.45가 19.4로 깎이지 않게 한다.
  const amount = Math.round((price * 10) / unit.price) / 10;
  const shown = amount.toLocaleString('ko-KR', { maximumFractionDigits: 1 });
  return { name: unit.name, amount, text: `${unit.name} ${shown}${unit.counter} 분량` };
}

/** 가격을 일한 시간으로 바꾼다(가격 ÷ 시급, 소수 첫째 자리까지). 예: (389000, 10000) → "알바 38.9시간 분량" */
export function convertWage(price, wage) {
  const hours = Math.round((price * 10) / wage) / 10;
  const shown = hours.toLocaleString('ko-KR', { maximumFractionDigits: 1 });
  return { hours, text: `알바 ${shown}시간 분량` };
}

// 6-3. 물건의 최후 변론
export const LAST_PLEAS = [
  '저 진짜 매일 쓰일 자신 있습니다.',
  '서랍만은 안 됩니다, 재판장님.',
  '저는 그저 장바구니에 담겼을 뿐입니다.',
  '할인은 오늘까지입니다. 참고만 해 주십시오.',
  '피고가 먼저 저를 검색했습니다.',
];

export function pickPlea(random = Math.random) {
  return LAST_PLEAS[Math.floor(random() * LAST_PLEAS.length)];
}

// 6-4. 이스터에그 둘
const CHEAP_PRICE = 1000; // 이 가격 이하면 물건 대신 재판부가 한마디 한다
const CHEAP_REMARK = '이 정도는 그냥 사라고 하고 싶지만, 절차는 절차입니다.';
const POSTSCRIPT_WORD = '치킨';
const POSTSCRIPT = '추신: 재판부도 치킨을 좋아합니다.';

/**
 * 판결 직전의 한마디. 보통은 물건의 최후 변론이고, 1,000원 이하면 재판부의 한마디다.
 * 돌려주는 값: { who(누구의 말인지), quote, byCourt(재판부의 말이면 true) }
 */
export function lastWords(item, price, random = Math.random) {
  if (price <= CHEAP_PRICE) return { who: '재판부의 한마디:', quote: CHEAP_REMARK, byCourt: true };
  return { who: `${item}의 최후 변론:`, quote: pickPlea(random), byCourt: false };
}

/** 판결문 끝의 추신. 물건 이름에 "치킨"이 없으면 빈 글 */
export function postscriptFor(item) {
  return item.includes(POSTSCRIPT_WORD) ? POSTSCRIPT : '';
}

// 6-5. 돌발 상황. 판결(judge)에는 영향을 주지 않고, 판결문의 특기 사항 한 줄로만 남는다.
/** 종류 고르기: 10번 중 증인 출석 6번, 방청석 소란 3번, 희귀 사건 1번꼴 */
export function pickIncidentKind(random = Math.random) {
  const roll = random();
  if (roll < 0.6) return 'witness';
  if (roll < 0.9) return 'uproar';
  return 'rare';
}

// 증인 출석. WITNESSES[질문 key]
export const WITNESSES = {
  need: {
    id: 'receipt',
    name: '영수증',
    lines: [
      "지난달에도 '이것만 있으면 된다'는 말을 들었습니다.",
      '피고는 저를 받자마자 구겨서 버립니다. 떳떳하면 왜 그러겠습니까.',
      "'꼭 필요해서 샀다'던 물건들, 제가 다 기억합니다.",
    ],
  },
  duplicate: {
    id: 'drawer',
    name: '서랍',
    lines: [
      '비슷한 물건이 제 안에서 아직 근무 중입니다.',
      '저는 이미 만석입니다. 더 넣을 자리가 없습니다.',
      '피고는 저를 마지막으로 열어 본 날도 기억 못 합니다.',
    ],
  },
  usage: {
    id: 'calendar',
    name: '달력',
    lines: [
      "피고의 '매일'은 보통 사흘을 넘기지 못했습니다.",
      '작년 이맘때 산 물건의 행방을 저는 알고 있습니다.',
      '한 달 뒤 날짜에 동그라미를 쳐 두겠습니다. 그때 다시 봅시다.',
    ],
  },
  maturity: {
    id: 'cart',
    name: '장바구니',
    lines: [
      '피고는 어젯밤 새벽 두 시에 저를 열었습니다.',
      '저한테 담긴 물건이 이것 하나가 아닙니다.',
      '피고는 담았다 뺐다를 벌써 세 번 반복했습니다.',
    ],
  },
  wallet: {
    id: 'bankbook',
    name: '통장',
    lines: [
      '저는 월말마다 숨이 찹니다, 재판장님.',
      '피고는 저를 보고 한숨 쉰 지 사흘도 안 됐습니다.',
      '저를 확인하지 않는다고 제가 늘어나는 것은 아닙니다.',
    ],
  },
};

/** 방금 답한 질문에 맞는 증인의 증언 3개 중 하나 */
export function pickTestimony(key, random = Math.random) {
  const { lines } = WITNESSES[key];
  return lines[Math.floor(random() * lines.length)];
}

// 피고의 대응별 재판부의 정리(ruling)와 판결문 특기 사항(note)
export const INCIDENT_OUTCOMES = {
  sustained: {
    ruling: '이의를 받아들입니다. 증언은 기록에서 지웁니다.',
    note: '피고의 이의가 받아들여져 증언은 기록에서 지워졌다.',
  },
  overruled: {
    ruling: '이의를 기각합니다. 증언은 기록에 남깁니다.',
    note: '피고가 이의를 제기하였으나 기각되었다.',
  },
  admitted: {
    ruling: '순순히 인정하는군요. 기록에 남깁니다.',
    note: '피고는 증언을 순순히 인정하였다.',
  },
  silent: {
    ruling: '침묵은 인정으로 봅니다. 기록에 남깁니다.',
    note: '피고는 끝내 입을 열지 못하였다.',
  },
};

/** 이의가 받아들여질지는 반반이다. */
export function ruleObjection(random = Math.random) {
  return random() < 0.5 ? 'sustained' : 'overruled';
}

/** 판결문에 적는 특기 사항 한 줄 */
export function incidentNote(witnessName, outcome) {
  return `증인 ${witnessName} 출석. ${INCIDENT_OUTCOMES[outcome].note}`;
}

// 방청석 소란: 판사봉을 이만큼 두드리면 정숙 게이지가 가득 찬다
export const UPROAR_TAPS = 12;

/**
 * 소란의 결과. taps: 두드린 횟수, ms: 12번을 채우는 데 걸린 시간
 * 반환값: { outcome, ruling(재판부의 정리), note(판결문 특기 사항) }
 */
export function settleUproar(taps, ms = 0) {
  if (taps >= UPROAR_TAPS) {
    const seconds = (Math.max(ms, 100) / 1000).toFixed(1);
    return {
      outcome: 'calmed',
      ruling: '조용해졌군요. 판사봉은 돌려주십시오.',
      note: `방청석 소란. 피고가 판사봉 ${UPROAR_TAPS}연타로 ${seconds}초 만에 가라앉혔다.`,
    };
  }
  if (taps > 0) {
    return {
      outcome: 'failed',
      ruling: '그 손목으로는 안 됩니다. 재판부가 정리합니다.',
      note: `방청석 소란. 피고가 판사봉을 ${taps}번 두드렸으나 역부족이었다.`,
    };
  }
  return {
    outcome: 'idle',
    ruling: '피고도 구경만 합니까. 재판부가 정리합니다.',
    note: '방청석 소란. 피고는 구경만 하였다.',
  };
}

// 희귀 사건: 버튼 하나로 수습한다. settled(피고가 누름) / missed(시간 초과)
export const RARE_EVENTS = [
  {
    id: 'cat',
    title: '고양이가 난입했습니다',
    line: '"야옹."',
    tag: '난입 · 고양이',
    action: '정중히 내보낸다',
    settled: {
      ruling: '귀엽지만 방청은 조용히 해야 합니다. 재판을 계속합니다.',
      note: '심문 도중 고양이가 난입하였으나 피고가 정중히 내보냈다.',
    },
    missed: {
      ruling: '피고가 넋을 놓아 재판부가 직접 내보냈습니다.',
      note: '심문 도중 고양이가 난입하였고, 피고는 넋을 놓고 바라보았다.',
    },
  },
  {
    id: 'blackout',
    title: '법정에 불이 나갔습니다',
    line: '어둠 속에서 결제 창 여는 소리가 납니다.',
    tag: '정전',
    action: '불을 켠다',
    settled: {
      ruling: '어둠을 틈타 결제하지 않았기를 바랍니다. 재판을 계속합니다.',
      note: '심문 도중 정전이 있었으나 피고가 불을 켰다.',
    },
    missed: {
      ruling: '불은 재판부가 켰습니다. 그사이 결제하지 않았기를 바랍니다.',
      note: '심문 도중 정전이 있었고, 피고는 어둠 속에서 가만히 있었다.',
    },
  },
  {
    id: 'courier',
    title: '택배 기사가 들어왔습니다',
    line: '"주문하신 분 계십니까?"',
    tag: '방문 · 택배 기사',
    action: '아직 안 샀습니다',
    settled: {
      ruling: '아직 판결 전입니다. 택배 기사는 돌려보냅니다.',
      note: '심문 도중 택배 기사가 찾아왔으나 피고가 돌려보냈다.',
    },
    missed: {
      ruling: '대답이 없군요. 벌써 주문한 것은 아니기를 바랍니다.',
      note: '심문 도중 택배 기사가 찾아왔고, 피고는 대답하지 못하였다.',
    },
  },
];

export function pickRareEvent(random = Math.random) {
  return RARE_EVENTS[Math.floor(random() * RARE_EVENTS.length)];
}

export const VERDICTS = {
  allow: {
    name: '구매 허가',
    stamp: '허가',
    order: '피고의 구매를 허가한다.',
    closings: [
      '당당하게 결제하십시오.',
      '이 소비는 무죄입니다.',
      '택배를 기다릴 자격이 인정됩니다.',
    ],
  },
  hold: {
    name: '24시간 보류',
    stamp: '보류',
    order: '피고의 구매를 24시간 보류한다.',
    closings: [
      '하루 뒤에도 생각나면 다시 오십시오.',
      '장바구니에서 하룻밤 재우십시오.',
      '내일의 피고에게 판단을 넘깁니다.',
    ],
  },
  reject: {
    name: '기각',
    stamp: '기각',
    order: '피고의 구매 청구를 기각한다.',
    closings: [
      '장바구니를 비우고 귀가하십시오.',
      '이 돈은 미래의 피고가 감사히 쓰겠습니다.',
      '결제 창을 닫으십시오. 이상입니다.',
    ],
  },
};

// 보류·기각일 때의 이유(weakest 기준)
const REASONS_WEAK = {
  need: '피고는 이 물건 없이도 일상이 무사히 굴러감을 스스로 인정하였다.',
  duplicate: '피고의 집에는 같은 역할을 하는 물건이 이미 근무 중이다.',
  usage: '이 물건은 한 달 안에 서랍으로 발령 날 가능성이 높다.',
  maturity: '피고와 이 물건은 아직 서로를 충분히 알지 못한다. 설렘과 필요는 구별되어야 한다.',
  wallet: '피고는 결제 후 통장 잔고를 똑바로 바라볼 자신이 없다고 진술하였다.',
};

// 허가일 때의 이유(strongest 기준)
const REASONS_STRONG = {
  need: '이 물건이 없으면 피고의 일상이 멈춘다는 점이 인정된다.',
  duplicate: '피고의 집에는 이 물건을 대신할 것이 없다.',
  usage: '이 물건은 매일 피고의 손에 있을 것으로 보인다.',
  maturity: '피고는 한 달 넘게 이 물건을 지켜보았다. 충동이 아니라 숙고다.',
  wallet: '피고는 결제 후에도 통장 앞에 당당하다.',
};

// 동점일 때 먼저 고르는 순서
const WEAKEST_ORDER = ['wallet', 'maturity', 'duplicate', 'need', 'usage'];
const STRONGEST_ORDER = ['need', 'usage', 'maturity', 'duplicate', 'wallet'];

const KEYS = QUESTIONS.map((q) => q.key);

/**
 * 답변 5개(각 0·1·2)를 받아 판결을 낸다.
 * 7점 이상 허가 / 4~6점 보류 / 3점 이하 기각.
 * 예외: 숙성(Q4)이나 지갑(Q5)이 0점이면 허가 대신 보류.
 */
export function judge(answers) {
  const valid =
    Array.isArray(answers) &&
    answers.length === KEYS.length &&
    answers.every((a) => a === 0 || a === 1 || a === 2);
  if (!valid) {
    throw new TypeError('answers는 0·1·2로 이루어진 길이 5의 배열이어야 한다');
  }

  const byKey = Object.fromEntries(KEYS.map((key, i) => [key, answers[i]]));
  const score = answers.reduce((sum, a) => sum + a, 0);

  let verdict = score >= 7 ? 'allow' : score >= 4 ? 'hold' : 'reject';
  if (verdict === 'allow' && (byKey.maturity === 0 || byKey.wallet === 0)) {
    verdict = 'hold';
  }

  const min = Math.min(...answers);
  const max = Math.max(...answers);
  const weakest = WEAKEST_ORDER.find((key) => byKey[key] === min);
  const strongest = STRONGEST_ORDER.find((key) => byKey[key] === max);

  return { score, verdict, weakest, strongest };
}

/** 판결 결과에 맞는 "이유" 문장 */
export function reasonFor({ verdict, weakest, strongest }) {
  return verdict === 'allow' ? REASONS_STRONG[strongest] : REASONS_WEAK[weakest];
}

/** 판결별 맺음 멘트 3개 중 하나 */
export function pickClosing(verdict, random = Math.random) {
  const list = VERDICTS[verdict].closings;
  return list[Math.floor(random() * list.length)];
}
