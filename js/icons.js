const paths = {
  orient: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 7v9m-4-4 4 4 4-4"/>',
  stop: '<rect x="5" y="5" width="14" height="14" rx="3"/>',
  book: '<path d="M3 5c4-1.5 6.5-.8 9 1.1C14.5 4.2 17 3.5 21 5v14c-4-1.5-6.5-.8-9 1.1C9.5 18.2 7 17.5 3 19zM12 7v13"/>',
  users:
    '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 4v2"/>',
  flag: '<path d="M5 21V4m0 1c5-5 9 4 15-1v10c-6 5-10-4-15 0"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  back: '<path d="M20 12H5m6-6-6 6 6 6"/>',
  tablet: '<rect x="2" y="5" width="20" height="14" rx="2.5"/><path d="M17.5 11v2"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 5v2"/>',
  quiz: '<rect x="5" y="3" width="15" height="17" rx="3"/><path d="M2 8v11a4 4 0 0 0 4 4m4-15a2.6 2.6 0 1 1 4.6 1.8c-1 .9-2.1 1.1-2.1 3m0 3h.01"/>',
  points:
    '<ellipse cx="10" cy="7" rx="7" ry="3.2"/><path d="M3 7v4c0 1.8 3.2 3.2 7 3.2m7-7v3M3 11v4c0 1.8 3.2 3.2 7 3.2"/><ellipse cx="16" cy="14" rx="5.5" ry="2.7"/><path d="M10.5 14v4c0 1.5 2.5 2.7 5.5 2.7s5.5-1.2 5.5-2.7v-4"/>',
  cap: '<path d="m2 9 10-5 10 5-10 5zM6 11v5c3 3 9 3 12 0v-5m4-2v7"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  trophy: '<path d="M7 3h10v5c0 4-2 6-5 6s-5-2-5-6zM7 5H3c0 5 2 7 5 7m9-7h4c0 5-2 7-5 7m-4 2v5m-4 2h8"/>'
};
export function icon(name) {
  return (
    '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">' +
    paths[name] +
    '</svg>'
  );
}
