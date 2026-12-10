import { RULES } from './config.js';

export const formats = {
  choice: {
    options: (question) => question.choices.map((c) => ({ value: c.position, label: c.content })),
    accepts: (question, value) => question.choices.some((c) => c.position === value),
    judge: (question, value) => question.answer.index === value,
    correctText: (question) => question.choices.find((c) => c.position === question.answer.index)?.content
  }
};
export function beginQuiz(state, id) {
  if (state.screen !== 'board' || state.busy || !state.players.some((p) => p.id === id && !p.finished))
    return false;
  state.quiz = { playerId: id };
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
  const selected = draw.candidates[Math.floor(random() * draw.candidates.length)];
  const question = repository.question(selected.id);
  if (draw.recycled) state.used.clear();
  state.used.add(question.id);
  state.quiz.genre = draw.genres[draw.index];
  state.quiz.question = question;
  state.screen = 'question';
}
// Start the clock only after the question is on screen.
export function startQuestionClock(quiz, now = Date.now()) {
  quiz.deadline = quiz.question.timeLimitSeconds > 0 ? now + quiz.question.timeLimitSeconds * 1000 : null;
}

export function submitAnswer(state, value, now = Date.now()) {
  if (state.screen !== 'question') return false;
  const { playerId, question, deadline } = state.quiz;
  const timedOut = deadline != null && now >= deadline;
  const format = formats[question.type];
  if (!timedOut && !format.accepts(question, value)) return false;
  const correct = !timedOut && format.judge(question, value);
  const player = state.players.find((p) => p.id === playerId);
  const scoreBefore = player.points;
  const scoreAfter = Math.min(RULES.maxPoints, scoreBefore + (correct ? question.correctPoints : 0));
  const awarded = scoreAfter - scoreBefore;
  player.points = scoreAfter;
  state.history.push({
    playerId,
    questionId: question.id,
    value: timedOut ? null : value,
    correct,
    timedOut,
    awarded
  });
  Object.assign(state.quiz, { correct, timedOut, awarded, scoreBefore, scoreAfter });
  state.screen = 'feedback';
  return true;
}
