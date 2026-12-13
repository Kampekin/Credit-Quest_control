import { RULES } from './config.js';
// Each player's scores use the same horizontal axis, in order of changes at the table.
export function changeScore(state, player, amount, rules = RULES) {
  const next = Math.min(rules.maxPoints, Math.max(0, player.points + amount));
  if (next === player.points) return;
  player.points = next;
  player.scoreHistory.push([++state.scoreChanges, next]);
}
export function adjustPoints(state, id, amount, rules = RULES) {
  const player = state.players.find((p) => p.id === id);
  if (state.screen !== 'board' || !player || player.finished) return;
  changeScore(state, player, amount, rules);
}
export function recordGoal(state, id, rules = RULES) {
  const player = state.players.find((p) => p.id === id);
  if (state.screen !== 'board' || !player || player.finished || player.points !== rules.maxPoints)
    return false;
  player.finished = true;
  state.finishOrder.push(id);
  return rules.isFinished(state.players, state.finishOrder);
}
