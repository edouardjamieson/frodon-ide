/**
 * Where Frodon keeps what outlives a window: `~/.frodon`, or `~/.frodon-dev`
 * for a development build.
 *
 * ADR-0023 put the recents, the layouts, the user config, the bookmarks and
 * the local boards in one directory in the user's home. That was one app.
 * Working on Frodon from inside Frodon makes it two — the installed copy and
 * `pnpm dev` — at different versions, both writing the same files. A layout
 * file can survive that; the user config cannot. Its sanitizer drops any key
 * it does not recognise, which is the right rule against a hand-mangled file
 * and the wrong one against a newer build, so whichever of the two saved a
 * setting last threw away the fields only the other understood. Theme and
 * icon went first, because they are the settings that get touched.
 *
 * So a dev build is a separate app here as well as in its userData directory
 * (see `main/index.ts`). Two things are not split. The in-project `.frodon/`:
 * a project's config and boards belong to the repository, and both builds
 * are supposed to see the same one. And `~/.frodon/worktrees`, for the reason
 * given at `worktreesRoot`.
 *
 * The cost is that a dev build is not a preview of your real setup: a theme
 * picked in one does not reach the other, and a local board drawn in dev
 * stays there.
 */
import fs from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { is } from '@electron-toolkit/utils';
import { FRODON_DIRNAME } from '@main/board/board.constant';
import { createLogger } from '@main/logger';

const log = createLogger('home');

const DEV_DIRNAME = '.frodon-dev';

/**
 * What a new dev home is started with.
 *
 * The small files that make the app feel like yours — the theme, the icon,
 * the projects on the launcher, the favorites — so the first `pnpm dev` does
 * not open onto a stranger's Frodon. Copied, never linked: a link would put
 * both builds back on one file. Local boards and worktrees are left behind;
 * a board drawn in dev would otherwise fork the real one in silence, and a
 * worktree is a checkout git knows by its path.
 */
const SEEDED_FILES = [
  'config.json',
  'recents.json',
  'layouts.json',
  'bookmarks.json',
  'agent-favorites.json',
];

/** The directory every file under the user's home is joined onto. */
export function frodonHome(): string {
  return path.join(homedir(), is.dev ? DEV_DIRNAME : FRODON_DIRNAME);
}

/**
 * Starts a dev home from the installed app's, the first time there is none.
 *
 * Once, and only while the directory is missing: from then on the two drift
 * apart, which is the point. Deleting `~/.frodon-dev` takes a fresh copy on
 * the next launch. Synchronous because it has to land before the first
 * reader, and it is five small files on a launch that only a developer sees.
 */
export function seedDevHome(): void {
  if (!is.dev) return;
  const target = frodonHome();
  if (fs.existsSync(target)) return;

  const source = path.join(homedir(), FRODON_DIRNAME);
  try {
    fs.mkdirSync(target, { recursive: true });
    for (const name of SEEDED_FILES) {
      const from = path.join(source, name);
      if (fs.existsSync(from)) fs.copyFileSync(from, path.join(target, name));
    }
    log.info(`started ${target} from ${source}`);
  } catch (error) {
    // A dev home with nothing in it is a working dev home.
    log.warn(`could not seed ${target}: ${String(error)}`);
  }
}
