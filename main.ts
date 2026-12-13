// Deterministic bundle publisher and dossier generator for Cinder & Brass (Node 22+).

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const REPO_ROOT = fileURLToPath(new URL('.', import.meta.url));
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const SUBMISSION_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function exportCinderAndBrass(sourceRoot: string, destinationRoot: string): void {
  mkdirSync(destinationRoot, { recursive: true });
  cpSync(join(sourceRoot, 'game'), join(destinationRoot, 'game'), { recursive: true });

  const destShots = join(destinationRoot, 'screenshots');
  mkdirSync(destShots, { recursive: true });
  const srcShots = join(sourceRoot, 'screenshots');
  if (existsSync(srcShots)) {
    cpSync(srcShots, destShots, { recursive: true });
  }

  try {
    const dossierPayload = buildDossier(destinationRoot, SUBMISSION_CAPS);
    writeFileSync(join(destinationRoot, 'dossier.json'), dossierPayload);
  } catch (err) {
    if (err instanceof DossierError) {
      console.error(`Cinder & Brass dossier error: ${err.message}`);
      process.exitCode = 1;
      return;
    }
    throw err;
  }
}

exportCinderAndBrass(REPO_ROOT, OUTPUT_DIR);
