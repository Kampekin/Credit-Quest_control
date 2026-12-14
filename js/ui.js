import { RULES, COLORS } from './config.js';
import { seatsFor, isReversed } from './player.js';
import { countQuizGain, showPointGain, stopScoreCount } from './motion.js';
import { icon } from './icons.js';
import { formats } from './quiz.js';

export function escapeText(value) {
  return String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
}
const e = escapeText;
const act = (id, label, cls = 'primary') => `<button class="${cls}" data-act="${id}">${label}</button>`;
export const nextButton = (id, label) => act(id, label + icon('arrow'));
export function header() {
  return `<header class="topbar"><div class="bar-inner"><div class="brand"><img alt="" src="./assets/die.svg">Credit Quest</div></div></header>`;
}
export function title() {
  return (
    header() +
    `<main class="home wrap"><section class="hero">
      <span class="hero-category">${icon('cap')}Campus board game</span>
      <h1>Credit <span>Quest<span class="title-dot">.</span></span></h1>
      ${nextButton('setup', 'New game')}
    </section></main>`
  );
}
function seatStyle(s, nearRow = 2) {
  return `grid-row:${s.row ? nearRow : 1};grid-column:${1 + (s.index * 6) / s.length} / span ${6 / s.length};order:${s.row * 4 + s.index}`;
}
export function preview(players, faceNear) {
  const seats = seatsFor(players.length);
  return `<div class="preview-board">${players
    .map((p) => {
      const s = seats.find((item) => item.id === p.seat);
      return `<div class="preview-seat color-${p.color} ${isReversed(p, faceNear) ? 'reverse' : ''}" style="${seatStyle(s)}"><span>P${p.id}</span><b>${e(p.name) || '—'}</b></div>`;
    })
    .join('')}</div>`;
}
function orientationButton(faceNear) {
  return `<button class="secondary orientation-toggle" data-act="orient" aria-pressed="${faceNear}" aria-label="Face near side" title="Face near side">${icon(faceNear ? 'orient' : 'rotate')}</button>`;
}
export function setup(players, faceNear) {
  const seats = seatsFor(players.length);
  return (
    header() +
    `<main class="wrap subpage">
  ${act('home', icon('back') + 'Home', 'back-link')}<h1>Game setup</h1>
  <div class="setup-layout"><section class="surface settings"><h2>Players</h2><div class="count-options">
  ${[3, 4, 5, 6].map((n) => `<button data-count="${n}" aria-pressed="${n === players.length}">${n}</button>`).join('')}</div>
  <h2>Player details</h2><div class="player-settings">${players
    .map(
      (p) => `<fieldset class="player-form color-${p.color}"><legend><i></i>PLAYER ${p.id}</legend>
    <label>Name<input type="text" data-name="${p.id}" value="${e(p.name)}" autocomplete="off" spellcheck="false" maxlength="40" placeholder="Player name"></label>
    <label>No.<select data-id="${p.id}">${players.map((_, i) => `<option value="${i + 1}" ${i + 1 === p.id ? 'selected' : ''}>${i + 1}</option>`).join('')}</select></label>
    <label>Color<select data-color="${p.id}">${COLORS.map(([id, name]) => `<option value="${id}" ${id === p.color ? 'selected' : ''}>${name}</option>`).join('')}</select></label>
    <label>Seat<select data-seat="${p.id}">${seats.map((s) => `<option value="${s.id}" ${s.id === p.seat ? 'selected' : ''}>${s.label}</option>`).join('')}</select></label>
    </fieldset>`
    )
    .join('')}</div></section>
  <aside class="surface setup-side"><h2>${icon('tablet')} Seating</h2><div class="side-label">Far side</div><div id="preview">${preview(players, faceNear)}</div><div class="side-label">Near side</div>
    ${orientationButton(faceNear)}
    ${nextButton('start', 'Start game')}</aside></div></main>`
  );
}
function eventControls({ id }) {
  return `<div class="panel-controls" role="group" aria-label="Events for player ${id}">
    <div class="events-title">Events</div>
    <div class="event-sliders">
      <div class="event-slider">
        <div class="event-track paper-track" data-axis="y">
          <button class="paper-knob" title="Past paper" aria-label="Collect a past paper for player ${id}">${icon('document')}</button>
        </div>
        <output class="event-count paper-count" data-stock="pastPapers" role="button" aria-haspopup="dialog" aria-label="Past papers for player ${id}"></output>
        <b class="event-gain" aria-hidden="true">+1</b>
      </div>
      <div class="event-slider">
        <div class="event-track ai-track" data-axis="y">
          <button class="ai-knob" title="AI draw" aria-label="AI draw for player ${id}">AI</button>
        </div>
        <output class="event-count ai-count" data-stock="exemptions" role="button" aria-haspopup="dialog" aria-label="Test exemptions for player ${id}"></output>
        <b class="event-gain" aria-hidden="true">+1</b>
      </div>
    </div>
    <div class="swipe-track">
      <button class="q-knob">Q</button>
    </div>
  </div>`;
}
export function updateEventCounts(slot, player) {
  for (const count of slot.querySelectorAll('.event-count')) {
    const value = player[count.dataset.stock];
    const disabled = player.finished || value === 0;
    if (count.textContent !== String(value)) count.textContent = value;
    count.tabIndex = disabled ? -1 : 0;
    count.setAttribute('aria-disabled', disabled);
  }
  const exempt = player.exemptions > 0;
  const track = slot.querySelector('.swipe-track');
  track.classList.toggle('exempt', exempt);
  track.querySelector('.q-knob').setAttribute('aria-label',
    `${exempt ? 'Use test exemption' : 'Start quiz'} for player ${player.id}`);
  const label = track.querySelector('.skip-label');
  if (exempt && !label) track.insertAdjacentHTML('beforeend', '<span class="skip-label">Skip</span>');
  if (!exempt) label?.remove();
}
export function board(state, names) {
  const seats = seatsFor(state.players.length);
  return `<main class="game-board" aria-label="Game board">${state.players
    .map((p, i) => {
      const seat = seats.find((s) => s.id === p.seat);
      return `<section class="seat-slot ${seat.row ? 'near' : 'far'}" style="${seatStyle(seat, 3)}" data-player="${p.id}"><div class="player-panel color-${p.color} ${isReversed(p, state.faceNear) ? 'reverse' : ''}">
      <header class="panel-band"><span class="player-number">PLAYER <b>${p.id}</b><i class="${p.id < 3 ? 'alt' : ''}"></i></span><span class="player-name" title="${e(names[i])}">${e(names[i])}</span></header>
      <div class="panel-body">
        <div class="score-panel">
          <div class="gauge" role="progressbar" aria-label="Points for player ${p.id}" aria-valuemin="0" aria-valuemax="${RULES.maxPoints}">
            <svg class="gauge-fill" viewBox="0 0 100 50" aria-hidden="true">
              <path d="M5.7 50 A44.3 44.3 0 0 1 94.3 50" pathLength="100" />
            </svg>
            <div class="gauge-value"><strong></strong><span>pts</span></div>
            <i class="score-ripple" aria-hidden="true"></i><b class="score-gain" aria-hidden="true"></b>
          </div>
          <div class="point-controls">
            <button class="minus" data-point="-1" aria-label="Subtract ${RULES.pointStep} points from player ${p.id}">−${RULES.pointStep}</button>
            <button class="plus" data-point="1" aria-label="Add ${RULES.pointStep} points to player ${p.id}">+${RULES.pointStep}</button>
          </div>
          <button class="goal-button" data-act="goal" hidden>Finish ${icon('flag')}</button>
        </div>
        ${eventControls(p)}
      </div>
    </div></section>`;
    })
    .join(
      ''
    )}<div class="board-tools" role="group" aria-label="Game controls">${orientationButton(state.faceNear)}
    <button class="secondary stop-game" data-act="stop" aria-label="End game" title="End game">${icon('stop')}</button></div></main>`;
}
export function updatePanel(slot, player, order, gain = 0) {
  const gauge = slot.querySelector('.gauge');
  const arc = gauge.querySelector('.gauge-fill path');
  stopScoreCount(gauge);
  const offset = (points) => 100 * (1 - points / RULES.maxPoints);
  const previous = gauge.hasAttribute('aria-valuenow')
    ? Number(gauge.getAttribute('aria-valuenow'))
    : player.points - gain;
  // A returning card was just reattached. Lay out its old score before transitioning.
  if (!gauge.hasAttribute('aria-valuenow') || gain > 0) {
    arc.style.transition = 'none';
    arc.style.strokeDashoffset = offset(player.points - gain);
    arc.getBoundingClientRect();
    arc.style.transition = '';
  }
  gauge.setAttribute('aria-valuenow', player.points);
  const label = gauge.querySelector('.gauge-value strong');
  label.textContent = player.points;
  if (gain > 0) countQuizGain(gauge, label, previous, player.points);
  arc.style.strokeDashoffset = offset(player.points);
  if (player.points > previous) showPointGain(gauge, player.points - previous, gain > 0);
  slot.querySelector('.plus').disabled = player.finished || player.points >= RULES.maxPoints;
  slot.querySelector('.minus').disabled = player.finished || player.points <= 0;
  slot.querySelector('.q-knob').disabled = player.finished;
  slot.querySelector('.paper-knob').disabled = player.finished;
  slot.querySelector('.ai-knob').disabled = player.finished;
  updateEventCounts(slot, player);
  const goal = slot.querySelector('.goal-button');
  goal.hidden = player.points < RULES.maxPoints;
  goal.disabled = player.finished;
  if (player.finished) goal.textContent = 'Finished #' + (order.indexOf(player.id) + 1);
}
export function quizShell(state, name, inner) {
  const p = state.players.find((p) => p.id === state.quiz.playerId);
  const playerName = name === 'Player ' + p.id ? '' : '<strong>' + e(name) + '</strong>';
  return `<main class="quiz-stage"><section class="quiz-card color-${p.color} ${isReversed(p, state.faceNear) ? 'reverse' : ''}">
    <div class="quiz-top"><div class="quiz-person"><i aria-hidden="true"></i><div>PLAYER ${p.id}${playerName}</div></div>
    ${state.screen === 'question' ? questionStats(state.quiz.question) : ''}</div><div class="quiz-content">${inner}</div></section></main>`;
}
function questionStats(question) {
  const timer = question.timeLimitSeconds
    ? `<span class="countdown" role="timer" aria-label="Time remaining">${icon('clock')}<span><b>${question.timeLimitSeconds}</b> s</span></span>`
    : '';
  return `<div class="quiz-stats"><span class="quiz-reward">${icon('points')}+${question.correctPoints} pts</span>${timer}</div>`;
}
export function genreLabel(genre) {
  const color = /^#[0-9a-f]{6}$/i.test(genre.color) ? genre.color : '#94c6a4';
  return `<i class="genre-dot" style="background-color:${color}"></i>${e(genre.name)}`;
}
export const answerViews = {
  choice: {
    render(question, removedChoice) {
      return (
        '<div class="answers">' +
        formats.choice
          .options(question)
          .map(
            (choice, i) => choice.value === removedChoice
              ? `<div class="removed-choice">${icon('document')}1 option removed</div>`
              : `<button data-answer="${choice.value}"><span class="answer-key">${String.fromCharCode(65 + i)}</span><span>${e(choice.label)}</span></button>`
          )
          .join('') +
        '</div>'
      );
    },
    read: (button) => Number(button.dataset.answer)
  }
};
export function quizQuestion(quiz) {
  return (
    `<div class="question-face"><span class="genre-chip">${genreLabel(quiz.genre)}</span><h1 class="question-title">${e(quiz.question.prompt)}</h1>
    ${quiz.question.timeLimitSeconds ? '<div class="time-track" aria-hidden="true"><i></i></div>' : ''}</div>` +
    answerViews[quiz.question.type].render(quiz.question, quiz.removedChoice)
  );
}
const backToBoard = act('return', 'Back to board <span class="return-count" aria-hidden="true"></span>');
const retakePrompt = `<div class="retake-prompt">${icon('pin')}<strong>Go to RetakeZone</strong></div>`;

export function aiDraw(rows) {
  return `<div class="ai-draw">
    <h1><span class="ai-mark">AI</span> draw</h1>
    <div class="reel-window" aria-hidden="true"><div class="reel-track">
      ${rows.map((exempt) => `<div class="reel-row">${exempt ? icon('cap') + 'Exemption' : icon('pin') + 'Retake'}</div>`).join('')}
    </div><div class="reel-marker"></div></div>
  </div>`;
}
export function aiResult(exempt) {
  return `<section class="result-card event-result">
    <header class="result-heading ${exempt ? 'correct' : 'incorrect'}">
      <span class="judgment">${icon(exempt ? 'cap' : 'rotate')}</span>
      <h1>${exempt ? 'Test exemption' : 'Retake'}</h1>
      ${exempt ? '<span class="earned">+1</span>' : ''}
    </header>
    ${exempt ? '' : retakePrompt}
  </section>${backToBoard}`;
}
export function feedback(quiz) {
  const format = formats[quiz.question.type];
  const selected =
    !quiz.correct &&
    !quiz.timedOut &&
    format.options?.(quiz.question).find((option) => option.value === quiz.value);
  const status = quiz.timedOut ? 'timeout' : quiz.correct ? 'correct' : 'incorrect';
  const symbol = { timeout: 'clock', correct: 'check', incorrect: 'close' }[status];
  return `<section class="result-card"><header class="result-heading ${status}">
    <span class="judgment">${quiz.autoPass ? '<b>AI</b>' : icon(symbol)}</span><h1>${quiz.timedOut ? 'Time’s up' : quiz.correct ? 'Correct!' : 'Incorrect'}</h1>
    ${quiz.correct ? `<span class="earned">+${quiz.awarded} pts</span>` : ''}</header>
    ${quiz.correct ? '' : retakePrompt}
    <div class="explanation">${selected ? `<div class="submitted-answer"><small>Your answer</small><p>${e(selected.label)}</p></div>` : ''}
      ${quiz.autoPass ? `<div class="submitted-answer"><small>${e(quiz.genre.name)}</small><p>${e(quiz.question.prompt)}</p></div>` : ''}
      <small>Correct answer</small><h2>${e(format.correctText(quiz.question))}</h2>
      ${quiz.question.explanation ? '<p>' + e(quiz.question.explanation) + '</p>' : ''}</div>
    <div class="quiz-score"><span>Score</span><strong>${quiz.awarded ? quiz.scoreBefore + ' → ' : ''}${quiz.scoreAfter} pts</strong></div></section>
    ${backToBoard}`;
}
function pointChart(players) {
  const changes = Math.max(1, ...players.map((p) => p.scoreHistory.at(-1)[0]));
  const x = (step) => (100 * step) / changes;
  const y = (points) => 100 * (1 - points / RULES.maxPoints);
  const ticks = Array.from({ length: 5 }, (_, i) => i / 4);
  const legend = players.map((p) =>
    `<button class="color-${p.color}" data-series="${p.id}" aria-pressed="false" aria-label="Highlight P${p.id} ${e(p.name)}"><i></i>P${p.id}</button>`
  ).join('');
  const lines = players.map((p) => {
    const [[, start], ...updates] = p.scoreHistory;
    let path = `M0 ${y(start)}` + updates.map(([step, points]) => `H${x(step)}V${y(points)}`).join('');
    const [last, score] = p.scoreHistory.at(-1);
    const end = p.rank ? x(last) : 100;
    if (!p.rank) path += 'H100';
    return `<div class="score-series color-${p.color}" data-line="${p.id}">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path d="${path}" vector-effect="non-scaling-stroke" />
      </svg>
      <i style="left:${end}%;top:${y(score)}%"></i>
    </div>`;
  }).join('');
  return `<section class="point-chart surface" aria-labelledby="points-title">
    <div class="chart-heading"><h2 id="points-title">Points</h2>
      <div class="chart-legend" role="group" aria-label="Highlight player">${legend}</div>
    </div>
    <div class="score-plot" role="img" aria-label="Points over ${changes} score changes">
      ${ticks.map((t) => `<div class="grid-line" style="bottom:${t * 100}%"><span>${Math.round(RULES.maxPoints * t)}</span></div>`).join('')}
      ${lines}
      ${[...new Set(ticks.map((t) => Math.round(changes * t)))].map((step) => `<span class="score-tick" style="left:${x(step)}%">${step}</span>`).join('')}
    </div>
    <div class="axis-label">Score changes</div>
  </section>`;
}
function eventCounts(label, total, max, used, wins) {
  return `<div class="event-totals">
    <span class="event-label">${label} </span>
    <div class="event-bar"><i style="width:${100 * total / max}%"></i></div>
    <b>${total}</b>
    ${wins == null ? '' : `<span>${wins}<small> won</small></span>`}
    <span>${used}<small> used</small></span>
  </div>`;
}
export function results(players) {
  const max = Math.max(1, ...players.flatMap((p) => [p.aiDraws, p.papersCollected]));
  return `<main class="results wrap">
    <div class="results-heading"><h1>${icon('trophy')}Final standings</h1>${act('home', icon('back') + 'Home', 'secondary')}</div>
    ${pointChart(players)}
    <section class="standings surface" aria-label="Player results">
      <div class="rank-columns" aria-hidden="true">
        <span>Player</span>
        <div class="event-totals"><b>AI draws</b><span>Won</span><span>Used</span></div>
        <div class="event-totals"><b>Past papers</b><span>Used</span></div>
        <span>Points</span>
      </div>
      <ol class="rank-list">${players.map((p) => `<li class="color-${p.color}">
        <div class="rank-player">${p.rank ? `<b>#${p.rank}</b>` : '<b class="unfinished" title="Did not finish">DNF</b>'}<i>P${p.id}</i><span>${e(p.name)}</span></div>
        ${eventCounts('AI draws', p.aiDraws, max, p.skips, p.aiWins)}
        ${eventCounts('Past papers', p.papersCollected, max, p.papersUsed)}
        <strong>${p.points} pts</strong>
      </li>`).join('')}</ol>
    </section>
  </main>`;
}
