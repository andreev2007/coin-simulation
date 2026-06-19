// Модель квазистационарного падения монеты/пластинки в жидкости.
//
// Falling-coin / falling-card quasi-steady model.
//
// Implements the dimensionless ordinary differential equations of
// Andersen, Pesavento & Wang (2005), "Analysis of transitions between
// fluttering, tumbling and steady descent of falling cards",
// J. Fluid Mech. 541, 91-104  (eqs. 4.4-4.9), which is the model used by
// Heisinger, Newton & Kanso (2014), "Coins falling in water", JFM 742, 243-253
// to classify the four trajectory types (steady / fluttering / chaotic / tumbling)
// in terms of the dimensionless moment of inertia I* and Reynolds number Re.
//
// State (all dimensionless; time scaled by L/U with L = a, U = sqrt((rho_s/rho_f-1) g b)):
//   vx     velocity component along the coin's broad chord (body frame)
//   vy     velocity component normal to the coin's broad face (body frame)
//   theta  orientation of the coin chord measured from horizontal
//   omega  d(theta)/dt
//   X, Y   centre-of-mass position in the descent plane (lab frame, Y points up so it goes negative)
//
// Lab-frame velocity:  Ux = vx cos(theta) - vy sin(theta),  Uy = vx sin(theta) + vy cos(theta)
//
// Состояние в связанной с монетой СК: (vx, vy, θ, ω).
// X, Y — положение в плоскости падения (лабораторная СК, Y вверх → отрицательна при падении).

const EPS = 1e-9; // защита от деления на ноль при |v| → 0

// Default fluid-force coefficients from Andersen, Pesavento & Wang (2005),
// section 5.2 (CT = 1.2, CR = pi, A = 1.4, B = 1.0, mu1 = mu2 = 0.2).
export const DEFAULT_COEFFS = {
  CT: 1.2,
  CR: Math.PI,
  A: 1.4,
  B: 1.0,
  mu1: 0.2,
  mu2: 0.2,
};

// Правая часть ОДУ (уравнения 4.4–4.9 APW 2005).
// p = { Istar, beta, CT, CR, A, B, mu1, mu2 }
export function derivatives(state, p) {
  const { vx, vy, theta, omega } = state;

  const Istar = p.Istar;
  const beta2 = p.beta * p.beta;
  const speed2 = vx * vx + vy * vy;
  const speed = Math.sqrt(speed2);
  const invSpeed = speed > EPS ? 1 / speed : 0;

  // Циркуляция Γ (4.7): сдвиговая часть ∝ vx·vy/|v| (угол атаки) + вращательная ∝ ω.
  const Gamma =
    (2 / Math.PI) * (-p.CT * vx * vy * invSpeed + p.CR * omega);

  // Вязкое сопротивление F_ν (4.8), направлено против скорости.
  const dragScalar =
    (1 / Math.PI) *
    (p.A - p.B * (speed2 > EPS ? (vx * vx - vy * vy) / speed2 : 0)) *
    speed;
  const Fnux = dragScalar * vx;
  const Fnuy = dragScalar * vy;

  // Диссипативный момент (4.9): линейный + квадратичный по |ω|.
  const tauNu = (p.mu1 + p.mu2 * Math.abs(omega)) * omega;

  // Уравнения поступательного движения (4.4–4.5): гравитация + подъёмная сила + Кориолис.
  const dvx =
    ((Istar + 1) * omega * vy - Gamma * vy - Math.sin(theta) - Fnux) /
    (Istar + beta2);
  const dvy =
    (-(Istar + beta2) * omega * vx + Gamma * vx - Math.cos(theta) - Fnuy) /
    (Istar + 1);

  // Уравнение вращения (4.6).
  const inertiaCoeff =
    0.25 * Istar * (1 + beta2) + 0.5 * (1 - beta2) * (1 - beta2);
  const domega = ((beta2 - 1) * vx * vy - tauNu) / inertiaCoeff;

  // Скорость в лабораторной СК — для интегрирования траектории (dX/dt, dY/dt).
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  const Ux = vx * cos - vy * sin;
  const Uy = vx * sin + vy * cos;

  return {
    vx: dvx,
    vy: dvy,
    theta: omega,
    omega: domega,
    X: Ux,
    Y: Uy,
  };
}

const KEYS = ["vx", "vy", "theta", "omega", "X", "Y"];

function addScaled(base, delta, factor) {
  const out = {};
  for (const k of KEYS) out[k] = base[k] + delta[k] * factor;
  return out;
}

// Один шаг Рунге–Кутты 4-го порядка.
export function rk4Step(state, p, dt) {
  const k1 = derivatives(state, p);
  const k2 = derivatives(addScaled(state, k1, dt / 2), p);
  const k3 = derivatives(addScaled(state, k2, dt / 2), p);
  const k4 = derivatives(addScaled(state, k3, dt), p);

  const out = {};
  for (const k of KEYS) {
    out[k] = state[k] + (dt / 6) * (k1[k] + 2 * k2[k] + 2 * k3[k] + k4[k]);
  }
  return out;
}

// Обёртка над интегратором: безразмерное время, 2D-динамика + встраивание в 3D.
export class CoinSimulation {
  constructor(params) {
    this.setParams(params);
    this.reset();
  }

  setParams(params) {
    this.p = { ...DEFAULT_COEFFS, ...params };
    // Re не входит в ОДУ явно; масштабируем вязкие коэффициенты A, B, μ phenomenologically.
    // При Re = ReRef (номинал пресета) множитель = 1; выше Re → слабее демпфирование.
    if (params && typeof params.Re === "number") {
      const ReRef = params.ReRef ?? params.Re;
      const f = this._reDamping(params.Re, ReRef);
      this.p.A *= f;
      this.p.B *= f;
      this.p.mu1 *= f;
      this.p.mu2 *= f;
      this.p.Re = params.Re;
    }
  }

  // Степенная зависимость демпфирования от Re, ограничена [0.55, 2.0].
  _reDamping(Re, ReRef) {
    const f = Math.pow(ReRef / Math.max(Re, 1), 0.3);
    return Math.min(Math.max(f, 0.55), 2.0);
  }

  reset(initial = {}) {
    this.t = 0;
    this.state = {
      vx: initial.vx ?? 0,
      vy: initial.vy ?? -0.05,
      theta: initial.theta ?? (this.p.theta0 ?? 0.0),
      omega: initial.omega ?? 0,
      X: 0,
      Y: 0,
    };
    // Азимут плоскости падения: 2D-модель «вкладывается» в 3D вращением этой плоскости.
    this.azimuth = this.p.azimuth0 ?? Math.random() * Math.PI * 2;
    this._azNoise = 0;
    // Мировые (x, z) накапливаются из приращения X, повёрнутого на азимут.
    // Боковой дрейф + прецессия → кольцевая плотность посадки (режим tumbling).
    this._prevX = 0;
    this.worldX = 0;
    this.worldZ = 0;
  }

  // Шаг на безразмерное время dt. Адаптивное дробление: h ≤ H_MAX для устойчивости
  // при быстром вращении (tumbling) и высокой скорости воспроизведения.
  step(dt, minSubSteps = 4) {
    const H_MAX = 0.004;
    const subSteps = Math.max(minSubSteps, Math.ceil(dt / H_MAX));
    const h = dt / subSteps;
    for (let i = 0; i < subSteps; i++) {
      this.state = rk4Step(this.state, this.p, h);
      this.t += h;
    }

    // Прецессия плоскости падения + случайное блуждание (режим chaotic).
    if (this.p.precession) {
      this.azimuth += this.p.precession * dt;
    }
    if (this.p.azimuthNoise) {
      this._azNoise += (Math.random() - 0.5) * this.p.azimuthNoise * dt;
      this._azNoise *= 0.92; // затухание, чтобы блуждание не разгонялось
      this.azimuth += this._azNoise * dt;
    }

    // ΔX в плоскости падения → приращение (worldX, worldZ) через cos/sin(азимут).
    const dX = this.state.X - this._prevX;
    this._prevX = this.state.X;
    this.worldX += dX * Math.cos(this.azimuth);
    this.worldZ += dX * Math.sin(this.azimuth);

    return this.state;
  }

  // 3D-позиция: x, z — горизонталь; y — вертикаль (отрицательна при падении).
  worldPosition() {
    return { x: this.worldX, y: this.state.Y, z: this.worldZ };
  }

  // Ориентация для отрисовки: θ — наклон в плоскости падения, azimuth — поворот плоскости.
  // θ = 0: монета падает «плашмя» (нормаль к грани вниз).
  orientation() {
    return { theta: this.state.theta, azimuth: this.azimuth };
  }
}
