import { cn } from 'cn';
import {
  BookOpen,
  Code,
  FileX,
  Image,
  RotateCw,
  TriangleAlert,
  X,
} from 'lucide-react';
import { useMarkdownWidth } from '~/lib/config';
import { isMarkdownPath, isSvgPath, useEditorStore } from '~/lib/editor';
import { MARKDOWN_WIDTHS, type MarkdownWidth } from '@shared/config.def';
import { useEditor } from './editor.hook';
import EditorFind from './editor-find.component';
import EditorImage from './editor-image.component';
import {
  MARKDOWN_PAGE_WIDTHS,
  MARKDOWN_WIDTH_LABELS,
} from './editor-markdown.constant';
import { isImagePath } from './editor-image.service';

interface EditorProps {
  /** The pane this editor belongs to — see `useEditor`. */
  windowId: string;
  /** The file on screen, or null when the window has no tab open. */
  path: string | null;
  /** Every tab the window has open — see `useEditor`. */
  openPaths?: string[];
}

/**
 * Something the document cannot say for itself, in a strip above it.
 *
 * A strip rather than a dialog, and above the document rather than over it:
 * every one of these is something that happened *while you were looking
 * elsewhere*, and none of them is urgent enough to take the keyboard away from
 * whatever you were typing. The editor stays usable with the bar up.
 */
function Notice({
  icon,
  children,
  action,
  onAction,
  onDismiss,
}: {
  icon: React.ReactNode;
  children: React.ReactNode;
  action?: string;
  onAction?: () => void;
  onDismiss?: () => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-2 border-b border-border bg-editor-gutter px-3 py-1.5 text-[12px]">
      {icon}
      <span className="min-w-0 flex-1 truncate text-fg-muted">{children}</span>

      {action && onAction ? (
        <button
          onClick={onAction}
          className="flex shrink-0 cursor-pointer items-center gap-1 rounded bg-button px-2 py-0.5 text-fg transition-colors hover:bg-button-hover"
        >
          <RotateCw className="size-3" />
          {action}
        </button>
      ) : null}

      {onDismiss ? (
        <button
          aria-label="Dismiss"
          onClick={onDismiss}
          className="flex size-4 shrink-0 cursor-pointer items-center justify-center rounded text-fg-muted opacity-60 transition-opacity hover:opacity-100"
        >
          <X className="size-3" />
        </button>
      ) : null}
    </div>
  );
}

/**
 * The corner switch between the two ways a file can be looked at — a
 * markdown page and its source, an SVG's code and its picture.
 */
function ViewToggle({
  onClick,
  title,
  icon,
  label,
}: {
  onClick: () => void;
  title: string;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      // A solid chip with a border, not faded text: it sits over code, and a
      // label drawn in the same weight as the text under it disappears into
      // a line that happens to run that far.
      className="flex cursor-pointer items-center gap-1 rounded-md border border-border bg-button px-2 py-1 text-[11px] font-medium text-button-fg shadow-sm transition-colors hover:bg-button-hover"
    >
      {icon}
      {label}
    </button>
  );
}

/**
 * A corner of the document, where the view's switches sit: the way of
 * looking at the file on the right, how wide its page runs on the left.
 */
function Corner({
  side,
  children,
}: {
  side: 'left' | 'right';
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        'absolute top-2 z-10 flex items-center gap-1.5',
        side === 'left' ? 'left-4' : 'right-4'
      )}
    >
      {children}
    </div>
  );
}

/**
 * How wide this file's page runs, as three small drawings of it.
 *
 * On the page and not in the settings dialog, because the choice is per file
 * and the moment you want a page wider is the moment a table is cut off in
 * front of you. In the left corner, across the page from Source, so the two
 * switches are not read as one control. Drawings rather than words for the same reason the git layouts are
 * drawn: a column inside a frame says "how much of the tile" faster than
 * "Wide" does, and the three together are narrower than one label. The
 * chosen one wears the project color, like a selected row.
 */
function WidthPicker({
  value,
  onChange,
}: {
  value: MarkdownWidth;
  onChange: (next: MarkdownWidth) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Page width"
      className="flex items-center gap-0.5 rounded-md border border-border bg-button p-0.5 shadow-sm"
    >
      {MARKDOWN_WIDTHS.map((width) => {
        const selected = value === width;

        return (
          <button
            key={width}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={MARKDOWN_WIDTH_LABELS[width]}
            title={MARKDOWN_WIDTH_LABELS[width]}
            onClick={() => onChange(width)}
            className="group/width flex h-5 w-6 cursor-pointer items-center justify-center rounded transition-colors hover:bg-button-hover"
          >
            <span
              aria-hidden
              className="flex h-2.5 w-4 justify-center rounded-[2px] border border-fg-subtle/60 p-px"
            >
              <span
                className={cn(
                  'h-full rounded-[1px] transition-colors',
                  width === 'readable' && 'w-1/3',
                  width === 'wide' && 'w-2/3',
                  width === 'full' && 'w-full',
                  selected
                    ? 'bg-project'
                    : 'bg-fg-subtle/50 group-hover/width:bg-project/50'
                )}
              />
            </span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * CodeMirror, mounted.
 *
 * Thin by design: the component hands over a host element and CodeMirror owns
 * everything inside it. It draws no tab bar and no file name — an editor
 * window's chrome belongs to the window frame, so the same editor can be
 * mounted anywhere without bringing a header along.
 */
export default function Editor({ windowId, path, openPaths }: EditorProps) {
  // A picture is not a document, so CodeMirror is told there is no file on
  // screen: it parks whatever tab was there, reads nothing, and the find bar
  // and `mod+s` find nothing to act on. The view stays mounted underneath,
  // hidden, because the other tabs' documents and undo histories live in it.
  const image = isImagePath(path) ? path : null;
  const {
    hostRef,
    error,
    diverged,
    missing,
    reload,
    dismiss,
    find,
    source,
    svg,
  } = useEditor(windowId, image ? null : path, openPaths);
  const toggleSource = useEditorStore((state) => state.toggleMarkdownSource);
  const togglePicture = useEditorStore((state) => state.toggleSvgPicture);
  const { width, setWidth } = useMarkdownWidth(
    isMarkdownPath(path) ? path : null
  );

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col bg-editor">
      {/* Above the notices, because it is the one strip here that was asked
          for: a bar that appears under a warning you did not ask about reads
          as part of the warning. */}
      {find.open ? <EditorFind {...find} /> : null}

      {error ? (
        <div className="shrink-0 px-3 py-2 font-mono text-[12px] text-fg-danger select-text">
          {error}
        </div>
      ) : null}

      {/* A deleted file is a fact with nothing to decide about, so it has no
          buttons: it clears itself the moment the file comes back, which is
          what a branch switch usually does a second later. */}
      {missing ? (
        <Notice icon={<FileX className="size-3.5 shrink-0 text-fg-danger" />}>
          Deleted on disk. What is open here is the only copy.
        </Notice>
      ) : diverged ? (
        <Notice
          icon={<TriangleAlert className="size-3.5 shrink-0 text-fg-warning" />}
          action="Reload"
          onAction={() => void reload()}
          onDismiss={dismiss}
        >
          Changed on disk since you edited it here.
        </Notice>
      ) : null}

      {/* Keyed by path, so the next picture starts fitted rather than at
          the zoom the last one was left at. */}
      {image ? <EditorImage key={image} path={image} /> : null}

      {/* An SVG flipped to a picture. Keyed by path like any picture; the
          markup changing underneath it redraws without losing the zoom. */}
      {svg !== null && path ? (
        <div className="relative flex min-h-0 flex-1 flex-col">
          <EditorImage key={path} path={path} svg={svg} />
          <Corner side="right">
            <ViewToggle
              onClick={() => togglePicture(windowId)}
              title="Show the code (⌘E)"
              icon={<Code className="size-3" />}
              label="Code"
            />
          </Corner>
        </div>
      ) : null}

      <div
        className={cn(
          'relative min-h-0 flex-1',
          (image || svg !== null) && 'hidden'
        )}
      >
        {/* The page's measure is a CSS variable on the host rather than an
            option of the view: CodeMirror's content inherits it, so a width
            picked here is one style write and no document is reconfigured.
            Follows the tab on screen, since the width is the file's. */}
        <div
          ref={hostRef}
          className="h-full overflow-hidden select-text"
          style={
            {
              '--md-page-width': MARKDOWN_PAGE_WIDTHS[width],
            } as React.CSSProperties
          }
        />

        {/* Over the page's top margin, which is empty by design, rather than
            in a strip of its own: a strip would push the page down to say
            something `mod+e` says already. */}
        {isMarkdownPath(path) ? (
          <>
            {/* Only on a page: source has line numbers and no column. */}
            {source ? null : (
              <Corner side="left">
                <WidthPicker value={width} onChange={setWidth} />
              </Corner>
            )}
            <Corner side="right">
              <ViewToggle
                onClick={() => toggleSource(windowId)}
                title={source ? 'Show as a page (⌘E)' : 'Show the source (⌘E)'}
                icon={
                  source ? (
                    <BookOpen className="size-3" />
                  ) : (
                    <Code className="size-3" />
                  )
                }
                label={source ? 'Page' : 'Source'}
              />
            </Corner>
          </>
        ) : isSvgPath(path) ? (
          <Corner side="right">
            <ViewToggle
              onClick={() => togglePicture(windowId)}
              title="Show as a picture (⌘E)"
              icon={<Image className="size-3" />}
              label="Picture"
            />
          </Corner>
        ) : null}
      </div>
    </div>
  );
}
