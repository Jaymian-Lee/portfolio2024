// Coordinates are in Koos' original 64 × 80 pixel grid.
const ink = '#241c32',
  pearl = '#fff7d4',
  gold = '#ffbd30',
  rose = '#ff5782',
  cyan = '#75f4ff',
  blue = '#3454ab',
  violet = '#8650df',
  mint = '#55efad',
  red = '#ed4141';
const { sin, cos, round, floor, abs } = Math;
const rainbow = [red, '#ff912a', gold, mint, cyan, '#5e85ff', '#cf70ff'];
const cloth = {
  melon: ['#ff9682', '#ff5462', '#dc304b', '#98274d', '#611c40'],
  delft: ['#fffee9', '#d6f1ff', '#92bcff', '#537edb', '#2d419b'],
  bee: ['#fff59b', '#ffd742', '#ffb829', '#e67f23', '#aa4b31'],
  arcade: ['#7733b2', '#472475', '#30216b', '#1d1b51', '#161337'],
  glass: ['#fffaff95', '#9df6ff45', '#74b5ff60', '#7ba8ef86', '#72cfeaab'],
  shroom: ['#ff955d', '#ff4b3b', '#db243a', '#ad2539', '#651e38'],
  aurora: ['#107682', '#175372', '#242962', '#291949', '#1a173e'],
  cosmos: ['#614eb7', '#393181', '#292060', '#231748', '#160e38'],
  gold: ['#fffba8', '#ffd13b', '#efa117', '#b65813', '#813115'],
  phoenix: ['#ffeb66', '#ff8a24', '#fb481e', '#bb1c37', '#701e40'],
};
export function weave(id, x, y, u, shade, base) {
  if (!cloth[id]) return base;
  const d = Math.hypot(u, (y - 16) / 20);
  if (id === 'melon') {
    if (d > 0.77) return d > 0.91 ? '#207b50' : d > 0.83 ? '#9ae754' : pearl;
    if (abs(((x + 33 + floor(y / 7) * 4) % 8) - 4) < 1.1 && y % 7 < 3) return ink;
  }
  if (id === 'bee' && [10, 21, 30].some((a) => abs(y - a - u * u * 4) < 3))
    return shade > 1 ? ink : '#563141';
  if (id === 'delft' && (abs(u) > 0.71 || y > 29 || y < 6)) return (x + y) % 5 ? blue : cyan;
  if (id === 'shroom') {
    if (y > 26 + abs(u) * 3) return shade > 2 ? '#fabe90' : pearl;
    if (Math.hypot(((x + 42 + floor(y / 12) * 7) % 14) - 7, (y % 12) - 6) < (y < 12 ? 3 : 4)) return pearl;
  }
  if (id === 'arcade' && abs(y - 25 - u * u * 4) < 2) return y % 2 ? rose : cyan;
  if (id === 'gold' && (abs(u) > 0.73 || abs(u) < 0.32)) shade = Math.max(0, shade - 1);
  if (id === 'phoenix' && y > 20 + 5 * cos(16 * u)) return abs(u) < 0.2 ? pearl : gold;
  if (id === 'glass' && abs(u) > 0.85) return x > 0 ? '#abccfb' : pearl;
  return cloth[id][shade];
}
function star(b, x, y, color, r = 2) {
  b(x - r, y, r * 2 + 1, 1, color);
  b(x, y - r, 1, 2 * r + 1, color);
  b(x, y, 1, 1, pearl);
}
function orb(b, x, y, r, color, fill) {
  for (let i = -r; i <= r; i++) {
    const w = round(Math.sqrt(r * r - i * i));
    b(x - w, y + i, 2 * w + 1, 1, color);
    if (w && abs(i) < r) b(x - w + 1, y + i, 2 * w - 1, 1, fill);
  }
  b(x - 1, y - r + 1, 1, 1, pearl);
}
export function canopy({ box: b, stamp }, id, { t, level, boost, sad }) {
  const speed = t * (boost ? 2 : 1);
  switch (id) {
    case 'delft':
      for (let i = 0; i < 11; i++) b(29 - (i >> 2), 16 + i, 7 + (i >> 2) * 2, 1, blue);
      b(31, 22, 3, 5, ink);
      b(25, 27, 15, 2, blue);
      for (let j = 0; j < 4; j++) {
        const a = (j * Math.PI) / 2 + speed * 0.65;
        for (let r = 1; r <= 10; r++) b(32 + sin(a) * r, 15 + cos(a) * r, r > 4 ? 2 : 1, r > 4 ? 2 : 1, ink);
      }
      b(31, 14, 3, 3, gold);
      break;
    case 'bee':
      for (const side of [-1, 1]) {
        const x = 32 + side * 22;
        orb(b, x + side * 2, 16 + sin(speed * 12) * 3, 5, ink, '#d8fbff');
        b(x - 2, 18, 5, 2, '#90cbf7');
        b(30 + side * 6, 14, 3, 4, ink);
        b(30 + side * 6, 14, 1, 1, pearl);
        b(30 + side * 11, 17, 4, 2, rose);
      }
      break;
    case 'arcade':
      b(25, 8, 14, 15, ink);
      b(24, 10, 16, 11, ink);
      stamp('heart', 28, 12);
      if (boost || sin(t * 5) > 0) {
        b(26, 9, 12, 1, cyan);
        b(26, 21, 12, 1, rose);
      }
      for (let i = 0; i < 4; i++)
        b(15 + i * 9, 26, 4, 1 + round(1 + sin(t * 8 + i)), rainbow[(level + i) % 7]);
      break;
    case 'glass':
      for (let i = 0; i < 5; i++)
        orb(
          b,
          21 + i * 5 + sin(speed + i) * 3,
          26 - ((speed * 4 + i * 7) % 17),
          2 + (i % 3),
          i % 2 ? cyan : pearl,
          '#70ddff28',
        );
      for (let i = 0; i < 13; i++) b(39 - i, 6 + i, 3, 1, '#fffeff75');
      b(42, 10, 2, 6, pearl);
      break;
    case 'aurora':
      for (let i = -18; i < 19; i++) {
        const y = 15 + sin(i * 0.18 + speed * 2) * 4 + sin(i * 0.4 - speed) * 2;
        b(32 + i, y - 5, 1, 11, '#5ceebb35');
        b(32 + i, y, 1, 6, '#5ceebb80');
        b(32 + i, y + 4, 1, 2, mint);
        b(32 + i, y + 7, 1, 2, '#cf76ff');
      }
      break;
    case 'cosmos':
      for (let i = 0; i < 36; i++) {
        const a = i * 0.85 + speed * 0.6,
          r = i * 0.42;
        b(32 + r * cos(a), 17 + sin(a) * r * 0.55 - r * cos(a) * 0.32, 2, 1, i % 3 ? violet : rose);
      }
      orb(b, 32, 17, 6, '#d48cff', violet);
      for (let i = -12; i <= 12; i++) b(32 + i, 19 - i * 0.35, 1, 2, cyan);
      orb(b, 32 + cos(speed) * 16, 17 + sin(speed) * 8, 2, pearl, gold);
      break;
    case 'gold':
      orb(b, 32, 17, 11, '#a95715', '#fff18a');
      orb(b, 32, 17, 9, gold, '#e58212');
      for (let i = 0; i < 9; i++)
        b(28 + i, 14 + Math.min(i % 4, 4 - (i % 4)), 1, 6 - Math.min(i % 4, 4 - (i % 4)), pearl);
      b(28, 21, 9, 1, pearl);
      for (let j = 0; j < 23; j++) {
        const x = 17 + ((t * 15) % 39) - j * 0.48;
        if (x >= 18 && x < 46) b(x, j + 7, 3, 1, '#fffde68f');
      }
      break;
    case 'phoenix':
      for (const side of [-1, 1])
        for (let i = 0; i < 14; i++) {
          const h = 4 + round(abs(sin(i * 1.1 + speed * 6)) * 5) + round(boost * 6);
          b(32 + side * (15 + i), 24 - i * 0.5 - h, 2, h, red);
          b(32 + side * (15 + i), 25 - i * 0.5 - h / 2, 2, round(h / 2), gold);
        }
      break;
  }
  if (['gold', 'cosmos', 'glass', 'aurora', 'shroom', 'arcade'].includes(id)) {
    for (let j = 0; j < 7; j++)
      if (sin(speed * 3 + j * 8) > 0.22)
        star(b, 17 + ((j * 13) % 31), 9 + ((j * 5) % 16), pearl, 1 + (j % 2));
  }
  if (!boost || sad) return;
  // The rarer the answer, the larger the halo and the more particles.
  for (let i = 0; i < level * 3; i++) {
    const phase = (t * 1.6 + i * 0.37) % 1;
    const x = 32 + (i % 2 ? -1 : 1) * (18 + phase * 10),
      y = 8 + ((i * 7) % 29) + (id === 'gold' ? 1 : -1) * phase * 10;
    if (id === 'glass') orb(b, x, y, 2, cyan, '#ffffff25');
    else if (id === 'gold') orb(b, x, y, 2, '#c76715', gold);
    else if (id === 'melon') b(x, y, 2, 3, ink);
    else star(b, x, y, level === 6 ? gold : rainbow[(level + i) % 7], i % 3);
  }
}
const scarves = {
  daisy: [rose, pearl],
  captain: [blue, pearl],
  pirate: [ink, red],
  dj: [violet, cyan],
  wizard: [violet, gold],
  astro: [blue, cyan],
  king: ['#a42558', gold],
  sakura: [rose, '#ffcbf0'],
};
export const scarf = (id) => scarves[id] || ['#bf313b', '#ff6441'];
function flower(b, x, y, color) {
  b(x - 1, y - 4, 3, 9, color);
  b(x - 4, y - 1, 9, 3, color);
  b(x - 3, y - 3, 7, 7, color);
  b(x - 1, y - 1, 3, 3, gold);
  b(x - 1, y - 1, 1, 1, pearl);
}
export function costume({ box: b }, id, { t, boost, level }) {
  const bob = sin(t * 6) * (boost ? 2 : 1);
  switch (id) {
    case 'sakura':
      for (let i = 0; i < 6; i++)
        b(14 + i * 2 + sin(t + i) * 2, -11 + ((t * 6 + i * 4) % 18), 2, 2, '#ffaecf');
      flower(b, -10, -6, rose);
      flower(b, 10, -6, rose);
      flower(b, 4, -8 + bob, '#ffd1ee');
      break;
    case 'daisy':
      b(-12, -8, 2, 7, mint);
      flower(b, -12, -8 + bob, pearl);
      break;
    case 'captain':
      b(-10, -11, 20, 6, ink);
      b(-12, -10, 24, 4, ink);
      b(-11, -9, 22, 3, pearl);
      b(-9, -10, 18, 4, pearl);
      b(-9, -6, 18, 2, blue);
      b(-7, -5, 14, 1, ink);
      b(-2, -8, 5, 1, gold);
      b(0, -10, 1, 5, gold);
      break;
    case 'pirate':
      b(-11, -8, 22, 3, ink);
      b(-10, -8, 20, 2, red);
      b(-13, -6, 4, 3, red);
      for (let i = 0; i < 5; i++) b(-9 + i * 4, -7, 1, 1, pearl);
      b(2, -5, 10, 6, ink);
      b(3, 1, 8, 1, ink);
      b(6, -4, 3, 2, '#64416a');
      orb(b, 13, 4 + bob, 2, gold, ink);
      break;
    case 'dj':
      b(-12, -10, 24, 3, ink);
      b(-12, -9, 24, 1, cyan);
      for (const side of [-1, 1]) {
        b(side * 13 - 2, -8, 5, 9, ink);
        b(side * 15 - 3, -5, 6, 9, ink);
        b(side * 15 - 2, -4, 4, 7, violet);
        b(side * 15 - 1, -3, 2, 4, rainbow[floor(t * 5 + level) % 7]);
        const y = -5 - ((t * 8 + side * 5 + 10) % 10);
        b(21 * side, y, 1, 6, cyan);
        b(21 * side, y, 3, 2, cyan);
        b(21 * side - 2, y + 5, 3, 2, rose);
      }
      break;
    case 'wizard':
      for (let i = 0; i < 11; i++) {
        const w = 1 + i * 0.7;
        b(-w + 4 - i * 0.38, i - 14, round(w * 2), 1, ink);
        b(-w + 5 - i * 0.38, i - 14, round(w * 2) - 1, 1, violet);
      }
      b(-11, -6, 22, 2, ink);
      b(-10, -6, 20, 1, gold);
      star(b, 5, -12 + bob, gold);
      break;
    case 'astro':
      for (let j = -11; j <= 9; j++) {
        const r = round(17 * Math.sqrt(1 - (j / 12) ** 2));
        b(-r, j, r * 2, 1, '#6adaff2b');
        for (const s of [-1, 1]) b(r * s - 1, j, 2, 1, cyan);
      }
      b(-7, -12, 14, 2, pearl);
      b(-15, -6, 4, 2, pearl);
      b(16, -9, 1, 8, ink);
      orb(b, 16, -10, 2, ink, sin(t * 7) > 0 ? rose : cyan);
      break;
    case 'king':
      for (let i = 0; i < 17; i++) {
        const h = round(7 - abs(sin((i * Math.PI) / 8)) * 4);
        b(i - 8, -h - 5, 1, h + 1, ink);
        b(i - 8, -h - 4, 1, h, gold);
      }
      b(-8, -6, 17, 1, pearl);
      b(-1, -9, 3, 3, red);
      star(b, 8 * round(sin(t * 2)), -11, pearl, 2);
      break;
  }
  if (boost && id && id !== 'koos') star(b, -16, -11 + bob, level === 6 ? gold : cyan, 2);
}
export function gondola({ box: b }, id, { t, boost, sad, level }) {
  if (!id || id === 'reed') return;
  const speed = t * (boost ? 2 : 1);
  const palette = {
    flowers: '#17786b',
    clog: gold,
    aquarium: '#2189bd',
    cloud: pearl,
    rocket: '#94aade',
    treasure: '#a45225',
    rainbow: violet,
    ufo: '#513a88',
  };
  for (let i = 0; i < 10; i++) {
    const w = 14 - floor(i * i * 0.055);
    b(-w, i, w * 2, 1, ink);
    b(1 - w, i, w * 2 - 2, 1, id === 'rainbow' ? rainbow[i % 7] : palette[id]);
  }
  b(-12, 1, 24, 1, pearl);
  switch (id) {
    case 'clog':
      for (let i = 0; i < 8; i++) {
        b(-22 + i, i - 1, 11, 3, ink);
        b(-20 + i, i, 10, 2, gold);
      }
      b(-18, 4, 30, 2, red);
      b(-15, 6, 26, 1, pearl);
      star(b, 5, 4, pearl, 1);
      break;
    case 'flowers':
      for (let i = -2; i <= 2; i++) {
        const x = i * 7 + sin(t * 4 + i);
        b(x, 2, 1, 7, mint);
        b(x - 2, 6, 2, 1, '#9bde40');
        b(x - 2, 2, 5, 3, rainbow[i + 2]);
        for (let j = -2; j <= 2; j += 2) b(x + j, 1, 1, 2, rainbow[i + 2]);
      }
      break;
    case 'cloud':
      for (let i = -2; i <= 2; i++) orb(b, i * 6, 4 + sin(t * 3 + i), 5, '#8dcffa', pearl);
      if (sad) for (let i = -3; i <= 3; i++) b(5 * i, 7 + ((speed * 18 + i + 5) % 4), 1, 2, cyan);
      break;
    case 'aquarium': {
      for (let i = -2; i <= 2; i++) b(i * 5, 7 + sin(t * 4 + i), 2, 3, mint);
      const x = sin(speed * 2) * 7,
        y = 4 + sin(t * 5);
      b(x - 2, y, 5, 3, gold);
      b(x + 1, y, 1, 1, ink);
      b(x - 4, y, 2, 3, red);
      b(x + 3, y - 2, 1, 1, pearl);
      break;
    }
    case 'rocket':
      for (const side of [-1, 1]) {
        b(side * 13 - 3, -2, 6, 9, ink);
        b(side * 13 - 2, -1, 4, 6, red);
        b(side * 13 - 2, 6, 4, round(3 + sin(t * 14) + boost * 3), cyan);
        b(side * 13 - 1, 6, 2, 3, pearl);
      }
      orb(b, 0, 5, 3, blue, cyan);
      break;
    case 'ufo':
      b(-19, 2, 38, 5, ink);
      b(-17, 3, 34, 3, '#9b72dc');
      for (let i = -3; i <= 3; i++)
        b(i * 5 - 1, 3, 3, 2, sad ? red : rainbow[(i + 7 + floor(speed * 6) + level) % 7]);
      break;
    case 'treasure':
      for (let i = -3; i <= 3; i++) orb(b, i * 3, 2 + sin(speed * 6 + i), 2, '#de7622', gold);
      for (let i = -1; i <= 1; i++) b(i * 10 - 1, 4, 3, 6, gold);
      b(-2, 4, 5, 4, gold);
      b(0, 5, 1, 2, ink);
      star(b, 6, -1 + sin(t * 4), pearl);
      break;
    case 'rainbow':
      for (let i = -1; i <= 1; i += 2)
        for (let j = 0; j < 4; j++)
          b(i * (13 + j * 3), sin(speed * 5 + j) * 2 + 3, 2, 3, rainbow[(j + level) % 7]);
      break;
  }
}
