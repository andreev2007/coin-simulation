// Четыре пресета траекторий падающей монеты в воде.
//
// Four trajectory presets for a coin falling in water.
//
// The regimes reproduce the classification of Heisinger, Newton & Kanso (2014)
// "Coins falling in water" (JFM 742) and the falling-card trajectories of
// Andersen, Pesavento & Wang (2005, JFM 541), in which the dimensionless
// moment of inertia I* controls the transition
//
//     steady descent  ->  fluttering  ->  tumbling  ->  chaotic
//
// Значения I* подогнаны под границы бифуркаций нашего RK4-интегратора (см. test/),
// порядок режимов совпадает со статьёй: fluttering (малый I*) → tumbling → chaotic.
//
// `Re` — номинальный Re из фазовой диаграммы; через ReRef масштабирует демпфирование.
// `precession` / `azimuthNoise` — искусственное 3D: вращение плоскости 2D-падения.

export const PRESETS = {
  // A · Стационарное падение: большой I*, сильное демпфирование, почти вертикально.
  steady: {
    key: "steady",
    label: "A · Steady",
    blurb:
      "A heavy, low-Re coin falls almost straight down, broadside-on, and lands right under the drop point. The p.d.f. is a tight peak at the centre.",
    color: 0x4ade80,
    Istar: 3.0,
    beta: 0.08,
    Re: 120,
    mu1: 1.0,
    mu2: 1.0,
    theta0: 0.2,
    omega0: 0,
    precession: 0.0,
    azimuthNoise: 0.0,
    dropHeight: 16,
  },
  // B · Флаттер: малый I*, боковое скольжение без переворотов.
  fluttering: {
    key: "fluttering",
    label: "B · Fluttering",
    blurb:
      "Side-to-side gliding and rocking, like a falling autumn leaf. The coin never flips, so it keeps the same face up and lands off-centre.",
    color: 0x60a5fa,
    Istar: 0.8,
    beta: 0.06,
    Re: 350,
    mu1: 0.2,
    mu2: 0.2,
    theta0: 0.35,
    omega0: 0,
    precession: 0.1,
    azimuthNoise: 0.0,
    dropHeight: 22,
  },
  // C · Хаос: высокий I*, случайное блуждание азимута, широкий разброс посадки.
  chaotic: {
    key: "chaotic",
    label: "C · Chaotic",
    blurb:
      "An irregular mixture of gliding and flipping with a positive Lyapunov exponent: tiny changes in the start grow fast. Broadband landing spread.",
    color: 0xf472b6,
    Istar: 2.2,
    beta: 0.06,
    Re: 700,
    mu1: 0.2,
    mu2: 0.2,
    theta0: 0.4,
    omega0: 0.3,
    precession: 0.0,
    azimuthNoise: 1.1,
    dropHeight: 30,
  },
  // D · Тамблинг: непрерывные перевороты + диагональный дрейф.
  tumbling: {
    key: "tumbling",
    label: "D · Tumbling",
    blurb:
      "Continuous end-over-end rotation with a steady sideways drift: the coin tumbles down a slanted, cusped diagonal and lands well off-centre. Across many drops the random drift direction fills out a ring (the paper's tumbling p.d.f.).",
    color: 0xfbbf24,
    Istar: 1.2,
    beta: 0.05,
    Re: 900,
    // C_R чуть ниже π: уменьшает угол дрейфа (~55–60° вместо экстремального).
    CR: 2.8,
    mu1: 0.2,
    mu2: 0.2,
    theta0: 0.3,
    omega0: 1.0,
    // Небольшая прецессия: диагональ в кадре + кольцевая плотность при многих бросках.
    precession: 0.08,
    azimuthNoise: 0.0,
    dropHeight: 22,
  },
};

export const PRESET_ORDER = ["steady", "fluttering", "chaotic", "tumbling"];
