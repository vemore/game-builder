// Studio side of the game test hook (GB-042). The game of the studio runs in a cross-origin
// sandboxed iframe that a tester cannot script, so with `?gbtest=1` in the studio URL the page
// exposes `window.__gbtest`, which talks to the game by postMessage (templates/_shared/gb-test.js).
// The game side only exists when the server runs with GB_TEST_HOOK=1: otherwise the iframe never
// answers and `state()` rejects after a timeout. Nothing is installed without the URL parameter.

export interface StudioTestHook {
  /** Keys held by the game: exactly this list (friendly names such as 'right', 'jump', or codes). */
  setKeys: (keys: string[]) => void;
  hold: (...keys: string[]) => void;
  release: (...keys: string[]) => void;
  held: () => string[];
  /** Snapshot of the game (held keys, events, canvases, template state, Phaser animations). */
  state: () => Promise<unknown>;
}

declare global {
  interface Window {
    __gbtest?: StudioTestHook;
  }
}

export function testHookRequested(search: string = window.location.search): boolean {
  return new URLSearchParams(search).get('gbtest') === '1';
}

/** Install `window.__gbtest` for the iframe returned by `getFrame`; returns the cleanup function. */
export function installStudioTestHook(getFrame: () => HTMLIFrameElement | null): () => void {
  let held: string[] = [];
  let nextId = 0;
  const send = (message: unknown) => getFrame()?.contentWindow?.postMessage(message, '*');
  const setKeys = (keys: string[]) => {
    held = [...new Set(keys)];
    send({ type: 'gbtest:keys', keys: held });
  };
  const hook: StudioTestHook = {
    setKeys,
    hold: (...keys) => setKeys([...held, ...keys]),
    release: (...keys) => setKeys(keys.length ? held.filter((k) => !keys.includes(k)) : []),
    held: () => [...held],
    state: () =>
      new Promise((resolve, reject) => {
        const id = ++nextId;
        const timer = window.setTimeout(() => {
          window.removeEventListener('message', onMessage);
          reject(new Error('the game did not answer (is the server running with GB_TEST_HOOK=1?)'));
        }, 3000);
        const onMessage = (event: MessageEvent) => {
          const data = event.data as { type?: string; id?: number; state?: unknown } | null;
          if (event.source !== getFrame()?.contentWindow) return;
          if (data?.type !== 'gbtest:state' || data.id !== id) return;
          window.clearTimeout(timer);
          window.removeEventListener('message', onMessage);
          resolve(data.state);
        };
        window.addEventListener('message', onMessage);
        send({ type: 'gbtest:state:request', id });
      }),
  };
  window.__gbtest = hook;
  return () => {
    if (window.__gbtest === hook) delete window.__gbtest;
  };
}
