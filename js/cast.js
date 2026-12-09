// 3D 법정 세트와 인물의 모양(PLAN.md 9번).
// 기본 도형(상자 · 원기둥 · 구 · 캡슐 · 고리)만 조합한다. 외부 모델 · 이미지 파일은 없다.
// 여러 도형을 한 덩어리(메시 하나)로 구워서 그리기 호출을 줄인다. 따로 움직이는 부분만 메시를 나눈다.

import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CapsuleGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Group,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
} from '../vendor/three.module.min.js';

/* ───────── 색: 2번의 다섯 색과 그 섞은 색만 쓴다 ───────── */

export const PAPER = 0xf6f1e7;
export const INK = 0x1f1b16;
export const STAMP = 0xc8372d;
export const WOOD = 0x6b4a2e;
export const NAVY = 0x22304a;

// CSS에서 색을 겹칠 때처럼 화면에 보이는 값(sRGB)끼리 섞는다.
const blend = (from, to, amount) => {
  const mix = (shift) => Math.round(((from >> shift) & 255) * (1 - amount) + ((to >> shift) & 255) * amount);
  return (mix(16) << 16) | (mix(8) << 8) | mix(0);
};
const css = (color) => `#${color.toString(16).padStart(6, '0')}`;

const SKIN = blend(PAPER, WOOD, 0.24);
const ROBE = blend(INK, PAPER, 0.06);
const JAJU = blend(STAMP, NAVY, 0.45); // 법복 깃의 자주색
const GREY = blend(INK, PAPER, 0.58);
const HAIR = blend(INK, WOOD, 0.18);
const BROWN = blend(WOOD, INK, 0.5);
const KRAFT = blend(WOOD, PAPER, 0.55); // 택배 상자
const TAPE = blend(WOOD, PAPER, 0.28); // 황색 박스테이프
const FLOOR = blend(WOOD, INK, 0.6);
const CARPET = blend(NAVY, INK, 0.2);
const PANEL = blend(WOOD, INK, 0.24);
const WOOD_DARK = blend(WOOD, INK, 0.45);
const WOOD_LIGHT = blend(WOOD, PAPER, 0.2);
const BRASS = blend(WOOD, PAPER, 0.52);

const SANS = 'system-ui, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';

/* ───────── 도형을 붙여 한 덩어리로 굽는 도구 ───────── */

const box = (w, h, d) => new BoxGeometry(w, h, d);
const ball = (r, around = 18, down = 12) => new SphereGeometry(r, around, down);
const tube = (top, bottom, h, sides = 16) => new CylinderGeometry(top, bottom, h, sides);
const ring = (r, thick) => new TorusGeometry(r, thick, 8, 22);
const disc = (r) => new CircleGeometry(r, 28);
// 구의 윗부분만: 머리카락이나 모자. cover는 정수리에서 얼마나 내려오는지(라디안)
const cap = (r, cover) => new SphereGeometry(r, 20, 10, 0, Math.PI * 2, 0, cover);

const clayLook = new MeshLambertMaterial({ vertexColors: true });

class Clay {
  constructor() {
    this.parts = [];
  }

  // 도형 하나를 붙인다. at: 위치, turn: 회전(x · y · z 라디안), size: 배율
  add(geometry, color, at = [0, 0, 0], turn = [0, 0, 0], size = [1, 1, 1]) {
    geometry.applyMatrix4(
      new Matrix4().compose(
        new Vector3(...at),
        new Quaternion().setFromEuler(new Euler(...turn)),
        new Vector3(...size),
      ),
    );
    this.parts.push({ geometry, color });
    return this;
  }

  // 두 점을 잇는 둥근 막대: 팔, 깃, 마이크 대
  limb(from, to, radius, color) {
    const start = new Vector3(...from);
    const end = new Vector3(...to);
    const geometry = new CapsuleGeometry(radius, start.distanceTo(end), 4, 10);
    geometry.applyMatrix4(
      new Matrix4().compose(
        start.clone().add(end).multiplyScalar(0.5),
        new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), end.clone().sub(start).normalize()),
        new Vector3(1, 1, 1),
      ),
    );
    this.parts.push({ geometry, color });
    return this;
  }

  // 붙인 도형을 메시 하나로 굽는다. 색은 꼭짓점마다 칠한다.
  bake() {
    let corners = 0;
    let links = 0;
    for (const { geometry } of this.parts) {
      corners += geometry.attributes.position.count;
      links += geometry.index.count;
    }
    const position = new Float32Array(corners * 3);
    const normal = new Float32Array(corners * 3);
    const color = new Float32Array(corners * 3);
    const index = new (corners > 65535 ? Uint32Array : Uint16Array)(links);
    const tint = new Color();
    let corner = 0;
    let link = 0;
    for (const part of this.parts) {
      const { geometry } = part;
      const count = geometry.attributes.position.count;
      position.set(geometry.attributes.position.array, corner * 3);
      normal.set(geometry.attributes.normal.array, corner * 3);
      tint.set(part.color);
      for (let i = 0; i < count; i += 1) {
        color[(corner + i) * 3] = tint.r;
        color[(corner + i) * 3 + 1] = tint.g;
        color[(corner + i) * 3 + 2] = tint.b;
      }
      const source = geometry.index.array;
      for (let i = 0; i < source.length; i += 1) index[link + i] = source[i] + corner;
      corner += count;
      link += source.length;
      geometry.dispose();
    }
    const baked = new BufferGeometry();
    baked.setAttribute('position', new BufferAttribute(position, 3));
    baked.setAttribute('normal', new BufferAttribute(normal, 3));
    baked.setAttribute('color', new BufferAttribute(color, 3));
    baked.setIndex(new BufferAttribute(index, 1));
    return new Mesh(baked, clayLook);
  }
}

/* ───────── 캔버스에 그려 붙이는 것: 글자와 태극기 ───────── */

function painted(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// 글자 판: 현판과 명패
function lettered(text, { width, height, ground, ink, size, frame }) {
  return painted(width, height, (ctx) => {
    ctx.fillStyle = css(ground);
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = css(frame);
    ctx.lineWidth = Math.round(height * 0.04);
    const inset = Math.round(height * 0.09);
    ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);
    ctx.fillStyle = css(ink);
    ctx.font = `800 ${size}px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, width / 2, height / 2 + size * 0.04);
  });
}

// 태극기(가로 3 : 세로 2). 빨강 · 남색 · 먹 · 종이색으로 그린다.
function taegeukgi() {
  return painted(360, 240, (ctx, width, height) => {
    const across = height / 2; // 태극의 지름
    const half = across / 2;
    const slope = Math.atan2(height, width); // 왼쪽 위와 오른쪽 아래를 잇는 대각선의 기울기

    ctx.fillStyle = css(PAPER);
    ctx.fillRect(0, 0, width, height);

    // 태극: 대각선에 놓인 지름을 기준으로 위는 빨강, 아래는 남색.
    // 왼쪽 반지름에는 빨강이, 오른쪽 반지름에는 남색이 작은 원으로 파고든다.
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.rotate(slope);
    ctx.fillStyle = css(STAMP);
    ctx.beginPath();
    ctx.arc(0, 0, half, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = css(NAVY);
    ctx.beginPath();
    ctx.arc(0, 0, half, 0, Math.PI);
    ctx.fill();
    ctx.fillStyle = css(STAMP);
    ctx.beginPath();
    ctx.arc(-half / 2, 0, half / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = css(NAVY);
    ctx.beginPath();
    ctx.arc(half / 2, 0, half / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 4괘: 건(왼쪽 위) · 곤(오른쪽 아래) · 감(오른쪽 위) · 리(왼쪽 아래). true는 이어진 효, false는 끊어진 효
    const thick = across / 12;
    const gap = across / 24;
    const long = across / 2;
    const reach = half + across / 4 + across / 6; // 중심에서 괘의 가운데까지
    const trigrams = [
      [Math.PI + slope, [true, true, true]],
      [slope, [false, false, false]],
      [-slope, [false, true, false]],
      [Math.PI - slope, [true, false, true]],
    ];
    ctx.fillStyle = css(INK);
    for (const [angle, bars] of trigrams) {
      ctx.save();
      ctx.translate(width / 2, height / 2);
      ctx.rotate(angle);
      ctx.translate(reach, 0);
      bars.forEach((whole, i) => {
        const x = (i - 1) * (thick + gap) - thick / 2;
        if (whole) {
          ctx.fillRect(x, -long / 2, thick, long);
        } else {
          const piece = (long - gap) / 2;
          ctx.fillRect(x, -long / 2, thick, piece);
          ctx.fillRect(x, gap / 2, thick, piece);
        }
      });
      ctx.restore();
    }
  });
}

/* ───────── 법정 세트 ───────── */

// 좌표: 뒷벽이 z = -5.75, 방청석이 z = 3 근처. 재판장은 +z(방청석 쪽)를 바라본다.
export const DESK_TOP = 1.96; // 법대 윗면의 높이
export const STAND = { x: 0.7, y: 1.1, z: -0.3 }; // 피고석 윗면의 한가운데
export const SEAT = { y: 0.69, z: 3.1 }; // 방청석 앉는 자리

export function buildRoom() {
  const room = new Group();
  const clay = new Clay();

  // 바닥과 가운데 깔개
  clay.add(box(70, 0.2, 26), FLOOR, [0, -0.1, 0]);
  clay.add(box(3.4, 0.02, 3.5), CARPET, [STAND.x, 0.011, -0.3]);
  clay.add(disc(1.25), blend(CARPET, INK, 0.5), [STAND.x, 0.03, -0.3], [-Math.PI / 2, 0, 0]);

  // 뒷벽과 오른쪽 벽: 허리 위까지 나무 판을 대고 세로 살을 붙였다
  clay.add(box(70, 3.3, 0.3), PANEL, [0, 1.65, -5.9]);
  clay.add(box(70, 0.16, 0.42), WOOD_DARK, [0, 3.36, -5.86]);
  for (let x = -12; x <= 12; x += 1.2) clay.add(box(0.09, 3.1, 0.06), WOOD_DARK, [x, 1.6, -5.72]);
  clay.add(box(0.3, 3.3, 20), PANEL, [10.2, 1.65, 3]);
  clay.add(box(0.42, 0.16, 20), WOOD_DARK, [10.16, 3.36, 3]);
  for (let z = -4.8; z <= 8; z += 1.2) clay.add(box(0.06, 3.1, 0.09), WOOD_DARK, [10.02, 1.6, z]);

  // 벽시계(바늘은 따로 만든다)
  clay.add(tube(0.42, 0.42, 0.06, 28), PAPER, [-2.45, 2.72, -5.7], [Math.PI / 2, 0, 0]);
  clay.add(ring(0.42, 0.05), INK, [-2.45, 2.72, -5.68]);

  // 단과 법대
  clay.add(box(10.4, 0.5, 3.5), blend(WOOD, INK, 0.36), [0, 0.25, -4.0]);
  clay.add(box(10.8, 0.22, 0.5), blend(WOOD, INK, 0.28), [0, 0.11, -2.05]);
  clay.add(box(6.6, 1.34, 0.9), WOOD, [0, 1.17, -3.2]);
  clay.add(box(7, 0.12, 1.25), WOOD_DARK, [0, DESK_TOP - 0.06, -3.2]);
  for (const x of [-2.2, 0, 2.2]) clay.add(box(1.8, 0.86, 0.05), WOOD_LIGHT, [x, 1.15, -2.74]);

  // 재판장의 등받이 높은 의자
  clay.add(box(1.5, 2.2, 0.18), blend(JAJU, INK, 0.3), [0, 2.55, -4.62]);
  clay.add(tube(0.75, 0.75, 0.18, 24), blend(JAJU, INK, 0.3), [0, 3.65, -4.62], [Math.PI / 2, 0, 0]);

  // 법대 위: 명패 받침, 마이크, 사건 기록 더미, 판사봉 받침
  clay.add(box(1.26, 0.4, 0.08), INK, [0, DESK_TOP + 0.2, -2.74], [-0.22, 0, 0]);
  clay.limb([-0.8, DESK_TOP, -3.0], [-0.66, DESK_TOP + 0.48, -2.84], 0.02, INK);
  clay.add(ball(0.07, 12, 8), INK, [-0.64, DESK_TOP + 0.53, -2.82]);
  clay.add(box(0.62, 0.07, 0.44), PAPER, [-1.8, DESK_TOP + 0.035, -3.15], [0, 0.2, 0]);
  clay.add(box(0.62, 0.07, 0.44), blend(PAPER, WOOD, 0.22), [-1.77, DESK_TOP + 0.105, -3.17], [0, -0.12, 0]);
  clay.add(box(0.6, 0.06, 0.42), STAMP, [-1.81, DESK_TOP + 0.17, -3.14], [0, 0.36, 0]);
  for (let i = 0; i < 5; i += 1) {
    const shade = i % 2 ? blend(PAPER, WOOD, 0.2) : PAPER;
    clay.add(box(0.56, 0.08, 0.42), shade, [2.35, DESK_TOP + 0.04 + i * 0.08, -3.22], [0, i * 0.17 - 0.3, 0]);
  }
  clay.add(tube(0.25, 0.25, 0.08, 22), WOOD_DARK, [0.95, DESK_TOP + 0.04, -2.92]);

  // 태극기 깃대와 받침
  clay.add(tube(0.045, 0.045, 3.9, 10), BRASS, [-4.4, 2.45, -4.8]);
  clay.add(tube(0.26, 0.34, 0.14, 18), WOOD_DARK, [-4.4, 0.57, -4.8]);
  clay.add(ball(0.1, 12, 8), BRASS, [-4.4, 4.45, -4.8]);

  // 현판의 나무 틀
  clay.add(box(3.9, 0.98, 0.14), WOOD_DARK, [3.75, 2.5, -5.72]);

  // 피고석과 마이크
  clay.add(box(1.6, 1, 1.1), WOOD, [STAND.x, 0.5, STAND.z]);
  clay.add(box(1.86, 0.1, 1.32), WOOD_DARK, [STAND.x, STAND.y - 0.05, STAND.z]);
  clay.add(box(1.2, 0.62, 0.05), WOOD_LIGHT, [STAND.x, 0.5, STAND.z + 0.56]);
  clay.add(box(1.2, 0.62, 0.05), WOOD_LIGHT, [STAND.x, 0.5, STAND.z - 0.56]);
  clay.add(box(0.05, 0.62, 0.8), WOOD_LIGHT, [STAND.x - 0.81, 0.5, STAND.z]);
  clay.limb([STAND.x + 0.72, STAND.y, STAND.z - 0.4], [STAND.x + 0.66, STAND.y + 0.36, STAND.z - 0.5], 0.018, INK);
  clay.add(ball(0.06, 12, 8), INK, [STAND.x + 0.65, STAND.y + 0.41, STAND.z - 0.52]);

  // 방청석과 법정을 가르는 난간
  clay.add(box(12.4, 0.1, 0.16), WOOD, [0, 1.02, 1.6]);
  clay.add(box(12.4, 0.06, 0.08), WOOD, [0, 0.36, 1.6]);
  for (let x = -6; x <= 6.01; x += 1.2) clay.add(box(0.1, 1, 0.1), WOOD, [x, 0.5, 1.6]);

  // 방청석 긴 의자
  clay.add(box(9.6, 0.14, 0.95), WOOD, [0, SEAT.y - 0.07, SEAT.z]);
  clay.add(box(9.6, 0.95, 0.14), WOOD_LIGHT, [0, 1.06, SEAT.z + 0.52]);
  clay.add(box(9.6, 0.08, 0.2), WOOD_DARK, [0, 1.56, SEAT.z + 0.52]);
  for (const x of [-4.85, 4.85]) clay.add(box(0.14, 1.15, 1.1), WOOD_DARK, [x, 0.6, SEAT.z + 0.05]);
  for (const x of [-3.2, 0, 3.2]) clay.add(box(0.12, 0.62, 0.7), WOOD_DARK, [x, 0.31, SEAT.z]);

  room.add(clay.bake());

  // 현판 "살까 말까 재판소"
  const board = new Mesh(
    new PlaneGeometry(3.66, 0.76),
    new MeshLambertMaterial({
      map: lettered('살까 말까 재판소', { width: 770, height: 160, ground: WOOD, ink: PAPER, size: 92, frame: BRASS }),
    }),
  );
  board.position.set(3.75, 2.5, -5.64);
  room.add(board);

  // 명패 "재판장"
  const plate = new Mesh(
    new PlaneGeometry(1.16, 0.32),
    new MeshLambertMaterial({
      map: lettered('재판장', { width: 464, height: 128, ground: INK, ink: PAPER, size: 84, frame: BRASS }),
    }),
  );
  plate.position.set(0, DESK_TOP + 0.21, -2.693);
  plate.rotation.x = -0.22;
  room.add(plate);

  // 태극기: 깃대에 붙은 쪽을 축으로 살랑인다
  const flag = new Mesh(
    new PlaneGeometry(1.65, 1.1).translate(0.85, -0.55, 0),
    new MeshLambertMaterial({ map: taegeukgi(), side: DoubleSide }),
  );
  flag.position.set(-4.4, 4.3, -4.8);
  room.add(flag);

  // 벽시계의 바늘(가운데가 축)
  const hands = ['hour', 'minute'].map((name) => {
    const hand = name === 'hour'
      ? new Clay().add(box(0.05, 0.22, 0.02), INK, [0, 0.09, 0]).bake()
      : new Clay().add(box(0.035, 0.33, 0.02), INK, [0, 0.145, 0]).bake();
    hand.position.set(-2.45, 2.72, name === 'hour' ? -5.655 : -5.64);
    room.add(hand);
    return hand;
  });

  return { group: room, flag, hourHand: hands[0], minuteHand: hands[1] };
}

/* ───────── 재판장 ───────── */

// 검정 법복에 자주색 깃, 희끗한 머리와 안경. 법대 뒤에 앉아 있어 윗몸만 보인다.
export function buildJudge() {
  const judge = new Group();
  judge.position.set(0, 1.55, -4.05);

  // 몸통: 앞으로 숙이는 축은 앉은 자리
  const torso = new Group();
  torso.add(
    new Clay()
      .add(tube(0.4, 0.66, 1.2, 22), ROBE, [0, 0.6, 0])
      .add(new CapsuleGeometry(0.25, 0.66, 4, 12), ROBE, [0, 1.08, 0], [0, 0, Math.PI / 2])
      .limb([-0.3, 1.18, 0.26], [0, 0.62, 0.5], 0.075, JAJU) // 자주색 깃이 가슴에서 모인다
      .limb([0.3, 1.18, 0.26], [0, 0.62, 0.5], 0.075, JAJU)
      .limb([0, 0.62, 0.5], [0, 0.14, 0.62], 0.075, JAJU)
      .add(box(0.22, 0.16, 0.06), PAPER, [0, 1.13, 0.31], [-0.35, 0, 0]) // 흰 셔츠 깃
      .add(tube(0.15, 0.17, 0.2, 12), SKIN, [0, 1.3, 0])
      .limb([-0.52, 1.05, 0.02], [-0.6, 0.56, 0.6], 0.14, ROBE) // 법대에 올린 왼팔
      .add(ball(0.13, 12, 10), SKIN, [-0.6, 0.52, 0.72])
      .bake(),
  );

  // 머리: 목이 축
  const head = new Group();
  head.position.set(0, 1.36, 0);
  head.add(
    new Clay()
      .add(ball(0.45, 24, 16), SKIN, [0, 0.42, 0.02])
      .add(cap(0.475, 1.35), GREY, [0, 0.44, 0], [-0.42, 0, 0]) // 뒤로 넘긴 머리
      .add(ball(0.17, 12, 10), GREY, [-0.4, 0.38, -0.08])
      .add(ball(0.17, 12, 10), GREY, [0.4, 0.38, -0.08])
      .add(ball(0.08, 10, 8), SKIN, [-0.45, 0.34, 0.05])
      .add(ball(0.08, 10, 8), SKIN, [0.45, 0.34, 0.05])
      .add(ring(0.13, 0.022), INK, [-0.17, 0.45, 0.46]) // 안경
      .add(ring(0.13, 0.022), INK, [0.17, 0.45, 0.46])
      .add(box(0.1, 0.025, 0.025), INK, [0, 0.47, 0.47])
      .add(ball(0.06, 10, 8), blend(SKIN, WOOD, 0.3), [0, 0.36, 0.47])
      .add(box(0.2, 0.03, 0.03), INK, [0, 0.19, 0.425]) // 굳게 다문 입
      .add(box(0.18, 0.04, 0.04), blend(GREY, INK, 0.5), [-0.17, 0.63, 0.4], [0, 0, -0.28]) // 찌푸린 눈썹
      .add(box(0.18, 0.04, 0.04), blend(GREY, INK, 0.5), [0.17, 0.63, 0.4], [0, 0, 0.28])
      .bake(),
  );
  // 눈: 깜빡일 때 세로로 눌린다
  const eyes = new Clay()
    .add(ball(0.055, 10, 8), INK, [-0.17, 0, 0.44])
    .add(ball(0.055, 10, 8), INK, [0.17, 0, 0.44])
    .bake();
  eyes.position.y = 0.45;
  head.add(eyes);
  torso.add(head);

  // 판사봉을 쥔 오른팔: 어깨가 축. 평소에는 망치 머리가 받침 위에 놓여 있다.
  const arm = new Group();
  arm.position.set(0.52, 1.05, 0.02);
  arm.add(
    new Clay()
      .limb([0, 0, 0], [0.36, -0.46, 0.6], 0.14, ROBE)
      .add(ball(0.13, 12, 10), SKIN, [0.38, -0.5, 0.68])
      .limb([0.38, -0.48, 0.68], [0.43, -0.4, 1.12], 0.04, BRASS)
      .add(tube(0.16, 0.16, 0.4, 20), WOOD_DARK, [0.43, -0.34, 1.12])
      .add(tube(0.168, 0.168, 0.07, 20), BRASS, [0.43, -0.34, 1.12])
      .bake(),
  );
  torso.add(arm);

  judge.add(torso);
  return { group: judge, torso, head, eyes, arm };
}

/* ───────── 피고석의 택배 상자 ───────── */

// 눈이 달린 택배 상자. 얼굴은 +z쪽(방청석 쪽)이고 언제나 앞을 본다.
// 우리나라 택배 상자처럼 꾸민다: 윗면 가운데의 황색 박스테이프, 윗면의 운송장, 옆면의 "취급주의" 스티커.
export function buildParcel() {
  const parcel = new Group();
  parcel.position.set(STAND.x, STAND.y, STAND.z);

  // 몸: 뛰고 움츠릴 때 바닥이 축
  const body = new Group();
  const clay = new Clay()
    .add(box(0.98, 0.8, 0.84), KRAFT, [0, 0.4, 0])
    // 황색 박스테이프: 윗면 가운데 이음매를 따라 붙이고 앞뒤로 조금 내려온다
    .add(box(0.2, 0.012, 0.852), TAPE, [0, 0.806, 0])
    .add(box(0.2, 0.17, 0.012), TAPE, [0, 0.721, 0.426])
    .add(box(0.2, 0.17, 0.012), TAPE, [0, 0.721, -0.426])
    .add(box(0.012, 0.006, 0.84), blend(KRAFT, INK, 0.3), [0, 0.813, 0]) // 테이프 아래로 비치는 뚜껑 이음매
    .add(ball(0.08, 12, 8), blend(STAMP, PAPER, 0.5), [-0.33, 0.33, 0.42], [0, 0, 0], [1, 0.7, 0.25]) // 볼
    .add(ball(0.08, 12, 8), blend(STAMP, PAPER, 0.5), [0.33, 0.33, 0.42], [0, 0, 0], [1, 0.7, 0.25])
    .add(box(0.1, 0.03, 0.012), INK, [0, 0.27, 0.426]) // 입
    // 윗면의 운송장: 바코드, 굵은 지역 번호, 주소 두 줄
    .add(box(0.4, 0.012, 0.32), PAPER, [0.26, 0.816, 0.1])
    .add(box(0.13, 0.014, 0.08), INK, [0.15, 0.818, 0.2])
    .add(box(0.16, 0.014, 0.018), INK, [0.33, 0.818, 0.17])
    .add(box(0.12, 0.014, 0.018), INK, [0.31, 0.818, 0.22]);
  [0.014, 0.008, 0.02, 0.008, 0.014, 0.008, 0.02, 0.012, 0.008, 0.018].forEach((width, i) => {
    clay.add(box(width, 0.014, 0.11), INK, [0.11 + i * 0.032, 0.818, 0.04]);
  });
  // 양옆에 찍힌 "이쪽이 위" 표시: 화살표 둘과 밑줄
  for (const side of [-1, 1]) {
    const x = side * 0.492;
    for (const z of [-0.14, -0.28]) {
      clay
        .add(box(0.012, 0.16, 0.028), INK, [x, 0.25, z])
        .add(box(0.012, 0.09, 0.028), INK, [x, 0.31, z + 0.028], [-0.7, 0, 0])
        .add(box(0.012, 0.09, 0.028), INK, [x, 0.31, z - 0.028], [0.7, 0, 0]);
    }
    clay.add(box(0.012, 0.022, 0.26), INK, [x, 0.14, -0.21]);
  }
  body.add(clay.bake());

  // 왼쪽 옆면(전경과 재판장 구도에서 보이는 쪽)의 "취급주의" 스티커
  const sticker = new Mesh(
    new PlaneGeometry(0.46, 0.17),
    new MeshLambertMaterial({
      map: lettered('취급주의', { width: 276, height: 102, ground: STAMP, ink: PAPER, size: 62, frame: PAPER }),
    }),
  );
  sticker.position.set(-0.4925, 0.56, -0.15);
  sticker.rotation.y = -Math.PI / 2;
  body.add(sticker);

  // 눈: 깜빡이고, 놀라면 커진다
  const eyes = new Clay()
    .add(ball(0.1, 14, 10), INK, [-0.23, 0, 0.42], [0, 0, 0], [1, 1, 0.45])
    .add(ball(0.1, 14, 10), INK, [0.23, 0, 0.42], [0, 0, 0], [1, 1, 0.45])
    .add(ball(0.03, 8, 6), PAPER, [-0.2, 0.035, 0.465])
    .add(ball(0.03, 8, 6), PAPER, [0.26, 0.035, 0.465])
    .bake();
  eyes.position.y = 0.52;
  body.add(eyes);

  // 눈웃음(^^): 기쁠 때 눈 대신 보인다
  const smile = new Clay();
  for (const x of [-0.23, 0.23]) {
    smile.limb([x - 0.09, -0.04, 0.44], [x, 0.06, 0.44], 0.024, INK).limb([x, 0.06, 0.44], [x + 0.09, -0.04, 0.44], 0.024, INK);
  }
  const smiling = smile.bake();
  smiling.position.y = 0.52;
  smiling.visible = false;
  body.add(smiling);

  // 짧은 팔: 어깨가 축
  const arms = [-1, 1].map((side) => {
    const arm = new Clay()
      .limb([0, 0, 0], [side * 0.1, -0.2, 0.03], 0.07, blend(KRAFT, WOOD, 0.35))
      .bake();
    arm.position.set(side * 0.5, 0.42, 0.1);
    body.add(arm);
    return arm;
  });

  // 식은땀
  const sweat = new Clay()
    .add(ball(0.06, 10, 8), blend(PAPER, NAVY, 0.3), [0, 0, 0], [0, 0, 0], [1, 1.5, 1])
    .bake();
  sweat.position.set(0.4, 0.72, 0.44);
  sweat.visible = false;
  body.add(sweat);

  // 머리 위에 뜨는 표시: 놀람(느낌표)과 갸웃(물음표). 먹색 테두리를 뒤에 대어 어디서나 잘 보이게 한다.
  // 몸과 따로 두어 상자가 기울거나 눌려도 모양이 그대로다.
  const hook = (radius, thick) => new TorusGeometry(radius, thick, 8, 18, Math.PI * 1.5);
  const alarm = new Clay()
    .add(tube(0.082, 0.052, 0.3, 12), INK, [0, 0.27, -0.03])
    .add(ball(0.07, 12, 8), INK, [0, 0.02, -0.03])
    .add(tube(0.06, 0.032, 0.26, 12), STAMP, [0, 0.27, 0])
    .add(ball(0.05, 12, 8), STAMP, [0, 0.02, 0])
    .bake();
  const doubt = new Clay()
    .add(hook(0.1, 0.055), INK, [0, 0.33, -0.03], [0, 0, -Math.PI / 2])
    .add(tube(0.055, 0.055, 0.1, 10), INK, [0, 0.19, -0.03])
    .add(ball(0.07, 12, 8), INK, [0, 0.02, -0.03])
    .add(hook(0.1, 0.034), PAPER, [0, 0.33, 0], [0, 0, -Math.PI / 2])
    .add(tube(0.034, 0.034, 0.1, 10), PAPER, [0, 0.19, 0])
    .add(ball(0.05, 12, 8), PAPER, [0, 0.02, 0])
    .bake();
  const marks = new Group();
  marks.position.set(-0.42, 0.98, 0.2);
  marks.rotation.z = 0.2;
  for (const mark of [alarm, doubt]) {
    mark.visible = false;
    marks.add(mark);
  }

  parcel.add(body, marks);
  return { group: parcel, body, eyes, smiling, arms, sweat, marks, alarm, doubt };
}

/* ───────── 방청객 5명 ───────── */

// 재판장 쪽(-z)을 보고 앉아 있어 뒷모습이 보인다. 가운데 두 사람 사이는 넓게 띄워 그 틈으로 피고석이 보인다.
const GALLERY = [
  // 후드티를 입고 휴대폰을 든 사람
  {
    x: -3.2,
    cloth: blend(NAVY, PAPER, 0.2),
    size: 1.02,
    phone: true,
    wear: (body, cloth) => body.add(ball(0.3, 14, 10), cloth, [0, 1.0, 0.2], [0, 0, 0], [1.25, 0.6, 0.8]),
    style: (head) => head.add(cap(0.43, 1.45), HAIR, [0, 0.37, 0], [0.55, 0, 0]),
  },
  // 단발에 안경
  {
    x: -1.75,
    cloth: blend(WOOD, PAPER, 0.26),
    size: 0.95,
    style: (head) =>
      head
        .add(cap(0.465, 1.7), BROWN, [0, 0.37, 0.01], [0.7, 0, 0])
        .add(ring(0.1, 0.018), INK, [-0.15, 0.4, -0.4])
        .add(ring(0.1, 0.018), INK, [0.15, 0.4, -0.4]),
  },
  // 똥머리
  {
    x: -0.25,
    cloth: blend(PAPER, WOOD, 0.1),
    size: 0.98,
    style: (head) =>
      head.add(cap(0.43, 1.5), HAIR, [0, 0.37, 0], [0.6, 0, 0]).add(ball(0.19, 14, 10), HAIR, [0, 0.86, 0.1]),
  },
  // 뽀글머리
  {
    x: 1.65,
    cloth: blend(JAJU, PAPER, 0.2),
    size: 0.93,
    style: (head) => {
      const perm = blend(BROWN, GREY, 0.35);
      head.add(ball(0.2, 10, 8), perm, [0, 0.8, 0.04]);
      for (let i = 0; i < 6; i += 1) {
        const angle = (i / 6) * Math.PI * 2;
        head.add(ball(0.19, 10, 8), perm, [Math.cos(angle) * 0.27, 0.68, 0.06 + Math.sin(angle) * 0.27]);
      }
      // 뒤와 옆만 두르고 얼굴 쪽은 비운다
      for (let i = 0; i < 7; i += 1) {
        const angle = (i / 6) * Math.PI;
        head.add(ball(0.19, 10, 8), perm, [Math.cos(angle) * 0.4, 0.46, 0.04 + Math.sin(angle) * 0.36]);
      }
    },
  },
  // 모자를 거꾸로 쓴 사람
  {
    x: 3.15,
    cloth: blend(PAPER, WOOD, 0.34),
    size: 1.04,
    style: (head) =>
      head
        .add(cap(0.42, 2.0), HAIR, [0, 0.36, 0], [0.9, 0, 0])
        .add(cap(0.445, 1.45), STAMP, [0, 0.38, 0], [0.35, 0, 0])
        .add(tube(0.27, 0.27, 0.045, 18), blend(STAMP, INK, 0.2), [0, 0.44, 0.5], [0.15, 0, 0], [1, 1, 1.2]),
  },
];

export function buildCrowd() {
  return GALLERY.map((look, i) => {
    const person = new Group();
    person.position.set(look.x, SEAT.y, SEAT.z + (i % 2 ? 0.06 : 0));
    person.scale.setScalar(look.size);

    // 몸: 앉은 윗몸과 늘어뜨린 팔
    const body = new Clay()
      .add(new CapsuleGeometry(0.33, 0.42, 4, 14), look.cloth, [0, 0.54, 0], [0, 0, 0], [1.22, 1, 0.9])
      .limb([-0.42, 0.82, 0], [-0.48, 0.3, -0.12], 0.115, look.cloth)
      .add(tube(0.13, 0.14, 0.16, 12), SKIN, [0, 1.1, 0]);
    if (!look.phone) body.limb([0.42, 0.82, 0], [0.48, 0.3, -0.12], 0.115, look.cloth);
    look.wear?.(body, look.cloth);
    person.add(body.bake());

    // 머리: 목이 축. 얼굴은 -z쪽
    const head = new Group();
    head.position.set(0, 1.16, 0);
    const face = new Clay()
      .add(ball(0.4, 22, 16), SKIN, [0, 0.36, 0])
      .add(ball(0.07, 10, 8), SKIN, [-0.4, 0.32, 0])
      .add(ball(0.07, 10, 8), SKIN, [0.4, 0.32, 0])
      .add(ball(0.05, 10, 8), INK, [-0.15, 0.4, -0.375])
      .add(ball(0.05, 10, 8), INK, [0.15, 0.4, -0.375])
      .add(box(0.12, 0.03, 0.03), INK, [0, 0.22, -0.385]);
    look.style(face);
    head.add(face.bake());
    person.add(head);

    // 휴대폰을 든 오른팔: 어깨가 축. 만든 자세가 "들어 올린" 자세다.
    let phone = null;
    if (look.phone) {
      phone = new Clay()
        .limb([0, 0, 0], [-0.12, 0.42, -0.3], 0.115, look.cloth)
        .add(ball(0.1, 10, 8), SKIN, [-0.14, 0.5, -0.34])
        .add(box(0.22, 0.4, 0.035), INK, [-0.16, 0.66, -0.36])
        .add(box(0.18, 0.34, 0.01), blend(PAPER, NAVY, 0.25), [-0.16, 0.66, -0.34])
        .bake();
      phone.position.set(0.42, 0.82, 0);
      person.add(phone);
    }

    return { group: person, head, phone, baseY: SEAT.y };
  });
}
