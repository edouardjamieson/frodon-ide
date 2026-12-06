/**
 * The types live in `shared/keybinding.def.ts`, beside the table, because
 * main reads the table too — see that file for why. Re-exported here so the
 * rest of the renderer keeps importing them from the module that uses them.
 */
export type { Chord, CommandId, Keybinding } from '@shared/keybinding.def';
