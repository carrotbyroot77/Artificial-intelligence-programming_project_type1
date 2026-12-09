// 3D 법정 장면(PLAN.md 9번).
// 고정 카메라, 기본 도형만, 그림자·텍스처 없음, 메시 25개 이하, devicePixelRatio 최대 2.
// 캔버스 하나를 화면의 "자리"(slot)로 옮겨 가며 쓴다. 터치는 가로채지 않는다(CSS의 pointer-events: none).

import {
  AmbientLight,
  BoxGeometry,
  CircleGeometry,
  CylinderGeometry,
  DirectionalLight,
  Group,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  WebGLRenderer,
} from '../vendor/three.module.min.js';

// 2번의 다섯 색. 장면의 색은 이 색과 그 섞은 색만 쓴다.
const PAPER = 0xf6f1e7;
const INK = 0x1f1b16;
const STAMP = 0xc8372d;
const WOOD = 0x6b4a2e;
const NAVY = 0x22304a;
// CSS에서 색을 겹칠 때처럼 화면에 보이는 값(sRGB)끼리 섞는다.
const blend = (from, to, amount) => {
  const mix = (shift) => Math.round(((from >> shift) & 255) * (1 - amount) + ((to >> shift) & 255) * amount);
  return (mix(16) << 16) | (mix(8) << 8) | mix(0);
};

const MAX_PIXEL_RATIO = 2;
const MIN_HEIGHT = 72; // 자리가 이보다 낮으면 장면을 숨긴다
const SPIN = 0.55; // 상자가 도는 빠르기(초당 라디안)
const BOX_Y = 1.6; // 피고석 위 상자의 높이

// 카메라: 방청석 뒤 위쪽에서 판사석을 내려다본다. 위치와 방향은 바뀌지 않는다.
const CAMERA_AT = [0, 4.6, 16];
const CAMERA_LOOK = [0, 2.2, -1];
const NEAR = 1;
const FAR = 60;
// 어떤 비율의 창에서도 화면에 들어와야 하는 점들. 보이는 범위만 여기에 맞춘다.
const FRAME = [
  [0, 4.05, -4.5], // 문장 위
  [-3.2, 1.9, -3.2], // 판사석 양 끝
  [3.2, 1.9, -3.2],
  [-2.95, 0.7, 1.9], // 방청객 양 끝의 어깨
  [2.95, 0.7, 1.9],
];
const FRAME_MARGIN = 1.06;

function buildCourt() {
  const scene = new Scene();
  const material = (color) => new MeshLambertMaterial({ color });
  const put = (parent, geometry, look, x, y, z) => {
    const mesh = new Mesh(geometry, look);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };

  const wood = material(WOOD);
  const darkWood = material(blend(WOOD, INK, 0.45));
  const paper = material(PAPER);
  const stamp = material(STAMP);

  scene.add(new AmbientLight(0xffffff, 1.7));
  const sun = new DirectionalLight(0xffffff, 2.3);
  sun.position.set(-5, 10, 9);
  scene.add(sun);

  // 바닥
  put(scene, new BoxGeometry(26, 0.2, 13), material(blend(WOOD, INK, 0.62)), 0, -0.1, 0.5);

  // 뒤쪽: 벽의 문장, 높은 판사석, 판사, 판사봉
  put(scene, new CircleGeometry(1.05, 40), paper, 0, 2.95, -4.5);
  put(scene, new TorusGeometry(1.05, 0.08, 8, 48), stamp, 0, 2.95, -4.5);
  put(scene, new BoxGeometry(5.8, 1.7, 1), wood, 0, 0.85, -3.2);
  put(scene, new BoxGeometry(6.2, 0.14, 1.3), darkWood, 0, 1.77, -3.2);

  const judge = new Group();
  judge.position.set(0, 1.84, -3.75);
  put(judge, new CylinderGeometry(0.36, 0.6, 1.15, 24), material(INK), 0, 0.575, 0);
  put(judge, new SphereGeometry(0.4, 24, 16), material(blend(PAPER, WOOD, 0.22)), 0, 1.42, 0);
  scene.add(judge);

  // 판사봉: 손잡이 끝(판사 쪽)을 축으로 들어 올렸다 내려친다(8단계). 지금은 받침 위에 놓여 있다.
  put(scene, new CylinderGeometry(0.27, 0.27, 0.1, 24), darkWood, 1.3, 1.89, -3);
  const gavel = new Group();
  gavel.position.set(0.5, 2.15, -3);
  const handle = put(gavel, new CylinderGeometry(0.045, 0.045, 0.8, 10), material(blend(WOOD, PAPER, 0.35)), 0.4, 0, 0);
  handle.rotation.z = Math.PI / 2;
  put(gavel, new CylinderGeometry(0.16, 0.16, 0.42, 20), darkWood, 0.8, 0, 0);
  scene.add(gavel);

  // 가운데: 피고석과 그 위의 물건 상자
  put(scene, new BoxGeometry(1.3, 1, 1), wood, 0, 0.5, -0.5);
  put(scene, new BoxGeometry(1.56, 0.12, 1.2), darkWood, 0, 1.06, -0.5);

  const parcel = new Group();
  parcel.position.set(0, BOX_Y, -0.5);
  put(parcel, new BoxGeometry(0.78, 0.78, 0.78), material(blend(PAPER, WOOD, 0.28)), 0, 0, 0);
  put(parcel, new BoxGeometry(0.8, 0.8, 0.17), stamp, 0, 0, 0); // 상자를 두른 빨간 테이프
  scene.add(parcel);

  // 앞쪽: 방청객 5명의 뒷모습. 2D 방청석처럼 남색과 나무색이 번갈아 앉는다.
  const bodyShape = new CylinderGeometry(0.36, 0.5, 1, 18);
  const headShape = new SphereGeometry(0.36, 20, 14);
  const seatLooks = [material(blend(NAVY, PAPER, 0.2)), material(blend(WOOD, PAPER, 0.24))];
  const crowd = [-2.2, -1.1, 0, 1.1, 2.2].map((x, i) => {
    const person = new Group();
    person.position.set(x, 0, i % 2 ? 1.95 : 1.6);
    person.scale.setScalar(i % 2 ? 0.94 : 1);
    put(person, bodyShape, seatLooks[i % 2], 0, 0.5, 0);
    put(person, headShape, seatLooks[i % 2], 0, 1.3, 0);
    scene.add(person);
    return person;
  });

  return { scene, parcel, gavel, crowd };
}

/**
 * 3D 법정을 만든다. WebGL을 못 쓰는 기기(없음 · 초기화 실패 · 그래픽 가속 꺼짐)에서는 null을 돌려준다.
 * still이 true면 움직이지 않는 장면만 그린다(prefers-reduced-motion).
 */
export function createCourt({ still = false } = {}) {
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

  const { scene, parcel } = buildCourt();
  const camera = new PerspectiveCamera(20, 1, NEAR, FAR);
  camera.position.set(...CAMERA_AT);
  camera.lookAt(...CAMERA_LOOK);
  camera.updateMatrixWorld();
  // 카메라에서 본 FRAME의 범위(거리 1에서의 위 · 아래 · 좌우 반폭)
  const view = { top: -Infinity, bottom: Infinity, half: 0 };
  for (const point of FRAME) {
    const seen = new Vector3(...point).applyMatrix4(camera.matrixWorldInverse);
    view.top = Math.max(view.top, seen.y / -seen.z);
    view.bottom = Math.min(view.bottom, seen.y / -seen.z);
    view.half = Math.max(view.half, Math.abs(seen.x) / -seen.z);
  }

  let host = null; // 지금 캔버스가 놓인 자리
  let calm = false; // 자리가 멈춘 장면만 바랄 때(data-still)
  let visible = false;
  let lost = false; // 그래픽 컨텍스트를 잃은 동안에는 그리지 않는다
  let frameId = 0;

  // 창의 비율에 맞춰 보이는 범위를 정한다. 카메라는 그대로 두고, FRAME이 창 한가운데에
  // 꼭 맞게 들어오도록 화면에 담는 범위만 넓히거나 좁힌다.
  function fit(width, height) {
    const aspect = width / height;
    let tall = (view.top - view.bottom) * FRAME_MARGIN;
    let wide = view.half * 2 * FRAME_MARGIN;
    if (wide / tall < aspect) wide = tall * aspect;
    else tall = wide / aspect;
    const middle = (view.top + view.bottom) / 2;
    camera.projectionMatrix.makePerspective(
      (-wide / 2) * NEAR,
      (wide / 2) * NEAR,
      (middle + tall / 2) * NEAR,
      (middle - tall / 2) * NEAR,
      NEAR,
      FAR,
    );
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }

  function draw(seconds) {
    const frozen = still || calm;
    parcel.rotation.y = frozen ? 0.6 : seconds * SPIN;
    parcel.position.y = BOX_Y + (frozen ? 0 : Math.sin(seconds * 1.7) * 0.04);
    renderer.render(scene, camera);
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
    if (!visible || lost) return;
    if (still || calm) draw(0);
    else frameId = requestAnimationFrame(loop);
  }

  function resize() {
    if (!host) return;
    const width = host.clientWidth;
    const height = host.clientHeight;
    visible = width > 0 && height >= MIN_HEIGHT;
    host.classList.toggle('is-live', visible && !lost);
    if (visible) {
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
    host = null;
    visible = false;
    stop();
  }

  function attach(slot) {
    if (host === slot) return;
    detach();
    host = slot;
    calm = 'still' in host.dataset;
    host.append(canvas);
    observer.observe(host);
    resize();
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

  return {
    attach,
    detach,
    setStill(value) {
      still = value;
      refresh();
    },
    // 확인용: 메시 수와 한 장면을 그리는 데 든 그리기 호출 수
    info() {
      let meshes = 0;
      scene.traverse((node) => {
        if (node.isMesh) meshes += 1;
      });
      return { meshes, calls: renderer.info.render.calls };
    },
  };
}
