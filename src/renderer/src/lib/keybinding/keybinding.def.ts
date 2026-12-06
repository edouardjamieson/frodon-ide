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
  // `window.*` above means a tile in the workbench. This one means an OS
  // window, which is a different thing entirely and gets a prefix that says
  // so — see ADR-0032.
  | 'app.newWindow';

/**
 * What running a command answered.
 *
 * Nothing, for almost every command: a chord in the table is claimed
 * wherever it is pressed. `false` for the few whose meaning depends on the
 * focused tile and that had none there — `tab.new` in an editor — so the
 * listener leaves the key alone and the page underneath gets it as if no
 * binding existed.
 */
export type CommandResult = void | false;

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
