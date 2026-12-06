/**
 * The types live in `shared/keybinding.def.ts`, beside the table, because
 * main reads the table too — see that file for why. Re-exported here so the
 * rest of the renderer keeps importing them from the module that uses them.
 */
export type { Chord, CommandId, Keybinding } from '@shared/keybinding.def';

/**
 * What running a command answered.
 *
 * Nothing, for almost every command: a chord in the table is claimed
 * wherever it is pressed. `false` for the few whose meaning depends on the
 * focused tile and that had none there — `tab.new` in an editor — so the
 * listener leaves the key alone and the page underneath gets it as if no
 * binding existed.
 *
 * The renderer's alone, not the shared table's: main swallows a chord pressed
 * over a web page before it can know what the renderer would answer, so a
 * declined command there has already cost the page its key.
 */
export type CommandResult = void | false;
