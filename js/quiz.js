import { changeScore } from './game.js';

export const formats = {
  choice: {
    options: (question) => question.choices.map((c) => ({ value: c.position, label: c.content })),
    accepts: (question, value) => question.choices.some((c) => c.position === value),
    judge: (question, value) => question.answer.index === value,
    correctText: (question) => question.choices.find((c) => c.position === question.answer.index)?.content
  }
};
function activePlayer(state, id) {
  if (state.screen !== 'board' || state.busy) return;
  return state.players.find((p) => p.id === id && !p.finished);
}
export function collectPaper(state, id) {
  const player = activePlayer(state, id);
  if (!player) return false;
  player.pastPapers++;
  player.papersCollected++;
  return true;
}
export function removeOne(state, id, stock) {
  const player = activePlayer(state, id);
  if (!player || !['pastPapers', 'exemptions'].includes(stock) || player[stock] <= 0) return false;
  player[stock]--;
  return true;
}
export function beginAiDraw(state, id, random = Math.random) {
  const player = activePlayer(state, id);
  if (!player) return false;
  const exempt = random() < 0.5;
  player.aiDraws++;
  if (exempt) {
    player.aiWins++;
    player.exemptions++;
  }
  state.quiz = { playerId: id, exempt };
  state.screen = 'ai-draw';
  return true;
}
export function beginQuiz(state, id) {
  const player = activePlayer(state, id);
  if (!player) return false;
  state.quiz = { playerId: id, autoPass: player.exemptions > 0 };
  state.screen = 'roulette';
  return true;
}
// Exclude previously seen questions across the whole game before choosing a genre.
export function drawGenres(pool, used, lastId, random = Math.random) {
  if (!pool.length) throw new Error('No questions available.');
  let candidates = pool.filter((q) => !used.has(q.id));
  const recycled = candidates.length === 0;
  if (recycled) candidates = pool.length > 1 ? pool.filter((q) => q.id !== lastId) : pool;
  const genres = [
    ...new Map(candidates.map((q) => [q.genreId, { id: q.genreId, name: q.name, color: q.color }])).values()
  ];
  const index = Math.floor(random() * genres.length);
  return { genres, index, recycled, candidates: candidates.filter((q) => q.genreId === genres[index].id) };
}
export function selectQuestion(state, draw, repository, random = Math.random) {
  if (state.screen !== 'roulette') return;
  const selected = draw.candidates[Math.floor(random() * draw.candidates.length)];
  const question = repository.question(selected.id);
  const player = state.players.find((p) => p.id === state.quiz.playerId);
  if (!state.quiz.autoPass && player?.pastPapers > 0 && question.type === 'choice') {
    const wrong = question.choices.filter((c) => c.position !== question.answer.index);
    if (wrong.length) {
      state.quiz.removedChoice = wrong[Math.floor(random() * wrong.length)].position;
      player.pastPapers--;
      player.papersUsed++;
    }
  }
  if (draw.recycled) state.used.clear();
  state.used.add(question.id);
  state.quiz.genre = draw.genres[draw.index];
  state.quiz.question = question;
  if (state.quiz.autoPass) {
    // Spend the exemption only after a successful draw. No answer or timer is needed.
    player.exemptions--;
    player.skips++;
    recordResult(state, { value: null, correct: true, timedOut: false, autoPass: true });
    return;
  }
  state.screen = 'question';
}
// Start the clock only after the question is on screen.
export function startQuestionClock(quiz, now = Date.now()) {
  quiz.deadline = quiz.question.timeLimitSeconds > 0 ? now + quiz.question.timeLimitSeconds * 1000 : null;
}

export function submitAnswer(state, value, now = Date.now()) {
  if (state.screen !== 'question') return false;
  const { question, deadline } = state.quiz;
  const timedOut = deadline != null && now >= deadline;
  const format = formats[question.type];
  if (!timedOut && (value === state.quiz.removedChoice || !format.accepts(question, value))) return false;
  const correct = !timedOut && format.judge(question, value);
  recordResult(state, { value: timedOut ? null : value, correct, timedOut });
  return true;
}
function recordResult(state, result) {
  const { playerId, question } = state.quiz;
  const player = state.players.find((p) => p.id === playerId);
  const scoreBefore = player.points;
  if (result.correct) changeScore(state, player, question.correctPoints);
  const scoreAfter = player.points;
  const awarded = scoreAfter - scoreBefore;
  state.history.push({ playerId, questionId: question.id, ...result, awarded });
  Object.assign(state.quiz, result, { awarded, scoreBefore, scoreAfter });
  state.screen = 'feedback';
}
