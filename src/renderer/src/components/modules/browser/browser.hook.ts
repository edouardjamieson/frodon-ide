/**
 * One `<webview>`, bound to one tab.
 *
 * The shape is the terminal's — a host element, an instance created
 * imperatively on mount, and a React component that never touches the thing
 * inside. That is not consistency for its own sake. A `<webview>` reloads its
 * page when it is moved in the DOM or when some of its attributes are
 * rewritten, so letting React own it as JSX would mean a re-render of an
 * unrelated prop could throw away a page, a scroll position and a form someone
 * was halfway through filling in. Created once and mutated by hand, it cannot.
 *
 * It also sidesteps a smaller problem: `webview` is not a known element to
 * React's JSX typings, and the alternative to `document.createElement` is
 * augmenting `IntrinsicElements` to describe an element we would then still be
 * driving through refs.
 *
 * The geometry is the other way round: the *frame* the guest fills is a plain
 * div that React sizes, and the guest is pinned to 100% of it. So pinning a
 * tab to a device size is a React render, and the guest just finds itself in a
 * differently shaped box — which is exactly what a real device would be.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
} from 'react';
import { BROWSER_PARTITION, type DevtoolsBounds } from '@shared/browser.def';
import {
  DEFAULT_DEVTOOLS_SIZE,
  MAX_DEVTOOLS_SIZE,
  MIN_DEVTOOLS_SIZE,
} from '@shared/config.def';
import { useDevtoolsDock } from '~/lib/config';
import {
  BLANK_URL,
  fitScale,
  normalizeUrl,
  useBrowserStore,
  type BrowserReport,
  type FailLoadEvent,
  type FaviconEvent,
  type NavigateEvent,
  type TitleEvent,
  type Viewport,
  type WebviewElement,
} from '~/lib/browser';

interface UseWebviewOptions {
  /** The tab id. Changing it is a different page. */
  tabId: string;
  /**
   * Called when the guest takes keyboard focus.
   *
   * A click inside a web page does not bubble out of it — the guest is another
   * process — so the window frame's `onMouseDownCapture` never sees it, and
   * clicking into a page would otherwise leave the focus ring on whichever
   * tile had it before. The element itself does receive DOM focus, which is
   * the one signal that crosses.
   */
  onFocus: () => void;
}

export function useWebview({ tabId, onFocus }: UseWebviewOptions) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<WebviewElement | null>(null);

  const openTab = useBrowserStore((state) => state.openTab);
  const dropTab = useBrowserStore((state) => state.dropTab);
  const report = useBrowserStore((state) => state.report);

  // The callback the effect needs but must not re-run for: re-running it would
  // destroy the guest and reload the page because its parent re-rendered.
  const latest = useRef({ onFocus });
  useEffect(() => {
    latest.current = { onFocus };
  });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    openTab(tabId);

    // Where this guest starts. `openTab` has just put the tab in the store,
    // with whatever page a restored layout said it opens on — see `restored`
    // in `browser.store.ts` — so the answer is read back from there rather
    // than subscribed to: this effect must not re-run when a page navigates,
    // and the url is about to stop being the one in hand anyway.
    //
    // As the attribute rather than a `loadURL` after attach, because a
    // restored tab should not show a blank page on its way to the right one,
    // and because an extra navigation is an extra entry in a back stack that
    // ought to start empty.
    const start = useBrowserStore.getState().tabs[tabId]?.url ?? BLANK_URL;

    const view = document.createElement('webview') as WebviewElement;
    // Attributes rather than properties, and all of them set before the
    // element is in the document: a `<webview>` reads its configuration once,
    // when it attaches, and a partition assigned afterwards is ignored.
    //
    // Main overwrites all of this in `will-attach-webview` — see
    // `main/browser/`. It is written here anyway because the element is also
    // the documentation of what the guest is supposed to be, and because a
    // defence that exists in one place is a defence that moves when that place
    // is refactored. `src` is the one that is not merely restated: main vets
    // it against the scheme list and cancels the attach if it does not pass,
    // which is what makes a hand-edited layouts file safe to read.
    view.setAttribute('src', start);
    view.setAttribute('partition', BROWSER_PARTITION);
    // `allowpopups` is deliberately *absent* rather than set to 'false'. It is
    // an HTML boolean attribute, so presence is what counts and
    // `allowpopups="false"` grants exactly what it looks like it refuses —
    // Electron's own security warning is what pointed this out.
    view.setAttribute(
      'webpreferences',
      'contextIsolation=yes,sandbox=yes,nodeIntegration=no,javascript=yes'
    );
    view.style.width = '100%';
    view.style.height = '100%';
    // A `<webview>` is `display: flex` by default and collapses to nothing
    // inside a flex parent without this.
    view.style.flex = '1 1 auto';

    host.appendChild(view);
    viewRef.current = view;

    /** Whatever the guest can be asked about its own history, in one go. */
    const navState = () => ({
      url: view.getURL(),
      canGoBack: view.canGoBack(),
      canGoForward: view.canGoForward(),
    });

    const onStart = () => report(tabId, { loading: true, error: null });
    const onStop = () =>
      report(tabId, {
        loading: false,
        title: view.getTitle(),
        ...navState(),
      });
    const onNavigate = (event: Event) => {
      const { url } = event as NavigateEvent;
      const patch: BrowserReport = {
        url,
        canGoBack: view.canGoBack(),
        canGoForward: view.canGoForward(),
        error: null,
      };

      // The icon is dropped on a real navigation: it belongs to the page
      // that reported it, the next page may never report one, and leaving it
      // would put the last site's mark on this one — the single thing a
      // favicon must never do. `did-navigate-in-page` shares this handler
      // and keeps it, which is right: a route change inside a single-page
      // app is the same document.
      //
      // The key is left *off* rather than set to undefined. `report` spreads
      // the patch over the tab, so a present-but-undefined field is a field
      // erased, not a field skipped.
      if (event.type === 'did-navigate') patch.favicon = null;

      report(tabId, patch);
    };

    /**
     * The guest found an icon.
     *
     * The URL is useless to the renderer on its own — `img-src 'self' data:`
     * — so main fetches it on the guest's session and answers with bytes.
     * The url at request time is captured and checked against the tab when
     * the answer lands: a slow icon for a page you have already left must
     * not overwrite the icon of the page you are on.
     */
    const onFavicon = (event: Event) => {
      const [icon] = (event as FaviconEvent).favicons ?? [];
      if (!icon) return;

      const at = view.getURL();
      void window.frodon.browser
        .favicon(icon)
        .then((resolved) => {
          if (!resolved) return;
          if (useBrowserStore.getState().tabs[tabId]?.url !== at) return;
          report(tabId, { favicon: resolved });
        })
        .catch(() => undefined);
    };
    const onTitle = (event: Event) =>
      report(tabId, { title: (event as TitleEvent).title });
    const onFail = (event: Event) => {
      const fail = event as FailLoadEvent;
      // Sub-frames fail constantly on a normal page — a blocked tracker is a
      // failed load — and -3 is ERR_ABORTED, which is what a navigation that
      // was superseded by the next one reports. Neither is a broken page.
      if (!fail.isMainFrame || fail.errorCode === -3) return;
      report(tabId, {
        loading: false,
        error: `${fail.errorDescription || 'Load failed'} — ${fail.validatedURL}`,
      });
    };
    const onGone = () =>
      report(tabId, { loading: false, error: 'The page stopped responding.' });
    const onGuestFocus = () => latest.current.onFocus();

    view.addEventListener('did-start-loading', onStart);
    view.addEventListener('did-stop-loading', onStop);
    view.addEventListener('did-navigate', onNavigate);
    view.addEventListener('did-navigate-in-page', onNavigate);
    view.addEventListener('page-title-updated', onTitle);
    view.addEventListener('page-favicon-updated', onFavicon);
    view.addEventListener('did-fail-load', onFail);
    view.addEventListener('render-process-gone', onGone);
    view.addEventListener('focus', onGuestFocus);

    return () => {
      view.removeEventListener('did-start-loading', onStart);
      view.removeEventListener('did-stop-loading', onStop);
      view.removeEventListener('did-navigate', onNavigate);
      view.removeEventListener('did-navigate-in-page', onNavigate);
      view.removeEventListener('page-title-updated', onTitle);
      view.removeEventListener('page-favicon-updated', onFavicon);
      view.removeEventListener('did-fail-load', onFail);
      view.removeEventListener('render-process-gone', onGone);
      view.removeEventListener('focus', onGuestFocus);

      view.remove();
      viewRef.current = null;
      // Removing the element is what kills the guest process. The tab's state
      // goes with it: nothing in this module outlives its view, which is the
      // difference between a browser tab and a shell.
      dropTab(tabId);
    };
  }, [tabId, openTab, dropTab, report]);

  /**
   * Loads whatever was typed, once it has been decided what that means — see
   * `normalizeUrl`. An empty line navigates nowhere.
   */
  const navigate = useCallback(
    (input: string) => {
      const view = viewRef.current;
      const url = normalizeUrl(input);
      if (!view || !url) return;

      report(tabId, { error: null });
      // `loadURL` rejects when a navigation is superseded or refused, which
      // `did-fail-load` has already reported properly. Swallowing it here is
      // what keeps an unhandled rejection out of the console on every
      // redirect.
      void view.loadURL(url).catch(() => undefined);
    },
    [report, tabId]
  );

  const reload = useCallback(() => viewRef.current?.reload(), []);

  // `mod+r`, addressed to this tab. A boolean selector, so the other tabs —
  // every one of them mounted — re-render for nothing when it is not theirs.
  const reloadAsked = useBrowserStore((state) => state.pendingReload === tabId);
  const clearReload = useBrowserStore((state) => state.clearReload);
  useEffect(() => {
    if (!reloadAsked) return;
    clearReload();
    viewRef.current?.reload();
  }, [reloadAsked, clearReload]);
  const stop = useCallback(() => viewRef.current?.stop(), []);
  const back = useCallback(() => viewRef.current?.goBack(), []);
  const forward = useCallback(() => viewRef.current?.goForward(), []);

  /** The guest's own DevTools — the reason to preview in here at all. */
  const setDevtools = useBrowserStore((state) => state.setDevtools);
  const toggleDevTools = useCallback(() => {
    const open = useBrowserStore.getState().tabs[tabId]?.devtools ?? false;
    setDevtools(tabId, !open);
  }, [setDevtools, tabId]);

  const devtoolsOpen = useBrowserStore(
    (state) => state.tabs[tabId]?.devtools ?? false
  );
  const devtoolsRef = useRef<HTMLDivElement>(null);

  /**
   * The DevTools, docked in the pane under the page.
   *
   * The pane is an empty div. What fills it is a native view main lays over
   * the window — a second `<webview>` loads the DevTools but never connects
   * them, see `main/browser/devtools.service.ts` — so this effect's whole job
   * is telling main where that div is, every frame it moves, and when it
   * cannot be seen.
   *
   * A frame loop rather than a `ResizeObserver`: a tile moves without
   * resizing when its neighbour's splitter is dragged, and an observer only
   * hears about size. Main is told only when the answer changed, so a
   * still pane costs one measurement a frame and no IPC.
   */
  useEffect(() => {
    if (!devtoolsOpen) return;
    const view = viewRef.current;
    const pane = devtoolsRef.current;
    if (!view || !pane) return;

    let guestId: number;
    try {
      guestId = view.getWebContentsId();
    } catch {
      // Not attached yet. The button is disabled on a blank tab, so this is
      // the one frame between a tab mounting and its guest existing.
      return;
    }

    const browser = window.frodon.browser;
    // Not awaited: main handles these in the order they were sent, so the
    // first placement lands after the open, and a placement for a guest
    // main refused is a no-op there.
    void browser.openDevtools(guestId);

    let last: string | null = null;
    let frame = 0;
    const follow = () => {
      const bounds = visibleBounds(pane);
      const key = bounds
        ? `${bounds.x},${bounds.y},${bounds.width},${bounds.height}`
        : 'hidden';
      if (key !== last) {
        last = key;
        void browser.placeDevtools(guestId, bounds);
      }
      frame = requestAnimationFrame(follow);
    };
    frame = requestAnimationFrame(follow);

    // A click in the DevTools lands on main's view, not on anything in this
    // document, so the tile would never hear it was chosen.
    const stopFocus = browser.onDevtoolsFocused((id) => {
      if (id === guestId) latest.current.onFocus();
    });

    return () => {
      cancelAnimationFrame(frame);
      stopFocus();
      void browser.closeDevtools(guestId);
    };
  }, [devtoolsOpen]);

  return {
    hostRef,
    devtoolsRef,
    navigate,
    reload,
    stop,
    back,
    forward,
    toggleDevTools,
  };
}

/**
 * Where the DevTools pane is on screen, or null when it should not be drawn.
 *
 * A native view is drawn over every DOM element, so the DevTools would sit on
 * top of a dialog, the file picker or a menu that opened over their pane.
 * Hit-testing a grid of points across the pane answers that without knowing
 * what any of those overlays are: if anything else is the topmost element at
 * one of them, the pane is covered and the view is hidden until it is not.
 * It also answers for a tab at the back, whose pane is `visibility: hidden`
 * and so never the element hit.
 */
function visibleBounds(pane: HTMLElement): DevtoolsBounds | null {
  const rect = pane.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return null;

  // Inset, and not by a pixel: a tile is clipped to rounded corners, and
  // Chromium hit-tests that clip — a point inside the pane's box but outside
  // the curve answers with whatever is behind the tile. The pane sits at the
  // bottom of its tile, so probes at its own corners failed every frame and
  // the DevTools were never shown at all.
  const insetX = Math.min(PROBE_INSET, rect.width / 2);
  const insetY = Math.min(PROBE_INSET, rect.height / 2);
  for (const fx of PROBES) {
    for (const fy of PROBES) {
      const x = rect.left + insetX + (rect.width - 2 * insetX) * fx;
      const y = rect.top + insetY + (rect.height - 2 * insetY) * fy;
      const hit = document.elementFromPoint(x, y);
      if (hit !== pane && !pane.contains(hit)) return null;
    }
  }

  return { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
}

/** Where across the pane to hit-test: corners, edges' middles and centre. */
const PROBES = [0, 0.5, 1];

/**
 * How far in from the pane's edges the outer probes sit — past the tile's
 * corner radius (`rounded-xl`, 12px), with room to spare should it grow. An
 * overlay narrower than this along an edge is missed, which is the cost: a
 * menu or a dialog is far wider.
 */
const PROBE_INSET = 16;

/**
 * The split between a page and its docked DevTools: which way it runs, how
 * much the DevTools take, and dragging the line between them.
 *
 * The share is held locally while a drag is under way and written to the
 * user config once, on release — every frame of a drag would otherwise be a
 * config write, and the file is saved on a timer anyway.
 *
 * **The DevTools are hidden for the length of a drag.** They are a native
 * view, and a native view takes the mouse from the window: a drag that
 * crossed into them would stop reporting here, and the line would stick.
 * The component lays a cover over the whole split while `dragging`, which
 * keeps every move in this document — over the page's guest as well — and,
 * because `visibleBounds` then finds the cover on top of the pane, hides
 * the DevTools by the same test that hides them under a dialog. They come
 * back at the new size when the pointer is let go.
 */
export function useDevtoolsSplit() {
  const { layout, size, setLayout, setSize } = useDevtoolsDock();
  const splitRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const isDragging = dragging !== null;

  // The pointer leaves the thin line at once, so the cursor is forced onto
  // the document for the length of the drag, or it flickers back.
  useEffect(() => {
    if (!isDragging) return;
    const previous = document.body.style.cursor;
    document.body.style.cursor =
      layout === 'vertical' ? 'row-resize' : 'col-resize';
    return () => {
      document.body.style.cursor = previous;
    };
  }, [isDragging, layout]);

  /**
   * The DevTools' share for a pointer at `x`, `y`: the distance from the
   * pointer to the far edge of the split, since the DevTools are the second
   * pane. Absolute, as the sidebar's edge is, so a move clamped at a bound
   * does not leave the line behind the cursor.
   */
  const shareAt = useCallback(
    (x: number, y: number): number | null => {
      const split = splitRef.current;
      if (!split) return null;
      const rect = split.getBoundingClientRect();
      const share =
        layout === 'vertical'
          ? ((rect.bottom - y) / rect.height) * 100
          : ((rect.right - x) / rect.width) * 100;
      return Math.min(MAX_DEVTOOLS_SIZE, Math.max(MIN_DEVTOOLS_SIZE, share));
    },
    [layout]
  );

  const onPointerDown = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      setDragging(size);
    },
    [size]
  );

  const onPointerMove = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      if (dragging === null) return;
      const share = shareAt(event.clientX, event.clientY);
      if (share !== null) setDragging(share);
    },
    [dragging, shareAt]
  );

  const onPointerUp = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      if (dragging === null) return;
      event.currentTarget.releasePointerCapture(event.pointerId);
      setSize(dragging);
      setDragging(null);
    },
    [dragging, setSize]
  );

  /** Back to the default share, as a splitter's double-click is. */
  const onDoubleClick = useCallback(
    () => setSize(DEFAULT_DEVTOOLS_SIZE),
    [setSize]
  );

  const toggleLayout = useCallback(
    () => setLayout(layout === 'vertical' ? 'horizontal' : 'vertical'),
    [layout, setLayout]
  );

  return {
    splitRef,
    layout,
    size: dragging ?? size,
    dragging: isDragging,
    toggleLayout,
    handle: { onPointerDown, onPointerMove, onPointerUp, onDoubleClick },
  };
}

/**
 * How much of a pinned viewport fits, measured rather than assumed.
 *
 * A `ResizeObserver` and not a window resize listener: a tile changes size
 * when a splitter is dragged, when a window is split, and when the sidebar
 * opens — none of which resize the OS window, and all of which change how much
 * of a 1440-wide page we can show.
 */
export function useStageFit(viewport: Viewport | null) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      // `contentRect` rather than `getBoundingClientRect`, so the stage's own
      // padding is not counted as room the page could use.
      const { width, height } = entry.contentRect;
      setAvailable((current) =>
        current.width === width && current.height === height
          ? current
          : { width, height }
      );
    });

    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  return { stageRef, scale: fitScale(viewport, available) };
}
