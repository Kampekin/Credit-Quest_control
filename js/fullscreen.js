// Track only fullscreen requested by this game. The board also works in a normal tab.
let pending = null;
let target = null;
const current = () => document.fullscreenElement ?? document.webkitFullscreenElement;

export function enterGameFullscreen() {
  if (current() || pending) return;
  const element = document.documentElement;
  const request = element.requestFullscreen ?? element.webkitRequestFullscreen;
  if (!request) return;
  target = element;
  try {
    pending = Promise.resolve(request.call(element)).catch(() => {});
  } catch {
    target = null;
  }
}

export async function leaveGameFullscreen() {
  const element = target;
  const request = pending;
  target = null;
  pending = null;
  if (!element) return;
  await request;
  if (current() === element) {
    const exit = document.exitFullscreen ?? document.webkitExitFullscreen;
    try {
      await exit.call(document);
    } catch {
      /* The browser may already be exiting. */
    }
  }
}
