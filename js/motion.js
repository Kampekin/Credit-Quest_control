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

// Animate inside the slider so the effect follows the player's seat orientation.
export function showEventGain(count) {
  const badge = count.nextElementSibling;
  for (const node of [count, badge]) {
    for (const animation of node.getAnimations()) animation.cancel();
  }
  if (reduceMotion()) {
    badge.animate([{ opacity: 1 }, { opacity: 1 }], 850);
    return;
  }
  count.animate(
    [
      { transform: 'scale(1)', boxShadow: '0 0 0 0 var(--ring)' },
      { transform: 'scale(1.16)', boxShadow: '0 0 0 3px var(--ring)', offset: 0.28 },
      { transform: 'scale(1)', boxShadow: '0 0 0 9px transparent' }
    ],
    { duration: 560, easing: 'ease-out' }
  );
  badge.animate(
    [
      { opacity: 0, transform: 'translateY(54%) scale(.6)' },
      { opacity: 1, transform: 'translateY(0) scale(1.08)', offset: 0.2 },
      { opacity: 1, transform: 'translateY(-15%) scale(1)', offset: 0.7 },
      { opacity: 0, transform: 'translateY(-58%) scale(.95)' }
    ],
    1050
  );
}

// Keep the original panel as the front face until its back covers the viewport.
export async function flipToQuiz(app, panel) {
  const rect = panel.getBoundingClientRect();
  const radius = getComputedStyle(panel).borderRadius;
  const frame = document.createElement('div');
  frame.className = 'flip-frame';
  frame.inert = true;
  frame.setAttribute('aria-hidden', 'true');
  const back = document.createElement('div');
  back.className = 'flip-back';
  const mark = document.createElement('b');
  mark.textContent = 'Q';
  mark.classList.toggle('reverse', panel.classList.contains('reverse'));
  back.append(mark);
  panel.closest('.game-board').inert = true;
  frame.append(panel, back);
  app.append(frame);

  if (reduceMotion()) {
    panel.hidden = true;
    await frame.animate([{ opacity: 0 }, { opacity: 1 }], 140).finished.catch(() => {});
    return;
  }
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
      duration: 260,
      easing: 'ease-in',
      fill: 'forwards'
    }
  );
  const backTurn = back.animate(
    [
      { transform: 'perspective(1100px) rotateY(-90deg)', opacity: 0 },
      { opacity: 1, offset: 0.02 },
      { transform: 'perspective(1100px) rotateY(0deg)', opacity: 1 }
    ],
    { delay: 260, duration: 260, easing: 'ease-out', fill: 'both' }
  );
  const expand = frame.animate(
    [start, { ...start, offset: 0.52, easing: 'cubic-bezier(.3,.05,.18,1)' }, full],
    { duration: 1000, fill: 'both' }
  );
  await Promise.allSettled([frontTurn.finished, backTurn.finished, expand.finished]);
}
