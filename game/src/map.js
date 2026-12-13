// Seeded randomness and the branching spire map.
// A run is 12 floors: rows of nodes wired to the row above, the boss alone
// on top. Node kinds decide what screen opens when the player climbs there.

export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  const next = () => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
  return {
    next,
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    chance: (p) => next() < p,
    shuffle(arr) {
      const a = [...arr];
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    },
  };
}

export const NODE_INFO = {
  battle: { icon: '⚔', label: 'Battle' },
  elite:  { icon: '💀', label: 'Elite — relic reward' },
  rest:   { icon: '🔥', label: 'Rest site' },
  shop:   { icon: '🪙', label: 'Merchant' },
  event:  { icon: '❓', label: 'Mystery' },
  treasure:{ icon: '💎', label: 'Treasure' },
  boss:   { icon: '👑', label: 'The Ember Tyrant' },
};

const ROWS = 12;
const COLS = 5;

function nodeKind(rng, row) {
  if (row === 0) return 'battle';
  if (row === ROWS - 2) return 'rest';
  if (row === 5) return rng.chance(0.6) ? 'treasure' : 'battle';
  const roll = rng.next();
  if (row >= 3 && roll < 0.16) return 'elite';
  if (roll < 0.30) return 'event';
  if (roll < 0.42) return 'rest';
  if (roll < 0.54) return 'shop';
  return 'battle';
}

export function generateMap(rng) {
  const rows = [];
  for (let r = 0; r < ROWS; r++) {
    if (r === ROWS - 1) {
      rows.push([{ id: 'boss', row: r, col: 2, kind: 'boss', next: [], done: false }]);
      continue;
    }
    const count = r === 0 ? 3 : rng.int(2, 4);
    const cols = rng.shuffle([0, 1, 2, 3, 4]).slice(0, count).sort((a, b) => a - b);
    rows.push(cols.map((col) => ({
      id: `n${r}-${col}`, row: r, col, kind: nodeKind(rng, r), next: [], done: false,
    })));
  }
  // Wire each node to one or two nodes in the row above, then make sure
  // every node above has at least one path leading into it.
  for (let r = 0; r < ROWS - 1; r++) {
    const above = rows[r + 1];
    for (const node of rows[r]) {
      const sorted = [...above].sort(
        (a, b) => Math.abs(a.col - node.col) - Math.abs(b.col - node.col));
      node.next = [sorted[0].id];
      if (sorted[1] && rng.chance(0.55)) node.next.push(sorted[1].id);
    }
    for (const up of above) {
      const linked = rows[r].some((n) => n.next.includes(up.id));
      if (!linked) {
        const nearest = [...rows[r]].sort(
          (a, b) => Math.abs(a.col - up.col) - Math.abs(b.col - up.col))[0];
        nearest.next.push(up.id);
      }
    }
  }
  return { rows, currentId: null };
}

export function reachableNodes(map) {
  if (!map.currentId) return map.rows[0];
  const flat = map.rows.flat();
  const current = flat.find((n) => n.id === map.currentId);
  return current.next.map((id) => flat.find((n) => n.id === id)).filter(Boolean);
}

export function nodeById(map, id) {
  return map.rows.flat().find((n) => n.id === id);
}
