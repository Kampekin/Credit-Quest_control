import { COLORS, RULES } from './config.js';

export function isReversed(player, faceNear) {
  return !faceNear && player.seat.startsWith('top');
}

export function seatsFor(count) {
  return ['top', 'bottom'].flatMap((side, row) => {
    const length = row === 0 ? Math.floor(count / 2) : Math.ceil(count / 2);
    const labels = length === 1 ? ['Center'] : length === 2 ? ['Left', 'Right'] : ['Left', 'Center', 'Right'];
    return labels.map((label, index) => ({
      id: side + '-' + index,
      row,
      index,
      length,
      label: (row ? 'Near' : 'Far') + ' · ' + label
    }));
  });
}

export function makeDraft(count, previous = []) {
  const seats = seatsFor(count);
  const retained = previous.slice(0, count);
  const unused = (values, field) => values.filter((value) => !retained.some((p) => p[field] === value));
  const available = unused(
    COLORS.map(([color]) => color),
    'color'
  );
  const numbers = seats.map((_, index) => index + 1);
  const freeNumbers = unused(numbers, 'id');
  const seatIds = seats.map((seat) => seat.id);
  const freeSeats = unused(seatIds, 'seat');
  return seats.map((seat, i) => ({
    id: numbers.includes(previous[i]?.id) ? previous[i].id : freeNumbers.shift(),
    name: previous[i]?.name ?? 'Player ' + (i + 1),
    color: previous[i]?.color ?? available.shift(),
    seat: seatIds.includes(previous[i]?.seat) ? previous[i].seat : freeSeats.shift()
  }));
}

export function validatePlayers(players) {
  if (players.length < RULES.minimumPlayers || players.length > RULES.maximumPlayers)
    throw new Error('Choose 3–6 players.');
  const seats = seatsFor(players.length).map((s) => s.id);
  const unique = (key) => new Set(players.map((p) => p[key])).size === players.length;
  if (players.some((p) => !p.name.trim() || [...p.name.trim()].length > RULES.nameLimit))
    throw new Error('Enter a name of 1–20 characters for each player.');
  if (!unique('id') || players.some((p) => !Number.isInteger(p.id) || p.id < 1 || p.id > players.length))
    throw new Error('Choose a different number for each player.');
  if (!unique('seat') || players.some((p) => !seats.includes(p.seat)))
    throw new Error('Choose a different seat for each player.');
  if (!unique('color') || players.some((p) => !COLORS.some(([key]) => key === p.color)))
    throw new Error('Choose a different color for each player.');
}

// Keep both players valid when a number, seat or color is already in use.
export function exchange(players, id, key, value) {
  const player = players.find((p) => p.id === id);
  const other = players.find((p) => p[key] === value);
  if (other) other[key] = player[key];
  player[key] = value;
}
