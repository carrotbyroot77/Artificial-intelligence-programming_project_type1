// 소리(PLAN.md 6-6): 효과음과 배경 음악. 소리 파일 없이 Web Audio로 그 자리에서 만들어 낸다.
//
// createSound({ enabled, music })가 돌려주는 것
//   wake()             화면을 누를 때마다 부른다. 브라우저는 누른 뒤에만 소리를 허락한다
//   play(이름, 옵션)    한 번 나고 끝나는 효과음. 옵션의 delay(초)만큼 늦출 수 있다
//   start(이름, 옵션)   멈출 수 있는 이어지는 효과음. { stop() }을 돌려준다(못 내면 null)
//   setEnabled(켬) · isEnabled()      효과음 켜고 끄기
//   setMusic(곡풍) · musicStyle()     배경 음악 고르기('calm' 잔잔한 곡 · 'tense' 긴박한 곡 · 'off' 꺼짐)
//   setScene(장면, 기다림)             지금 화면에 맞는 곡('lobby' · 'exam'). null이면 음악이 멎는다
//
// 효과음 하나하나는 아래 VOICES에, 배경 음악의 악보는 SONGS에 있다.
//
// 만드는 원칙(기계음처럼 들리지 않게)
//   · 두드리는 소리(판사봉 · 나무 건반 · 북)는 음을 미끄러뜨리지 않는다. 음이 미끄러지면 전자 북 · 전자음처럼 들린다
//   · 사람 소리(웅성거림 · 박수 · 탄성)는 잡음으로 흉내 내지 않는다
//   · 잡음은 원래 잡음인 소리(부딪는 순간의 "딱", 종이, "쉿")에만 쓴다

const MASTER = 0.7; // 전체 크기
const MUSIC = 0.22; // 배경 음악의 크기(효과음을 1로 볼 때). 효과음을 가리지 않도록 작게 둔다
// 누르개(buildRig의 limiter)는 작은 소리를 이만큼 키워서 내보낸다(재 본 값).
// 배경 음악은 누르개를 거치지 않으므로, 이 값을 곱해 거칠 때와 같은 크기로 맞춘다.
const LIMITER_GAIN = 1.74;
const HALL_SECONDS = 1.1; // 법정의 울림이 남는 시간
const HALL_LEVEL = 0.5; // 울림으로 보낸 소리의 크기
const CURVE_RATE = 500; // 잘게 끊어 치는 소리의 크기 곡선: 1초에 점 500개
const WAKE_GRACE_MS = 250; // 깨우는 중에 부탁받은 소리를 받아 주는 시간

/* ───────── 재료 ───────── */

// 잡음 2초. 종이 · 판사봉의 "딱" 같은 소리의 바탕이 된다.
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
// 뒤로 갈수록 높은 소리를 깎는다. 깎지 않으면 울림의 꼬리가 "쉬익" 하고 남아 방이 아니라 기계처럼 들린다.
function hall(ctx) {
  const length = Math.floor(ctx.sampleRate * HALL_SECONDS);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel += 1) {
    const data = buffer.getChannelData(channel);
    let dull = 0;
    for (let i = 0; i < length; i += 1) {
      const along = i / length;
      dull += (Math.random() * 2 - 1 - dull) * (0.45 - 0.38 * along);
      data[i] = dull * (1 - along) ** 2.8;
    }
  }
  return buffer;
}

/**
 * 소리가 지나가는 길
 *   효과음: dry(그대로)와 wet(법정의 울림) → 전체 크기 → 너무 큰 소리 누르기 → 스피커
 *   배경 음악: music.dry → 스피커. 울림과 누르개를 거치지 않는다(가장 무거운 계산이라 휴대폰에서 소리가 끊긴다)
 * 길이 따로라서 한쪽만 끌 수 있다.
 */
export function buildRig(ctx) {
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -12;
  limiter.knee.value = 8;
  limiter.ratio.value = 10;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.2;

  const master = ctx.createGain();
  master.gain.value = MASTER;
  master.connect(limiter);
  limiter.connect(ctx.destination);

  const dry = ctx.createGain();
  const wet = ctx.createGain();
  wet.gain.value = HALL_LEVEL;
  const reverb = ctx.createConvolver();
  reverb.buffer = hall(ctx);
  wet.connect(reverb);
  reverb.connect(dry);
  dry.connect(master);

  const music = ctx.createGain();
  music.gain.value = MUSIC * MASTER * LIMITER_GAIN;
  music.connect(ctx.destination);

  // tracks: 미리 만들어 둔 배경 음악의 판(아래 tracksOf) / roll: 미리 만들어 둔 북 연타(아래 prepareRoll)
  return { ctx, dry, wet, music: { ctx, dry: music }, tracks: new Map(), roll: null };
}

// 소리를 길에 올린다. wet만큼은 울림으로도 보낸다(울림이 없는 길에서는 보내지 않는다).
function send(rig, node, wet = 0) {
  node.connect(rig.dry);
  if (wet > 0 && rig.wet) {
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

// 잘게 끊어 치는 소리(종이 구기기): 잡음의 크기를 미리 그려 둔 곡선대로 움직인다.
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

// 따로 멈출 수 있는 갈래. 이어지는 소리(북 연타 · 시계 · 배경 음악)가 여기에 올라탄다.
function branch(rig) {
  const { ctx } = rig;
  const dry = ctx.createGain();
  dry.connect(rig.dry);
  // 울림이 없는 길(배경 음악)에서는 wet이 없다.
  const wet = rig.wet ? ctx.createGain() : null;
  wet?.connect(rig.wet);
  const nodes = wet ? [dry, wet] : [dry];
  return {
    ctx,
    dry,
    wet,
    stop(fade = 0.06) {
      const now = ctx.currentTime;
      for (const { gain } of nodes) {
        // 크기를 바꾸던 중이었으면 지금 크기에서부터 줄인다(걸어 둔 것만 지우면 크기가 툭 떨어져 "딱" 소리가 난다).
        const held = gain.value;
        gain.cancelScheduledValues(now);
        gain.setValueAtTime(held, now);
        gain.setTargetAtTime(0, now, fade / 3);
      }
      globalThis.setTimeout(() => {
        for (const node of nodes) node.disconnect();
      }, (fade + 0.4) * 1000);
    },
  };
}

/* ───────── 악기 ───────── */

// 두드린 나무의 울림: [음높이 배율, 크기, 사그라드는 시간(초)]. 높은 울림일수록 작고 먼저 사라진다.
const WOOD = [
  [1, 0.36, 0.16],
  [1.78, 0.22, 0.11],
  [3.19, 0.12, 0.07],
  [5.1, 0.06, 0.045],
];

// 나무를 두드린다: 제자리에 머무는 울림 몇 개와 부딪는 순간의 "딱".
// pitch: 가장 낮은 울림(Hz) / power: 세기 / ring: 울림이 남는 길이의 배율
// 칠 때마다 높이와 세기가 조금씩 다르다. 똑같은 소리가 되풀이되면 기계가 치는 것처럼 들린다.
function knock(rig, t, { pitch, power = 1, ring = 1, wet = 0.25 }) {
  const base = pitch * (0.97 + Math.random() * 0.06);
  const force = power * (0.9 + Math.random() * 0.1);
  for (const [ratio, level, decay] of WOOD) {
    tone(rig, t, { from: base * ratio, peak: level * force, attack: 0.001, decay: decay * ring, wet });
  }
  hiss(rig, t, { peak: 0.3 * force, attack: 0.001, decay: 0.028, filter: { from: base * 6, q: 0.7 }, wet });
}

// 판사봉: 나무 받침을 두드리는 "탁"과 책상이 받아 내는 낮은 울림. power가 클수록 세게 친다.
function gavel(rig, t, power, wet = 0.3) {
  knock(rig, t, { pitch: 400, power, wet });
  tone(rig, t, { from: 128, peak: 0.28 * power, attack: 0.002, decay: 0.2, wet });
}

// 나무 건반(마림바): 으뜸음에 네 배 · 열 배 높은 울림이 잠깐 얹혔다가 먼저 사라진다.
function bar(rig, t, freq, { peak = 0.2, decay = 0.5, wet = 0.25 } = {}) {
  tone(rig, t, { from: freq, peak, attack: 0.003, decay, wet });
  tone(rig, t, { from: freq * 4, peak: peak * 0.2, attack: 0.002, decay: decay * 0.25, wet });
  tone(rig, t, { from: freq * 10, peak: peak * 0.05, attack: 0.001, decay: decay * 0.08, wet });
}

// 낮은 북 한 번: 가죽의 울림 셋(1 : 1.5 : 2)과 채가 닿는 소리
const DRUM_WET = 0.2; // 북의 울림을 법정의 울림으로 보내는 양
function drum(rig, t, pitch, power) {
  tone(rig, t, { from: pitch, peak: 0.24 * power, attack: 0.003, decay: 0.24, wet: DRUM_WET });
  tone(rig, t, { from: pitch * 1.5, peak: 0.12 * power, attack: 0.002, decay: 0.16, wet: DRUM_WET });
  tone(rig, t, { from: pitch * 2, peak: 0.06 * power, attack: 0.002, decay: 0.1, wet: DRUM_WET });
  hiss(rig, t, { peak: 0.1 * power, attack: 0.001, decay: 0.03, filter: { type: 'lowpass', from: 900 } });
}

// 북 연타의 악보: [때(초), 어느 손(0 · 1), 세기]의 목록. 두 손이 번갈아 치고, 점점 빨라지며 커진다.
const ROLL_SECONDS = 2.6; // 최후 변론이 떠 있는 시간(js/app.js의 PLEA_MS). 이 길이의 북 연타를 미리 만들어 둔다
const ROLL_PITCHES = [150, 138]; // 두 손의 북. 왼손 북이 조금 낮다
function rollStrokes(seconds) {
  const strokes = [];
  let at = 0;
  for (let stroke = 0; at < seconds - 0.05; stroke += 1) {
    const along = at / seconds;
    strokes.push([at, stroke % 2, (0.3 + 0.7 * along ** 1.5) * (0.85 + Math.random() * 0.15)]);
    at += 1 / (9 + 9 * along); // 1초에 9번에서 18번으로
  }
  return strokes;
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

/* ───────── 소리 ───────── */

export const VOICES = {
  // 버튼: 작은 나무 조각을 두드리는 짧은 "톡"
  tap: (rig, t) => knock(rig, t, { pitch: 820, power: 0.3, ring: 0.45, wet: 0 }),

  // 판사봉 둘: 피고가 두드리는 "탕"(법정을 누름 · 방청석 소란) / 선고의 큰 "탕"(법정이 울린다)
  gavel: (rig, t) => gavel(rig, t, 0.8),
  gavelBig(rig, t) {
    gavel(rig, t, 1.15, 0.6);
    tone(rig, t, { from: 82, peak: 0.36, attack: 0.003, decay: 0.5, wet: 0.6 });
  },

  // [재판 시작]: 판사봉 한 번 "탕"
  open: (rig, t) => gavel(rig, t, 0.85, 0.4),

  // 칸이 비어 있다: 낮은 나무 소리 "톡톡"
  error(rig, t) {
    for (const at of [0, 0.12]) knock(rig, t + at, { pitch: 240, power: 0.5, ring: 0.6, wet: 0 });
  },

  // [항소하기]: 종이를 넘기고 "따단"
  appeal(rig, t) {
    VOICES.paper(rig, t);
    brass(rig, t + 0.12, [[392, 0, 0.06], [523.3, 0.12, 0.16]], { peak: 0.14, decay: 0.25 });
  },

  // 답을 골랐을 때의 반응(나무 건반). 0점: 내려가는 낮은 두 음 / 1점: 한 음 / 2점: 올라가는 밝은 두 음
  // 심문 곡(라단조) 위에서 울리므로 그 조의 음(파 · 레 · 라)만 쓴다. 다른 음을 쓰면 음악과 어긋난다.
  react0(rig, t) {
    bar(rig, t, 349.2, { peak: 0.2, decay: 0.4 });
    bar(rig, t + 0.14, 293.7, { peak: 0.2, decay: 0.6 });
  },
  react1(rig, t) {
    bar(rig, t, 440, { peak: 0.2, decay: 0.45 });
  },
  react2(rig, t) {
    bar(rig, t, 880, { peak: 0.19, decay: 0.4 });
    bar(rig, t + 0.1, 1174.7, { peak: 0.19, decay: 0.6 });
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

  // 도장: 책상 위 종이에 찍는 짧고 먹먹한 "쿵"
  stamp(rig, t) {
    tone(rig, t, { from: 96, peak: 0.5, attack: 0.002, decay: 0.2, wet: 0.3 });
    tone(rig, t, { from: 148, peak: 0.24, attack: 0.002, decay: 0.12, wet: 0.3 });
    hiss(rig, t, { peak: 0.5, attack: 0.001, decay: 0.09, filter: { type: 'lowpass', from: 420 }, wet: 0.3 });
    hiss(rig, t, { peak: 0.12, attack: 0.001, decay: 0.03, filter: { from: 1500, q: 0.7 } });
  },

  // 허가: 올라가는 밝은 가락(도 미 솔)과 활짝 펴지는 화음, 반짝이는 종
  allow(rig, t) {
    for (const [freq, at] of [[523.3, 0], [659.3, 0.1], [784, 0.2]]) bar(rig, t + at, freq, { peak: 0.2, decay: 0.4 });
    for (const freq of [523.3, 1046.5, 1318.5, 1568]) bar(rig, t + 0.32, freq, { peak: 0.13, decay: 1.1, wet: 0.4 });
    for (const [freq, at] of [[2093, 0.5], [2637, 0.6], [3136, 0.7]]) bell(rig, t + at, freq, { peak: 0.05, decay: 0.4 });
  },

  // 보류: 올라갔다가 풀리지 않은 음에서 멈추는 세 음(라 도 시)과 시계 소리
  hold(rig, t) {
    bar(rig, t, 440, { peak: 0.2, decay: 0.35 });
    bar(rig, t + 0.2, 523.3, { peak: 0.2, decay: 0.35 });
    bar(rig, t + 0.42, 493.9, { peak: 0.2, decay: 0.9, wet: 0.35 });
    [0.95, 1.3, 1.65].forEach((at, i) => tick(rig, t + at, i % 2 === 1));
  },

  // 기각: 천천히 내려가는 낮은 가락(솔 미♭ 도, 그리고 낮은 솔)
  reject(rig, t) {
    for (const [freq, at] of [[392, 0], [311.1, 0.24], [261.6, 0.48]]) bar(rig, t + at, freq, { peak: 0.22, decay: 0.5 });
    bar(rig, t + 0.8, 196, { peak: 0.24, decay: 1.1, wet: 0.4 });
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

  /* 아래 둘은 이어지는 소리다. 멈출 수 있는 갈래를 돌려준다. */

  // 최후 변론의 낮은 북 "두구두구": 두 손이 번갈아 치고, 점점 빨라지며 커진다.
  // 서른 번 넘게 치는 소리라 그 자리에서 내면 휴대폰에서 끊긴다. 미리 만들어 둔 것(prepareRoll)이 있으면 그것을 튼다.
  drumroll(rig, t, { seconds = ROLL_SECONDS } = {}) {
    const voice = branch(rig);
    if (rig.roll?.seconds === seconds) {
      const source = rig.ctx.createBufferSource();
      source.buffer = rig.roll.buffer; // 울림까지 입혀 둔 소리라 울림으로는 보내지 않는다
      source.connect(voice.dry);
      source.start(t);
    } else {
      for (const [at, hand, power] of rollStrokes(seconds)) drum(voice, t + at, ROLL_PITCHES[hand], power);
    }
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

/* ───────── 배경 음악 ───────── */

// 곡풍은 둘이다(PLAN.md 6-6). calm: 잔잔하게 깔리는 곡 / tense: 법정 추리극처럼 몰아붙이는 곡
//
// 휴대폰에서 끊기지 않게 만든다. 소리를 그 자리에서 계산하는 양이 많으면 휴대폰이 따라가지 못해 "지지직" 하고 끊긴다.
//   · 배경 음악은 법정의 울림과 누르개를 거치지 않는다(buildRig). 울림이 가장 무거운 계산이다
//   · 길게 이어지거나 자주 치는 소리는 한 바퀴를 미리 만들어 둔 판으로 되풀이해 튼다(bakeCalm · bakeTense):
//     잔잔한 곡의 화음과 낮은 음, 긴박한 곡의 반주와 가락
//   · 드문드문 치는 소리(잔잔한 곡의 건반, 긴박한 곡의 낮은 북)만 그 자리에서 낸다
// 판을 만들 수 없는 기기에서는 예전처럼 모든 소리를 그 자리에서 낸다.
const BAR_STEPS = 8; // 한 마디는 여덟 칸(반 박 여덟 개)
const AHEAD = 0.4; // 이만큼 앞의 음까지 미리 걸어 둔다(초)

// 음이름('D5' · 'Bb4' · 'C#5')을 주파수로 바꾼다.
const SEMITONE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function pitch(name) {
  const [, letter, mark, octave] = name.match(/^([A-G])([#b]?)(\d)$/);
  const midi = 12 * (Number(octave) + 1) + SEMITONE[letter] + (mark === '#' ? 1 : mark === 'b' ? -1 : 0);
  return 440 * 2 ** ((midi - 69) / 12);
}

/* 잔잔한 곡: 박자를 치는 악기 없이, 천천히 차오르는 화음 위에 부드러운 건반이 드문드문 얹힌다. */

const CALM_STEP = 0.4; // 한 칸(반 박)의 길이(초). 1분에 75박
const CALM_BAR = CALM_STEP * BAR_STEPS; // 한 마디의 길이(초)
// 건반의 가락이 쓰는 음. 다섯 음(파 솔 라 도 레)뿐이라 아래 악보의 어느 화음 위에서도 부딪치지 않는다.
const SCALE = ['A4', 'C5', 'D5', 'F5', 'G5', 'A5', 'C6', 'D6'];
// 마디의 칸마다 건반이 음을 칠 확률. 첫 박과 셋째 박에 주로 치고 나머지는 가끔만 친다.
const CHANCE = [0.85, 0, 0.15, 0.2, 0.55, 0, 0.3, 0.12];
const REST_CHANCE = 0.2; // 건반이 한 마디를 통째로 쉬어 가는 확률

// 악보. 줄 하나가 한 마디다: [낮은 음, 깔리는 화음, 가락이 첫 박에 내려앉는 음이름]
const CALM = {
  // 입정 화면 · 판결문 · 기록 보관함: 따뜻하고 편안한 곡(바장조)
  lobby: [
    ['F2', 'A3 C4 G4', 'ACF'],
    ['D2', 'A3 C4 F4', 'DFA'],
    ['Bb1', 'C4 D4 F4', 'DFC'],
    ['C2', 'G3 C4 D4', 'CDG'],
    ['F2', 'C4 G4 A4', 'ACF'],
    ['D2', 'C4 F4 A4', 'DFA'],
    ['Bb1', 'D4 F4 A4', 'DFA'],
    ['C2', 'G3 D4 G4', 'CDG'],
  ],
  // 심문: 같은 악기로, 조금 더 차분한 곡(라단조)
  exam: [
    ['D2', 'A3 C4 F4', 'DFA'],
    ['D2', 'A3 D4 F4', 'DA'],
    ['Bb1', 'C4 D4 F4', 'DF'],
    ['C2', 'G3 C4 D4', 'CG'],
    ['D2', 'C4 F4 A4', 'DFA'],
    ['G2', 'D4 F4 G4', 'DG'],
    ['Bb1', 'D4 F4 A4', 'FA'],
    ['C2', 'G3 D4 G4', 'CDG'],
  ],
};

// 깔리는 화음의 음 하나: 천천히 차올랐다가 다음 화음 아래로 천천히 사라진다.
// 살짝 어긋난 물결 둘을 겹쳐 따뜻하게 하고, 높은 쪽을 깎아 둥글게 한다.
// 한 옥타브 위를 조금 얹는다(휴대폰의 작은 스피커는 낮은 음을 잘 내지 못한다).
function pad(rig, t, freq, seconds) {
  tone(rig, t, { from: freq * 2, peak: 0.007, attack: 0.8, hold: seconds - 0.8, decay: 2 });
  for (const detune of [-5, 5]) {
    tone(rig, t, {
      type: 'triangle',
      from: freq,
      detune,
      peak: 0.016,
      attack: 0.8,
      hold: seconds - 0.8,
      decay: 2,
      filter: { type: 'lowpass', from: 1400 },
    });
  }
}

// 부드러운 건반: 둥글게 시작해 길게 울리다 사라진다(나무 건반보다 훨씬 무르게 친다).
function keys(rig, t, freq, peak) {
  tone(rig, t, { from: freq, peak, attack: 0.014, decay: 2 });
  tone(rig, t, { from: freq * 2, peak: peak * 0.16, attack: 0.014, decay: 1 });
  tone(rig, t, { from: freq * 3, peak: peak * 0.04, attack: 0.012, decay: 0.5 });
}

// 아래에 깔리는 낮은 음. 한 옥타브 위를 조금 얹어 작은 스피커에서도 느껴지게 한다.
function hum(rig, t, freq, seconds) {
  tone(rig, t, { from: freq, peak: 0.04, attack: 0.1, hold: seconds * 0.5, decay: seconds * 0.7 });
  tone(rig, t, { from: freq * 2, peak: 0.018, attack: 0.1, hold: seconds * 0.4, decay: seconds * 0.6 });
}

// 깔리는 소리(낮은 음과 화음) 한 마디를 t에 올린다. bar: 악보의 한 줄
function layBar(rig, t, [low, chord]) {
  hum(rig, t, pitch(low), CALM_BAR);
  for (const name of chord.split(' ')) pad(rig, t, pitch(name), CALM_BAR);
}

// 잔잔한 곡의 연주자. 건반의 가락을 그때그때 지어내 친다.
// laying이 참이면 깔리는 소리도 그 자리에서 낸다(미리 그려 둔 것을 틀 수 없을 때만 쓴다).
function drift(scene, laying) {
  const song = CALM[scene];
  let at = 3; // 건반이 방금 친 음(SCALE의 몇 번째인가). 가운데에서 시작한다
  let resting = false; // 이 마디는 건반이 쉰다

  // 방금 친 음에서 가까운 음으로 옮겨 간다. home이 있으면 그 음이름들 가운데에서만 고른다.
  const move = (home) => {
    const near = SCALE.map((_, i) => i).filter(
      (i) => i !== at && Math.abs(i - at) <= 2 && (!home || home.includes(SCALE[i][0])),
    );
    if (near.length > 0) at = near[Math.floor(Math.random() * near.length)];
    return pitch(SCALE[at]);
  };

  return (rig, index, t) => {
    const step = index % BAR_STEPS;
    const count = Math.floor(index / BAR_STEPS);
    const bar = song[count % song.length];
    if (step === 0) {
      if (laying) layBar(rig, t, bar);
      // 첫 마디는 화음만 깔아 조용히 들어오고, 그 뒤로도 가끔 한 마디씩 쉬어 간다.
      resting = count === 0 || Math.random() < REST_CHANCE;
    }
    if (resting || Math.random() >= CHANCE[step]) return;
    // 사람이 치는 것처럼 때와 세기가 조금씩 다르다. 첫 박에는 그 화음에 들어 있는 음에 내려앉는다.
    keys(rig, t + Math.random() * 0.015, move(step === 0 ? bar[2] : null), 0.085 * (0.7 + Math.random() * 0.3));
  };
}

/* 잔잔한 곡의 깔리는 소리(낮은 음과 화음)를 미리 만들어 두기 */

// 미리 그릴 때의 촘촘함(1초에 점 몇 개). 깔리는 소리에는 높은 소리가 없어 이만큼이면 충분하고, 촘촘함이 낮을수록 빨리 그린다.
const CALM_RATE = 24000;
const CALM_NOTE_SECONDS = 5.3; // 음 하나를 그려 두는 길이(초): 화음의 음이 차올랐다 다 사라질 때까지(0.8 + 2.4 + 2초)
const BED_FADE = 1.2; // 깔리는 소리를 틀기 시작할 때 서서히 키우는 시간(초)

// 악보의 한 줄에 나오는 깔리는 소리의 이름들: 'hum:F2' · 'pad:A3' ...
const barNotes = ([low, chord]) => [`hum:${low}`, ...chord.split(' ').map((name) => `pad:${name}`)];

// 장면마다 한 바퀴씩 만든다: 장면 → 되풀이해 틀 판. 만들 수 없는 기기에서는 null
// 같은 음은 곡 어디에서나 같은 소리다. 그래서 곡을 통째로 그리지 않고 음을 하나씩만 그려 두었다가 악보대로 겹쳐 얹는다.
// 통째로 그리는 것보다 훨씬 빨리 끝난다.
async function bakeCalm(ctx) {
  // 낮은 촘촘함으로 그릴 수 없는 기기에서는 소리 장치와 같은 촘촘함으로 그린다.
  for (const rate of [CALM_RATE, ctx.sampleRate]) {
    try {
      const names = [...new Set(Object.values(CALM).flat().flatMap(barNotes))];
      const bank = await drawBank(
        rate,
        CALM_NOTE_SECONDS,
        names.map((name) => {
          const [kind, note] = name.split(':');
          return [name, (rig) => (kind === 'pad' ? pad : hum)(rig, 0, pitch(note), CALM_BAR)];
        }),
      );
      const tracks = new Map();
      for (const [scene, song] of Object.entries(CALM)) {
        const bed = ctx.createBuffer(1, Math.round(song.length * CALM_BAR * rate), rate);
        const data = bed.getChannelData(0);
        song.forEach((bar, count) => {
          const start = Math.round(count * CALM_BAR * rate);
          for (const name of barNotes(bar)) stamp(data, bank.get(name), start);
        });
        tracks.set(scene, bed);
        await breath();
      }
      return tracks;
    } catch {
      // 다음 촘촘함으로 다시 그려 본다
    }
  }
  return null;
}

/* 긴박한 곡: 법정 추리극처럼 몰아붙인다. 라단조, 열여섯 마디. */

const TENSE_STEP = 0.227; // 한 칸(반 박)의 길이(초). 1분에 132박
const TENSE_LEVEL = 1; // 잔잔한 곡의 길을 1로 볼 때의 크기

// 악보. 줄 하나가 한 마디, 칸 하나가 반 박이다. "-"는 쉼, "+"는 함께 치는 음.
// bass 퉁기는 낮은 현(셋-셋-둘로 끊어 친다) / stab 그 사이에 넣는 짧은 화음 / lead 나무 건반의 가락
// beat 빈 칸을 메우는 째깍 소리 / drum 낮은 북
const DM = 'F4+A4+D5';
const BB = 'F4+Bb4+D5';
const GM = 'G4+Bb4+D5';
const A7 = 'E4+A4+C#5';
const stabs = (chord) => `- - ${chord} - - ${chord} - -`;
const TENSE = {
  bass: [
    'D2 - - D2 - - A2 -',
    'D2 - - D2 - - A2 C3',
    'Bb1 - - Bb1 - - F2 -',
    'A1 - - A1 - - E2 A2',
    'D2 - - D2 - - A2 -',
    'D2 - - D2 - - F2 A2',
    'G2 - - G2 - - D3 -',
    'A1 - - A1 - A1 C#2 E2',
    'G2 - - G2 - - D3 -',
    'D2 - - D2 - - A2 -',
    'Bb1 - - Bb1 - - F2 -',
    'A1 - - A1 - - E2 -',
    'G2 - - G2 - - D3 -',
    'D2 - - D2 - - A2 -',
    'A1 - A1 - A1 - A1 -',
    'A1 A1 A1 A1 A1 A1 C#2 E2',
  ],
  stab: [
    stabs(DM),
    stabs(DM),
    stabs(BB),
    stabs(A7),
    stabs(DM),
    stabs(DM),
    stabs(GM),
    stabs(A7),
    stabs(GM),
    stabs(DM),
    stabs(BB),
    stabs(A7),
    stabs(GM),
    stabs(DM),
    `- ${A7} - ${A7} - ${A7} - ${A7}`,
    `- ${A7} - ${A7} - ${A7} - -`,
  ],
  lead: [
    'D5 - D5 F5 - A5 - -',
    'G5 - F5 E5 - D5 - -',
    'D5 - D5 F5 - Bb5 - -',
    'A5 - G5 E5 - C#5 - -',
    'D5 - D5 F5 - A5 - D6',
    'C6 - A5 F5 - D5 - -',
    'Bb5 - G5 Bb5 - D6 - Bb5',
    'A5 - - E5 C#5 - A4 -',
    '- - G5 Bb5 - D6 - -',
    '- - F5 A5 - D6 - -',
    '- - D5 F5 - Bb5 - A5',
    'G5 - E5 C#5 - A4 - -',
    '- - G5 Bb5 - D6 - C6',
    'A5 - F5 D5 - A5 - -',
    'A5 - A5 - C#6 - C#6 -',
    'E6 - C#6 - A5 E5 C#5 -',
  ],
  beat: [...Array(14).fill('- o - - o - - o'), '- - - - - - - -', '- - - - - - - -'],
  drum: [
    'D3 - - - - - - -',
    '- - - - - - - -',
    '- - - - - - - -',
    '- - - - - - - -',
    'D3 - - - - - - -',
    '- - - - - - - -',
    '- - - - - - - -',
    '- - - - - - - -',
    'D3 - - - - - - -',
    '- - - - - - - -',
    '- - - - - - - -',
    '- - - - - - - -',
    'D3 - - - - - - -',
    '- - - - - - - -',
    '- - - - - - - -',
    '- - - - A2 - A2 -',
  ],
};
// 장면마다 연주하는 악기. 심문이 아닌 화면에서는 가락과 북을 빼고 반주만 깐다.
const TENSE_PARTS = { lobby: ['bass', 'stab', 'beat'], exam: ['bass', 'stab', 'beat', 'lead', 'drum'] };

// 악보를 칸마다 하나씩 꺼내 쓰는 목록으로 펼친다(쉼은 null).
const TENSE_SCORE = Object.fromEntries(
  Object.entries(TENSE).map(([part, bars]) => [
    part,
    bars.flatMap((bar) => bar.split(' ')).map((token) => (token === '-' ? null : token)),
  ]),
);
const TENSE_STEPS = TENSE.bass.length * BAR_STEPS;

// 퉁기는 낮은 현: 세모 물결의 높은 쪽을 깎아 둥글게 하고, 한 옥타브 위를 얹어 작은 스피커에서도 들리게 한다.
function pluck(rig, t, freq, peak) {
  tone(rig, t, { type: 'triangle', from: freq, peak, attack: 0.005, decay: 0.32, filter: { type: 'lowpass', from: 900 } });
  tone(rig, t, { from: freq * 2, peak: peak * 0.4, attack: 0.004, decay: 0.2 });
}

// 악기별로 한 칸을 연주한다. force: 이번에 치는 세기(조금씩 다르다)
const TENSE_PLAYERS = {
  bass: (rig, t, token, force) => pluck(rig, t, pitch(token), 0.2 * force),
  stab: (rig, t, token, force) => {
    for (const name of token.split('+')) bar(rig, t, pitch(name), { peak: 0.06 * force, decay: 0.22 });
  },
  lead: (rig, t, token, force) => bar(rig, t, pitch(token), { peak: 0.17 * force, decay: 0.45 }),
  beat: (rig, t, token, force) => knock(rig, t, { pitch: 1700, power: 0.07 * force, ring: 0.3, wet: 0 }),
  drum: (rig, t, token, force) => drum(rig, t, pitch(token), 0.55 * force),
};

// 긴박한 곡의 연주자. 악보대로 연주하고, 끝까지 가면 처음으로 돌아간다.
function march(scene) {
  const parts = TENSE_PARTS[scene];
  return (rig, index, t) => {
    const step = index % TENSE_STEPS;
    const pass = Math.floor(index / TENSE_STEPS);
    for (const part of parts) {
      const token = TENSE_SCORE[part][step];
      if (token === null) continue;
      // 세 번에 한 번은 앞의 네 마디에서 가락이 쉬어 간다(같은 가락만 되풀이되면 금세 물린다).
      if (part === 'lead' && pass % 3 === 2 && step < 4 * BAR_STEPS) continue;
      // 사람이 치는 것처럼 박자와 세기가 조금씩 흔들린다.
      TENSE_PLAYERS[part](rig, t + Math.random() * 0.006, token, 0.86 + Math.random() * 0.14);
    }
  };
}

/* 긴박한 곡의 반주와 가락을 미리 만들어 두기 */

const TENSE_SOUND_SECONDS = 0.55; // 소리 하나를 그려 두는 길이(초): 가장 긴 소리(가락의 나무 건반)가 사라질 때까지
const BEAT_TAKES = 3; // 째깍 소리는 칠 때마다 조금씩 달라야 한다. 몇 가지를 그려 두고 돌려 쓴다
// 미리 만들어 두는 판과 거기에 들어가는 악기. 낮은 북은 드물게 치므로 그 자리에서 친다.
const TENSE_TRACKS = { backing: ['bass', 'stab', 'beat'], lead: ['lead'] };
// 장면마다 트는 판. 심문이 아닌 화면에서는 가락을 빼고 반주만 튼다.
const TENSE_STEMS = { lobby: ['backing'], exam: ['backing', 'lead'] };

// 판마다 한 바퀴씩 만든다: 판 이름 → 되풀이해 틀 판. 만들 수 없는 기기에서는 null
// 악보에 나오는 소리(악기와 음의 짝)를 하나씩만 그려 두었다가 악보대로 겹쳐 얹는다.
// 박자와 세기는 얹을 때 조금씩 흔든다(사람이 치는 것처럼).
async function bakeTense(ctx) {
  try {
    const rate = ctx.sampleRate;
    const sounds = [];
    for (const part of Object.values(TENSE_TRACKS).flat()) {
      for (const token of new Set(TENSE_SCORE[part].filter((name) => name !== null))) {
        for (let take = 0; take < (part === 'beat' ? BEAT_TAKES : 1); take += 1) {
          sounds.push([`${part}:${token}:${take}`, (rig) => TENSE_PLAYERS[part](rig, 0, token, 1)]);
        }
      }
    }
    const bank = await drawBank(rate, TENSE_SOUND_SECONDS, sounds);
    const frames = Math.round(TENSE_STEPS * TENSE_STEP * rate);
    const tracks = new Map();
    for (const [name, parts] of Object.entries(TENSE_TRACKS)) {
      const track = ctx.createBuffer(1, frames, rate);
      const data = track.getChannelData(0);
      for (let step = 0; step < TENSE_STEPS; step += 1) {
        for (const part of parts) {
          const token = TENSE_SCORE[part][step];
          if (token === null) continue;
          const take = part === 'beat' ? Math.floor(Math.random() * BEAT_TAKES) : 0;
          const start = Math.round((step * TENSE_STEP + Math.random() * 0.006) * rate) % frames;
          stamp(data, bank.get(`${part}:${token}:${take}`), start, 0.86 + Math.random() * 0.14);
        }
      }
      tracks.set(name, track);
      await breath();
    }
    return tracks;
  } catch {
    return null;
  }
}

// 미리 만들어 둔 판 위에서 긴박한 곡을 이끈다.
// 낮은 북은 그 자리에서 치고(심문에서만), 세 번에 한 번은 앞의 네 마디에서 가락을 쉬게 한다.
function cue(scene) {
  const drums = TENSE_PARTS[scene].includes('drum');
  return (rig, index, t, gains) => {
    const step = index % TENSE_STEPS;
    const token = drums ? TENSE_SCORE.drum[step] : null;
    if (token !== null) TENSE_PLAYERS.drum(rig, t + Math.random() * 0.006, token, 0.86 + Math.random() * 0.14);
    const lead = gains?.get('lead');
    if (lead && step === 0 && Math.floor(index / TENSE_STEPS) % 3 === 2) {
      // 바퀴가 바뀌는 때에는 울리는 가락이 없어서, 크기를 바로 바꿔도 소리가 튀지 않는다.
      lead.gain.setValueAtTime(0, t);
      lead.gain.setValueAtTime(1, t + 4 * BAR_STEPS * TENSE_STEP - 0.01);
    }
  };
}

/* ───────── 미리 만들어 두기와 악단 ───────── */

// 한 번에 그리는 소리의 수. 소리마다 줄(채널)을 하나씩 주어 한꺼번에 그리는데, 옛 기기는 열 줄까지만 그릴 수 있다.
const BANK_LINES = 8;
const BAKE_PATIENCE_MS = 6000; // 이만큼 기다려도 판을 다 만들지 못하면 그 자리에서 낸다

// 화면이 숨을 쉬게 잠깐 쉰다(판을 만드는 계산이 화면을 붙잡지 않게).
const breath = () =>
  new Promise((resolve) => {
    globalThis.setTimeout(resolve, 0);
  });

// 미리 그리는 장치에 올려 둔 소리를 그려 낸다.
function rendered(ctx) {
  return new Promise((resolve, reject) => {
    ctx.oncomplete = (event) => resolve(event.renderedBuffer);
    const rendering = ctx.startRendering(); // 옛 사파리는 약속을 돌려주지 않고 oncomplete만 부른다
    if (rendering && typeof rendering.then === 'function') rendering.then(resolve, reject);
  });
}

// 소리 여러 개를 한 번씩 그린다: 이름 → 그 소리
// sounds: [이름, write(길)]의 목록. write는 시각 0에 소리를 올린다 / seconds: 가장 긴 소리의 길이
async function drawBank(rate, seconds, sounds) {
  const Offline = globalThis.OfflineAudioContext ?? globalThis.webkitOfflineAudioContext;
  const bank = new Map();
  for (let first = 0; first < sounds.length; first += BANK_LINES) {
    const group = sounds.slice(first, first + BANK_LINES);
    const ctx = new Offline(group.length, Math.ceil(seconds * rate), rate);
    const merger = ctx.createChannelMerger(group.length);
    merger.connect(ctx.destination);
    group.forEach(([, write], line) => {
      const out = ctx.createGain();
      out.connect(merger, 0, line);
      write({ ctx, dry: out });
    });
    const drawn = await rendered(ctx);
    group.forEach(([name], line) => {
      // 소리가 끝난 뒤의 빈 꼬리는 잘라 낸다(겹쳐 얹을 때 헛일을 하지 않게).
      const data = drawn.getChannelData(line);
      let end = data.length;
      while (end > 0 && data[end - 1] === 0) end -= 1;
      bank.set(name, data.subarray(0, end));
    });
  }
  return bank;
}

// 소리 하나를 판의 start 자리에 level 크기로 겹쳐 얹는다. 판의 끝을 넘어가는 꼬리는 앞머리로 돌려 얹는다.
// 그래야 판을 되풀이해 틀 때 이음매에서 소리가 끊기지 않는다.
function stamp(data, sound, start, level = 1) {
  const head = Math.min(sound.length, data.length - start);
  for (let i = 0; i < head; i += 1) data[start + i] += sound[i] * level;
  for (let i = head; i < sound.length; i += 1) data[i - head] += sound[i] * level;
}

/**
 * 곡풍마다 정해 둔 것
 * step: 한 칸의 길이(초) / level: 이 곡의 크기 / fade: 판을 틀기 시작할 때 서서히 키우는 시간(초)
 * bake(소리 장치): 판을 미리 만든다(이름 → 판, 못 만들면 null) / stems(장면): 그 장면에서 트는 판의 이름들
 * over(장면): 판 위에서 그 자리에서 내는 소리의 연주자 / live(장면): 판 없이 모든 소리를 그 자리에서 내는 연주자
 * 연주자는 (길, 칸 번호, 시각, 판마다의 크기 손잡이)를 받아 그 칸을 연주한다.
 */
const STYLES = {
  calm: {
    step: CALM_STEP,
    level: 1,
    // 판의 앞머리에는 마지막 화음이 사라지는 꼬리가 얹혀 있다. 처음 틀 때 그것이 도드라지지 않게 서서히 키운다.
    fade: BED_FADE,
    bake: bakeCalm,
    stems: (scene) => [scene],
    over: (scene) => drift(scene, false),
    live: (scene) => drift(scene, true),
  },
  tense: {
    step: TENSE_STEP,
    level: TENSE_LEVEL,
    fade: 0, // 짧은 소리뿐이라 앞머리에 얹힌 꼬리가 들리지 않는다
    bake: bakeTense,
    stems: (scene) => TENSE_STEMS[scene],
    over: cue,
    live: march,
  },
};

/** 악보 모음(확인용으로도 쓴다) */
export const SONGS = { calm: CALM, tense: TENSE };

/**
 * 곡풍(style)과 장면(scene)에 맞는 연주자: { step, level, stems, play }
 * baked가 참이면 미리 만들어 둔 판(stems) 위에서 연주하는 연주자, 아니면 모든 소리를 그 자리에서 내는 연주자
 */
export function player(style, scene, baked = false) {
  const { step, level, stems, over, live } = STYLES[style];
  return { step, level, stems: stems(scene), play: (baked ? over : live)(scene) };
}

/** 곡풍의 판을 미리 만든다(확인용으로도 쓴다): 이름 → 판. 만들 수 없으면 null */
export function bakeTracks(ctx, style) {
  return STYLES[style].bake(ctx);
}

// 만들어 둔 판을 찾는다. 없으면 만들기 시작한다. (이름 → 판)의 약속을 돌려준다(만들 수 없으면 null의 약속).
function tracksOf(rig, style) {
  if (!rig.tracks.has(style)) rig.tracks.set(style, bakeTracks(rig.ctx, style).catch(() => null));
  return rig.tracks.get(style);
}

/* 최후 변론의 북 연타를 미리 만들어 두기 */

const ROLL_STROKE_SECONDS = 0.32; // 북 한 번을 그려 두는 길이(초): 가장 긴 울림이 사라질 때까지
const ROLL_TAKES = 3; // 채가 닿는 소리는 칠 때마다 조금씩 달라야 한다. 손마다 몇 가지를 그려 두고 돌려 쓴다
const ROLL_TAIL_SECONDS = 1.2; // 마지막 북과 법정의 울림이 사라질 때까지

/**
 * 북 연타 한 번을 통째로 만든다(확인용으로도 쓴다). 법정의 울림까지 입힌 소리. 만들 수 없으면 null
 * 북 한 번씩만 그려 두었다가 악보(rollStrokes)대로 겹쳐 얹고, 마지막에 울림을 한 번 입힌다.
 */
export async function bakeRoll(rate, seconds = ROLL_SECONDS) {
  try {
    const sounds = [];
    ROLL_PITCHES.forEach((pitch, hand) => {
      for (let take = 0; take < ROLL_TAKES; take += 1) sounds.push([`${hand}:${take}`, (rig) => drum(rig, 0, pitch, 1)]);
    });
    const bank = await drawBank(rate, ROLL_STROKE_SECONDS, sounds);

    const Offline = globalThis.OfflineAudioContext ?? globalThis.webkitOfflineAudioContext;
    const frames = Math.ceil((seconds + ROLL_TAIL_SECONDS) * rate);
    const ctx = new Offline(2, frames, rate);
    const plain = ctx.createBuffer(1, frames, rate); // 울림을 입히기 전의 북 연타
    const data = plain.getChannelData(0);
    for (const [at, hand, power] of rollStrokes(seconds)) {
      const take = Math.floor(Math.random() * ROLL_TAKES);
      stamp(data, bank.get(`${hand}:${take}`), Math.round(at * rate), power);
    }

    const source = ctx.createBufferSource();
    source.buffer = plain;
    const amount = ctx.createGain();
    amount.gain.value = DRUM_WET * HALL_LEVEL;
    const reverb = ctx.createConvolver();
    reverb.buffer = hall(ctx);
    source.connect(ctx.destination);
    source.connect(amount);
    amount.connect(reverb);
    reverb.connect(ctx.destination);
    source.start(0);
    return await rendered(ctx);
  } catch {
    return null;
  }
}

// 북 연타를 미리 만들어 길에 얹어 둔다. 배경 음악의 판을 먼저 만든다(음악이 늦게 시작하지 않게. 북 연타는 재판의 끝에서야 쓰인다).
function prepareRoll(rig, style) {
  const first = style === 'off' ? Promise.resolve() : tracksOf(rig, style);
  first
    .then(() => bakeRoll(rig.ctx.sampleRate))
    .then((buffer) => {
      if (buffer) rig.roll = { seconds: ROLL_SECONDS, buffer };
    });
}

// 악단: 곡 하나를 멈출 때까지 되풀이해 연주한다.
// 미리 만들어 둔 판을 되풀이해 틀고, 그 자리에서 내는 소리는 조금 앞의 것까지만 미리 걸어 두며 자주 들여다본다.
function startBand(rig, style, scene, wait) {
  const lane = rig.music;
  const { ctx } = lane;
  const voice = branch(lane);
  const planned = ctx.currentTime + 0.08 + wait;
  const loops = []; // 되풀이해 트는 판들
  let timer = null;
  let stopped = false;

  // tracks: 미리 만들어 둔 판(이름 → 판). null이면 모든 소리를 그 자리에서 낸다.
  const begin = (tracks) => {
    if (stopped) return;
    const baked = tracks !== null;
    const { step, level, stems, play } = player(style, scene, baked);
    const gains = new Map(); // 판마다의 크기 손잡이
    let index = 0;
    let origin = Math.max(planned, ctx.currentTime + 0.08);
    if (baked) {
      for (const name of stems) {
        const source = ctx.createBufferSource();
        const gain = ctx.createGain();
        source.buffer = tracks.get(name);
        source.loop = true;
        source.connect(gain);
        gain.connect(voice.dry);
        source.start(origin); // 같은 순간에 시작한 판들은 길이가 같아서 끝까지 박자가 맞는다
        loops.push(source);
        gains.set(name, gain);
      }
    }
    const { fade } = STYLES[style];
    if (baked && fade > 0) {
      voice.dry.gain.value = 0;
      voice.dry.gain.setValueAtTime(0, origin);
      voice.dry.gain.linearRampToValueAtTime(level, origin + fade);
    } else {
      voice.dry.gain.value = level;
    }
    const pump = () => {
      if (ctx.state !== 'running') return;
      const now = ctx.currentTime;
      // 밀렸으면(한동안 들여다보지 못함) 지나간 음을 몰아 치지 않고 지금부터 잇는다.
      // 판을 틀고 있을 때는 박자가 판에 매여 있으므로 옮기지 않고, 지나간 칸만 건너뛴다.
      if (!baked && origin + index * step < now) origin = now + 0.05 - index * step;
      while (origin + index * step < now + AHEAD) {
        const t = origin + index * step;
        if (t >= now) play(voice, index, t, gains);
        index += 1;
      }
    };
    pump();
    timer = globalThis.setInterval(pump, 90);
  };

  // 판을 다 만들면 시작한다. 너무 오래 걸리면 기다리지 않고 그 자리에서 낸다.
  const patience = new Promise((resolve) => {
    globalThis.setTimeout(resolve, BAKE_PATIENCE_MS, null);
  });
  Promise.race([tracksOf(rig, style), patience]).then(begin);

  return {
    key: `${style}:${scene}`,
    stop() {
      stopped = true;
      globalThis.clearInterval(timer);
      for (const source of loops) {
        try {
          source.stop(ctx.currentTime + 0.9);
        } catch {
          // 이미 멈췄다
        }
      }
      voice.stop(0.5);
    },
  };
}

/* ───────── 켜고 끄기 ───────── */

export function createSound({ enabled = true, music = 'calm' } = {}) {
  const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  let on = enabled; // 효과음
  let style = music; // 배경 음악의 곡풍: 'calm' · 'tense' · 'off'
  let scene = null; // 지금 화면에 맞는 곡('lobby' · 'exam'). null이면 음악이 멎는다
  let band = null; // 연주 중인 악단
  let rig = null;
  // 깨우기 시작한 직후(같은 손가락이 부른 소리)만 미리 받아 둔다. 깨어나자마자 난다.
  // 더 오래 받아 두면 잠든 동안 쌓인 소리가 깨어날 때 한꺼번에 터진다.
  let graceUntil = 0;

  // 배경 음악을 지금 상태(곡풍 · 장면 · 소리가 깨어 있는가)에 맞춘다. 이미 맞으면 건드리지 않는다.
  function conduct(wait = 0) {
    const playing = style !== 'off' && scene !== null && rig !== null && rig.ctx.state === 'running';
    const want = playing ? `${style}:${scene}` : null;
    if ((band?.key ?? null) === want) return;
    band?.stop();
    band = playing ? startBand(rig, style, scene, wait) : null;
  }

  // 소리를 깨운다. 화면을 누른 그 순간에 불러야 브라우저가 허락한다.
  function wake() {
    if (!(on || style !== 'off') || !Context) return;
    try {
      if (rig === null) {
        rig = buildRig(new Context());
        rig.dry.gain.value = on ? 1 : 0;
        prepareRoll(rig, style);
      }
      const { ctx } = rig;
      // 아직 잠들어 있으면 누를 때마다 다시 깨운다(누르기 시작할 때는 허락하지 않고 손을 뗄 때 허락하는 기기가 있다).
      if (ctx.state !== 'running' && !document.hidden) {
        graceUntil = performance.now() + WAKE_GRACE_MS;
        ctx
          .resume()
          .then(() => conduct())
          .catch(() => {});
      } else {
        conduct();
      }
    } catch {
      rig = null; // 소리를 낼 수 없는 기기: 조용히 넘어간다
      band = null;
    }
  }

  // 효과음도 음악도 꺼졌으면 소리 장치를 닫는다. 다시 켜면 새로 만든다.
  function rest() {
    if (on || style !== 'off' || rig === null) return;
    band?.stop();
    band = null;
    rig.ctx.close().catch(() => {});
    rig = null;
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
      if (on) wake();
      // 끄면 울리던 효과음까지 곧바로 끊는다(효과음의 길을 막는다).
      if (rig !== null) rig.dry.gain.setTargetAtTime(on ? 1 : 0, rig.ctx.currentTime, 0.01);
      rest();
    },
    musicStyle: () => style,
    setMusic(value) {
      style = value;
      if (style !== 'off') wake();
      conduct();
      rest();
    },
    // wait: 새 곡을 이만큼(초) 기다렸다가 시작한다
    setScene(name, wait = 0) {
      scene = name;
      conduct(wait);
    },
  };
}
