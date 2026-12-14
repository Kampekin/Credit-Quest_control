import { RULES } from './config.js';
import { makeDraft, exchange, isReversed, validatePlayers } from './player.js';
import { newState, createSession, discard, finishSession } from './state.js';
import { adjustPoints, recordGoal } from './game.js';
import { database } from './database.js';
import {
  beginAiDraw, beginQuiz, collectPaper, drawGenres, removeOne, selectQuestion, startQuestionClock, submitAnswer
} from './quiz.js';
import { reelRows, spinReel } from './roulette.js';
import { enterGameFullscreen, leaveGameFullscreen } from './fullscreen.js';
import { bindCountHold, bindSwipe } from './swipe.js';
import { flipCard, showEventGain } from './motion.js';
import * as ui from './ui.js';

const app = document.querySelector('#app');
const notice = document.querySelector('#notice');
const stopDialog = document.querySelector('#stop-dialog');
const countDialog = document.querySelector('#count-dialog');
let state = newState();
let epoch = 0;
let timer;
let currentDraw;
let repository;
let rouletteError = '';

function message(text = '') {
  notice.textContent = text;
  notice.hidden = !text;
}
function cancelWork() {
  epoch++;
  clearTimeout(timer);
  app
    .querySelector('.flip-frame')
    ?.getAnimations({ subtree: true })
    .forEach((animation) => animation.cancel());
  currentDraw = null;
  rouletteError = '';
  message();
}
function goHome() {
  cancelWork();
  void leaveGameFullscreen();
  stopDialog.close();
  countDialog.close('cancel');
  discard(state);
  state = newState();
  render();
}
function render() {
  const screen = state.screen;
  document.body.dataset.screen = screen;
  if (screen === 'title') app.innerHTML = ui.title();
  if (screen === 'setup') app.innerHTML = ui.setup(state.draft, state.faceNear);
  if (screen === 'results') app.innerHTML = ui.results(state.results);
}
function enterScreen(scrollY = 0) {
  window.scrollTo(0, scrollY);
  const heading = app.querySelector('h1,main');
  if (heading) {
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
}
function confirmRemoval(slot, player, stock) {
  if (state.screen !== 'board' || state.busy || player.finished || player[stock] <= 0 ||
      stopDialog.open || countDialog.open) return;
  const active = state;
  const label = stock === 'pastPapers' ? 'Past papers' : 'AI exemptions';
  countDialog.querySelector('#count-title').textContent = `Player ${player.id} · ${label}`;
  countDialog.querySelector('#count-change').textContent = `${player[stock]} → ${player[stock] - 1}`;
  countDialog.classList.toggle('reverse', isReversed(player, state.faceNear));
  const card = slot.querySelector('.player-panel');
  function centerDialog() {
    card.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const { left, top, width, height } = card.getBoundingClientRect();
    countDialog.style.left = `${window.scrollX + left + width / 2}px`;
    countDialog.style.top = `${window.scrollY + top + height / 2}px`;
    countDialog.style.setProperty('--card-width', `${width}px`);
    countDialog.classList.toggle('compact', width < 290 || height < 210);
  }
  centerDialog();
  countDialog.returnValue = '';
  countDialog.showModal();
  window.addEventListener('resize', centerDialog);
  active.busy = true;
  countDialog.addEventListener('close', () => {
    window.removeEventListener('resize', centerDialog);
    active.busy = false;
    if (state !== active || countDialog.returnValue !== 'remove') return;
    if (removeOne(state, player.id, stock)) ui.updateEventCounts(slot, player);
  }, { once: true });
}
async function renderBoard(reward = null) {
  const stamp = ++epoch;
  const names = await Promise.all(state.players.map((p) => state.vault.open(p.secret)));
  if (stamp !== epoch) return;
  const outgoing = app.querySelector('.quiz-stage');
  document.body.dataset.screen = 'board';
  app.innerHTML = ui.board(state, names);
  for (const slot of app.querySelectorAll('.seat-slot')) {
    const player = state.players.find((p) => p.id === Number(slot.dataset.player));
    // Keep the original score on the card until its face is visible again.
    const gained = reward?.playerId === player.id && reward.awarded > 0;
    ui.updatePanel(slot, gained ? { ...player, points: reward.scoreBefore } : player, state.finishOrder);
    const reversed = isReversed(player, state.faceNear);
    for (const count of slot.querySelectorAll('.event-count')) {
      bindCountHold(count, () => confirmRemoval(slot, player, count.dataset.stock));
    }
    bindSwipe(slot.querySelector('.paper-track'), reversed, () => {
      if (!collectPaper(state, player.id)) return;
      ui.updateEventCounts(slot, player);
      showEventGain(slot.querySelector('.paper-count'));
    });
    const panel = slot.querySelector('.player-panel');
    bindSwipe(slot.querySelector('.ai-track'), reversed, () => run(() => launchEvent(player.id, panel, 'AI')));
    bindSwipe(slot.querySelector('.swipe-track'), reversed, () => run(() => launchEvent(player.id, panel, 'Q')));
  }
  if (reward) {
    const slot = app.querySelector('[data-player="' + reward.playerId + '"]');
    window.scrollTo(0, reward.scrollY);
    slot.scrollIntoView({ block: 'nearest' });
    await flipCard(app, slot.querySelector('.player-panel'), reward.card, outgoing);
    if (stamp !== epoch) return;
    if (reward.awarded > 0) {
      const player = state.players.find((p) => p.id === reward.playerId);
      ui.updatePanel(slot, player, state.finishOrder, reward.awarded);
    }
    if (reward.exempt) showEventGain(slot.querySelector('.ai-count'));
  }
  enterScreen(reward ? window.scrollY : 0);
}
async function quizView(inner) {
  const stamp = epoch;
  const p = state.players.find((p) => p.id === state.quiz.playerId);
  const name = await state.vault.open(p.secret);
  if (stamp !== epoch) return false;
  document.body.dataset.screen = state.screen;
  app.innerHTML = ui.quizShell(state, name, inner);
  enterScreen();
  return true;
}
async function spin() {
  const stamp = ++epoch;
  rouletteError = '';
  currentDraw = null;
  if (!(await quizView('<h1>Category draw</h1><p role="status">Loading…</p>'))) return;
  try {
    repository = await database();
    if (stamp !== epoch) return;
    currentDraw = drawGenres(repository.pool(), state.used, state.history.at(-1)?.questionId);
    const { genres, index } = currentDraw;
    const { autoPass } = state.quiz;
    const winner = genres[index];
    const { rows, stop } = reelRows(genres, index);
    const inner = `<h1>Category draw</h1><div class="reel-window" aria-hidden="true">
      <div class="reel-track">${rows.map((g) => '<div class="reel-row">' + ui.genreLabel(g) + '</div>').join('')}</div>
      <div class="reel-marker"></div></div><span class="sr-only spin-status" role="status">Drawing category</span>
      ${autoPass ? '<span class="ai-mark">AI</span>' : '<button class="primary" data-act="question" disabled>Show question</button>'}`;
    if (!(await quizView(inner))) return;
    const duration =
      genres.length === 1 || matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 0
        : RULES.rouletteDuration;
    spinReel(app.querySelector('.reel-track'), stop, duration);
    timer = setTimeout(() => {
      if (stamp !== epoch) return;
      app.querySelector('.reel-window').classList.add('settled');
      app.querySelector('.spin-status').textContent = winner.name;
      if (autoPass) {
        // Leave the selected category in view before revealing the automatic pass.
        timer = setTimeout(() => {
          if (stamp === epoch) run(openQuestion);
        }, 800);
      } else {
        app.querySelector('[data-act="question"]').disabled = false;
      }
    }, duration);
  } catch (error) {
    if (stamp !== epoch) return;
    await quizFailure(error.message);
  }
}
async function openQuestion() {
  if (state.screen !== 'roulette' || !currentDraw || rouletteError) return;
  try {
    selectQuestion(state, currentDraw, repository);
  } catch {
    await quizFailure('Could not read this question.');
    return;
  }
  if (state.screen === 'feedback') {
    await showFeedback(ui.feedback(state.quiz));
  } else if (await quizView(ui.quizQuestion(state.quiz))) {
    startQuestionClock(state.quiz);
    refreshClock();
  }
}
async function quizFailure(text) {
  rouletteError = text;
  await quizView(
    '<h1>Quiz unavailable</h1><p role="alert">' +
      ui.escapeText(text) +
      '</p><div class="actions"><button class="secondary" data-act="retry">Retry</button><button class="primary" data-act="return">Back to board</button></div>'
  );
}
async function launchEvent(id, panel, card) {
  const begin = card === 'AI' ? beginAiDraw : beginQuiz;
  if (!begin(state, id)) return;
  const stamp = ++epoch;
  state.quiz.card = card;
  state.quiz.scrollY = window.scrollY;
  message();
  await flipCard(app, panel, card);
  if (stamp !== epoch) return;
  if (state.screen === 'ai-draw') await spinAi(stamp);
  else await spin();
}
async function spinAi(stamp) {
  const { exempt } = state.quiz;
  const { rows, stop } = reelRows([true, false], exempt ? 0 : 1);
  if (!(await quizView(ui.aiDraw(rows)))) return;
  const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : RULES.rouletteDuration;
  spinReel(app.querySelector('.reel-track'), stop, duration);
  timer = setTimeout(() => {
    if (stamp !== epoch) return;
    state.screen = 'feedback';
    run(() => showFeedback(ui.aiResult(exempt)));
  }, duration + 800);
}
async function start() {
  validatePlayers(state.draft);
  enterGameFullscreen();
  state.busy = true;
  const stamp = ++epoch;
  const form = app.querySelector('.setup-layout');
  form.inert = true;
  try {
    const next = await createSession(state.draft, state.faceNear);
    if (stamp !== epoch) {
      discard(next);
      return;
    }
    discard(state);
    state = next;
    await renderBoard();
  } catch (error) {
    if (stamp === epoch) void leaveGameFullscreen();
    throw error;
  } finally {
    form.inert = false;
    state.busy = false;
  }
}
async function goal(id, slot) {
  const ended = recordGoal(state, id);
  ui.updatePanel(
    slot,
    state.players.find((p) => p.id === id),
    state.finishOrder
  );
  if (ended) await showResults();
}
async function showResults() {
  state.busy = true;
  const active = state;
  try {
    await finishSession(active);
    if (state !== active) {
      discard(active);
      return;
    }
    void leaveGameFullscreen();
    render();
    enterScreen();
  } finally {
    active.busy = false;
  }
}
async function handleClick(event) {
  const button = event.target.closest('button');
  if (!button || button.disabled || state.busy) return;
  const { act, count, point, answer, series } = button.dataset;
  message();
  if (series && state.screen === 'results') {
    const highlight = button.getAttribute('aria-pressed') !== 'true';
    for (const key of app.querySelectorAll('[data-series]')) {
      key.setAttribute('aria-pressed', highlight && key === button);
    }
    for (const line of app.querySelectorAll('[data-line]')) {
      line.classList.toggle('dimmed', highlight && line.dataset.line !== series);
    }
    return;
  }
  if (act === 'home') {
    goHome();
    enterScreen();
    return;
  }
  if (act === 'setup' && state.screen === 'title') {
    state.draft = makeDraft(4);
    state.screen = 'setup';
    render();
    enterScreen();
    return;
  }
  if (act === 'orient' && (state.screen === 'setup' || state.screen === 'board')) {
    state.faceNear = !state.faceNear;
    if (state.screen === 'board') await renderBoard();
    else render();
    app.querySelector('[data-act="orient"]')?.focus({ preventScroll: true });
    return;
  }
  if (act === 'stop' && state.screen === 'board') {
    stopDialog.querySelector('#stop-description').textContent = state.finishOrder.length
      ? 'Results will include all players.'
      : 'Players and scores will be cleared.';
    stopDialog.returnValue = '';
    stopDialog.showModal();
    return;
  }
  if (state.screen === 'setup') {
    if (count) {
      state.draft = makeDraft(Number(count), state.draft);
      render();
      app.querySelector('[data-count="' + count + '"]').focus();
    }
    if (act === 'start') await start();
    return;
  }
  const slot = button.closest('.seat-slot');
  if (state.screen === 'board' && slot) {
    const id = Number(slot.dataset.player);
    if (point) {
      adjustPoints(state, id, Number(point) * RULES.pointStep);
      ui.updatePanel(
        slot,
        state.players.find((p) => p.id === id),
        state.finishOrder
      );
    } else if (act === 'goal') await goal(id, slot);
    return;
  }
  if (act === 'return') return returnToBoard();
  if (state.screen === 'roulette') {
    if (act === 'retry' && rouletteError) await spin();
    if (act === 'question') await openQuestion();
    return;
  }
  if (state.screen === 'question' && answer !== undefined) {
    const value = ui.answerViews[state.quiz.question.type].read(button);
    await resolveAnswer(value);
  }
}
async function returnToBoard() {
  if (state.screen !== 'feedback' && !(state.screen === 'roulette' && rouletteError)) return;
  const reward = state.quiz;
  cancelWork();
  state.quiz = null;
  state.screen = 'board';
  const active = state;
  active.busy = true;
  try {
    await renderBoard(reward);
  } finally {
    active.busy = false;
  }
}
async function resolveAnswer(value) {
  if (!submitAnswer(state, value)) return;
  clearTimeout(timer);
  await showFeedback(ui.feedback(state.quiz));
}
async function showFeedback(inner) {
  if (await quizView(inner)) {
    state.quiz.returnAt = Date.now() + RULES.feedbackDuration;
    refreshClock();
  }
}
function refreshClock() {
  const feedback = state.screen === 'feedback';
  if (!feedback && state.screen !== 'question') return;
  const deadline = feedback ? state.quiz.returnAt : state.quiz.deadline;
  if (deadline == null) return;
  clearTimeout(timer);
  const remaining = deadline - Date.now();
  if (remaining <= 0) {
    run(feedback ? returnToBoard : () => resolveAnswer(null));
    return;
  }
  const seconds = Math.ceil(remaining / 1000);
  if (feedback) {
    app.querySelector('.return-count').textContent = seconds + 's';
  } else {
    const countdown = app.querySelector('.countdown');
    countdown.querySelector('b').textContent = seconds;
    countdown.classList.toggle('last-seconds', seconds <= 5);
    const track = app.querySelector('.time-track');
    track.firstElementChild.style.transform =
      'scaleX(' + remaining / (state.quiz.question.timeLimitSeconds * 1000) + ')';
    track.classList.toggle('last-seconds', seconds <= 5);
  }
  timer = setTimeout(refreshClock, remaining - (seconds - 1) * 1000);
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refreshClock();
});
function run(operation) {
  Promise.resolve()
    .then(operation)
    .catch((error) => {
      // A lost or unusable key cannot safely resume an active game.
      if (state.vault && state.screen !== 'setup') goHome();
      message(error.message || 'Could not complete that action. Try again.');
    });
}
app.addEventListener('click', (event) => run(() => handleClick(event)));
app.addEventListener('input', (event) => {
  if (state.screen !== 'setup' || state.busy || !event.target.dataset.name) return;
  state.draft.find((p) => p.id === Number(event.target.dataset.name)).name = event.target.value;
  app.querySelector('#preview').innerHTML = ui.preview(state.draft, state.faceNear);
});
app.addEventListener('change', (event) => {
  if (state.screen !== 'setup' || state.busy) return;
  for (const key of ['id', 'color', 'seat']) {
    if (!event.target.dataset[key]) continue;
    const id = Number(event.target.dataset[key]);
    const value = key === 'id' ? Number(event.target.value) : event.target.value;
    exchange(state.draft, id, key, value);
    render();
    app.querySelector('[data-' + key + '="' + (key === 'id' ? value : id) + '"]').focus();
  }
});
stopDialog.addEventListener('close', () => {
  if (stopDialog.returnValue !== 'end' || state.screen !== 'board' || state.busy) return;
  if (state.finishOrder.length) run(showResults);
  else {
    goHome();
    enterScreen();
  }
});
window.addEventListener('pagehide', goHome);
render();
