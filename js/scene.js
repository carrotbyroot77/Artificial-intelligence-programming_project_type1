// 3D 법정 무대(PLAN.md 9번): 그리기, 구도, 움직임. 세트와 인물의 모양은 cast.js에 있다.
// 캔버스 하나를 화면의 "자리"(slot)로 옮겨 가며 쓴다. 터치는 가로채지 않는다(CSS의 pointer-events: none).

import {
  AmbientLight,
  DirectionalLight,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from '../vendor/three.module.min.js';
import { DESK_TOP, NAVY, STAND, buildCrowd, buildJudge, buildParcel, buildRoom } from './cast.js';

const MAX_PIXEL_RATIO = 2;
const MIN_HEIGHT = 72; // 자리가 이보다 낮으면 장면을 숨긴다
const NEAR = 0.5;
const FAR = 90;
const FRAME_MARGIN = 1.05;

const ROW_ASPECT = 2.5; // 창이 이보다 납작하면 전경을 정면에서 잡는다

// 구도. at: 카메라 자리 / look: 바라보는 곳 / sway: 평소에 흔들리는 폭
// frame: 창의 가로세로 비율이 어떻든 화면에 들어와야 하는 점들. 보이는 범위를 여기에 맞춘다.
const SHOTS = {
  // 전경: 방청석 왼쪽 뒤 위에서 비스듬히 본 법정 전체
  wide: {
    at: [-5.6, 5.3, 10.6],
    look: [0.5, 1.8, -1.4],
    sway: 0.1,
    frame: [
      [0, 3.95, -4.05], // 재판장 머리 위
      [-4.5, 4.45, -4.8], // 태극기 깃대 끝
      [5.6, 3.0, -5.7], // 현판 오른쪽 끝
      [-3.7, 1.9, 3.1], // 방청객 양 끝의 어깨
      [3.6, 1.7, 3.1],
    ],
  },
  // 전경(납작한 창): 방청석 뒤에서 정면으로. 방청객 머리 사이로 상자가 보인다
  row: {
    at: [0.35, 3.4, 9.5],
    look: [0.35, 2.5, -2],
    sway: 0.06,
    frame: [
      [-4.5, 4.45, -4.8], // 태극기 깃대 끝
      [5.6, 2.5, -5.7], // 현판 오른쪽 끝
      [0.7, 1.2, -0.3], // 상자 아래
    ],
  },
  // 재판장: 피고석 앞 낮은 곳에서 올려다본다. 앞에는 상자, 뒤에는 재판장
  judge: {
    at: [-0.5, 1.3, 2.4],
    look: [0.3, 2.5, -3],
    sway: 0.03,
    frame: [
      [0, 3.95, -4.05], // 재판장 머리 위
      [-1.5, 2.0, -3.2], // 법대 왼쪽
      [1.5, 1.05, 0.1], // 상자의 오른쪽 아래
      [0.1, 2.05, -0.3], // 상자의 왼쪽 위
    ],
  },
  // 피고석: 방청객 어깨 너머로 본 상자
  stand: {
    at: [0.66, 3.4, 7.2],
    look: [0.7, 1.8, -1.2],
    sway: 0.04,
    frame: [
      [0.05, 2.25, -0.3], // 상자의 왼쪽 위(이름표 자리까지)
      [1.35, 1.1, -0.3], // 상자의 오른쪽 아래
      [-0.45, 2.6, 3.1], // 틈 양쪽 방청객의 머리
      [1.85, 2.6, 3.1],
    ],
  },

  // ── 선고 막(8단계): 세로로 긴 화면 전체를 쓴다. 글이 놓일 자리(아래의 자막, 위의 도장)는 frame으로 비워 둔다 ──

  // 최후 변론: 피고석 앞에서 상자를 가까이 본다. 뒤로 법대와 재판장이 올려다보인다
  plea: {
    at: [0.95, 1.45, 3.3],
    look: [0.6, 1.9, -1.5],
    sway: 0.02,
    frame: [
      [0, 4.3, -4.05], // 재판장 머리 위
      [0.05, 1.1, 0.15], // 상자의 양옆
      [1.35, 1.1, 0.15],
      [0.7, 0.35, 0.3], // 자막 자리
    ],
  },
  // 변론을 듣는 동안 여기까지 천천히 다가간다
  pleaNear: {
    at: [0.9, 1.45, 2.6],
    look: [0.6, 1.9, -1.5],
    sway: 0.02,
    frame: [
      [0, 4.3, -4.05],
      [0.05, 1.1, 0.15],
      [1.35, 1.1, 0.15],
      [0.7, 0.45, 0.3],
    ],
  },
  // 선고: 법대 아래에서 재판장과 판사봉을 올려다본다
  bench: {
    at: [-0.9, 1.5, 0.2],
    look: [0.35, 2.9, -4.05],
    sway: 0.02,
    frame: [
      [1.25, 4.1, -3.6], // 들어 올린 판사봉
      [-0.9, 2.0, -2.7], // 법대
      [1.6, 2.0, -2.7],
      [0.3, 1.1, -2.7], // 자막 자리
    ],
  },
  // 판결: 방청석 왼쪽 뒤에서 비스듬히 본 법정. 방청객이 줄지어 보이고, 위쪽 빈 벽에 도장이 찍힌다
  gallery: {
    at: [-7.2, 4.3, 7.6],
    look: [0.9, 1.8, 0.4],
    sway: 0.05,
    frame: [
      [-4.0, 1.1, 3.3], // 방청객 양 끝
      [3.85, 2.7, 3.1],
      [-0.8, 3.95, -4.05], // 재판장
      [2, 9, -5.9], // 도장 자리
    ],
  },
};

const TAU = Math.PI * 2;
const KNOCK = 0.42; // 판사봉을 한 번 내려치는 데 걸리는 시간(초)
const TAP = 0.5; // 질문하며 톡 치는 데 걸리는 시간
const TAP_AT = 0.45; // 질문이 뜨고 이만큼 뒤에 톡 친다
const SLAM = 0.62; // 휘두르는 동작의 이 지점에서 판사봉이 받침에 닿는다
const ASK_HOLD = 2.4; // 질문이 뜬 뒤 재판장 구도에 머무는 시간
const RULING = 0.55 / SLAM; // 선고의 판사봉: 들어 올림 0.4초, 내려침 0.15초가 되는 길이

/* ───────── 몸짓의 모양: 진행(0 → 1)을 받아 크기를 돌려준다. 범위 밖이면 0 ───────── */

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const smooth = (p) => {
  const k = clamp(p, 0, 1);
  return k * k * (3 - 2 * k);
};
const during = (p) => p > 0 && p < 1;
// 한 번 솟았다 돌아온다
const swell = (p) => (during(p) ? Math.sin(Math.PI * p) : 0);
// 빨리 올라가 머물다 내려온다
const hold = (p, rise = 0.2, fall = 0.3) => (during(p) ? smooth(p / rise) * smooth((1 - p) / fall) : 0);
// 좌우로 흔들리다 잦아든다
const shake = (p, turns) => (during(p) ? Math.sin(p * turns * TAU) * (1 - p) : 0);
// 판사봉: 들어 올렸다가(1) 내려치고(0) 살짝 튄다
const swing = (p) => {
  if (!during(p)) return 0;
  if (p < 0.45) return smooth(p / 0.45);
  if (p < SLAM) return 1 - ((p - 0.45) / (SLAM - 0.45)) ** 2;
  return Math.sin(((p - SLAM) / (1 - SLAM)) * Math.PI) * 0.12;
};

/**
 * 3D 법정을 만든다. WebGL을 못 쓰는 기기(없음 · 초기화 실패 · 그래픽 가속 꺼짐)에서는 null을 돌려준다.
 * still이 true면 움직이지 않는 장면만 그린다(prefers-reduced-motion).
 * onHit(종류): 판사봉이 받침에 닿는 순간에 부른다(소리를 맞추는 데 쓴다).
 *   'tap' 질문하며 톡 침 / 'knock' 법정을 눌러 내려침 / 'ruling' 선고
 */
export function createCourt({ still = false, onHit = () => {} } = {}) {
  const canvas = document.createElement('canvas');
  const attributes = {
    alpha: false,
    antialias: true,
    stencil: false,
    powerPreference: 'low-power',
    failIfMajorPerformanceCaveat: true, // 그래픽 가속이 없으면 끊기므로 2D로 둔다
  };

  let renderer;
  try {
    const context = canvas.getContext('webgl2', attributes);
    if (!context) return null;
    renderer = new WebGLRenderer({ canvas, context, ...attributes });
  } catch {
    return null;
  }
  renderer.setClearColor(NAVY);

  /* ───────── 무대 ───────── */

  const scene = new Scene();
  scene.add(new AmbientLight(0xffffff, 1.7));
  const sun = new DirectionalLight(0xffffff, 2.3);
  sun.position.set(-6, 10, 8);
  scene.add(sun);

  const room = buildRoom();
  const judge = buildJudge();
  const parcel = buildParcel();
  const crowd = buildCrowd();
  scene.add(room.group, judge.group, parcel.group, ...crowd.map((person) => person.group));

  // 3D 위에 얹는 HTML: 상자의 이름표, 판사봉 소리, 눌러 보라는 안내
  const tag = document.createElement('p');
  tag.className = 'scene-tag';
  tag.hidden = true;
  const bang = document.createElement('p');
  bang.className = 'scene-bang';
  bang.append(Object.assign(document.createElement('b'), { textContent: '탕!' }));
  const hint = document.createElement('p');
  hint.className = 'scene-hint';
  hint.textContent = '법정을 눌러 보십시오';

  /* ───────── 구도 ───────── */

  const camera = new PerspectiveCamera(); // 보이는 범위(투영)는 fit과 frame에서 직접 정한다
  const probe = new PerspectiveCamera();
  const spot = new Vector3();
  const eye = new Vector3();
  const aim = new Vector3();
  const lens = { left: -1, right: 1, top: 1, bottom: -1 }; // 거리 1에서 화면에 담는 범위
  const fitted = {}; // 구도마다 지금 창의 비율에 맞춘 범위
  // 구도를 바꾸는 중: 떠나온 자리(eye · aim · lens · sway)에서 to로 간다
  const cut = { to: 'rest', at: -Infinity, length: 1, eye: new Vector3(), aim: new Vector3(), lens: { ...lens }, sway: 0 };
  let sway = 0;
  let rest = 'wide'; // 평소 구도(전경). 구도 이름 'rest'는 이것을 가리킨다
  let backAt = Infinity; // 이 시각이 지나면 전경으로 돌아간다

  // 창의 비율에 맞춰 구도마다 보이는 범위를 정한다. frame이 창 한가운데에 꼭 맞게 들어온다.
  function fit(width, height) {
    const aspect = width / height;
    rest = aspect > ROW_ASPECT ? 'row' : 'wide';
    for (const [name, shot] of Object.entries(SHOTS)) {
      probe.position.set(...shot.at);
      probe.lookAt(...shot.look);
      probe.updateMatrixWorld();
      let left = Infinity;
      let right = -Infinity;
      let top = -Infinity;
      let bottom = Infinity;
      for (const point of shot.frame) {
        const seen = spot.set(...point).applyMatrix4(probe.matrixWorldInverse);
        left = Math.min(left, seen.x / -seen.z);
        right = Math.max(right, seen.x / -seen.z);
        top = Math.max(top, seen.y / -seen.z);
        bottom = Math.min(bottom, seen.y / -seen.z);
      }
      let wide = (right - left) * FRAME_MARGIN;
      let tall = (top - bottom) * FRAME_MARGIN;
      if (wide / tall < aspect) wide = tall * aspect;
      else tall = wide / aspect;
      const across = (left + right) / 2;
      const middle = (top + bottom) / 2;
      fitted[name] = { left: across - wide / 2, right: across + wide / 2, top: middle + tall / 2, bottom: middle - tall / 2 };
    }
  }

  function go(name, length, now) {
    if (cut.to === name) return;
    cut.eye.copy(eye);
    cut.aim.copy(aim);
    Object.assign(cut.lens, lens);
    cut.sway = sway;
    cut.to = name;
    cut.at = now;
    cut.length = length;
  }

  // 움직이지 않고 그 구도로 바로 넘어간다.
  function jump(name) {
    const key = name === 'rest' ? rest : name;
    eye.set(...SHOTS[key].at);
    aim.set(...SHOTS[key].look);
    Object.assign(lens, fitted[key]);
    sway = SHOTS[key].sway;
    cut.to = name;
    cut.at = -Infinity;
  }

  // 카메라를 지금 구도에 놓는다. 멈춘 장면(frozen)은 언제나 전경이다.
  function frame(t, frozen, jolt) {
    const name = frozen || cut.to === 'rest' ? rest : cut.to;
    const shot = SHOTS[name];
    const k = frozen ? 1 : smooth((t - cut.at) / cut.length);
    eye.lerpVectors(cut.eye, spot.set(...shot.at), k);
    aim.lerpVectors(cut.aim, spot.set(...shot.look), k);
    for (const side of Object.keys(lens)) lens[side] = cut.lens[side] + (fitted[name][side] - cut.lens[side]) * k;
    sway = cut.sway + (shot.sway - cut.sway) * k;

    const drift = frozen ? 0 : sway;
    camera.position.set(
      eye.x + Math.sin(t * 0.29) * drift,
      eye.y + Math.sin(t * 0.41 + 1) * drift * 0.5 + jolt,
      eye.z,
    );
    camera.lookAt(aim.x, aim.y + jolt, aim.z);
    camera.projectionMatrix.makePerspective(
      lens.left * NEAR,
      lens.right * NEAR,
      lens.top * NEAR,
      lens.bottom * NEAR,
      NEAR,
      FAR,
    );
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }

  /* ───────── 움직임 ───────── */

  // 몸짓이 시작된 시각(초). 아직 없었으면 아주 먼 과거다.
  // swing · lift · jolt: 판사봉을 한 번 휘두르는 시간, 들어 올리는 높이, 화면이 흔들리는 폭
  // tapped · banged: 그 몸짓의 판사봉이 이미 받침에 닿았는가(닿는 순간에 한 번만 알리려고 둔다)
  const cue = {
    ask: -99,
    tapped: true,
    react: -99,
    mood: 1,
    knock: -99,
    banged: true,
    swing: KNOCK,
    lift: 1.05,
    jolt: 0.05,
  };
  // 선고(8단계)의 흐름: '' 평소 → 'plea' 최후 변론(또는 'remark' 재판부의 한마디) → 'sentence' 판사봉 → 'ruled' 판결(verdict)이 났다
  const trial = { act: '', at: -99, verdict: '' };
  let begging = 0; // 상자가 애원하는 정도(0 ~ 1)
  let speaking = 0; // 재판장이 한마디 하는 정도(0 ~ 1)
  // 평소 움직임의 박자를 정하는 값. 재판이 쓰는 Math.random은 건드리지 않는다.
  let rolls = 0;
  const roll = () => {
    rolls += 1;
    const value = Math.sin(rolls * 127.1) * 43758.5453;
    return value - Math.floor(value);
  };
  const lids = { judge: { at: 1.4 }, parcel: { at: 2.3 } }; // 다음에 눈을 깜빡일 시각
  const gossip = { at: 3, pair: 1 }; // 다음에 수군거릴 시각과 짝(pair번째와 그 오른쪽 사람)
  let filming = 0; // 휴대폰을 얼마나 들어 올렸나(0 ~ 1)
  let clockAt = -Infinity;
  let knocked = false; // 한 번이라도 눌러 봤으면 안내를 다시 보이지 않는다

  const blink = (lid, t) => {
    if (t > lid.at + 0.13) lid.at = t + 1.8 + roll() * 3.4;
    return t >= lid.at ? 0.1 : 1;
  };

  // 지금 시각의 자세를 잡는다. 돌려주는 값은 판사봉에 맞아 화면이 흔들리는 정도다.
  function pose(t, dt) {
    const asked = t - cue.ask;
    const reacted = t - cue.react;
    const hit = t - cue.knock - cue.swing * SLAM; // 내려친 판사봉이 받침에 닿은 뒤로 흐른 시간
    const tapped = asked - TAP_AT - TAP * SLAM; // 톡 친 판사봉이 닿은 뒤로 흐른 시간
    const { mood } = cue;

    // 선고: 변론 중에는 상자가 애원하고, 판결이 나면 모두가 판결에 맞춰 반응한다.
    const acted = t - trial.at; // 지금 대목(변론 · 선고 · 판결)이 시작된 뒤로 흐른 시간
    const { verdict } = trial;
    const felt = verdict ? smooth((acted - 0.2) / 0.25) : 0; // 판결을 듣고 반응하는 정도
    const glad = verdict === 'allow' ? felt : 0;
    const unsure = verdict === 'hold' ? felt : 0;
    const sunk = verdict === 'reject' ? felt : 0;
    begging += ((trial.act === 'plea' ? 1 : 0) - begging) * Math.min(1, dt * 9);
    speaking += ((trial.act === 'remark' ? 1 : 0) - speaking) * Math.min(1, dt * 9);
    const dread = trial.act === 'sentence' ? smooth(acted / 0.2) : 0; // 선고를 기다리며 굳는다

    // 재판장: 질문하며 몸을 숙이고 상자를 본다. 답을 들으면 방청석보다 한 박자 늦게 반응한다.
    // 변론은 몸을 숙여 듣고, 한마디 할 때도 몸을 숙인다
    const lean = Math.max(hold(asked / 2.3, 0.14, 0.3), begging * 0.7, speaking * 0.6);
    const ruling = reacted - 0.25;
    const decided = verdict ? acted - 0.15 : -1;
    const attend = Math.max(lean, hold(ruling / 1.5, 0.15, 0.3));
    judge.torso.rotation.x = 0.02 + Math.sin(t * 1.3) * 0.008 + lean * 0.13;
    judge.head.rotation.set(
      0.04 +
        lean * 0.15 +
        Math.sin(acted * 9) * 0.045 * speaking + // 말하며 고개를 까딱인다
        (mood === 2 ? shake(ruling / 1.1, 2) * 0.3 : 0) + // 2점: 끄덕
        (verdict === 'allow' ? shake(decided / 1.3, 2.5) * 0.3 : 0), // 허가: 끄덕
      Math.sin(t * 0.37) * 0.14 * (1 - attend) +
        attend * 0.18 +
        (mood === 0 ? shake(ruling / 1.2, 2.5) * 0.4 : 0) + // 0점: 절레절레
        (verdict === 'reject' ? shake(decided / 1.3, 3) * 0.4 : 0), // 기각: 절레절레
      (mood === 1 ? hold(ruling / 1.5, 0.2, 0.3) * 0.24 : 0) + unsure * 0.24, // 1점 · 보류: 갸웃
    );
    judge.eyes.scale.y = blink(lids.judge, t);
    judge.arm.rotation.x =
      -judge.torso.rotation.x - swing((t - cue.knock) / cue.swing) * cue.lift - swing((asked - TAP_AT) / TAP) * 0.4;

    // 상자: 언제나 앞을 본다. 기분은 머리 위의 표시(느낌표 · 물음표)와 눈(눈웃음 · 식은땀)으로 보여 준다.
    const breath = Math.sin(t * 2.1);
    const droop = Math.max(mood === 0 ? hold(reacted / 1.7, 0.12, 0.25) : 0, sunk); // 0점 · 기각: 풀이 죽는다
    const puzzled = Math.max(mood === 1 ? hold(reacted / 1.5, 0.12, 0.25) : 0, unsure); // 1점 · 보류: 갸웃한다
    const cheer = mood === 2 ? reacted / 0.9 : -1; // 2점: 신나서 뛴다
    const joy = Math.max(mood === 2 ? hold(reacted / 1.4, 0.1, 0.2) : 0, glad); // 2점 · 허가: 눈웃음
    const recoil = hold(tapped / 1.2, 0.08, 0.35); // 질문과 함께 판사봉이 톡 울리면 움찔 물러선다
    const startle = hold(hit / 0.9, 0.06, 0.5) * (1 - felt); // 판사봉을 내려치면 깜짝 뛴다
    const hop =
      swell(tapped / 0.28) * 0.1 +
      swell(hit / 0.45) * 0.45 +
      (during(cheer) ? Math.abs(Math.sin(cheer * TAU)) * 0.3 : 0) +
      Math.abs(Math.sin(acted * 10.5)) * 0.05 * begging + // 애원하며 들썩인다
      Math.abs(Math.sin((acted - 0.2) * 8)) * 0.32 * glad; // 허가: 판결문이 나올 때까지 폴짝폴짝
    const squash = breath * 0.015 + droop * 0.13 + swell((hit - 0.45) / 0.18) * 0.1;
    parcel.body.position.y = hop;
    parcel.body.scale.set(1 + squash * 0.6, 1 - squash, 1 + squash * 0.6);
    parcel.body.rotation.set(
      -recoil * 0.13 + begging * 0.1 - dread * 0.07, // 애원할 때는 앞으로, 선고를 기다릴 때는 뒤로 기운다
      Math.sin(t * 0.45) * 0.22 * (1 - Math.max(droop, begging, dread)),
      (mood === 1 ? shake(reacted / 1.4, 2) * 0.22 : 0) + // 1점: 기우뚱
        Math.sin(reacted * 14) * 0.1 * joy + // 2점 · 허가: 좌우로 들썩
        Math.sin(acted * 10.5) * 0.09 * begging + // 애원: 좌우로 흔든다
        Math.sin((acted - 0.25) * 4.4) * 0.2 * unsure + // 보류: 이쪽저쪽으로 기우뚱
        Math.sin(t * 41) * 0.012 * (droop + recoil + dread * 1.5), // 떤다
    );
    const wide = 1 + startle * 0.4 + recoil * 0.25 + begging * 0.15 + dread * 0.3;
    parcel.eyes.visible = joy < 0.35;
    parcel.smiling.visible = !parcel.eyes.visible;
    parcel.eyes.scale.set(wide, wide * blink(lids.parcel, t) * (1 - droop * 0.45), 1);
    const lift =
      0.14 +
      breath * 0.05 +
      startle * 2.1 +
      hold(cheer, 0.15, 0.3) * 2.3 +
      glad * (2.15 + Math.sin(acted * 16) * 0.2) +
      begging * (1.45 + Math.sin(acted * 21) * 0.3) - // 애원: 팔을 들고 흔든다
      droop * 0.1;
    parcel.arms[0].rotation.z = -lift;
    parcel.arms[1].rotation.z = lift;
    parcel.sweat.visible = droop > 0.08 || begging > 0.5;
    parcel.sweat.position.y = 0.74 - ((t * 0.8) % 1) * 0.3;
    const alarmed = Math.max(recoil, startle);
    parcel.marks.position.y = 0.98 + hop;
    parcel.alarm.visible = alarmed > 0.02;
    parcel.alarm.scale.setScalar(alarmed);
    parcel.doubt.visible = puzzled > 0.02 && !parcel.alarm.visible;
    parcel.doubt.scale.setScalar(puzzled);

    // 방청객: 평소에는 가끔 옆 사람과 수군거린다. 반응하거나 놀란 동안에는 수군거리지 않는다.
    if (t > gossip.at + 2.4) {
      gossip.at = t + 2.5 + roll() * 5;
      gossip.pair = Math.floor(roll() * (crowd.length - 1));
    }
    const busy = during(reacted / 1.8) || during((hit + 0.3) / 1.6) || trial.act !== '';
    const murmur = busy ? 0 : hold((t - gossip.at) / 2.4, 0.2, 0.25);
    const flinch = hold((hit - 0.03) / 0.8, 0.08, 0.6) * (1 - felt);
    crowd.forEach((person, i) => {
      const beat = i * 1.9;
      let rise = swell(tapped / 0.25) * 0.03 - flinch * 0.07;
      let tilt = 0;
      let nod = -flinch * 0.32; // 놀라면 움츠린다
      let turn = Math.sin(t * 0.31 + beat) * 0.1;
      let cock = Math.sin(t * 0.53 + beat) * 0.035;
      let slump = 0; // 윗몸을 앞으로 숙인 정도

      if (i === gossip.pair) {
        turn -= murmur * 0.7;
        tilt -= murmur * 0.1;
        nod += murmur * Math.sin(t * 11) * 0.05; // 말하는 쪽은 고개를 까딱인다
      } else if (i === gossip.pair + 1) {
        turn += murmur * 0.6;
        tilt += murmur * 0.08;
      }

      // 판결(8단계): 허가는 번갈아 점프, 보류는 좌우로 갸웃, 기각은 고개 숙임. 한 사람씩 조금 늦게 따라 한다.
      const moved = verdict ? smooth((acted - 0.2 - i * 0.04) / 0.25) : 0;
      if (verdict === 'allow') {
        rise += Math.max(0, Math.sin((acted - 0.2) * 9 + (i % 2) * Math.PI)) * 0.34 * moved;
      } else if (verdict === 'hold') {
        const swayed = Math.sin((acted - 0.2) * 4.4 + (i % 2) * Math.PI) * moved;
        cock += swayed * 0.36;
        tilt += swayed * 0.07;
      } else if (verdict === 'reject') {
        nod -= moved * 0.75;
        slump = moved * 0.3;
        rise -= moved * 0.05;
      }

      if (mood === 2) {
        const p = (reacted - 0.05 - (i % 2) * 0.14) / 0.9; // 2점: 번갈아 폴짝
        if (during(p)) rise += Math.abs(Math.sin(p * TAU)) * 0.26;
      } else if (mood === 1) {
        cock += hold((reacted - 0.05 - i * 0.06) / 1.4, 0.2, 0.3) * (i % 2 ? 0.34 : -0.34); // 1점: 갸웃
      } else {
        const p = (reacted - 0.05 - i * 0.04) / 1.2; // 0점: 들썩이며 고개를 젓는다
        tilt += shake(p, 3) * 0.1;
        turn += shake(p, 3.5) * 0.32;
      }

      person.group.position.y = person.baseY + rise;
      person.group.rotation.set(-slump, 0, tilt);
      person.head.rotation.set(nod, turn, cock);
    });

    // 휴대폰: 볼거리가 생기면 들어 올려 찍는다. 선고는 처음부터 끝까지 찍는다.
    const worthFilming = during(hit / 2.6) || (mood !== 1 && during((reacted - 0.1) / 1.7)) || trial.act !== '';
    filming += ((worthFilming ? 1 : 0) - filming) * Math.min(1, dt * 9);
    for (const person of crowd) if (person.phone) person.phone.rotation.x = -1.2 * (1 - filming);

    // 태극기는 살랑이고, 벽시계는 지금 시각을 가리킨다.
    room.flag.rotation.y = -0.12 + Math.sin(t * 0.9) * 0.07 + shake(hit / 1.1, 3) * 0.1;
    if (Math.abs(t - clockAt) > 5) {
      clockAt = t;
      const now = new Date();
      const minutes = now.getMinutes() + now.getSeconds() / 60;
      room.minuteHand.rotation.z = (-minutes / 60) * TAU;
      room.hourHand.rotation.z = (-((now.getHours() % 12) + minutes / 60) / 12) * TAU;
    }

    // 기각은 도장이 내려찍힐 때 한 번 더 흔들린다.
    return shake(hit / 0.3, 3) * cue.jolt + (verdict === 'reject' ? shake((acted - 0.12) / 0.36, 3) * 0.1 : 0);
  }

  /* ───────── 그리기 ───────── */

  let host = null; // 지금 캔버스가 놓인 자리
  let visible = false;
  let lost = false; // 그래픽 컨텍스트를 잃은 동안에는 그리지 않는다
  let frameId = 0;
  let last = 0;
  let size = { width: 0, height: 0 };
  let tagWidth = 0;

  // 3D 속 한 점에 HTML 조각을 얹는다. 조각은 그 점에서 오른쪽으로 놓이고(폭 room), 창 밖으로 나가지 않는다.
  function pin(node, x, y, z, room) {
    spot.set(x, y, z).project(camera);
    const across = clamp(((spot.x + 1) / 2) * size.width, 8, size.width - room - 8);
    const down = clamp(((1 - spot.y) / 2) * size.height, 30, size.height - 4);
    node.style.transform = `translate(${across.toFixed(1)}px, ${down.toFixed(1)}px)`;
  }

  function draw(seconds) {
    // 멈춘 장면은 아무 몸짓도 없는 0초의 자세다
    const t = still ? 0 : seconds;
    const dt = still ? 1 : clamp(seconds - last, 0, 0.05);
    last = seconds;

    if (!still && t > backAt) {
      backAt = Infinity;
      go('rest', 1.1, t);
    }
    const jolt = pose(t, dt);
    frame(t, still, jolt);
    renderer.render(scene, camera);

    pin(tag, STAND.x, STAND.y + 0.92 + parcel.body.position.y, STAND.z, tagWidth);
    if (!cue.tapped && t >= cue.ask + TAP_AT + TAP * SLAM) {
      cue.tapped = true;
      if (cue.react < cue.ask) onHit('tap'); // 그새 답을 골랐으면(화면이 피고석으로 넘어갔으면) 알리지 않는다
    }
    if (!cue.banged && t >= cue.knock + cue.swing * SLAM) {
      cue.banged = true;
      onHit(cue.swing === RULING ? 'ruling' : 'knock');
      pin(bang, 0.95, DESK_TOP + 1.75, -2.9, bang.offsetWidth); // 판사봉 위, 재판장 머리 옆
      bang.classList.remove('is-on');
      void bang.offsetWidth; // 연달아 쳐도 처음부터 다시 튄다
      bang.classList.add('is-on');
    }
  }

  function loop(now) {
    frameId = requestAnimationFrame(loop);
    draw(now / 1000);
  }

  function stop() {
    cancelAnimationFrame(frameId);
    frameId = 0;
  }

  // 보이는 동안만 그린다. 멈춘 장면이면 한 번만 그린다.
  function refresh() {
    stop();
    hint.hidden = still;
    if (!visible || lost) return;
    if (still) draw(0);
    else frameId = requestAnimationFrame(loop);
  }

  function resize() {
    if (!host) return;
    const width = host.clientWidth;
    const height = host.clientHeight;
    visible = width > 0 && height >= MIN_HEIGHT;
    host.classList.toggle('is-live', visible && !lost);
    if (visible) {
      size = { width, height };
      tagWidth = tag.offsetWidth;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO));
      renderer.setSize(width, height, false);
      fit(width, height);
    }
    refresh();
  }

  const observer = new ResizeObserver(resize);

  function detach() {
    if (!host) return;
    observer.unobserve(host);
    host.classList.remove('is-live');
    canvas.remove();
    tag.remove();
    bang.remove();
    hint.remove();
    host = null;
    visible = false;
    stop();
  }

  // 캔버스를 그 자리에 놓는다. 거기서 움직이는 장면을 보여 줄 수 있으면 true를 돌려준다.
  function attach(slot) {
    if (host === slot) return playing();
    detach();
    host = slot;
    host.append(canvas, tag, bang);
    if (!knocked) host.append(hint);
    // 새 자리에서는 전경에서, 평소 모습으로 시작한다
    cut.to = 'rest';
    cut.at = -Infinity;
    backAt = Infinity;
    cue.ask = -99;
    cue.react = -99;
    cue.knock = -99;
    cue.tapped = true;
    cue.banged = true;
    trial.act = '';
    trial.verdict = '';
    begging = 0;
    speaking = 0;
    observer.observe(host);
    resize();
    return playing();
  }

  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault(); // 되찾을 수 있게 둔다
    lost = true;
    resize();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    resize();
  });

  const clock = () => performance.now() / 1000;
  const playing = () => visible && !lost && !still;

  return {
    attach,
    detach,
    setStill(value) {
      still = value;
      refresh();
    },
    // 피고석에 오른 물건의 이름. 상자 위 이름표에 적힌다.
    setCase(name) {
      tag.textContent = name;
      tag.hidden = name === '';
      tagWidth = tag.offsetWidth;
    },
    // 질문이 떴다: 재판장 구도로 다가갔다가 잠시 뒤 전경으로 돌아온다.
    ask() {
      if (!playing()) return;
      const now = clock();
      cue.ask = now;
      cue.tapped = false;
      go('judge', 0.8, now);
      backAt = now + ASK_HOLD;
    },
    // 답을 골랐다(0 · 1 · 2점): 피고석 구도로 다가가고 모두가 반응한다.
    react(score) {
      if (!playing()) return;
      const now = clock();
      cue.react = now;
      cue.mood = score;
      go('stand', 0.55, now);
      backAt = Infinity;
    },
    // 법정을 눌렀다: 재판장이 판사봉을 내려친다. 내려쳤으면 true
    knock() {
      const now = clock();
      if (!playing() || now - cue.knock < KNOCK) return false;
      Object.assign(cue, { knock: now, banged: false, swing: KNOCK, lift: 1.05, jolt: 0.05 });
      knocked = true;
      hint.remove();
      return true;
    },

    /* 선고(8단계). 선고 막에 놓인 뒤 차례로 부른다: plead → sentence → rule */

    // 최후 변론: 상자를 가까이에서 잡고 천천히 다가간다. 상자가 팔을 들고 애원한다.
    // byCourt: 물건 대신 재판부가 한마디 할 때(6-4). 상자 대신 재판장을 올려다본다.
    plead(byCourt = false) {
      if (!playing()) return;
      const now = clock();
      Object.assign(trial, { act: byCourt ? 'remark' : 'plea', at: now, verdict: '' });
      if (byCourt) {
        jump('bench');
      } else {
        jump('plea');
        go('pleaNear', 3.6, now);
      }
      backAt = Infinity;
    },
    // "판결을 선고합니다": 재판장에게 다가가고, 재판장이 판사봉을 높이 들어 내려친다.
    sentence() {
      if (!playing()) return;
      const now = clock();
      Object.assign(trial, { act: 'sentence', at: now });
      Object.assign(cue, { knock: now, banged: false, swing: RULING, lift: 1.5, jolt: 0.12 });
      go('bench', 0.4, now);
    },
    // 도장이 찍힌다(allow · hold · reject): 방청석 뒤에서 본 법정으로 넘어가고 모두가 판결에 반응한다.
    rule(verdict) {
      if (!playing()) return;
      Object.assign(trial, { act: 'ruled', at: clock(), verdict });
      jump('gallery');
    },
    // 확인용: 구도를 바로 바꿔 그대로 둔다
    cut(name) {
      jump(name);
      backAt = Infinity;
    },
    // 확인용: 메시 수, 한 장면을 그리는 데 든 그리기 호출 수와 삼각형 수
    info() {
      let meshes = 0;
      scene.traverse((node) => {
        if (node.isMesh) meshes += 1;
      });
      return { meshes, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
    },
  };
}
