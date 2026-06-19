import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { CoinSimulation } from "./physics.js";
import { PRESETS, PRESET_ORDER } from "./presets.js";

// ===========================================================================
// Точка входа: Three.js-сцена + UI + связка с CoinSimulation.
// 1 ед. длины = радиус монеты a (безразмерная постановка APW).
// ===========================================================================

// ---------------------------------------------------------------------------
// Scene constants (dimensionless: 1 world unit = coin radius a)
// ---------------------------------------------------------------------------
const SURFACE_Y = 1.5; // уровень поверхности воды над точкой сброса
const COIN_RADIUS = 1.0;
let TANK_W = 30; // ширина аквариума по x (пересчитывается под траекторию)
let TANK_D = 30; // глубина по z

// ---------------------------------------------------------------------------
// Renderer / scene / camera
// ---------------------------------------------------------------------------
const canvas = document.getElementById("scene");
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050914);
scene.fog = new THREE.FogExp2(0x050914, 0.012);

const camera = new THREE.PerspectiveCamera(
  50,
  window.innerWidth / window.innerHeight,
  0.1,
  500
);
camera.position.set(26, -10, 34);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.target.set(0, -14, 0);
controls.maxDistance = 120;
controls.minDistance = 6;

// ---------------------------------------------------------------------------
// Lighting
// ---------------------------------------------------------------------------
scene.add(new THREE.HemisphereLight(0x9fc6ff, 0x0a1326, 0.9));

const keyLight = new THREE.DirectionalLight(0xffffff, 1.5);
keyLight.position.set(18, 30, 22);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.near = 1;
keyLight.shadow.camera.far = 120;
keyLight.shadow.camera.left = -25;
keyLight.shadow.camera.right = 25;
keyLight.shadow.camera.top = 25;
keyLight.shadow.camera.bottom = -55;
scene.add(keyLight);
scene.add(keyLight.target);

const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.6);
rimLight.position.set(-20, 5, -15);
scene.add(rimLight);

// ---------------------------------------------------------------------------
// Аквариум и вода (перестраиваются при смене глубины / ширины)
// ---------------------------------------------------------------------------
let tankGroup = new THREE.Group();
scene.add(tankGroup);

let waterMesh = null;
let tankHeight = 40;

function buildTank(depth, halfWidth) {
  tankGroup.clear();
  const w = Math.max(halfWidth * 2, 8);
  TANK_W = w;
  TANK_D = w;
  tankHeight = depth + SURFACE_Y + 3;
  const bottomY = -(depth + 2);
  const centerY = (SURFACE_Y + bottomY) / 2;

  // Тень подстраиваем под размеры бака.
  const sh = keyLight.shadow.camera;
  sh.left = -w * 0.7;
  sh.right = w * 0.7;
  sh.top = SURFACE_Y + 4;
  sh.bottom = bottomY - 4;
  sh.far = 200;
  sh.updateProjectionMatrix();
  keyLight.position.set(w * 0.6, SURFACE_Y + 20, w * 0.7);
  keyLight.target.position.set(0, centerY, 0);
  keyLight.target.updateMatrixWorld();

  // Стеклянные стенки
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x9fd6ff,
    transparent: true,
    opacity: 0.06,
    roughness: 0.05,
    metalness: 0,
    transmission: 0.9,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(TANK_W, tankHeight, TANK_D),
    glassMat
  );
  box.position.y = centerY;
  tankGroup.add(box);

  // Рёбра каркаса
  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(TANK_W, tankHeight, TANK_D)),
    new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.35 })
  );
  edges.position.y = centerY;
  tankGroup.add(edges);

  // Объём воды (полупрозрачный)
  const waterTop = SURFACE_Y;
  const waterH = waterTop - bottomY;
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x1d6fae,
    transparent: true,
    opacity: 0.28,
    roughness: 0.15,
    metalness: 0,
    transmission: 0.6,
    ior: 1.33,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  waterMesh = new THREE.Mesh(
    new THREE.BoxGeometry(TANK_W - 0.1, waterH, TANK_D - 0.1),
    waterMat
  );
  waterMesh.position.y = bottomY + waterH / 2;
  tankGroup.add(waterMesh);

  // Дно (принимает тени)
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(TANK_W, TANK_D),
    new THREE.MeshStandardMaterial({ color: 0x0b1b2b, roughness: 0.9 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = bottomY + 0.02;
  floor.receiveShadow = true;
  tankGroup.add(floor);

  // Пунктир — ось сброса по центру
  const guide = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, waterTop, 0),
      new THREE.Vector3(0, bottomY, 0),
    ]),
    new THREE.LineDashedMaterial({
      color: 0x64748b,
      dashSize: 0.6,
      gapSize: 0.5,
      transparent: true,
      opacity: 0.5,
    })
  );
  guide.computeLineDistances();
  tankGroup.add(guide);

  controls.target.set(0, centerY, 0);
}

// ---------------------------------------------------------------------------
// Геометрия монеты: тонкий цилиндр, «орёл/решка» на торцах
// ---------------------------------------------------------------------------
const coin = new THREE.Group();
scene.add(coin);

let coinBody = null;
function buildCoin(beta) {
  while (coin.children.length) coin.remove(coin.children[0]);
  const thickness = Math.max(beta * 2 * COIN_RADIUS, 0.08);

  const edgeMat = new THREE.MeshStandardMaterial({
    color: 0xb88a2a,
    metalness: 0.85,
    roughness: 0.35,
  });
  const headsMat = new THREE.MeshStandardMaterial({
    color: 0xffd700,
    metalness: 0.9,
    roughness: 0.28,
    emissive: 0x3a2c00,
  });
  const tailsMat = new THREE.MeshStandardMaterial({
    color: 0xc9a227,
    metalness: 0.9,
    roughness: 0.32,
    emissive: 0x241a00,
  });

  // CylinderGeometry: [бок, верх, низ]
  coinBody = new THREE.Mesh(
    new THREE.CylinderGeometry(COIN_RADIUS, COIN_RADIUS, thickness, 48, 1),
    [edgeMat, headsMat, tailsMat]
  );
  coinBody.castShadow = true;
  coin.add(coinBody);

  // Кольцо-метка на «орле», чтобы вращение было видно
  const markGeo = new THREE.TorusGeometry(COIN_RADIUS * 0.62, 0.05, 8, 40);
  const markMat = new THREE.MeshStandardMaterial({ color: 0x6b4f12, metalness: 0.6, roughness: 0.5 });
  const ringTop = new THREE.Mesh(markGeo, markMat);
  ringTop.rotation.x = Math.PI / 2;
  ringTop.position.y = thickness / 2 + 0.001;
  coin.add(ringTop);
}

// Поворачиваем монету: θ — наклон в плоскости падения, azimuth — поворот плоскости.
// Базис (X, Y, Z) строим из нормали к грани и направления хорды.
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _m = new THREE.Matrix4();
function orientCoin(theta, azimuth) {
  const ct = Math.cos(theta);
  const st = Math.sin(theta);
  const cf = Math.cos(azimuth);
  const sf = Math.sin(azimuth);

  // Нормаль к грани (локальная ось Y цилиндра).
  _y.set(st * cf, -ct, st * sf);
  // Хорда монеты (локальная ось X).
  _x.set(ct * cf, st, ct * sf);
  // Горизонталь вне плоскости падения (локальная ось Z).
  _z.set(-sf, 0, cf);

  _m.makeBasis(_x, _y, _z);
  coin.quaternion.setFromRotationMatrix(_m);
}

// ---------------------------------------------------------------------------
// След траектории: толстая линия Line2 (worldUnits) + свечение
// ---------------------------------------------------------------------------
function makeTrailMat(width, opacity) {
  const m = new LineMaterial({
    color: 0x60a5fa,
    worldUnits: true, // толщина в единицах сцены, не в пикселях
    linewidth: width,
    transparent: true,
    opacity,
    dashed: false,
  });
  m.resolution.set(window.innerWidth, window.innerHeight);
  return m;
}
// Яркое ядро + широкое полупрозрачное «свечение».
const trailMat = makeTrailMat(0.16, 1.0);
const trailGlowMat = makeTrailMat(0.5, 0.16);
trailGlowMat.blending = THREE.AdditiveBlending;
trailGlowMat.depthWrite = false;

// Толщина следа пропорциональна размеру бака.
function setTrailWidth(halfWidth) {
  const w = Math.max(0.12, halfWidth * 0.02);
  trailMat.linewidth = w;
  trailGlowMat.linewidth = w * 3.2;
}

let trail = null;
let trailGlow = null;
let trailPoints = []; // плоский массив [x,y,z, x,y,z, …]
let trailDirty = false;
let lastTrailBuild = 0;

function setTrailColor(color) {
  trailMat.color.setHex(color);
  trailGlowMat.color.setHex(color);
}
function disposeTrail() {
  if (trail) {
    scene.remove(trail);
    trail.geometry.dispose();
    trail = null;
  }
  if (trailGlow) {
    scene.remove(trailGlow);
    trailGlow.geometry.dispose();
    trailGlow = null;
  }
}
function resetTrail(color) {
  trailPoints = [];
  setTrailColor(color);
  disposeTrail();
}
function pushTrail(x, y, z) {
  trailPoints.push(x, y, z);
  trailDirty = true;
}
function rebuildTrail(force = false) {
  if (!trailDirty || trailPoints.length < 6) return;
  const now = performance.now();
  if (!force && now - lastTrailBuild < 45) return; // не чаще ~22 Гц
  lastTrailBuild = now;
  trailDirty = false;
  disposeTrail();

  const geom = new LineGeometry();
  geom.setPositions(trailPoints);
  trail = new Line2(geom, trailMat);
  trail.frustumCulled = false;
  trail.visible = showTrail.checked;
  trail.renderOrder = 10;
  scene.add(trail);

  const geom2 = new LineGeometry();
  geom2.setPositions(trailPoints);
  trailGlow = new Line2(geom2, trailGlowMat);
  trailGlow.frustumCulled = false;
  trailGlow.visible = showTrail.checked;
  trailGlow.renderOrder = 9;
  scene.add(trailGlow);
}

// Кольцо на месте посадки
const landing = new THREE.Mesh(
  new THREE.RingGeometry(0.6, 0.9, 32),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.0, side: THREE.DoubleSide })
);
landing.rotation.x = -Math.PI / 2;
scene.add(landing);

// ---------------------------------------------------------------------------
// Состояние симуляции и UI
// ---------------------------------------------------------------------------
let sim = null;
let activeKey = "fluttering";
let custom = {}; // переопределения с ползунков (I*, Re, β, depth)
let running = true;
let speed = 1.0;
let depth = 22;
let finished = false;
let lastTheta = 0;
let netRotation = 0; // накопленный угол θ для HUD «число оборотов»

// Собираем параметры: пресет + ползунки; ReRef фиксирует якорь демпфирования.
function currentParams() {
  const base = PRESETS[activeKey];
  return {
    Istar: custom.Istar ?? base.Istar,
    beta: custom.beta ?? base.beta,
    Re: custom.Re ?? base.Re,
    ReRef: base.Re,
    CR: base.CR ?? Math.PI,
    mu1: base.mu1,
    mu2: base.mu2,
    theta0: base.theta0,
    omega0: base.omega0,
    precession: base.precession,
    azimuthNoise: base.azimuthNoise,
  };
}

// «Сухой» прогон: оцениваем макс. горизонтальный радиус → ширина бака и камера.
function estimateMaxRadius(p, dropHeight) {
  const probe = new CoinSimulation(p);
  probe.reset({ theta: p.theta0, omega: p.omega0, vy: -0.05 });
  let maxR = 0;
  let steps = 0;
  while (-probe.state.Y < dropHeight && steps < 200000) {
    probe.step(0.02, 4);
    const pos = probe.worldPosition();
    const r = Math.hypot(pos.x, pos.z);
    if (r > maxR) maxR = r;
    steps++;
  }
  return Number.isFinite(maxR) ? maxR : 5;
}

function frameCamera(halfWidth, tankH, centerY) {
  const r = Math.max(halfWidth, tankH * 0.45);
  const dist = r * 1.7 + 7;
  camera.position.set(dist * 0.65, centerY + tankH * 0.22, dist * 0.78);
  controls.target.set(0, centerY, 0);
  controls.maxDistance = dist * 4;
  controls.update();
}

// Старт / смена режима: пересборка бака, монеты, следа, новый CoinSimulation.
function startSim(key, keepCustom = false) {
  activeKey = key;
  const base = PRESETS[key];
  if (!keepCustom) {
    custom = {};
    depth = base.dropHeight;
  }
  const p = currentParams();

  const maxR = estimateMaxRadius(p, depth);
  const halfWidth = Math.min(Math.max(maxR + 3, 5), 70);

  buildTank(depth, halfWidth);
  buildCoin(p.beta);
  setTrailWidth(halfWidth);
  resetTrail(base.color);
  landing.material.opacity = 0;

  const bottomY = -(depth + 2);
  frameCamera(halfWidth, tankHeight, (SURFACE_Y + bottomY) / 2);

  sim = new CoinSimulation(p);
  sim.reset({ theta: p.theta0, omega: p.omega0, vy: -0.05 });
  lastTheta = p.theta0;
  netRotation = 0;
  finished = false;
  running = true;
  playBtn.textContent = "Pause";

  syncUI();
  updateHUD(true);
}

// ---------------------------------------------------------------------------
// Привязка DOM-элементов (панель, HUD, ползунки)
// ---------------------------------------------------------------------------
const presetButtons = document.getElementById("presetButtons");
const blurbEl = document.getElementById("blurb");
const playBtn = document.getElementById("playBtn");
const resetBtn = document.getElementById("resetBtn");
const speedInput = document.getElementById("speed");
const speedVal = document.getElementById("speedVal");
const showTrail = document.getElementById("showTrail");

const sliders = {
  istar: document.getElementById("istar"),
  re: document.getElementById("re"),
  beta: document.getElementById("beta"),
  depth: document.getElementById("depth"),
};
const sliderVals = {
  istar: document.getElementById("istarVal"),
  re: document.getElementById("reVal"),
  beta: document.getElementById("betaVal"),
  depth: document.getElementById("depthVal"),
};

const hud = {
  regime: document.getElementById("hudRegime"),
  depth: document.getElementById("hudDepth"),
  offset: document.getElementById("hudOffset"),
  rot: document.getElementById("hudRot"),
  time: document.getElementById("hudTime"),
  face: document.getElementById("hudFace"),
  status: document.getElementById("hudStatus"),
};

// Кнопки режимов A–D
for (const key of PRESET_ORDER) {
  const pr = PRESETS[key];
  const btn = document.createElement("button");
  btn.dataset.key = key;
  btn.innerHTML = `<span class="dot" style="background:#${pr.color
    .toString(16)
    .padStart(6, "0")}"></span>${pr.label}`;
  btn.addEventListener("click", () => startSim(key));
  presetButtons.appendChild(btn);
}

function syncUI() {
  const base = PRESETS[activeKey];
  const p = currentParams();
  blurbEl.textContent = base.blurb;
  hud.regime.textContent = base.label.replace(/^\w\s·\s/, "");
  hud.regime.style.color = "#" + base.color.toString(16).padStart(6, "0");

  for (const b of presetButtons.children) {
    b.classList.toggle("active", b.dataset.key === activeKey);
  }

  sliders.istar.value = p.Istar;
  sliders.re.value = p.Re;
  sliders.beta.value = p.beta;
  sliders.depth.value = depth;
  sliderVals.istar.textContent = p.Istar.toFixed(2);
  sliderVals.re.textContent = Math.round(p.Re);
  sliderVals.beta.textContent = p.beta.toFixed(2);
  sliderVals.depth.textContent = depth.toFixed(0);
}

playBtn.addEventListener("click", () => {
  if (finished) {
    startSim(activeKey, true);
    return;
  }
  running = !running;
  playBtn.textContent = running ? "Pause" : "Play";
});
resetBtn.addEventListener("click", () => startSim(activeKey, true));

speedInput.addEventListener("input", () => {
  speed = parseFloat(speedInput.value);
  speedVal.innerHTML = speed.toFixed(1) + "&times;";
});

showTrail.addEventListener("change", () => {
  if (trail) trail.visible = showTrail.checked;
  if (trailGlow) trailGlow.visible = showTrail.checked;
});

function onSlider() {
  custom.Istar = parseFloat(sliders.istar.value);
  custom.Re = parseFloat(sliders.re.value);
  custom.beta = parseFloat(sliders.beta.value);
  depth = parseFloat(sliders.depth.value);
  startSim(activeKey, true);
}
for (const s of Object.values(sliders)) {
  s.addEventListener("change", onSlider);
  s.addEventListener("input", () => {
    sliderVals.istar.textContent = parseFloat(sliders.istar.value).toFixed(2);
    sliderVals.re.textContent = Math.round(parseFloat(sliders.re.value));
    sliderVals.beta.textContent = parseFloat(sliders.beta.value).toFixed(2);
    sliderVals.depth.textContent = parseFloat(sliders.depth.value).toFixed(0);
  });
}

// Горячие клавиши: 1–4 режимы, пробел play/pause, R — сброс
window.addEventListener("keydown", (e) => {
  if (e.key === " ") {
    e.preventDefault();
    playBtn.click();
  } else if (e.key.toLowerCase() === "r") {
    startSim(activeKey, true);
  } else if (["1", "2", "3", "4"].includes(e.key)) {
    startSim(PRESET_ORDER[parseInt(e.key, 10) - 1]);
  }
});

// ---------------------------------------------------------------------------
// HUD: глубина, смещение, обороты, орёл/решка
// ---------------------------------------------------------------------------
function updateHUD(initial = false) {
  if (!sim) return;
  const pos = sim.worldPosition();
  const depthFallen = -pos.y;
  const offset = Math.sqrt(pos.x * pos.x + pos.z * pos.z);
  hud.depth.textContent = depthFallen.toFixed(1) + " a";
  hud.offset.textContent = offset.toFixed(1) + " a";
  hud.rot.textContent = (netRotation / (2 * Math.PI)).toFixed(2) + " turns";
  hud.time.textContent = sim.t.toFixed(1);

  const flips = Math.round(netRotation / Math.PI); // каждые π рад — смена «стороны»
  hud.face.textContent = flips % 2 === 0 ? "heads" : "tails";

  if (initial) hud.status.textContent = "falling…";
}

// ---------------------------------------------------------------------------
// Главный цикл: интегрирование → позиция монеты → след → посадка
// ---------------------------------------------------------------------------
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const frameDt = Math.min(clock.getDelta(), 0.05); // ограничение скачка при лаге

  if (sim && running && !finished) {
    // Безразмерный шаг времени; коэфф. 2.2 — «приятная» скорость анимации.
    const dt = frameDt * speed * 2.2;

    const prevTheta = sim.state.theta;
    sim.step(dt, 10);
    netRotation += sim.state.theta - prevTheta;

    const pos = sim.worldPosition();
    coin.position.set(pos.x, pos.y, pos.z);
    const o = sim.orientation();
    orientCoin(o.theta, o.azimuth);

    if (showTrail.checked) pushTrail(pos.x, pos.y, pos.z);
    rebuildTrail();

    // Остановка при достижении заданной глубины (дно бака).
    if (-pos.y >= depth) {
      finished = true;
      rebuildTrail(true);
      landing.position.set(pos.x, -(depth) + 0.05, pos.z);
      landing.material.opacity = 0.9;
      landing.material.color.setHex(PRESETS[activeKey].color);
      hud.status.textContent = `landed · offset ${Math.sqrt(
        pos.x * pos.x + pos.z * pos.z
      ).toFixed(1)} a`;
      playBtn.textContent = "Replay";
    }
    updateHUD();
  }

  controls.update();
  renderer.render(scene, camera);
}

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  trailMat.resolution.set(window.innerWidth, window.innerHeight);
  trailGlowMat.resolution.set(window.innerWidth, window.innerHeight);
});

// Запуск: режим fluttering по умолчанию
speedVal.innerHTML = "1.0&times;";
startSim("fluttering");
animate();

// Отладка из консоли браузера / автотестов
window.__debug = () => ({
  trailPts: trailPoints.length,
  hasTrail: !!trail,
  trailVisible: trail ? trail.visible : false,
  coinChildren: coin.children.length,
  coinPos: coin.position.toArray().map((v) => +v.toFixed(2)),
  finished,
  sceneChildren: scene.children.length,
  rendererCalls: renderer.info.render.calls,
});
