import { useEffect, useRef } from 'react';
import { BackHandler, NativeEventSubscription, Platform } from 'react-native';
import { forgetTab } from './tabs';

/**
 * Makes Back (Android button or gesture, iPhone edge swipe, browser arrow) close
 * whatever is open instead of leaving the app.
 *
 * Everything Back can close is a layer. On the web each layer owns one browser
 * history entry, added when it opens, so Back always has something to use up.
 * Entries are added during the tap that opens a layer: Chrome skips entries that
 * were added without one.
 */
export const BackLevel = { tab: 0, task: 1, sheet: 2, dialog: 3 } as const;

/** Return false when the layer stays open, e.g. to ask about unsaved changes. */
type OnBack = () => boolean | void;
interface Layer {
  level: number;
  onBack: OnBack;
}

const isWeb = Platform.OS === 'web' && typeof window !== 'undefined';
const STATE_KEY = 'dormdrobeLayers';

/** Open layers, lowest first. */
const layers: Layer[] = [];

function insert(layer: Layer) {
  const above = layers.findIndex((l) => l.level > layer.level);
  layers.splice(above < 0 ? layers.length : above, 0, layer);
}

function add(layer: Layer) {
  insert(layer);
  changed();
}

function remove(layer: Layer) {
  const at = layers.indexOf(layer);
  if (at < 0) return; // Back already closed it
  layers.splice(at, 1);
  changed();
}

/** Closes the top layer. One press closes one thing. */
function closeTop() {
  const top = layers.pop();
  if (top && top.onBack() === false) insert(top);
}

// ── Web: keep one history entry per layer ───────────────────────────

const entriesIn = (state: any): number => state?.[STATE_KEY] ?? 0;
let entries = isWeb ? entriesIn(window.history.state) : 0;
let moving = false; // our own history.go() hasn't landed yet
let scheduled = false;
let restarting = false;

function syncHistory() {
  scheduled = false;
  if (moving || restarting) return; // popstate syncs again
  while (entries < layers.length) {
    entries += 1;
    window.history.pushState({ [STATE_KEY]: entries }, '');
  }
  if (entries > layers.length) {
    const by = layers.length - entries;
    entries = layers.length;
    moving = true;
    window.history.go(by);
  }
}

if (isWeb) {
  window.addEventListener('popstate', (event) => {
    if (restarting) return;
    const now = entriesIn(event.state);
    const wentBack = now < entries; // `entries` already allows for our own moves
    entries = now;
    moving = false;
    if (wentBack) closeTop();
    changed();
  });
  // After a reload sheets and tasks are closed again, so drop the entries left behind.
  if (entries) {
    if (document.readyState === 'complete') changed();
    else window.addEventListener('load', changed, { once: true });
  }
}

/**
 * Opens the app afresh, from its first history entry. Use this instead of setting
 * the address: a history move made at the same time would cancel the page load.
 */
export function restartApp() {
  restarting = true;
  forgetTab();
  const open = () => window.location.replace('/');
  if (!entries) return open();
  window.addEventListener('popstate', open, { once: true });
  window.history.go(-entries);
}

// ── Android: listen only while something is open ────────────────────

let subscription: NativeEventSubscription | null = null;

function syncBackHandler() {
  if (layers.length && !subscription) {
    subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!layers.length) return false;
      closeTop();
      changed();
      return true;
    });
  } else if (!layers.length) {
    subscription?.remove();
    subscription = null;
  }
}

/** Waits a moment, so one layer replacing another doesn't move history twice. */
function changed() {
  if (!isWeb) return syncBackHandler();
  if (scheduled) return;
  scheduled = true;
  setTimeout(syncHistory, 0);
}

/**
 * Registers what Back should do while `open` is true.
 * Pass a number for a flow with steps: each step is one press of Back.
 */
export function useBackLayer(open: boolean | number, level: number, onBack: OnBack) {
  const latest = useRef(onBack);
  latest.current = onBack;
  const mine = useRef<Layer[]>([]);
  const count = Number(open);

  useEffect(() => {
    mine.current = mine.current.filter((l) => layers.includes(l));
    while (mine.current.length < count) {
      const layer: Layer = { level, onBack: () => latest.current() };
      mine.current.push(layer);
      add(layer);
    }
    while (mine.current.length > count) remove(mine.current.pop()!);
  }, [count, level]);

  useEffect(
    () => () => {
      mine.current.forEach(remove);
      mine.current = [];
    },
    [],
  );
}
