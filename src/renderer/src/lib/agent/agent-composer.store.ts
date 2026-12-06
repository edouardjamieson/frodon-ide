import { create } from 'zustand';

/**
 * How tall the person has dragged the message box, or `null` for the height
 * its text asks for.
 *
 * One height for every conversation rather than one each: conversations
 * are tabs of one tile, and a box that jumped size as the tabs were switched
 * would read as the layout breaking. Presentation state,
 * so it stays in the renderer, and it does not survive a restart — a box
 * left tall for one long message should not stay tall for the next week.
 */
export const useComposerStore = create<{
  height: number | null;
  setHeight: (height: number | null) => void;
}>((set) => ({
  height: null,
  setHeight: (height) => set({ height }),
}));
