// PRETOKEN PULSE — entrypoint (Node 22, standard library only).
//
// Reads the sealed DefiLlama snapshot, ranks every genuinely pre-token
// protocol with the transparent model in lib/radar-model.ts, writes the
// board to /output/board.json, the dashboard data to /output/data.js, copies
// dashboard/ and screenshots/ across, and writes /output/dossier.json with
// the vendored make.fun library — the exact shape the gate rebuilds.
//
// Local run:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, parseSnapshot } from './lib/radar-model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

function argValue(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

const inputArg = argValue('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`pretoken pulse: no snapshot at ${inputFile}\n`);
  process.exit(2);
}
const out = argValue('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const radar = buildRadar(snapshot);
const issue = boardIssue(radar.rows, snapshot);
if (issue !== null) {
  process.stderr.write(`pretoken pulse: board refused by its own gate check: ${issue}\n`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: radar.rows })}\n`);

// The dashboard reads this beside the page: one global, no fetch, no network.
const dashboardData = {
  as_of: snapshot.as_of,
  floor_usd: snapshot.floor_usd,
  stats: radar.stats,
  category_board: radar.category_board,
  rows: radar.rows,
};
writeFileSync(join(out, 'data.js'), `window.PRETOKEN_PULSE = ${JSON.stringify(dashboardData)};\n`);

function copyPlainFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from).sort()) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

const dashboardFiles = copyPlainFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyPlainFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3 || shots.length > 4) {
  process.stderr.write(`pretoken pulse: screenshots/ holds ${shots.length} images, the gate wants 3 to 4\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`pretoken pulse: screenshots/${name} is not a plain image name\n`);
    process.exit(1);
  }
}

// Dossier last: the scorer rebuilds it from /output and compares bytes.
writeFileSync(
  join(out, 'dossier.json'),
  buildDossier(out, {
    text_max_bytes: TEXT_MAX_BYTES,
    screenshots: SCREENSHOT_CAPS,
    dashboard: { max_files: 400, max_bytes: 4_194_304 },
  }),
);

process.stdout.write(
  `pretoken pulse: scanned ${radar.stats.scanned} protocols, ${radar.stats.pre_token} pre-token ranked, ` +
    `${radar.stats.watchlist} watchlist covered, ${radar.stats.categories} categories, ${radar.stats.chains} chains\n` +
    `pretoken pulse: wrote board.json (${radar.rows.length} rows), data.js, dashboard (${dashboardFiles.length} files), ` +
    `screenshots (${shots.length}), dossier.json to ${out}\n`,
);
