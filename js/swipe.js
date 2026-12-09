import { RULES } from './config.js';

export function bindSwipe(track, reversed, activate) {
  const knob = track.querySelector('button');
  let active = null;
  let start = 0;
  let distance = 0;
  const travel = () => Math.max(1, track.clientWidth - knob.offsetWidth);
  function reset() {
    active = null;
    distance = 0;
    track.classList.remove('dragging');
    knob.style.transform = '';
  }
  knob.addEventListener('pointerdown', (e) => {
    if (knob.disabled || active !== null || e.button !== 0) return;
    active = e.pointerId;
    start = e.clientX;
    knob.setPointerCapture(active);
    track.classList.add('dragging');
  });
  function move(x) {
    distance = Math.max(0, Math.min(travel(), (x - start) * (reversed ? -1 : 1)));
    knob.style.transform = 'translateX(' + distance + 'px)';
  }
  knob.addEventListener('pointermove', (e) => {
    if (e.pointerId === active) move(e.clientX);
  });
  knob.addEventListener('pointerup', (e) => {
    if (e.pointerId !== active) return;
    move(e.clientX);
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
