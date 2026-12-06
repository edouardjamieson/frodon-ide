import type { CommandId } from './keybinding.def';

/**
 * The table itself is in `shared/keybinding.def.ts`, because main has to
 * match chords against it while a web page has the focus. Re-exported so the
 * settings page and the registry read it from here like before.
 */
export { DEFAULT_KEYBINDINGS } from '@shared/keybinding.def';

/**
 * What each command is called, for a human.
 *
 * Here rather than in the settings dialog that currently reads it, because
 * the dialog is not the last thing that will want these: a command palette is
 * this same table with a search field over it. Written as a `Record` so a new
 * `CommandId` fails to compile until it has a name people can read.
 */
export const COMMAND_LABELS: Record<CommandId, string> = {
  'file.save': 'Save the file',
  'editor.find': 'Find in this file',
  'editor.toggleMarkdown':
    'Show markdown as a page or as source, and SVG as a picture or as code',
  'tab.close': 'Close the tab',
  'tab.new': 'New shell or conversation, in the focused one',
  'picker.open': 'Go to file',
  'sidebar.toggle': 'Show or hide the sidebar',
  'sidebar.explorer': 'Explorer',
  'sidebar.search': 'Search the project',
  'sidebar.boards': 'Boards',
  'sidebar.worktrees': 'Worktrees',
  'sidebar.agents': 'Agents, running and favorite',
  'git.open': 'Source control',
  'agent.new': 'New conversation with an agent',
  'settings.open': 'Settings',
  'window.splitRight': 'Split to the right',
  'window.splitDown': 'Split downwards',
  'window.moveLeft': 'Move the window left',
  'window.moveRight': 'Move the window right',
  'window.moveUp': 'Move the window up',
  'window.moveDown': 'Move the window down',
  'app.newWindow': 'New window',
  'browser.reload': 'Reload the page',
};
