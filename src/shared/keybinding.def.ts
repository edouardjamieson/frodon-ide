/**
 * The keybinding table, and the matching that reads it.
 *
 * Shared rather than the renderer's own because two processes now have to
 * answer the same question — "is this key one of ours?" — and only one of
 * them hears the key. The registry in `renderer/src/lib/keybinding/` sees
 * every chord pressed in the IDE's own document; a chord pressed while a web
 * page has the focus goes to the guest, a separate `WebContents`, and the
 * only place it can be intercepted is `before-input-event` in main. Main has
 * to decide on the spot whether to swallow it, so it has to be holding the
 * same table — and a chord is still written down once, here.
 *
 * `shared/` compiles into both bundles, so this file stays types and plain
 * functions. The event-to-chord step is not here: a DOM `KeyboardEvent` and
 * Electron's `Input` are two different shapes, and each side reads its own.
 */

/**
 * Everything a key can be bound to.
 *
 * Commands are named and listed rather than being closures in a switch,
 * because the binding table is not the only thing that will want them: a
 * command palette is the same list with a search field over it, and a config
 * layer rebinding a key needs something to name on the other side of the
 * arrow. Adding one means adding a member here and a handler in
 * `useCommands` — TypeScript will point at the one you forgot.
 */
export type CommandId =
  | 'file.save'
  | 'editor.find'
  | 'editor.toggleMarkdown'
  | 'tab.close'
  | 'tab.new'
  | 'picker.open'
  | 'sidebar.toggle'
  | 'sidebar.explorer'
  | 'sidebar.search'
  | 'sidebar.boards'
  | 'sidebar.worktrees'
  | 'sidebar.agents'
  | 'git.open'
  | 'agent.new'
  | 'settings.open'
  | 'window.splitRight'
  | 'window.splitDown'
  | 'window.moveLeft'
  | 'window.moveRight'
  | 'window.moveUp'
  | 'window.moveDown'
  | 'browser.reload'
  // `window.*` above means a tile in the workbench. This one means an OS
  // window, which is a different thing entirely and gets a prefix that says
  // so — see ADR-0032.
  | 'app.newWindow';

/**
 * A chord with the modifiers resolved.
 *
 * `mod` is the platform's command key — Cmd on macOS, Ctrl everywhere else —
 * which is the one thing the TUI could never express. A terminal sees `ctrl+w`
 * as a single control byte and has no idea a Command key exists; a renderer
 * gets a real `KeyboardEvent` with four modifier flags on it.
 */
export interface Chord {
  mod: boolean;
  shift: boolean;
  alt: boolean;
  /** Lowercased, and aliased: `left`, not `ArrowLeft`. */
  key: string;
}

export interface Keybinding {
  /** Written the way a config file would write it: `mod+shift+g`. */
  chord: string;
  command: CommandId;
}

/**
 * The default bindings.
 *
 * Written as strings rather than built as objects so that this table is
 * exactly the shape a config file will hand over once the config layering
 * lands — see `docs/migration.md`. Until then it is the only source, and it
 * is parsed once at module load, below — once in each process that loads it.
 *
 * `mod` is Cmd on macOS and Ctrl elsewhere, which is the whole reason this
 * can exist now and could not in the TUI.
 */
export const DEFAULT_KEYBINDINGS: Keybinding[] = [
  // Writes the focused editor's tab to disk. Not in the application menu on
  // purpose — a menu accelerator is handled before the page ever sees the
  // key, so a File > Save item would take this chord away from the registry
  // the way Electron's default menu takes Cmd+W. See `main/app/menu.service`.
  { chord: 'mod+s', command: 'file.save' },
  // Find in the file on screen. Its sibling `mod+shift+f` searches every file
  // in the project, which is the pairing every editor uses — and the one the
  // TUI could not have, because a terminal cannot tell the two chords apart
  // from the control byte it receives.
  { chord: 'mod+f', command: 'editor.find' },
  // A markdown file between its page and its source. Obsidian's chord for
  // the same toggle, and free here: the hand-built menu has no Edit item
  // with Cmd+E on it.
  { chord: 'mod+e', command: 'editor.toggleMarkdown' },
  // Closes what the focused window is showing — a file, a shell, a board, a
  // page — and the window itself once there is nothing left in it.
  { chord: 'mod+w', command: 'tab.close' },
  // Another of what the focused tile holds, where that is a stack of things
  // nobody has to name first: a shell in a terminal, a conversation in an
  // agent tile. Anywhere else the renderer declines it and the key reaches
  // the page — an editor's new tab would need a file, a browser's a page.
  // Free: no menu here has a New item, and New Window is on `mod+shift+n`,
  // which is where a second copy of the app belongs when the plain chord
  // means a tab.
  { chord: 'mod+n', command: 'tab.new' },
  { chord: 'mod+p', command: 'picker.open' },
  { chord: 'mod+b', command: 'sidebar.toggle' },
  // One chord per sidebar module, each naming the module rather than toggling
  // it: `mod+b` is how the panel goes away, and a shortcut that both showed
  // the explorer and hid it would be two answers to one key. The rail buttons
  // do toggle, because a click on the thing already on screen has nothing
  // else it could mean.
  { chord: 'mod+shift+e', command: 'sidebar.explorer' },
  { chord: 'mod+shift+f', command: 'sidebar.search' },
  { chord: 'mod+shift+b', command: 'sidebar.boards' },
  // Free, and worth checking before reusing: macOS binds Close All Windows to
  // `opt+cmd+w`, not `shift`, and the hand-built menu has no close item at
  // all — so nothing above the page is listening for this one.
  { chord: 'mod+shift+w', command: 'sidebar.worktrees' },
  // `h` for the heart the view wore when it held only the favorites; kept
  // when it became the Agents view, since the hand had already learned it.
  // Free: macOS's Hide is `cmd+h` without shift, and the hand-built menu has
  // nothing on this one.
  { chord: 'mod+shift+h', command: 'sidebar.agents' },
  { chord: 'mod+shift+g', command: 'git.open' },
  // A new conversation, routed the way a file is: a tab in the focused agent
  // tile, else in any agent tile, else a tile of its own. `i` rather than
  // the `e` first asked for, which the explorer has held since VS Code
  // taught everyone it. Free on macOS — the View menu's DevTools item is
  // `opt+cmd+i` there — but on Windows and Linux that same item is
  // `ctrl+shift+i`, and a menu accelerator is handled before the page.
  { chord: 'mod+shift+i', command: 'agent.new' },
  // The chord every app on the platform uses for this, and one no menu here
  // claims: the hand-built menu has no Preferences item, and Electron's
  // `appMenu` role does not add one. See `main/app/menu.service.ts`.
  { chord: 'mod+,', command: 'settings.open' },
  // The arrow points at where the new window appears: beside the focused one,
  // or below it — taking half of that window and nothing of its neighbours'.
  { chord: 'mod+shift+right', command: 'window.splitRight' },
  { chord: 'mod+shift+down', command: 'window.splitDown' },
  // The focused window trades places with its neighbour. `alt` rather than
  // `shift`, which the splits already hold on the same arrows; and nothing
  // above the page claims `opt+cmd+arrow` on macOS.
  { chord: 'mod+alt+left', command: 'window.moveLeft' },
  { chord: 'mod+alt+right', command: 'window.moveRight' },
  { chord: 'mod+alt+up', command: 'window.moveUp' },
  { chord: 'mod+alt+down', command: 'window.moveDown' },
  // A second OS window, on the launcher. The menu has the same command
  // without an accelerator on it, so that this table stays the only place a
  // chord is written down.
  { chord: 'mod+shift+n', command: 'app.newWindow' },
  // The page in the focused browser tile, which is what the chord means in
  // every browser. Not free by default: Electron's `viewMenu` role binds it
  // to reloading the whole IDE window, which is why the View menu is built
  // by hand without that item — see `main/app/menu.service.ts`. Works with
  // the page itself focused too, because main catches table chords on their
  // way into a guest.
  { chord: 'mod+r', command: 'browser.reload' },
];

/**
 * Names for keys whose `KeyboardEvent.key` is longer than it needs to be in a
 * config file. `mod+shift+left` is what a person would write; `ArrowLeft` is
 * what the browser calls it.
 */
const KEY_ALIASES: Record<string, string> = {
  arrowleft: 'left',
  arrowright: 'right',
  arrowup: 'up',
  arrowdown: 'down',
  escape: 'esc',
  ' ': 'space',
};

export function normalizeKey(key: string): string {
  const lower = key.toLowerCase();
  return KEY_ALIASES[lower] ?? lower;
}

/** `mod+shift+g` -> a chord. Unknown words are ignored rather than thrown on. */
export function parseChord(chord: string): Chord {
  const parts = chord.toLowerCase().split('+');
  // The key is the last part, so `mod++` — a binding on the plus key — still
  // parses, which splitting on the separator would otherwise make impossible.
  const key = normalizeKey(parts.pop() ?? '');

  return {
    mod: parts.includes('mod'),
    shift: parts.includes('shift'),
    alt: parts.includes('alt'),
    key,
  };
}

export function sameChord(a: Chord, b: Chord): boolean {
  return (
    a.mod === b.mod && a.shift === b.shift && a.alt === b.alt && a.key === b.key
  );
}

/**
 * The table, parsed once at module load rather than per keystroke. Typing in
 * an editor runs the lookup below on every character, and so does typing into
 * a web page — main asks it for every key the guest is about to receive.
 */
const PARSED = DEFAULT_KEYBINDINGS.map((binding) => ({
  chord: parseChord(binding.chord),
  command: binding.command,
}));

/** Which command a chord runs, or null. First match wins. */
export function commandFor(chord: Chord): CommandId | null {
  return (
    PARSED.find((binding) => sameChord(binding.chord, chord))?.command ?? null
  );
}
