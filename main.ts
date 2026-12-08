// Pocket Pitch — make.fun entry program (Node 22, standard library only).
// Hands the game in: copies game/ and screenshots/ from beside this file to
// /output and writes /output/dossier.json with the vendored make.fun library.
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//   MAKEFUN_OUTPUT_DIR=out node main.ts --verify   (smoke-test the hand-in)

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps (from the kit's gate): only text_max_bytes shapes the
// dossier's bytes; the others refuse an entry the scorer would refuse.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function handIn(): void {
  mkdirSync(out, { recursive: true });
  cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
  mkdirSync(join(out, 'screenshots'), { recursive: true });
  if (existsSync(join(here, 'screenshots'))) {
    cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
  }
  try {
    writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
    console.log(`wrote ${join(out, 'dossier.json')}`);
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    process.exitCode = 1;
  }
}

// --verify: a local smoke test of what the hand-in writes, without grading.
// Checks the output tree against the gate's caps and reports PASS or FAIL.
function verify(): void {
  const problems: string[] = [];
  const gameDir = join(out, 'game');
  const shotsDir = join(out, 'screenshots');
  const dossierPath = join(out, 'dossier.json');
  if (!existsSync(join(gameDir, 'index.html'))) problems.push('game/index.html is missing');
  if (!existsSync(dossierPath)) {
    problems.push('dossier.json is missing');
  } else {
    try {
      const dossier = JSON.parse(readFileSync(dossierPath, 'utf8'));
      if (dossier.schema !== 'makefun/dossier/v1') problems.push('dossier.json has the wrong schema');
    } catch {
      problems.push('dossier.json does not parse');
    }
    if (statSync(dossierPath).size > 1572864) problems.push('dossier.json is over 1.5 MiB');
  }
  if (!existsSync(shotsDir)) {
    problems.push('screenshots/ is missing');
  } else {
    const shots = readdirSync(shotsDir).filter((n) => !n.startsWith('.')).sort();
    if (shots.length < 3 || shots.length > 4) problems.push(`screenshots/ holds ${shots.length} images (need 3 or 4)`);
    for (const name of shots) {
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) problems.push(`screenshots/${name}: bad name`);
      if (statSync(join(shotsDir, name)).size > 262144) problems.push(`screenshots/${name} is over 256 KiB`);
    }
  }
  if (problems.length > 0) {
    console.log(`FAIL: ${problems.join('; ')}`);
    process.exitCode = 1;
  } else {
    console.log('PASS: game/index.html, dossier.json (makefun/dossier/v1), 3-4 screenshots under 256 KiB each');
  }
}

if (process.argv.includes('--verify')) verify();
else handIn();
