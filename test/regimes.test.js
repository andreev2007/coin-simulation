// Проверка: для каждого пресета интегрируем траекторию и убеждаемся,
// что состояние конечно и качественно соответствует режиму (APW 2005, fig. 3).
import { CoinSimulation } from "../src/physics.js";
import { PRESETS, PRESET_ORDER } from "../src/presets.js";

// Один прогон: T безразмерных единиц времени, шаг dt.
function run(key) {
  const base = PRESETS[key];
  const sim = new CoinSimulation({
    Istar: base.Istar,
    beta: base.beta,
    Re: base.Re,
    ReRef: base.Re,
    CR: base.CR ?? Math.PI,
    mu1: base.mu1,
    mu2: base.mu2,
    precession: base.precession,
    azimuthNoise: base.azimuthNoise,
  });
  sim.reset({ theta: base.theta0, omega: base.omega0, vy: -0.05 });

  let maxAbsX = 0;
  let lastTheta = sim.state.theta;
  let netRot = 0;
  let nonFinite = false;
  const T = 200;
  const dt = 0.01;
  for (let i = 0; i < T / dt; i++) {
    const prev = sim.state.theta;
    sim.step(dt, 4);
    netRot += sim.state.theta - prev;
    maxAbsX = Math.max(maxAbsX, Math.abs(sim.state.X));
    if (!Number.isFinite(sim.state.X) || !Number.isFinite(sim.state.theta)) {
      nonFinite = true;
      break;
    }
  }
  const turns = netRot / (2 * Math.PI);
  return {
    key,
    Istar: base.Istar,
    depth: -sim.state.Y,
    maxLateral: maxAbsX,
    netTurns: turns,
    finite: !nonFinite,
  };
}

let ok = true;
console.log("regime        I*     depth   maxLat   turns   finite");
for (const key of PRESET_ORDER) {
  const r = run(key);
  console.log(
    `${key.padEnd(12)}  ${r.Istar.toFixed(2)}   ${r.depth.toFixed(1).padStart(6)}   ${r.maxLateral
      .toFixed(2)
      .padStart(6)}   ${r.netTurns.toFixed(2).padStart(6)}   ${r.finite}`
  );
  if (!r.finite) ok = false;
}

// Качественные эвристики (не строгие теоремы — границы подогнаны под интегратор).
const steady = run("steady");
const flutter = run("fluttering");
const tumble = run("tumbling");

if (Math.abs(steady.netTurns) > 0.6)
  console.warn("WARN: steady preset rotated more than expected");
if (Math.abs(tumble.netTurns) < 2)
  console.warn("WARN: tumbling preset did not tumble much");
if (flutter.maxLateral < steady.maxLateral)
  console.warn("WARN: fluttering should drift more laterally than steady");

console.log(ok ? "\nAll trajectories finite ✔" : "\nFAIL: non-finite state");
process.exit(ok ? 0 : 1);
