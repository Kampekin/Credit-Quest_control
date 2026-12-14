import { RULES } from './config.js';

export function bindCountHold(count, activate) {
  let press;
  let held = false;
  function cancel() {
    clearTimeout(press?.timer);
    press = null;
  }
  count.addEventListener('pointerdown', (event) => {
    if (press || event.button !== 0 || count.getAttribute('aria-disabled') === 'true') return;
    held = false;
    const { pointerId, clientX, clientY } = event;
    count.setPointerCapture(pointerId);
    const timer = setTimeout(() => {
      press = null;
      if (count.isConnected && !document.hidden) {
        held = true;
        activate();
      }
    }, RULES.countHoldDuration);
    press = { pointerId, clientX, clientY, timer };
  });
  count.addEventListener('pointermove', (event) => {
    if (event.pointerId !== press?.pointerId) return;
    if (Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY) > 10) cancel();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    count.addEventListener(type, (event) => {
      if (event.pointerId === press?.pointerId) cancel();
    });
  }
  // Releasing the hold must not tap a dialog button now under the finger.
  count.addEventListener('touchend', (event) => {
    if (held && event.cancelable) event.preventDefault();
  }, { passive: false });
  count.addEventListener('contextmenu', (event) => event.preventDefault());
  count.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    if (!event.repeat) activate();
  });
}

export function bindSwipe(track, reversed, activate) {
  const knob = track.querySelector('button');
  const vertical = track.dataset.axis === 'y';
  const position = (event) => (vertical ? event.clientY : event.clientX);
  let active = null;
  let start = 0;
  let distance = 0;
  const travel = () =>
    Math.max(1, vertical ? track.clientHeight - knob.offsetHeight : track.clientWidth - knob.offsetWidth);
  function reset() {
    active = null;
    distance = 0;
    track.classList.remove('dragging');
    knob.style.transform = '';
  }
  knob.addEventListener('pointerdown', (e) => {
    if (knob.disabled || active !== null || e.button !== 0) return;
    active = e.pointerId;
    start = position(e);
    knob.setPointerCapture(active);
    track.classList.add('dragging');
  });
  function move(event) {
    distance = Math.max(0, Math.min(travel(), (position(event) - start) * (reversed ? -1 : 1)));
    knob.style.transform = vertical ? `translateY(${distance}px)` : `translateX(${distance}px)`;
  }
  knob.addEventListener('pointermove', (e) => {
    if (e.pointerId === active) move(e);
  });
  knob.addEventListener('pointerup', (e) => {
    if (e.pointerId !== active) return;
    move(e);
    const complete = distance >= Math.min(RULES.swipeDistance, travel() * 0.82);
    reset();
    if (complete) activate();
  });
  for (const event of ['pointercancel', 'lostpointercapture']) {
    knob.addEventListener(event, (e) => {
      if (e.pointerId === active) reset();
    });
  }
  // Keyboard and assistive technology send a click with detail zero.
  knob.addEventListener('click', (e) => {
    if (e.detail === 0 && !knob.disabled) activate();
  });
}
