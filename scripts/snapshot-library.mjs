// Copies the local library into a file that is committed, so a deploy can
// carry it to production.
//
// The working copy, .library-dev.json, is gitignored: it is scratch, written
// on every edit while the dev server runs, and keeping it in git would mean a
// commit for every status change. The snapshot is the deliberate version of
// it, taken when there is something worth shipping.
//
//   npm run library:snapshot
//
// Production reads this only when its own store is empty, so re-running it
// cannot clobber anything that was changed on the live site.

import fs from 'fs';
import path from 'path';

const root = process.cwd();
const source = path.join(root, '.library-dev.json');
const outDir = path.join(root, 'src', 'data');
const target = path.join(outDir, 'librarySeed.json');

function fail(message) {
  console.error(`\n  Snapshot failed: ${message}\n`);
  process.exit(1);
}

// On a build server there is no dev file, because it is gitignored. That is
// the normal case there, not an error: the committed snapshot is already what
// should ship, so leave it alone and let the build carry on.
if (!fs.existsSync(source)) {
  if (fs.existsSync(target)) {
    console.log('  No local library file; keeping the committed snapshot as it is.');
    process.exit(0);
  }
  if (process.env.CI || process.env.VERCEL) {
    console.log('  No local library file and no snapshot; nothing to do.');
    process.exit(0);
  }
  fail(`no .library-dev.json at ${root}. Nothing has been saved locally yet.`);
}

let parsed;
try {
  parsed = JSON.parse(fs.readFileSync(source, 'utf8'));
} catch (error) {
  fail(`.library-dev.json is not valid JSON (${error.message}).`);
}

const games = Array.isArray(parsed?.games) ? parsed.games : [];
const goty = parsed?.goty && typeof parsed.goty === 'object' ? parsed.goty : {};

// Refuse to write an empty snapshot over a populated one. Getting here with
// nothing in hand means something went wrong upstream, and the committed file
// is the only copy that is not on one machine.
if (games.length === 0 && Object.keys(goty).length === 0) {
  if (fs.existsSync(target)) {
    fail('the local library is empty, and overwriting the existing snapshot would lose it.');
  }
  fail('the local library is empty, so there is nothing to snapshot.');
}

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(target, `${JSON.stringify({ games, goty }, null, 2)}\n`, 'utf8');

const picks = Object.values(goty).reduce((sum, year) => sum + (year?.length ?? 0), 0);
console.log(
  `\n  Snapshotted ${games.length} games and ${picks} GOTY picks across ` +
    `${Object.keys(goty).length} years.\n  Written to src/data/librarySeed.json — commit it to ship it.\n`
);
