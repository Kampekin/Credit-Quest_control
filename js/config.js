export const RULES = Object.freeze({
  minimumPlayers: 3,
  maximumPlayers: 6,
  initialPoints: 0,
  maxPoints: 124,
  pointStep: 2,
  nameLimit: 20,
  swipeDistance: 60,
  rouletteDuration: 2700,
  feedbackDuration: 10000,
  isFinished: (players, finishOrder) => finishOrder.length === players.length
});
export const COLORS = [
  ['blue', 'Blue'],
  ['green', 'Green'],
  ['purple', 'Purple'],
  ['orange', 'Orange'],
  ['rose', 'Rose'],
  ['indigo', 'Indigo']
];
