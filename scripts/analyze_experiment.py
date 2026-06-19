#!/usr/bin/env python3
"""
Обработка протокола эксперимента: гистограммы смещения r, режимы по монетам,
оценка безразмерных I* и beta.

Использование:
  pip install matplotlib
  python scripts/analyze_experiment.py experiment/example_data.csv
  python scripts/analyze_experiment.py experiment/protocol_template.csv -o experiment/output
"""

from __future__ import annotations

import argparse
import csv
import math
from collections import Counter, defaultdict
from pathlib import Path

try:
    import matplotlib.pyplot as plt
except ImportError as e:
    raise SystemExit(
        "Нужен matplotlib: pip install matplotlib\n" + str(e)
    ) from e


REGIME_COLORS = {
    "steady": "#4ade80",
    "fluttering": "#60a5fa",
    "chaotic": "#f472b6",
    "tumbling": "#fbbf24",
}


def load_rows(path: Path) -> list[dict]:
    with path.open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def fnum(s: str | None) -> float | None:
    if s is None or str(s).strip() == "":
        return None
    try:
        return float(s)
    except ValueError:
        return None


def compute_Istar(rho_coin: float, rho_fluid: float, beta: float) -> float:
    return (rho_coin / rho_fluid) * beta


def compute_beta(thickness_mm: float, radius_mm: float) -> float:
    # b/a with b = half-thickness, a = radius
    return (0.5 * thickness_mm) / radius_mm


def plot_histogram(offsets: list[float], regimes: list[str], out: Path) -> None:
    fig, ax = plt.subplots(figsize=(8, 4.5))
    colors = [REGIME_COLORS.get(r, "#94a3b8") for r in regimes]
    ax.hist(offsets, bins=max(5, min(12, len(offsets) // 2 + 1)), color="#38bdf8", edgecolor="white", alpha=0.85)
    ax.set_xlabel("Боковое смещение r, см")
    ax.set_ylabel("Число сбросов")
    ax.set_title("Распределение точек приземления")
    ax.grid(True, alpha=0.3)
    fig.tight_layout()
    fig.savefig(out, dpi=160)
    plt.close(fig)
    print(f"  saved {out}")


def plot_regime_by_coin(rows: list[dict], out: Path) -> None:
    by_coin: dict[str, Counter] = defaultdict(Counter)
    for row in rows:
        coin = row.get("coin_name") or "unknown"
        regime = (row.get("regime") or "").strip().lower()
        if regime:
            by_coin[coin][regime] += 1

    coins = sorted(by_coin.keys())
    regimes = ["steady", "fluttering", "chaotic", "tumbling"]
    x = range(len(coins))
    width = 0.18
    fig, ax = plt.subplots(figsize=(9, 4.5))

    for i, regime in enumerate(regimes):
        vals = [by_coin[c].get(regime, 0) for c in coins]
        ax.bar([xi + (i - 1.5) * width for xi in x], vals, width=width,
               label=regime, color=REGIME_COLORS.get(regime, "#64748b"))

    ax.set_xticks(list(x))
    ax.set_xticklabels(coins, rotation=15, ha="right")
    ax.set_ylabel("Число сбросов")
    ax.set_title("Наблюдаемые режимы по типу монеты")
    ax.legend()
    ax.grid(True, axis="y", alpha=0.3)
    fig.tight_layout()
    fig.savefig(out, dpi=160)
    plt.close(fig)
    print(f"  saved {out}")


def plot_Istar_table(rows: list[dict], out: Path) -> None:
    """Scatter: оценка I* vs среднее смещение для каждой монеты."""
    groups: dict[str, list[dict]] = defaultdict(list)
    for row in rows:
        groups[row.get("coin_name") or "unknown"].append(row)

    istars, mean_r, labels = [], [], []
    for coin, items in sorted(groups.items()):
        rho = fnum(items[0].get("rho_coin_kg_m3")) or 8900.0
        rho_f = fnum(items[0].get("fluid_density_kg_m3")) or 1000.0
        t = fnum(items[0].get("thickness_mm"))
        R = fnum(items[0].get("radius_mm"))
        if t and R and R > 0:
            beta = compute_beta(t, R)
            istar = compute_Istar(rho, rho_f, beta)
        else:
            beta, istar = None, None

        offsets = [fnum(r.get("lateral_offset_cm")) for r in items]
        offsets = [o for o in offsets if o is not None]
        if not offsets or istar is None:
            continue
        istars.append(istar)
        mean_r.append(sum(offsets) / len(offsets))
        labels.append(f"{coin}\nβ={beta:.3f}")

    if not istars:
        print("  skip I* plot: fill thickness_mm and radius_mm in CSV")
        return

    fig, ax = plt.subplots(figsize=(7, 4.5))
    ax.scatter(istars, mean_r, s=120, c="#fbbf24", edgecolors="white", linewidths=1.5)
    for x, y, lab in zip(istars, mean_r, labels):
        ax.annotate(lab, (x, y), textcoords="offset points", xytext=(6, 6), fontsize=9)
    ax.set_xlabel("Оценка I* = (ρ_s/ρ_f)·(b/a)")
    ax.set_ylabel("Среднее смещение ⟨r⟩, см")
    ax.set_title("Связь параметра монеты I* со смещением")
    ax.grid(True, alpha=0.3)
    fig.tight_layout()
    fig.savefig(out, dpi=160)
    plt.close(fig)
    print(f"  saved {out}")


def print_summary(rows: list[dict]) -> None:
    print("\n=== Сводка по протоколу ===")
    regimes = Counter((r.get("regime") or "").strip().lower() for r in rows if r.get("regime"))
    for k, v in regimes.most_common():
        print(f"  {k:12} {v} сбросов")

    offsets = [fnum(r.get("lateral_offset_cm")) for r in rows]
    offsets = [o for o in offsets if o is not None]
    if offsets:
        print(f"\n  смещение r: min={min(offsets):.1f} см, max={max(offsets):.1f} см, "
              f"среднее={sum(offsets)/len(offsets):.1f} см (n={len(offsets)})")


def main() -> None:
    parser = argparse.ArgumentParser(description="Анализ протокола эксперимента")
    parser.add_argument("csv", type=Path, help="Путь к protocol_template.csv или своим данным")
    parser.add_argument("-o", "--output", type=Path, default=Path("experiment/output"),
                        help="Папка для графиков (по умолчанию experiment/output)")
    args = parser.parse_args()

    if not args.csv.exists():
        raise SystemExit(f"Файл не найден: {args.csv}")

    rows = [r for r in load_rows(args.csv) if any(v.strip() for v in r.values() if v)]
    if not rows:
        raise SystemExit("CSV пустой — заполните protocol_template.csv своими измерениями")

    args.output.mkdir(parents=True, exist_ok=True)
    print(f"Загружено {len(rows)} записей из {args.csv}")
    print_summary(rows)

    offsets, regimes = [], []
    for row in rows:
        o = fnum(row.get("lateral_offset_cm"))
        reg = (row.get("regime") or "").strip().lower()
        if o is not None and reg:
            offsets.append(o)
            regimes.append(reg)

    if offsets:
        plot_histogram(offsets, regimes, args.output / "histogram_landing.png")
    else:
        print("  skip histogram: заполните lateral_offset_cm и regime")

    plot_regime_by_coin(rows, args.output / "regimes_by_coin.png")
    plot_Istar_table(rows, args.output / "istar_vs_offset.png")
    print(f"\nГотово. Вставьте PNG из {args.output} в презентацию (слайды 8–9).")


if __name__ == "__main__":
    main()
