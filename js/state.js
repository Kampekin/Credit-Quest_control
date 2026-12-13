import { createVault } from './crypto.js';
import { validatePlayers } from './player.js';
import { RULES } from './config.js';

export function newState() {
  return {
    screen: 'title',
    faceNear: false,
    draft: [],
    players: [],
    finishOrder: [],
    scoreChanges: 0,
    used: new Set(),
    history: [],
    quiz: null,
    vault: null,
    results: [],
    busy: false
  };
}
export function discard(state) {
  state.vault?.dispose();
  for (const player of state.players) {
    player.secret.bytes.fill(0);
    player.secret.iv.fill(0);
  }
  for (const player of [...state.draft, ...state.results]) player.name = '';
  Object.assign(state, newState());
}

export async function createSession(draft, faceNear = false) {
  validatePlayers(draft);
  const next = newState();
  next.faceNear = faceNear;
  next.vault = await createVault();
  try {
    for (const { id, name, color, seat } of draft) {
      next.players.push({
        id,
        color,
        seat,
        secret: await next.vault.seal(name.trim()),
        points: RULES.initialPoints,
        scoreHistory: [[0, RULES.initialPoints]],
        pastPapers: 0,
        papersCollected: 0,
        exemptions: 0,
        aiDraws: 0,
        aiWins: 0,
        finished: false
      });
    }
    next.screen = 'board';
    return next;
  } catch (error) {
    discard(next);
    throw error;
  }
}
export async function finishSession(state) {
  const finishers = state.finishOrder.map((id) => state.players.find((p) => p.id === id));
  const unfinished = state.players.filter((p) => !p.finished).sort((a, b) => b.points - a.points);
  const results = await Promise.all(
    [...finishers, ...unfinished].map(async (player, index) => {
      return {
        id: player.id,
        rank: player.finished ? index + 1 : null,
        color: player.color,
        points: player.points,
        scoreHistory: player.scoreHistory,
        aiDraws: player.aiDraws,
        aiWins: player.aiWins,
        skips: player.aiWins - player.exemptions,
        papersCollected: player.papersCollected,
        papersUsed: player.papersCollected - player.pastPapers,
        name: await state.vault.open(player.secret)
      };
    })
  );
  discard(state);
  state.results = results;
  state.screen = 'results';
}
