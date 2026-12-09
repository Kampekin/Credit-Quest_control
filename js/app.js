import { RULES } from './config.js';
import { makeDraft, exchange } from './player.js';
import { newState, createSession, discard, finishSession } from './state.js';
import { adjustPoints, recordGoal } from './game.js';
import { database } from './database.js';
import { beginQuiz, drawGenres, selectQuestion, startQuestionClock, submitAnswer } from './quiz.js';
import { reelRows, spinReel } from './roulette.js';
import { enterQuizFullscreen, leaveQuizFullscreen } from './fullscreen.js';
import { bindSwipe } from './swipe.js';
import * as ui from './ui.js';

const app = document.querySelector('#app');
const notice = document.querySelector('#notice');
const helpDialog = document.querySelector('#help');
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
  currentDraw = null;
  rouletteError = '';
  message();
}
function goHome() {
  cancelWork();
  void leaveQuizFullscreen();
  helpDialog.close();
  discard(state);
  state = newState();
  render();
}
function render() {
  const screen = state.screen;
  document.body.dataset.screen = screen;
  if (screen === 'title') app.innerHTML = ui.title();
  if (screen === 'setup') app.innerHTML = ui.setup(state.draft);
  if (screen === 'results') app.innerHTML = ui.results(state.results);
}
function enterScreen() {
  window.scrollTo(0, 0);
  const heading = app.querySelector('h1,main');
  if (heading) {
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
}
async function renderBoard(reward = null) {
  const stamp = ++epoch;
  const names = await Promise.all(state.players.map((p) => state.vault.open(p.secret)));
  if (stamp !== epoch) return;
  document.body.dataset.screen = 'board';
  app.innerHTML = ui.board(state, names);
  for (const slot of app.querySelectorAll('.seat-slot')) {
    const player = state.players.find((p) => p.id === Number(slot.dataset.player));
    ui.updatePanel(slot, player, state.finishOrder, reward?.playerId === player.id ? reward.awarded : 0);
    bindSwipe(slot.querySelector('.swipe-track'), player.seat.startsWith('top'), () =>
      run(() => launchQuiz(player.id))
    );
  }
  enterScreen();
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
    const winner = genres[index];
    const { rows, stop } = reelRows(genres, index);
    const inner = `<h1>Category draw</h1><div class="reel-window" aria-hidden="true">
      <div class="reel-track">${rows.map((g) => '<div class="reel-row">' + ui.escapeText(g.name) + '</div>').join('')}</div>
      <div class="reel-marker"></div></div><span class="sr-only spin-status" role="status">Drawing category</span>
      <button class="primary" data-act="question" disabled>Show question</button>`;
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
      app.querySelector('[data-act="question"]').disabled = false;
    }, duration);
  } catch (error) {
    if (stamp !== epoch) return;
    await quizFailure(error.message);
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
async function launchQuiz(id) {
  if (!beginQuiz(state, id)) return;
  message();
  enterQuizFullscreen(app);
  await spin();
}
async function start() {
  state.busy = true;
  const stamp = ++epoch;
  const form = app.querySelector('.setup-layout');
  form.inert = true;
  try {
    const next = await createSession(state.draft);
    if (stamp !== epoch) {
      discard(next);
      return;
    }
    discard(state);
    state = next;
    await renderBoard();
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
  if (!ended) return;
  state.busy = true;
  const active = state;
  try {
    await finishSession(active);
    if (state !== active) {
      discard(active);
      return;
    }
    render();
    enterScreen();
  } finally {
    active.busy = false;
  }
}
async function handleClick(event) {
  const button = event.target.closest('button');
  if (!button || button.disabled || state.busy) return;
  const { act, count, point, answer } = button.dataset;
  if (act === 'help') {
    helpDialog.innerHTML = ui.help();
    helpDialog.showModal();
    return;
  }
  message();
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
  if (act === 'return' && (state.screen === 'feedback' || rouletteError)) {
    const reward = state.quiz;
    cancelWork();
    void leaveQuizFullscreen();
    state.quiz = null;
    state.screen = 'board';
    await renderBoard(reward);
    return;
  }
  if (state.screen === 'roulette') {
    if (act === 'retry' && rouletteError) await spin();
    if (act === 'question' && currentDraw && !rouletteError) {
      try {
        selectQuestion(state, currentDraw, repository);
      } catch {
        await quizFailure('Could not read this question.');
        return;
      }
      if (await quizView(ui.quizQuestion(state.quiz))) {
        startQuestionClock(state.quiz);
        refreshClock();
      }
    }
    return;
  }
  if (state.screen === 'question' && answer !== undefined) {
    const value = ui.answerViews[state.quiz.question.type].read(button);
    await resolveAnswer(value);
  }
}
async function resolveAnswer(value) {
  if (!submitAnswer(state, value)) return;
  clearTimeout(timer);
  await quizView(ui.feedback(state.quiz));
}
function refreshClock() {
  if (state.screen !== 'question' || state.quiz.deadline == null) return;
  clearTimeout(timer);
  const remaining = state.quiz.deadline - Date.now();
  if (remaining <= 0) {
    run(() => resolveAnswer(null));
    return;
  }
  const seconds = Math.ceil(remaining / 1000);
  const countdown = app.querySelector('.countdown');
  countdown.querySelector('b').textContent = seconds;
  countdown.classList.toggle('last-seconds', seconds <= 5);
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
  app.querySelector('#preview').innerHTML = ui.preview(state.draft);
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
helpDialog.addEventListener('click', (event) => {
  if (event.target.closest('[data-act="close-help"]') || event.target === helpDialog) helpDialog.close();
});
window.addEventListener('pagehide', goHome);
render();
