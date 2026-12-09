// The viewport-sized quiz also works when the browser declines native fullscreen.
let pending = null;
let target = null;
const current = () => document.fullscreenElement ?? document.webkitFullscreenElement;

export function enterQuizFullscreen(element) {
  if (current() || pending) return;
  const request = element.requestFullscreen ?? element.webkitRequestFullscreen;
  if (!request) return;
  target = element;
  try {
    pending = Promise.resolve(request.call(element)).catch(() => {});
  } catch {
    target = null;
  }
}

export async function leaveQuizFullscreen() {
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
