#!/usr/bin/env node
/**
 * Анализ протокола эксперимента → SVG-графики (без зависимостей).
 *
 *   node scripts/analyze_experiment.js experiment/example_data.csv experiment/output
 */

import { readFileSync, mkdirSync, writeFileSync } from "fs";
import { resolve } from "path";

const REGIME_COLORS = {
  steady: "#4ade80",
  fluttering: "#60a5fa",
  chaotic: "#f472b6",
  tumbling: "#fbbf24",
};

function parseCsv(text) {
  const lines = text.trim().split(/\r?\n/);
  const headers = lines[0].split(",");
  return lines.slice(1).map((line) => {
    const vals = line.split(",");
    const row = {};
    headers.forEach((h, i) => (row[h.trim()] = (vals[i] || "").trim()));
    return row;
  }).filter((r) => Object.values(r).some((v) => v));
}

function fnum(s) {
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

function svgHistogram(offsets, w = 640, h = 360) {
  const pad = { l: 50, r: 20, t: 30, b: 45 };
  const iw = w - pad.l - pad.r;
  const ih = h - pad.t - pad.b;
  const min = 0;
  const max = Math.max(...offsets, 1);
  const bins = Math.min(10, Math.max(5, Math.ceil(offsets.length / 2)));
  const counts = Array(bins).fill(0);
  const bw = (max - min) / bins || 1;
  for (const o of offsets) {
    const b = Math.min(bins - 1, Math.floor((o - min) / bw));
    counts[b]++;
  }
  const cmax = Math.max(...counts, 1);
  const bars = counts.map((c, i) => {
    const x = pad.l + (i / bins) * iw;
    const bwpx = (iw / bins) * 0.85;
    const bh = (c / cmax) * ih;
    const y = pad.t + ih - bh;
    return `<rect x="${x}" y="${y}" width="${bwpx}" height="${bh}" fill="#38bdf8" rx="3"/>`;
  }).join("");
  const xticks = [0, max / 2, max].map((v) => {
    const x = pad.l + ((v - min) / (max - min || 1)) * iw;
    return `<text x="${x}" y="${h - 12}" fill="#94a3b8" font-size="11" text-anchor="middle">${v.toFixed(1)}</text>`;
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" style="background:#0f172a;font-family:sans-serif">
  <text x="${w/2}" y="22" fill="#e2e8f0" font-size="14" text-anchor="middle" font-weight="600">Распределение смещения r, см</text>
  <line x1="${pad.l}" y1="${pad.t+ih}" x2="${pad.l+iw}" y2="${pad.t+ih}" stroke="#334155"/>
  <line x1="${pad.l}" y1="${pad.t}" x2="${pad.l}" y2="${pad.t+ih}" stroke="#334155"/>
  <text x="18" y="${pad.t+ih/2}" fill="#94a3b8" font-size="11" transform="rotate(-90 18 ${pad.t+ih/2})" text-anchor="middle">число сбросов</text>
  <text x="${w/2}" y="${h-2}" fill="#94a3b8" font-size="11" text-anchor="middle">r, см</text>
  ${bars}${xticks}
</svg>`;
}

function svgRegimesByCoin(rows, w = 700, h = 380) {
  const pad = { l: 55, r: 20, t: 40, b: 70 };
  const iw = w - pad.l - pad.r;
  const ih = h - pad.t - pad.b;
  const regimes = ["steady", "fluttering", "chaotic", "tumbling"];
  const byCoin = {};
  for (const r of rows) {
    const c = r.coin_name || "?";
    const reg = (r.regime || "").toLowerCase();
    if (!reg) continue;
    byCoin[c] = byCoin[c] || {};
    byCoin[c][reg] = (byCoin[c][reg] || 0) + 1;
  }
  const coins = Object.keys(byCoin).sort();
  const n = coins.length || 1;
  const groupW = iw / n;
  const barW = groupW / (regimes.length + 1);
  let bars = "";
  let cmax = 1;
  for (const c of coins) {
    for (const reg of regimes) cmax = Math.max(cmax, byCoin[c][reg] || 0);
  }
  coins.forEach((coin, ci) => {
    const gx = pad.l + ci * groupW + groupW * 0.1;
    regimes.forEach((reg, ri) => {
      const val = byCoin[coin][reg] || 0;
      const bh = (val / cmax) * ih;
      const x = gx + ri * barW;
      const y = pad.t + ih - bh;
      bars += `<rect x="${x}" y="${y}" width="${barW * 0.9}" height="${bh}" fill="${REGIME_COLORS[reg]}" rx="2"/>`;
    });
    bars += `<text x="${gx + (regimes.length * barW) / 2}" y="${h - 20}" fill="#94a3b8" font-size="10" text-anchor="middle">${coin}</text>`;
  });
  const legend = regimes.map((reg, i) =>
    `<rect x="${pad.l + i * 110}" y="12" width="12" height="12" fill="${REGIME_COLORS[reg]}" rx="2"/>
     <text x="${pad.l + i * 110 + 16}" y="22" fill="#cbd5e1" font-size="11">${reg}</text>`
  ).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" style="background:#0f172a;font-family:sans-serif">
  <text x="${w/2}" y="0" fill="#e2e8f0" font-size="14" text-anchor="middle" dy="28" font-weight="600">Режимы по типу монеты</text>
  ${legend}
  <line x1="${pad.l}" y1="${pad.t+ih}" x2="${pad.l+iw}" y2="${pad.t+ih}" stroke="#334155"/>
  ${bars}
</svg>`;
}

function main() {
  const csvPath = resolve(process.argv[2] || "experiment/example_data.csv");
  const outDir = resolve(process.argv[3] || "experiment/output");
  const text = readFileSync(csvPath, "utf-8");
  const rows = parseCsv(text);
  if (!rows.length) {
    console.error("CSV пустой");
    process.exit(1);
  }
  mkdirSync(outDir, { recursive: true });

  const offsets = rows.map((r) => fnum(r.lateral_offset_cm)).filter((x) => x !== null);
  if (offsets.length) {
    writeFileSync(`${outDir}/histogram_landing.svg`, svgHistogram(offsets));
    console.log(`saved ${outDir}/histogram_landing.svg`);
  }

  writeFileSync(`${outDir}/regimes_by_coin.svg`, svgRegimesByCoin(rows));
  console.log(`saved ${outDir}/regimes_by_coin.svg`);

  // Summary text
  const regimes = {};
  for (const r of rows) {
    const reg = (r.regime || "").toLowerCase();
    if (reg) regimes[reg] = (regimes[reg] || 0) + 1;
  }
  console.log("\n=== Сводка ===");
  for (const [k, v] of Object.entries(regimes)) console.log(`  ${k}: ${v}`);
  if (offsets.length) {
    const avg = offsets.reduce((a, b) => a + b, 0) / offsets.length;
    console.log(`  r: min=${Math.min(...offsets).toFixed(1)} max=${Math.max(...offsets).toFixed(1)} avg=${avg.toFixed(1)} см`);
  }
  console.log("\nВставьте SVG в презентацию или конвертируйте в PNG.");
}

main();
