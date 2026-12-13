const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const countFrames = new WeakMap();

export function stopScoreCount(gauge) {
  if (countFrames.has(gauge)) {
    cancelAnimationFrame(countFrames.get(gauge));
    countFrames.delete(gauge);
  }
  if (gauge.classList.contains('quiz-gain')) {
    for (const node of gauge.querySelectorAll('.score-gain,.score-ripple')) {
      for (const animation of node.getAnimations()) animation.cancel();
    }
  }
  gauge.classList.remove('quiz-gain');
}

// Start from the pre-quiz score once the board is on screen.
export function countQuizGain(gauge, label, before, after) {
  if (reduceMotion()) return;
  gauge.classList.add('quiz-gain');
  label.textContent = before;
  let start;
  function tick(now) {
    if (!gauge.isConnected) return;
    start ??= now;
    const progress = Math.min(1, Math.max(0, (now - start - 250) / 1000));
    label.textContent = before + Math.floor((after - before) * progress);
    if (progress < 1) countFrames.set(gauge, requestAnimationFrame(tick));
    else countFrames.delete(gauge);
  }
  countFrames.set(gauge, requestAnimationFrame(tick));
}

export function showPointGain(gauge, amount, quizReward = false) {
  const badge = gauge.querySelector('.score-gain');
  const ripple = gauge.querySelector('.score-ripple');
  for (const node of [badge, ripple]) {
    for (const animation of node.getAnimations()) animation.cancel();
  }
  badge.textContent = '+' + amount;
  if (reduceMotion()) {
    badge.animate([{ opacity: 1 }, { opacity: 1 }], quizReward ? 1700 : 750);
    return;
  }
  badge.animate(
    [
      { opacity: 0, transform: 'translateY(6px) scale(.85)' },
      { opacity: 1, transform: 'translateY(0) scale(1.08)', offset: 0.18 },
      { opacity: 1, transform: 'translateY(-2px) scale(1)', offset: 0.72 },
      { opacity: 0, transform: 'translateY(-9px) scale(1)' }
    ],
    quizReward ? 1700 : 850
  );
  ripple.animate(
    [
      { opacity: 0.9, transform: 'scale(.98)' },
      { opacity: 0, transform: 'scale(1.14)' }
    ],
    { duration: 720, easing: 'ease-out' }
  );
}

// The increment lifts farther than the total, in the player's own orientation.
export function showEventGain(count) {
  const slider = count.closest('.event-slider');
  const gain = slider.querySelector('.event-gain');
  for (const node of [count, gain]) {
    for (const animation of node.getAnimations()) animation.cancel();
  }
  slider.classList.add('gaining');
  const reduced = reduceMotion();
  if (!reduced) {
    count.animate(
      [{ transform: 'translateY(10%)' }, { transform: 'translateY(0)' }],
      { duration: 360, easing: 'ease-out' }
    );
  }
  const frames = reduced ? [{ opacity: 1 }, { opacity: 1 }] : [
    { opacity: 0, transform: 'translateY(50%)' },
    { opacity: 1, transform: 'translateY(0)', offset: 0.24 },
    { opacity: 1, transform: 'translateY(-18%)', offset: 0.65 },
    { opacity: 0, transform: 'translateY(-52%)' }
  ];
  gain.animate(frames, 760).onfinish = () => slider.classList.remove('gaining');
}

// Measure the current seat on both trips, including after a change of orientation.
export async function flipCard(app, panel, label, outgoing = null) {
  const slot = panel.closest('.seat-slot');
  const board = slot.closest('.game-board');
  const returning = Boolean(outgoing);
  const reduced = reduceMotion();
  if (returning && reduced) {
    // Fade out over the intact board, keeping the player's panel at its normal size.
    outgoing.inert = true;
    app.append(outgoing);
    outgoing.animate([{ opacity: 1 }, { opacity: 0 }], 140).onfinish = () => outgoing.remove();
    return;
  }
  const rect = panel.getBoundingClientRect();
  const radius = getComputedStyle(panel).borderRadius;
  const frame = document.createElement('div');
  frame.className = 'flip-frame';
  frame.inert = true;
  frame.setAttribute('aria-hidden', 'true');
  const back = document.createElement('div');
  back.className = 'flip-back';
  const mark = document.createElement('b');
  mark.textContent = label;
  mark.classList.toggle('reverse', panel.classList.contains('reverse'));
  back.append(mark);
  if (returning) back.append(outgoing);
  board.inert = true;
  frame.append(panel, back);
  app.append(frame);

  if (reduced) {
    panel.hidden = true;
    await back.animate([{ opacity: 0 }, { opacity: 1 }], 140).finished.catch(() => {});
    return;
  }
  if (returning) outgoing.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' });
  await turnCard(frame, panel, back, rect, radius, returning);
  if (returning) {
    slot.append(panel);
    frame.remove();
    board.inert = false;
  }
}

async function turnCard(frame, panel, back, rect, radius, returning) {
  const direction = returning ? 'reverse' : 'normal';
  const duration = returning ? 780 : 1000;
  const turn = duration * 0.26;
  const start = {
    left: rect.left + 'px',
    top: rect.top + 'px',
    width: rect.width + 'px',
    height: rect.height + 'px',
    borderRadius: radius
  };
  const full = { left: '0px', top: '0px', width: '100%', height: '100%', borderRadius: '0px' };
  // Turn each face through its own quarter turn. This also keeps the back
  // from bleeding through the front when WebKit composites native fullscreen.
  const orientation = panel.classList.contains('reverse') ? ' rotateZ(180deg)' : '';
  const frontTurn = panel.animate(
    [
      { transform: 'perspective(1100px) rotateY(0deg)' + orientation, opacity: 1 },
      { opacity: 1, offset: 0.97 },
      { transform: 'perspective(1100px) rotateY(90deg)' + orientation, opacity: 0 }
    ],
    {
      duration: turn,
      direction,
      delay: returning ? duration - turn : 0,
      easing: 'ease-in',
      fill: returning ? 'backwards' : 'forwards'
    }
  );
  const backTurn = back.animate(
    [
      { transform: 'perspective(1100px) rotateY(-90deg)', opacity: 0 },
      { opacity: 1, offset: 0.02 },
      { transform: 'perspective(1100px) rotateY(0deg)', opacity: 1 }
    ],
    { delay: returning ? duration - turn * 2 : turn, duration: turn, direction, easing: 'ease-out', fill: 'both' }
  );
  const expand = frame.animate(
    [start, { ...start, offset: (turn * 2) / duration, easing: 'cubic-bezier(.3,.05,.18,1)' }, full],
    { duration, direction, fill: 'both' }
  );
  await Promise.allSettled([frontTurn.finished, backTurn.finished, expand.finished]);
}
