import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type RefObject,
} from 'react';
import { useComposerStore } from './agent-composer.store';

/** The shortest the box may be dragged: about one line of text. */
const MIN_COMPOSER_HEIGHT = 24;

/**
 * How much of the transcript a drag must leave on screen. The box grows by
 * taking height from the transcript, never from the tile, and a transcript
 * squeezed to nothing would hide the reply the message is answering.
 */
const MIN_TRANSCRIPT_HEIGHT = 120;

/**
 * Dragging the top edge of a conversation's bottom section to make the
 * message box taller or shorter.
 *
 * Only the text box changes size. The chips, the menus and the row of
 * buttons keep theirs, so the drag reads as "more room to write" and not as
 * a second pane being resized. The bounds are worked out at pointer-down
 * from the box and the transcript as they are then: the most the box may
 * take is what the transcript can give up while keeping its minimum.
 *
 * Absolute, not incremental, as the sidebar's edge is: every move re-derives
 * the height from where the drag started, so a move clamped at a bound does
 * not leave the edge lagging behind the cursor.
 */
export const useComposerResize = (
  input: RefObject<HTMLTextAreaElement | null>,
  transcript: RefObject<HTMLDivElement | null>
) => {
  const height = useComposerStore((state) => state.height);
  const setHeight = useComposerStore((state) => state.setHeight);
  const [resizing, setResizing] = useState(false);
  const origin = useRef<{ y: number; height: number; max: number } | null>(
    null
  );

  // The pointer leaves the thin handle at once, so the cursor is forced onto
  // the document for the length of the drag, or it flickers back.
  useEffect(() => {
    if (!resizing) return;
    const previous = document.body.style.cursor;
    document.body.style.cursor = 'row-resize';
    return () => {
      document.body.style.cursor = previous;
    };
  }, [resizing]);

  const onPointerDown = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      const box = input.current;
      if (!box || event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      const room = transcript.current?.clientHeight ?? 0;
      origin.current = {
        y: event.clientY,
        height: box.offsetHeight,
        max: Math.max(
          box.offsetHeight,
          box.offsetHeight + room - MIN_TRANSCRIPT_HEIGHT
        ),
      };
      setResizing(true);
    },
    [input, transcript]
  );

  const onPointerMove = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      const start = origin.current;
      if (!start) return;
      // Up is taller: the edge being dragged is the top of the section.
      const next = start.height + start.y - event.clientY;
      setHeight(
        Math.round(Math.min(start.max, Math.max(MIN_COMPOSER_HEIGHT, next)))
      );
    },
    [setHeight]
  );

  const onPointerUp = useCallback((event: PointerEvent<HTMLElement>) => {
    if (!origin.current) return;
    origin.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
    setResizing(false);
  }, []);

  /** Back to the height the text asks for, as a splitter's double-click is. */
  const onDoubleClick = useCallback(() => setHeight(null), [setHeight]);

  return {
    height,
    resizing,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onDoubleClick,
  };
};
