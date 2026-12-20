// Glacier Rescue — hand-in program for the make.fun best-flight-game bounty.
//
// What this does, in order:
//   1. Sanity-checks the entry beside this file (game/index.html present and
//      within its cap, 3–4 screenshots each within theirs, no symlinks).
//   2. Copies game/ and screenshots/ into the output directory
//      (/output in the grader, $MAKEFUN_OUTPUT_DIR anywhere else).
//   3. Writes dossier.json there with buildDossier from the kit's vendored
//      library, under the same caps the scorer applies, so a local run
//      proves the graded run will produce the identical dossier.
//
// Run it locally with:  MAKEFUN_OUTPUT_DIR=out node main.ts
// Play the game with:   node serve.ts   (then open http://localhost:8080)

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const ENTRY = {
  title: 'Glacier Rescue — Kestrel Over the Icefall',
  competition: 'best-flight-game-20261220-1200',
  gameDir: 'game',
  shotsDir: 'screenshots',
  indexMaxBytes: 1024 * 1024,
  shotMaxBytes: 256 * 1024,
  shotMin: 3,
  shotMax: 4,
} as const;

// The scorer's caps: text_max_bytes shapes the dossier bytes; the rest refuse
// locally exactly what the gate would refuse after submission.
const CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: ENTRY.shotMax, max_bytes: ENTRY.shotMaxBytes },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const here = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

function fail(problems: string[]): never {
  console.error(`${ENTRY.title}: entry is not ready to hand in:`);
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}

/** Walk a directory, returning every entry's relative path and file sizes. */
function walk(root: string, rel = ''): { path: string; bytes: number; link: boolean }[] {
  const found: { path: string; bytes: number; link: boolean }[] = [];
  for (const entry of readdirSync(join(root, rel), { withFileTypes: true })) {
    const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
    const stat = lstatSync(join(root, path));
    if (stat.isSymbolicLink()) {
      found.push({ path, bytes: 0, link: true });
    } else if (stat.isDirectory()) {
      found.push({ path, bytes: 0, link: false }, ...walk(root, path));
    } else {
      found.push({ path, bytes: stat.size, link: false });
    }
  }
  return found;
}

/** The checks worth doing before copying anything anywhere. */
function preflight(): { gameFiles: number; gameBytes: number; shots: string[] } {
  const problems: string[] = [];
  const gameRoot = join(here, ENTRY.gameDir);
  const shotsRoot = join(here, ENTRY.shotsDir);
  if (!existsSync(join(gameRoot, 'index.html'))) {
    fail([`${ENTRY.gameDir}/index.html is missing — the page a browser opens`]);
  }
  const tree = walk(gameRoot);
  for (const entry of tree) {
    if (entry.link) problems.push(`${ENTRY.gameDir}/${entry.path} is a symlink; plain files only`);
  }
  const index = tree.find((e) => e.path === 'index.html');
  if (index && index.bytes > ENTRY.indexMaxBytes) {
    problems.push(`index.html is ${index.bytes} bytes, over the ${ENTRY.indexMaxBytes}-byte cap`);
  }
  const gameBytes = tree.reduce((sum, e) => sum + e.bytes, 0);

  const shots = existsSync(shotsRoot)
    ? readdirSync(shotsRoot).filter((name) => !name.startsWith('.')).sort()
    : [];
  if (shots.length < ENTRY.shotMin || shots.length > ENTRY.shotMax) {
    problems.push(`${ENTRY.shotsDir}/ holds ${shots.length} images; the gate wants ${ENTRY.shotMin}–${ENTRY.shotMax}`);
  }
  for (const name of shots) {
    const bytes = lstatSync(join(shotsRoot, name)).size;
    if (bytes > ENTRY.shotMaxBytes) {
      problems.push(`${ENTRY.shotsDir}/${name} is ${bytes} bytes, over the ${ENTRY.shotMaxBytes}-byte cap`);
    }
    if (!/\.(jpe?g|png)$/i.test(name)) {
      problems.push(`${ENTRY.shotsDir}/${name} is not a JPEG or PNG screenshot`);
    }
  }
  if (problems.length > 0) fail(problems);
  return { gameFiles: tree.length, gameBytes, shots };
}

function main(): void {
  const { gameFiles, gameBytes, shots } = preflight();
  mkdirSync(outDir, { recursive: true });
  cpSync(join(here, ENTRY.gameDir), join(outDir, ENTRY.gameDir), { recursive: true });
  cpSync(join(here, ENTRY.shotsDir), join(outDir, ENTRY.shotsDir), { recursive: true });

  let dossier: Uint8Array;
  try {
    dossier = buildDossier(outDir, CAPS);
  } catch (err) {
    if (err instanceof DossierError) {
      fail([`buildDossier refused the entry: ${err.message}`]);
    }
    throw err;
  }
  writeFileSync(join(outDir, 'dossier.json'), dossier);
  console.log(
    `${ENTRY.title} (${ENTRY.competition}): handed in ${gameFiles} game entries `
    + `(${gameBytes} bytes), ${shots.length} screenshots (${shots.join(', ')}), `
    + `dossier.json ${dossier.byteLength} bytes -> ${outDir}`,
  );
}

main();
