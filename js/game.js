import { RULES } from './config.js';
export function adjustPoints(state, id, amount, rules = RULES) {
  const player = state.players.find((p) => p.id === id);
  if (state.screen !== 'board' || !player || player.finished) return;
  player.points = Math.min(rules.maxPoints, Math.max(0, player.points + amount));
}
export function recordGoal(state, id, rules = RULES) {
  const player = state.players.find((p) => p.id === id);
  if (state.screen !== 'board' || !player || player.finished || player.points !== rules.maxPoints)
    return false;
  player.finished = true;
  state.finishOrder.push(id);
  return rules.isFinished(state.players, state.finishOrder);
}
