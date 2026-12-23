// Pixel art drawn as text, one character per pixel ('.' is empty).
// Imp parts are the left half only (8 of 16 columns) and get mirrored.
//   b body   d body shade   h horn   w white   p dark
const HEAD = {
  4: '....bbbb',
  5: '...bbbbb',
  6: 'b.bbbbbb',
  7: 'bbbbbbbb',
  8: '.bbbbbbb',
  9: '..bbbbbb',
  10: '..bbbbbb',
  11: '..bbbbbb',
  12: '...ddddd',
  13: '....bbbb',
  14: '..bbbbbb',
  15: '..bdbbbb',
};

const HORNS = {
  tall: { 0: '..h.....', 1: '..h.....', 2: '..hh....', 3: '...hh...', 4: '...hh...' },
  curled: { 1: '.hh.....', 2: 'hh......', 3: 'hhh.....', 4: '.hhh....', 5: '..hh....' },
  stubby: { 2: '....h...', 3: '...hh...', 4: '...hhh..' },
  crown: { 1: '.......h', 2: '...h...h', 3: '...hh.hh', 4: '...hhhhh' },
};

const EYES = {
  angry: { 7: '...w....', 8: '...www..', 9: '...wpw..' },
  round: { 7: '...www..', 8: '...wpw..', 9: '...www..' },
  cyclops: { 7: '.....www', 8: '.....wwp', 9: '.....www' },
  sleepy: { 8: '...ppp..', 9: '...www..' },
};

const MOUTHS = {
  grin: { 11: '....wpwp' },
  fangs: { 11: '....pppp', 12: '....wddd' },
  small: { 11: '......pp' },
};

export const TRAITS = {
  color: ['red', 'blue', 'violet', 'orange', 'bone'],
  horns: Object.keys(HORNS),
  eyes: Object.keys(EYES),
  mouth: Object.keys(MOUTHS),
  tile: ['warm', 'cool', 'dusk'],
};

export const PROPS = {
  gamepad: ['.ppppppp.', 'ppwpppppp', 'pwwwprprp', 'ppwpppppp', 'ppp...ppp', 'pp.....pp'],
  trophy: ['ggggggggg', 'g.ggggg.g', 'g.ggggg.g', '.ggggggg.', '...ggg...', '....g....', '..ggggg..'],
  heart: ['.rr...rr.', 'rrrr.rrrr', 'rrrrrrrrr', '.rrrrrrr.', '..rrrrr..', '...rrr...', '....r....'],
};

// Neighbouring pixels of one colour become a single wide rectangle.
export function toRuns(rows) {
  return rows.flatMap((row, y) =>
    [...row.matchAll(/([^.])\1*/g)].map(match => ({ x: match.index, y, width: match[0].length, code: match[1] })));
}

export function impRows({ horns, eyes, mouth }) {
  const layers = [HEAD, HORNS[horns], EYES[eyes], MOUTHS[mouth]];
  return Array.from({ length: 16 }, (_, y) => {
    const half = Array.from({ length: 8 }, (_, x) =>
      layers.reduce((pixel, layer) => (layer[y] && layer[y][x] !== '.' ? layer[y][x] : pixel), '.'));
    return [...half, ...half.toReversed()].join('');
  });
}

const pick = list => list[Math.floor(Math.random() * list.length)];
export const randomImp = () =>
  Object.fromEntries(Object.entries(TRAITS).map(([trait, options]) => [trait, pick(options)]));
