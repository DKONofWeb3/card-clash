/* Robust resolver for the @whot/shared engine.
   - Tries regular import.
   - If that’s empty, tries common workspace paths (dist & src).
   - Extracts functions regardless of ESM/CJS/default nesting.
*/

import fs from 'fs';
import path from 'path';

// ---- types (lightweight) ----
export type RulesConfig = { players: string[]; handSize: number };

// pull functions from either top-level or default or nested engine object
function pickFns(mod: any) {
  const M = mod?.default ?? mod ?? {};
  const engine = M.engine ?? M.whot ?? M; // try common nesting keys
  return {
    initGame:   typeof engine.initGame   === 'function' ? engine.initGame   : undefined,
    applyMove:  typeof engine.applyMove  === 'function' ? engine.applyMove  : undefined,
    legalMoves: typeof engine.legalMoves === 'function' ? engine.legalMoves : undefined,
    publicize:  typeof engine.publicize  === 'function' ? engine.publicize  : undefined,
  };
}

function ok(fns: Record<string, any>) {
  return ['initGame','applyMove','legalMoves','publicize']
    .every(k => typeof (fns as any)[k] === 'function');
}

// 1) Try normal import
let mod: any;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  mod = require('@whot/shared');
} catch { /* ignore */ }

let fns = pickFns(mod);

// 2) If missing, try common workspace paths (both dist and src)
if (!ok(fns)) {
  const guesses = [
    // monorepo guesses relative to this file
    '../../packages/shared/dist/index.js',
    '../../packages/shared/dist/index.cjs',
    '../../packages/shared/src/index.ts',
    '../../packages/shared/src/index.js',
    // another level up (different workspace layouts)
    '../../../packages/shared/dist/index.js',
    '../../../packages/shared/dist/index.cjs',
    '../../../packages/shared/src/index.ts',
    '../../../packages/shared/src/index.js',
    // sometimes published under apps/shared
    '../shared/dist/index.js',
    '../shared/src/index.ts',
  ];
  for (const rel of guesses) {
    const abs = path.resolve(__dirname, rel);
    if (fs.existsSync(abs)) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const m = require(abs);
        const candidate = pickFns(m);
        if (ok(candidate)) {
          fns = candidate;
          // Optional: console.log('[sharedShim] wired from', abs);
          break;
        }
      } catch { /* try next */ }
    }
  }
}

// 3) If still missing, fail with helpful diagnostics
if (!ok(fns)) {
  const topKeys = mod ? Object.keys(mod) : [];
  const defKeys = mod?.default ? Object.keys(mod.default) : [];
  console.error('❌ [@whot/shared] export mismatch!');
  console.error('  top-level keys:', topKeys);
  console.error('  default keys   :', defKeys);
  console.error('  Tried to resolve from local workspace but could not find engine functions.');
  throw new Error('Cannot locate game engine functions (initGame/applyMove/legalMoves/publicize). Build @whot/shared or fix its exports.');
}

// 4) Export the wired functions
export const { initGame, applyMove, legalMoves, publicize } = fns;
