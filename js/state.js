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
        pastPapers: 0,
        exempt: false,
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
  const results = await Promise.all(
    state.finishOrder.map(async (id) => {
      const player = state.players.find((p) => p.id === id);
      return {
        id,
        color: player.color,
        points: player.points,
        name: await state.vault.open(player.secret)
      };
    })
  );
  discard(state);
  state.results = results;
  state.screen = 'results';
}
