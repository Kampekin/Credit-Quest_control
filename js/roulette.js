// Keep a neighbor visible on each side of the selected row, even with one category.
export function reelRows(genres, index) {
  const length = genres.length;
  const stop = length * 3 + index + 1;
  return {
    stop,
    rows: Array.from({ length: stop + 2 }, (_, i) => genres[(i + length - 1) % length])
  };
}

export function spinReel(reel, stop, duration) {
  // Both the row and the offset use the same responsive CSS length.
  reel.style.transitionDuration = duration + 'ms';
  reel.getBoundingClientRect();
  reel.style.transform = 'translateY(calc(var(--row-height) * -' + (stop - 1) + '))';
}
