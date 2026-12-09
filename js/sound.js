// 소리(PLAN.md 6-6). 소리 파일 없이 Web Audio로 그 자리에서 만들어 낸다.
//
// createSound({ enabled })가 돌려주는 것
//   wake()             화면을 누를 때마다 부른다. 브라우저는 누른 뒤에만 소리를 허락한다
//   play(이름, 옵션)    한 번 나고 끝나는 소리. 옵션의 delay(초)만큼 늦출 수 있다
//   start(이름, 옵션)   멈출 때까지 이어지는 소리. { stop(), level(0~1) }을 돌려준다(못 내면 null)
//   setEnabled(켬) · isEnabled()
//
// 소리 하나하나는 아래 VOICES에 있다. 모두 (rig, 시작 시각, 옵션)을 받는 함수다.

const MASTER = 0.7; // 전체 크기
const HALL_SECONDS = 1.3; // 법정의 울림이 남는 시간
const CURVE_RATE = 500; // 잘게 끊어 치는 소리의 크기 곡선: 1초에 점 500개
const WAKE_GRACE_MS = 250; // 깨우는 중에 부탁받은 소리를 받아 주는 시간

/* ───────── 재료 ───────── */

// 잡음 2초. 박수 · 종이 · 판사봉의 "딱" 같은 소리의 바탕이 된다.
const noiseOf = new WeakMap();
function noiseBuffer(ctx) {
  let buffer = noiseOf.get(ctx);
  if (!buffer) {
    buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    noiseOf.set(ctx, buffer);
  }
  return buffer;
}

// 법정의 울림: 점점 잦아드는 잡음을 울림의 틀로 쓴다.
function hall(ctx) {
  const length = Math.floor(ctx.sampleRate * HALL_SECONDS);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel += 1) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2.8;
  }
  return buffer;
}

/** 소리가 지나가는 길: dry(그대로)와 wet(울림) → 전체 크기 → 너무 큰 소리 누르기 → 스피커 */
export function buildRig(ctx) {
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -12;
  limiter.knee.value = 8;
  limiter.ratio.value = 10;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.2;

  const master = ctx.createGain();
  master.gain.value = MASTER;
  const reverb = ctx.createConvolver();
  reverb.buffer = hall(ctx);
  const wet = ctx.createGain();
  wet.gain.value = 0.6;

  wet.connect(reverb);
  reverb.connect(master);
  master.connect(limiter);
  limiter.connect(ctx.destination);
  return { ctx, dry: master, wet };
}

// 소리를 길에 올린다. wet만큼은 울림으로도 보낸다.
function send(rig, node, wet = 0) {
  node.connect(rig.dry);
  if (wet > 0) {
    const amount = rig.ctx.createGain();
    amount.gain.value = wet;
    node.connect(amount);
    amount.connect(rig.wet);
  }
}

// 소리 하나의 크기 변화: attack초 동안 peak까지 커지고, hold초 머문 뒤, decay초에 걸쳐 사라진다.
const spanOf = ({ attack = 0.004, hold = 0, decay = 0.2 }) => attack + hold + decay;
function shape(ctx, t, { peak = 0.2, attack = 0.004, hold = 0, decay = 0.2 }) {
  const gain = ctx.createGain();
  gain.gain.value = 0; // 시작 전에는 닫아 둔다. 열려 있으면 잡음의 첫 조각이 "딱" 하고 샌다
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(peak, t + attack);
  gain.gain.setValueAtTime(peak, t + attack + hold);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + decay);
  return gain;
}

// 거르개를 거친다. filter: { type(기본 bandpass), from, to(있으면 span초 동안 옮겨 간다), q }
function filtered(ctx, t, source, filter, span) {
  if (!filter) return source;
  const node = ctx.createBiquadFilter();
  node.type = filter.type ?? 'bandpass';
  node.Q.value = filter.q ?? 0.8;
  node.frequency.setValueAtTime(filter.from, t);
  if (filter.to) node.frequency.exponentialRampToValueAtTime(filter.to, t + span);
  source.connect(node);
  return node;
}

// 음 하나. from에서 to로 glide초 동안 미끄러지고(없으면 제자리), vibrato가 있으면 떨린다.
function tone(rig, t, { type = 'sine', from, to, glide, detune = 0, vibrato, filter, wet, ...envelope }) {
  const { ctx } = rig;
  const span = spanOf(envelope);
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.detune.value = detune;
  osc.frequency.setValueAtTime(from, t);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t + (glide ?? span));
  if (vibrato) {
    const lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = vibrato.rate;
    depth.gain.value = vibrato.depth;
    lfo.connect(depth);
    depth.connect(osc.frequency);
    lfo.start(t);
    lfo.stop(t + span + 0.05);
  }
  const amp = shape(ctx, t, envelope);
  filtered(ctx, t, osc, filter, span).connect(amp);
  send(rig, amp, wet);
  osc.start(t);
  osc.stop(t + span + 0.05);
}

// 잡음 한 줄기(바람 소리 · 부딪는 소리)
function noiseSource(ctx) {
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer(ctx);
  source.loop = true;
  return source;
}

function hiss(rig, t, { filter, wet, ...envelope }) {
  const { ctx } = rig;
  const span = spanOf(envelope);
  const source = noiseSource(ctx);
  const amp = shape(ctx, t, envelope);
  filtered(ctx, t, source, filter, span).connect(amp);
  send(rig, amp, wet);
  source.start(t, Math.random() * 1.5);
  source.stop(t + span + 0.05);
}

// 잘게 끊어 치는 소리(박수 · 종이 구기기 · 북 연타): 잡음의 크기를 미리 그려 둔 곡선대로 움직인다.
// hits: [때(초), 세기(0~1)]의 목록 / sharp: 한 번 친 소리가 사그라드는 빠르기(초)
function crackle(rig, t, { seconds, hits, peak, filters, wet = 0, sharp = 0.014 }) {
  const { ctx } = rig;
  const curve = new Float32Array(Math.ceil(seconds * CURVE_RATE) + 2);
  const reach = Math.ceil(sharp * CURVE_RATE * 5);
  for (const [at, strength] of hits) {
    const first = Math.floor(at * CURVE_RATE);
    // 마지막 점은 0으로 남겨 곡선이 끝나면 소리도 끝나게 한다.
    for (let k = 0; k < reach && first + k < curve.length - 1; k += 1) {
      curve[first + k] = Math.max(curve[first + k], peak * strength * Math.exp(-k / (sharp * CURVE_RATE)));
    }
  }

  const source = noiseSource(ctx);
  const amp = ctx.createGain();
  amp.gain.value = 0;
  amp.gain.setValueCurveAtTime(curve, t, seconds);
  for (const filter of filters) filtered(ctx, t, source, filter, seconds).connect(amp);
  send(rig, amp, wet);
  source.start(t, Math.random() * 1.5);
  source.stop(t + seconds + 0.05);
}

// 따로 멈출 수 있는 갈래. 이어지는 소리(웅성거림 · 북 연타 · 시계)가 여기에 올라탄다.
function branch(rig) {
  const { ctx } = rig;
  const dry = ctx.createGain();
  const wet = ctx.createGain();
  dry.connect(rig.dry);
  wet.connect(rig.wet);
  const endless = []; // 끝없이 도는 재료. 멈출 때 함께 끈다
  return {
    ctx,
    dry,
    wet,
    endless,
    level(value) {
      const now = ctx.currentTime;
      dry.gain.cancelScheduledValues(now);
      dry.gain.setTargetAtTime(value, now, 0.08);
    },
    stop(fade = 0.06) {
      const now = ctx.currentTime;
      for (const gain of [dry.gain, wet.gain]) {
        gain.cancelScheduledValues(now);
        gain.setTargetAtTime(0, now, fade / 3);
      }
      for (const source of endless) source.stop(now + fade + 0.1);
      globalThis.setTimeout(() => {
        dry.disconnect();
        wet.disconnect();
      }, (fade + 0.4) * 1000);
    },
  };
}

/* ───────── 악기 ───────── */

// 판사봉: 나무가 부딪는 "딱"과 받침이 울리는 낮은 소리. power가 클수록 세게 친다.
function gavel(rig, t, power) {
  hiss(rig, t, { peak: 0.45 * power, attack: 0.001, decay: 0.05, filter: { from: 1700, q: 0.9 }, wet: 0.35 });
  tone(rig, t, { type: 'triangle', from: 540, to: 250, peak: 0.32 * power, attack: 0.001, decay: 0.08, wet: 0.3 });
  tone(rig, t, { from: 175, to: 92, peak: 0.55 * power, attack: 0.002, decay: 0.2, wet: 0.4 });
}

// 종: 맑은 음과 그 위의 배음
function bell(rig, t, freq, { peak = 0.2, decay = 0.6, wet = 0.3 } = {}) {
  tone(rig, t, { from: freq, peak, attack: 0.002, decay, wet });
  tone(rig, t, { from: freq * 2.01, peak: peak * 0.28, attack: 0.002, decay: decay * 0.55, wet });
  tone(rig, t, { from: freq * 3.02, peak: peak * 0.1, attack: 0.002, decay: decay * 0.3, wet });
}

// 나팔: 살짝 어긋난 톱니 물결 둘을 겹치고 높은 쪽을 깎아 부드럽게 만든다.
// notes: [주파수, 시작(초), 머무는 시간(초)]의 목록
function brass(rig, t, notes, { peak = 0.14, bright = 2600, decay = 0.18, wet = 0.3 } = {}) {
  for (const [from, at, hold] of notes) {
    for (const detune of [-7, 7]) {
      tone(rig, t + at, {
        type: 'sawtooth',
        from,
        detune,
        peak: peak / 2,
        attack: 0.012,
        hold,
        decay,
        filter: { type: 'lowpass', from: bright, to: bright * 0.45, q: 0.9 },
        wet,
      });
    }
  }
}

// 시계 한 번. low면 "톡", 아니면 "틱"
function tick(rig, t, low = false) {
  hiss(rig, t, { peak: 0.1, attack: 0.001, decay: 0.014, filter: { type: 'highpass', from: 4500 } });
  tone(rig, t, { type: 'triangle', from: low ? 1250 : 1650, peak: 0.1, attack: 0.001, decay: 0.03 });
}

// 박수: 여러 사람이 제각각 치는 손뼉. 금세 커졌다가 천천히 잦아든다.
function applause(rig, t, seconds, peak) {
  const hits = [];
  const count = Math.round(seconds * 42);
  for (let i = 0; i < count; i += 1) {
    const at = Math.random() * (seconds - 0.05);
    const swell = Math.min(1, at / 0.12) * Math.min(1, (seconds - at) / (seconds * 0.5));
    hits.push([at, (0.45 + Math.random() * 0.55) * swell]);
  }
  crackle(rig, t, {
    seconds,
    hits,
    peak,
    wet: 0.25,
    filters: [
      { from: 1300, q: 0.9 },
      { from: 2700, q: 1.1 },
    ],
  });
}

/* ───────── 소리 ───────── */

export const VOICES = {
  // 버튼: 나무를 두드리는 짧은 "톡"
  tap(rig, t) {
    tone(rig, t, { type: 'triangle', from: 430, to: 290, peak: 0.16, attack: 0.002, decay: 0.06 });
    hiss(rig, t, { peak: 0.07, attack: 0.001, decay: 0.02, filter: { from: 2400, q: 1 } });
  },

  // 판사봉 셋: 질문하며 톡 / 법정을 눌렀을 때 탕 / 선고의 큰 탕(법정이 울린다)
  gavelTap: (rig, t) => gavel(rig, t, 0.42),
  gavel: (rig, t) => gavel(rig, t, 0.9),
  gavelBig(rig, t) {
    gavel(rig, t, 1.2);
    tone(rig, t, { from: 105, to: 46, peak: 0.6, attack: 0.002, decay: 0.5, wet: 0.6 });
    hiss(rig, t, { peak: 0.22, attack: 0.002, decay: 0.3, filter: { type: 'lowpass', from: 700 }, wet: 0.5 });
  },

  // [재판 시작]: "탕, 탕"
  open(rig, t) {
    gavel(rig, t, 0.8);
    gavel(rig, t + 0.27, 1);
  },

  // 칸이 비어 있다: 낮은 "삐빅"
  error(rig, t) {
    for (const at of [0, 0.13]) {
      tone(rig, t + at, {
        type: 'square',
        from: 196,
        peak: 0.1,
        attack: 0.004,
        hold: 0.05,
        decay: 0.05,
        filter: { type: 'lowpass', from: 900 },
      });
    }
  },

  // [항소하기]: 종이를 넘기고 "따단"
  appeal(rig, t) {
    VOICES.paper(rig, t);
    brass(rig, t + 0.12, [[392, 0, 0.06], [523.3, 0.12, 0.16]], { peak: 0.14, decay: 0.25 });
  },

  // 다음 질문: 낮은 북 "둥"
  ask(rig, t) {
    tone(rig, t, { from: 104, to: 84, peak: 0.36, attack: 0.004, decay: 0.6, wet: 0.4 });
    tone(rig, t, { type: 'triangle', from: 208, to: 168, peak: 0.1, attack: 0.004, decay: 0.3, wet: 0.3 });
    hiss(rig, t, { peak: 0.1, attack: 0.002, decay: 0.05, filter: { type: 'lowpass', from: 600 } });
  },

  // 방청석 반응 0점: "오…" 하고 가라앉는다
  react0(rig, t) {
    hiss(rig, t, { peak: 0.22, attack: 0.07, hold: 0.1, decay: 0.55, filter: { from: 1150, to: 480, q: 2.4 }, wet: 0.3 });
    hiss(rig, t, { peak: 0.16, attack: 0.09, hold: 0.1, decay: 0.5, filter: { from: 760, to: 330, q: 3 }, wet: 0.3 });
    tone(rig, t, { type: 'triangle', from: 392, peak: 0.16, attack: 0.004, decay: 0.24 });
    tone(rig, t + 0.17, { type: 'triangle', from: 311, to: 294, peak: 0.16, attack: 0.004, decay: 0.4 });
  },

  // 방청석 반응 1점: 갸웃하는 "띠용?"(끝이 올라간다)
  react1(rig, t) {
    tone(rig, t, { type: 'triangle', from: 330, peak: 0.17, attack: 0.004, decay: 0.16 });
    tone(rig, t + 0.15, {
      type: 'triangle',
      from: 370,
      to: 466,
      glide: 0.16,
      peak: 0.17,
      attack: 0.004,
      hold: 0.12,
      decay: 0.3,
    });
    hiss(rig, t, { peak: 0.07, attack: 0.12, hold: 0.1, decay: 0.4, filter: { from: 620, q: 1.6 } });
  },

  // 방청석 반응 2점: "딩"과 박수
  react2(rig, t) {
    bell(rig, t, 1318.5, { peak: 0.17, decay: 0.7 });
    bell(rig, t + 0.09, 1975.5, { peak: 0.1, decay: 0.5 });
    applause(rig, t + 0.05, 0.95, 0.2);
  },

  // 돌발 상황 "잠깐!": 관현악이 한꺼번에 치는 "쾅"
  sting(rig, t) {
    const chord = [110, 164.8, 220, 261.6, 329.6].map((freq) => [freq, 0, 0.1]);
    brass(rig, t, chord, { peak: 0.11, bright: 3000, decay: 0.6, wet: 0.5 });
    hiss(rig, t, { peak: 0.2, attack: 0.002, decay: 0.4, filter: { type: 'highpass', from: 3500 }, wet: 0.4 });
    tone(rig, t, { from: 84, to: 48, peak: 0.55, attack: 0.002, decay: 0.45, wet: 0.4 });
  },

  // [이의 있습니다!]: 도장과 나팔
  objection(rig, t) {
    VOICES.stamp(rig, t);
    brass(rig, t + 0.04, [[392, 0, 0.07], [493.9, 0, 0.07], [587.3, 0, 0.07]], { peak: 0.1, decay: 0.32 });
  },

  // 재판부의 정리: 잘 풀림 / 안 풀림 / 인정 / 방청석을 가라앉힘
  good(rig, t) {
    bell(rig, t, 784, { peak: 0.16, decay: 0.4 });
    bell(rig, t + 0.13, 1046.5, { peak: 0.18, decay: 0.6 });
  },
  bad(rig, t) {
    const dull = { type: 'lowpass', from: 900 };
    tone(rig, t, { type: 'triangle', from: 233, peak: 0.22, attack: 0.005, hold: 0.06, decay: 0.2, filter: dull });
    tone(rig, t + 0.18, {
      type: 'triangle',
      from: 175,
      to: 165,
      peak: 0.24,
      attack: 0.005,
      hold: 0.1,
      decay: 0.4,
      filter: dull,
    });
  },
  note(rig, t) {
    tone(rig, t, { type: 'triangle', from: 262, peak: 0.2, attack: 0.006, hold: 0.05, decay: 0.5, wet: 0.3 });
  },
  hush(rig, t) {
    hiss(rig, t, { peak: 0.16, attack: 0.05, hold: 0.18, decay: 0.3, filter: { type: 'highpass', from: 3800 } });
    VOICES.good(rig, t + 0.4);
  },

  // 희귀 사건: 고양이 "야옹"(음이 올랐다 내려가고, 입 모양도 "야"에서 "옹"으로 바뀐다)
  meow(rig, t) {
    const { ctx } = rig;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(470, t);
    osc.frequency.linearRampToValueAtTime(760, t + 0.13);
    osc.frequency.linearRampToValueAtTime(660, t + 0.36);
    osc.frequency.linearRampToValueAtTime(410, t + 0.62);
    const mouth = ctx.createBiquadFilter();
    mouth.type = 'bandpass';
    mouth.Q.value = 3.5;
    mouth.frequency.setValueAtTime(900, t);
    mouth.frequency.linearRampToValueAtTime(1900, t + 0.18);
    mouth.frequency.linearRampToValueAtTime(1000, t + 0.6);
    const amp = shape(ctx, t, { peak: 0.55, attack: 0.05, hold: 0.28, decay: 0.32 });
    osc.connect(mouth);
    mouth.connect(amp);
    send(rig, amp, 0.25);
    osc.start(t);
    osc.stop(t + 0.75);
  },

  // 희귀 사건: 정전(딸깍, 전기가 꺼진다) → 어둠 속의 결제 창 "띠링" → 불이 켜진다
  powerDown(rig, t) {
    hiss(rig, t, { peak: 0.3, attack: 0.001, decay: 0.03, filter: { type: 'highpass', from: 2000 } });
    tone(rig, t, {
      type: 'sawtooth',
      from: 230,
      to: 28,
      peak: 0.2,
      attack: 0.01,
      hold: 0.25,
      decay: 0.75,
      filter: { type: 'lowpass', from: 1800, to: 110 },
      wet: 0.3,
    });
    tone(rig, t, { from: 115, to: 30, peak: 0.22, attack: 0.01, hold: 0.2, decay: 0.8 });
  },
  beep(rig, t) {
    tone(rig, t + 0.25, { from: 1568, peak: 0.12, attack: 0.003, hold: 0.04, decay: 0.08 });
    tone(rig, t + 0.36, { from: 2093, peak: 0.12, attack: 0.003, hold: 0.05, decay: 0.2 });
  },
  powerUp(rig, t) {
    hiss(rig, t, { peak: 0.3, attack: 0.001, decay: 0.03, filter: { type: 'highpass', from: 2000 } });
    tone(rig, t, {
      type: 'sawtooth',
      from: 60,
      to: 240,
      glide: 0.3,
      peak: 0.16,
      attack: 0.02,
      hold: 0.2,
      decay: 0.3,
      filter: { type: 'lowpass', from: 300, to: 2000 },
    });
    bell(rig, t + 0.28, 1046.5, { peak: 0.16, decay: 0.6 });
  },

  // 희귀 사건: 택배 기사 "딩동"
  doorbell(rig, t) {
    bell(rig, t, 659.3, { peak: 0.26, decay: 0.8 });
    bell(rig, t + 0.4, 523.3, { peak: 0.26, decay: 1.1 });
  },

  // 재판부의 한마디 앞의 헛기침 "흠흠"
  ahem(rig, t) {
    for (const [at, pitch] of [[0, 128], [0.24, 112]]) {
      tone(rig, t + at, {
        type: 'sawtooth',
        from: pitch,
        to: pitch * 0.86,
        peak: 0.3,
        attack: 0.02,
        hold: 0.03,
        decay: 0.14,
        filter: { from: 520, q: 2.2 },
      });
      hiss(rig, t + at, { peak: 0.1, attack: 0.02, decay: 0.14, filter: { from: 900, q: 1.2 } });
    }
  },

  // 도장: 묵직한 "쿵"
  stamp(rig, t) {
    tone(rig, t, { from: 125, to: 42, peak: 0.85, attack: 0.002, decay: 0.32, wet: 0.45 });
    hiss(rig, t, { peak: 0.4, attack: 0.001, decay: 0.12, filter: { type: 'lowpass', from: 520 }, wet: 0.4 });
    hiss(rig, t, { peak: 0.1, attack: 0.001, decay: 0.035, filter: { from: 3000, q: 0.8 } });
  },

  // 허가: 올라가는 나팔, 반짝이는 종, 박수
  allow(rig, t) {
    const rise = [[523.3, 0, 0.07], [659.3, 0.11, 0.07], [784, 0.22, 0.07]];
    const last = [1046.5, 784, 659.3].map((freq) => [freq, 0.33, 0.42]);
    brass(rig, t, [...rise, ...last], { peak: 0.13, bright: 3200, decay: 0.3 });
    for (const [freq, at] of [[2093, 0.5], [2637, 0.6], [3136, 0.7]]) bell(rig, t + at, freq, { peak: 0.06, decay: 0.35 });
    applause(rig, t + 0.36, 1.5, 0.22);
  },

  // 보류: 망설이는 "띠용~?"(끝이 풀리지 않은 채 떨린다)과 시계 소리
  hold(rig, t) {
    tone(rig, t, { type: 'triangle', from: 494, peak: 0.18, attack: 0.004, decay: 0.2 });
    tone(rig, t + 0.2, {
      type: 'triangle',
      from: 587,
      to: 622,
      glide: 0.5,
      peak: 0.18,
      attack: 0.01,
      hold: 0.45,
      decay: 0.5,
      vibrato: { rate: 6.5, depth: 11 },
      wet: 0.3,
    });
    [0.95, 1.3, 1.65].forEach((at, i) => tick(rig, t + at, i % 2 === 1));
  },

  // 기각: 축 처지는 나팔 네 음(마지막 음은 길게 미끄러져 내려간다)과 방청석의 "아…"
  reject(rig, t) {
    brass(rig, t, [[233.1, 0, 0.2], [220, 0.3, 0.2], [207.7, 0.6, 0.2]], { peak: 0.2, bright: 1100, decay: 0.12 });
    tone(rig, t + 0.9, {
      type: 'sawtooth',
      from: 196,
      to: 160,
      glide: 0.9,
      peak: 0.2,
      attack: 0.012,
      hold: 0.55,
      decay: 0.4,
      vibrato: { rate: 5.5, depth: 5 },
      filter: { type: 'lowpass', from: 1100, to: 500 },
      wet: 0.3,
    });
    hiss(rig, t + 0.1, { peak: 0.2, attack: 0.1, hold: 0.2, decay: 0.9, filter: { from: 950, to: 380, q: 2.2 }, wet: 0.3 });
  },

  // 판결문: 종이 "사락"
  paper(rig, t) {
    hiss(rig, t, { peak: 0.13, attack: 0.03, hold: 0.04, decay: 0.16, filter: { from: 3000, to: 5500, q: 0.8 } });
    hiss(rig, t + 0.12, { peak: 0.09, attack: 0.02, decay: 0.16, filter: { from: 4400, to: 2500, q: 0.8 } });
  },

  // [이미지 저장]: 사진기 "찰칵"
  shutter(rig, t) {
    hiss(rig, t, { peak: 0.3, attack: 0.001, decay: 0.02, filter: { type: 'highpass', from: 2500 } });
    hiss(rig, t + 0.075, { peak: 0.28, attack: 0.001, decay: 0.04, filter: { from: 1800, q: 0.8 } });
    tone(rig, t + 0.075, { type: 'square', from: 2200, peak: 0.02, attack: 0.001, decay: 0.03 });
  },

  // 기록 보관함: 서랍이 밀려 나와 "툭" 멎는다 / 아낀 돈이 있으면 동전 "짤랑"
  drawer(rig, t) {
    hiss(rig, t, { peak: 0.17, attack: 0.05, hold: 0.1, decay: 0.12, filter: { type: 'lowpass', from: 950, to: 320 } });
    tone(rig, t + 0.24, { from: 150, to: 88, peak: 0.26, attack: 0.002, decay: 0.12 });
    hiss(rig, t + 0.24, { peak: 0.12, attack: 0.001, decay: 0.04, filter: { from: 1200, q: 0.8 } });
  },
  coin(rig, t) {
    bell(rig, t, 1975.5, { peak: 0.13, decay: 0.12, wet: 0.2 });
    bell(rig, t + 0.07, 2637, { peak: 0.16, decay: 0.7 });
  },

  // 기록 전체 삭제: 종이를 구긴다
  tear(rig, t) {
    const seconds = 0.6;
    const hits = [];
    for (let i = 0; i < 46; i += 1) {
      const at = Math.random() * (seconds - 0.05);
      hits.push([at, (0.4 + Math.random() * 0.6) * Math.min(1, (seconds - at) / 0.3)]);
    }
    crackle(rig, t, {
      seconds,
      hits,
      peak: 0.26,
      sharp: 0.008,
      filters: [
        { from: 2600, q: 0.6 },
        { type: 'highpass', from: 5000 },
      ],
    });
  },

  // 소리를 켰다: "띠링"
  on(rig, t) {
    tone(rig, t, { from: 880, peak: 0.14, attack: 0.003, decay: 0.1 });
    tone(rig, t + 0.08, { from: 1318.5, peak: 0.14, attack: 0.003, decay: 0.25 });
  },

  /* 아래 셋은 이어지는 소리다. 멈출 수 있는 갈래를 돌려준다. */

  // 방청석의 웅성거림: 잡음을 사람 목소리 높이 몇 군데만 남기고, 저마다 다른 빠르기로 출렁이게 한다.
  murmur(rig, t) {
    const voice = branch(rig);
    const { ctx } = rig;
    const source = noiseSource(ctx);
    // [가운데 높이(Hz), 좁기, 출렁이는 빠르기(1초에 몇 번), 크기]
    const bands = [
      [320, 1.4, 3.3, 0.9],
      [640, 1.8, 4.7, 1],
      [1150, 1.6, 6.1, 0.55],
      [1900, 1.2, 5.3, 0.25],
    ];
    for (const [freq, q, rate, amount] of bands) {
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = freq;
      band.Q.value = q;
      const amp = ctx.createGain();
      amp.gain.value = amount * 0.32;
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = rate;
      depth.gain.value = amount * 0.26;
      lfo.connect(depth);
      depth.connect(amp.gain);
      source.connect(band);
      band.connect(amp);
      amp.connect(voice.dry);
      lfo.start(t);
      voice.endless.push(lfo);
    }
    voice.dry.gain.value = 0; // 조용한 데서 시작해 금세 차오른다
    voice.dry.gain.setValueAtTime(0, t);
    voice.dry.gain.linearRampToValueAtTime(1, t + 0.4);
    source.start(t);
    voice.endless.push(source);
    return voice;
  },

  // 최후 변론의 북 연타: 점점 잦아지고 점점 커진다.
  drumroll(rig, t, { seconds = 2.6 } = {}) {
    const voice = branch(rig);
    const hits = [];
    for (let at = 0; at < seconds - 0.03; ) {
      const along = at / seconds;
      hits.push([at, (0.25 + 0.75 * along ** 1.6) * (0.8 + Math.random() * 0.2)]);
      at += 1 / (15 + 13 * along); // 1초에 15번에서 28번으로
    }
    crackle(voice, t, {
      seconds,
      hits,
      peak: 0.3,
      sharp: 0.011,
      wet: 0.2,
      filters: [
        { from: 1900, q: 0.7 },
        { type: 'lowpass', from: 420, q: 0.7 },
      ],
    });
    tone(voice, t, { from: 92, peak: 0.22, attack: seconds * 0.9, decay: seconds * 0.1, vibrato: { rate: 13, depth: 5 } });
    return voice;
  },

  // 대응을 기다리는 시계: 1초 뒤부터 1초에 한 번, 마지막 2초는 두 배로 빨리
  countdown(rig, t, { seconds = 5 } = {}) {
    const voice = branch(rig);
    let at = 1;
    for (let n = 0; at < seconds - 0.05; n += 1) {
      tick(voice, t + at, n % 2 === 1);
      at += seconds - at > 2.01 ? 1 : 0.5;
    }
    return voice;
  },
};

/* ───────── 켜고 끄기 ───────── */

export function createSound({ enabled = true } = {}) {
  const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  let on = enabled;
  let rig = null;
  // 깨우기 시작한 직후(같은 손가락이 부른 소리)만 미리 받아 둔다. 깨어나자마자 난다.
  // 더 오래 받아 두면 잠든 동안 쌓인 소리가 깨어날 때 한꺼번에 터진다.
  let graceUntil = 0;

  // 소리를 깨운다. 화면을 누른 그 순간에 불러야 브라우저가 허락한다.
  function wake() {
    if (!on || !Context) return;
    try {
      if (rig === null) rig = buildRig(new Context());
      const { ctx } = rig;
      // 아직 잠들어 있으면 누를 때마다 다시 깨운다(누르기 시작할 때는 허락하지 않고 손을 뗄 때 허락하는 기기가 있다).
      if (ctx.state !== 'running' && !document.hidden) {
        graceUntil = performance.now() + WAKE_GRACE_MS;
        ctx.resume().catch(() => {});
      }
    } catch {
      rig = null; // 소리를 낼 수 없는 기기: 조용히 넘어간다
    }
  }

  const ready = () => on && rig !== null && (rig.ctx.state === 'running' || performance.now() < graceUntil);

  function run(name, options) {
    if (!ready()) return null;
    try {
      return VOICES[name](rig, rig.ctx.currentTime + 0.012 + (options?.delay ?? 0), options) ?? null;
    } catch {
      return null;
    }
  }

  // 화면을 다른 데로 돌리면 소리를 멈추고, 돌아오면 다시 잇는다.
  document.addEventListener('visibilitychange', () => {
    if (rig === null) return;
    if (document.hidden) rig.ctx.suspend().catch(() => {});
    else wake();
  });

  return {
    wake,
    play(name, options) {
      run(name, options);
    },
    start: run,
    isEnabled: () => on,
    setEnabled(value) {
      on = value;
      if (on) {
        wake();
      } else if (rig !== null) {
        // 끄면 울리던 소리까지 곧바로 끊는다. 다시 켜면 새로 만든다.
        rig.ctx.close().catch(() => {});
        rig = null;
      }
    },
  };
}
