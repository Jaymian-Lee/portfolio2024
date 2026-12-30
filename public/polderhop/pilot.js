import { weave, canopy, scarf, costume, gondola } from './outfits.js';
// Koos and his balloon share a 64 by 80 pixel grid. Parts move in whole
// pixels so the face stays readable even when the sprite is only 100px tall.
const ink = '#241c32',
  pine = '#236454',
  leaf = '#59b956',
  lime = '#a4df56',
  sun = '#e5f87b',
  cream = '#ffefbc',
  white = '#fffae5',
  blush = '#ff926e',
  red = '#e84535',
  gold = '#ffbe49';
const { sin, round, PI } = Math;
const art = {
  heart: ['.##..##.', '#RR##RR#', '#RWRRRR#', '#RRRRRR#', '.#RRRR#.', '..#RR#..', '...##...'],
  question: ['.####.', '#YYYY#', '#Y##Y#', '.##YY#', '.#YY#.', '.#Y#..', '..#...', '.#Y#..', '..#...'],
  sweat: ['..#..', '.#B#.', '.#B#.', '#BBb#', '#BWb#', '.###.'],
  tulip: ['..Y..', 'Y.Y.Y', 'YYYYY', 'YYYYY', '.YYY.', '..Y..', 'Y.Y.Y', '.YYY.', '..Y..'],
  snow: ['....W....','.W..W..W.','..W.W.W..','...WWW...','WWWWWWWWW','...WWW...','..W.W.W..','.W..W..W.','....W....'],
  sun: ['....Y....','.Y.....Y.','...YYY...','..YYYYY..','Y.YYYYY.Y','..YYYYY..','...YYY...','.Y.....Y.','....Y....'],
  leaf: ['......YY.','...YYYYY.','..YYYYYY.','.YYYY.YY.','.YYY.YY..','.YY.YY...','..YYY....','.Y.......','Y........'],
  crown: ['....Y....','Y..YYY..Y','YY.YYY.YY','YYYYYYYYY','.YYYYYYY.','.YRYRYRY.','.YYYYYYY.'],
  star: ['....W....','...WWW...','...WWW...','WWWWWWWWW','.WWWWWWW.','..WWWWW..','..WW.WW..','.WW...WW.'],
  paw: ['.##.##.', '#LL#LL#', '#LLGLG#', '#GLGGL#', '.#####.'],
  hand: ['.#..#..', '#L##L##', '#LLGLG#', '#GLLLG#', '.GLLG#.', '..##...'],
};
const swatches = { '#': ink, R: red, W: white, Y: cream, L: lime, G: leaf, B: '#75dded', b: '#418bc3' };
function pen(c) {
  const box = (x, y, w, h, color) => {
    c.fillStyle = color;
    c.fillRect(round(x), round(y), w, h);
  };
  function stamp(name, x, y) {
    art[name].forEach((row, j) => {
      for (let i = 0; i < row.length; i++) if (row[i] !== '.') box(x + i, y + j, 1, 1, swatches[row[i]]);
    });
  }
  function rope(x, y, end, bottom) {
    for (let i = 0; i <= bottom - y; i++) {
      const left = x + ((end - x) * i) / (bottom - y);
      box(left, y + i, 2, 1, ink);
      if (i % 3 !== 0) box(left, y + i, 1, 1, '#c4854a');
    }
  }
  return { box, stamp, rope };
}

const fabric = new Map();
function makeCanopy(id) {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 40;
  const c = canvas.getContext('2d');
  const { box } = pen(c);
  // From the crown down to the burner. Shade each fabric gore separately.
  const widths = [
    6, 10, 13, 15, 16, 17, 18, 19, 20, 20, 21, 21, 22, 22, 22, 22, 22, 22, 22, 22, 21, 21, 21, 20, 20, 19, 18,
    17, 16, 15, 14, 13, 11, 10, 9, 8, 7, 6, 6,
  ];
  const orange = ['#ffba4d', '#ff8a2c', '#ed6028', '#bd3d2c', '#812a34'];
  const ivory = ['#fff9d8', '#ffedb3', '#ffc67e', '#e48c52', '#a65038'];
  for (let i = 0; i < widths.length; i++) {
    const r = widths[i],
      y = i + 1;
    if (id === 'glass') {
      box(32 - r, y, 1, 1, '#30567c');
      box(31 + r, y, 1, 1, '#30567c');
    } else box(32 - r, y, r * 2, 1, ink);
    if (!i || i === widths.length - 1) continue;
    const edge = Math.min(r - 1, widths[i - 1], widths[i + 1]);
    for (let x = -edge; x < edge; x++) {
      const u = (x + 0.5) / r,
        d = Math.abs(u),
        seam = d > 0.81 || d < 0.31;
      let shade = Number(u > -0.42) + Number(u > 0.48) + Number(i > 25) + Number(i > 33);
      if (u < -0.88) shade++;
      if ((d > 0.26 && d <= 0.32) || (d > 0.76 && d < 0.82)) shade++;
      if (i < 5 && u < 0.6) shade--;
      if (i > 22 && i < 26 && (x + y) % 3 === 0) shade++;
      shade = Math.max(0, Math.min(4, shade));
      box(32 + x, y, 1, 1, weave(id, x, y, u, shade, (seam ? orange : ivory)[shade]));
    }
  }
  box(28, 2, 7, 1, '#ffe692');
  box(17, 9, 2, 3, white);
  box(19, 7, 2, 2, white);
  box(16, 14, 2, 1, white);
  box(26, 37, 12, 3, ink);
  box(27, 37, 10, 1, '#b86a3b');
  box(28, 37, 5, 1, gold);
  return canvas;
}
function basket(c) {
  const { box } = pen(c);
  box(-13, 0, 26, 4, ink);
  box(-12, 4, 24, 4, ink);
  box(-11, 8, 22, 2, ink);
  box(-10, 10, 20, 1, ink);
  box(-11, 3, 22, 5, '#783836');
  box(-10, 8, 20, 1, '#753334');
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 5; col++) {
      const x = -10 + col * 4 + (row % 2);
      box(x, 4 + row * 2, 3, 1, col === 4 ? '#a85b32' : row === 0 ? '#eea44b' : '#cc763b');
    }
  }
  box(-12, 1, 24, 2, '#dc8140');
  box(-11, 1, 19, 1, '#ffca6c');
  for (const x of [-9, 7]) {
    box(x, 0, 2, 10, '#4c2832');
    box(x, 1, 1, 7, '#8e4a36');
    box(x, 1, 2, 2, '#efad52');
  }
  box(-3, 4, 6, 5, '#4c2832');
  box(-2, 4, 4, 4, '#ffb73d');
  box(-1, 5, 2, 2, cream);
}

function frog(c, { blink, look, down, expression }) {
  const { box } = pen(c);
  // Wide, rounded cheeks and a pale chin.
  const face = [8, 11, 13, 14, 14, 14, 13, 12, 10, 7];
  face.forEach((r, i) => {
    box(-r, i, 2 * r, 1, ink);
    if (i > 0 && i < 9) box(1 - r, i, 2 * r - 2, 1, i < 6 ? lime : leaf);
  });
  box(-9, 6, 18, 2, '#d7ef7a');
  box(-7, 8, 14, 1, '#afd960');
  box(-12, 3, 2, 1, sun);
  for (const side of [-1, 1]) {
    const x = 7 * side;
    // Raised eye sockets, with lids and pupil highlights on separate frames.
    [3, 4, 5, 6, 6, 6, 6, 6, 5].forEach((r, i) => {
      box(x - r, i - 7, r * 2, 1, ink);
      if (i) box(x - r + 1, i - 7, 2 * r - 2, 1, i < 3 ? sun : lime);
    });
    box(x - 4, -3, 8, 5, lime);
    box(x - 5, 0, 10, 3, lime);
    box(x - 4, -4, 8, 2, lime);
    const closed = blink || expression === 'cheer' || (expression === 'wink' && side === 1);
    if (closed) {
      box(x - 3, -1, 6, 1, ink);
      if (!blink) {
        box(x - 3, 0, 1, 1, ink);
        box(x + 2, 0, 1, 1, ink);
        box(x - 2, -2, 4, 1, ink);
      }
    } else {
      box(x - 3, -5, 6, 8, ink);
      box(x - 4, -4, 8, 6, ink);
      box(x - 2, -5, 4, 8, white);
      box(x - 3, -4, 6, 6, white);
      box(x - 4, -3, 8, 4, white);
      const px = x - 2 + look,
        py = -4 + down;
      box(px, py, 4, 5, ink);
      box(px, py, 1, 1, white);
      box(px + 1, py, 1, 1, white);
      box(px, py + 1, 1, 1, white);
      box(px + 2, py + 3, 1, 1, '#69515d');
    }
    box(x + side * 2 - 2, 3, 4, 2, blush);
    box(x + side * 2 - 2, 3, 1, 1, '#ffd397');
  }
  box(-2, 1, 1, 1, pine);
  box(1, 1, 1, 1, pine);
  if (expression === 'surprise') {
    box(-2, 4, 4, 4, ink);
    box(-1, 6, 2, 1, blush);
  } else if (expression === 'sad') {
    box(-2, 5, 4, 1, ink);
    box(-3, 6, 1, 1, ink);
    box(2, 6, 1, 1, ink);
  } else if (expression === 'cheer' || expression === 'wink') {
    box(-4, 4, 8, 2, ink);
    box(-3, 6, 6, 2, ink);
    box(-2, 6, 4, 2, blush);
  } else {
    box(-5, 3, 1, 1, ink);
    box(4, 3, 1, 1, ink);
    box(-4, 4, 2, 1, ink);
    box(2, 4, 2, 1, ink);
    box(-2, 5, 4, 1, ink);
  }
}

// Pure renderer, also used to export the small static site icons.
export function paintPilot(c, time = 0, action = 'idle', age = 0, look = 0, outfit = {}, level = 0) {
  c.clearRect(0, 0, 64, 80);
  const { box, stamp, rope } = pen(c);
  const lift = action === 'win' || action === 'rare';
  const big = action === 'rare',
    wave = action === 'wave' || action === 'hello';
  const gust = lift ? sin(age * PI) : 0;
  const sway = round(1.7 * sin(time * 1.6) + gust * 2);
  const x = 32 + sway;
  rope(14, 26, x - 11, 69);
  rope(48, 26, x + 10, 69);
  const burn = round(2 + sin(time * 8) + gust * 3);
  box(30, 44 - burn, 4, burn, '#f46325');
  box(31, 43 - burn, 2, burn + 1, gold);
  box(31, 42, 2, 2, white);
  box(29, 44, 6, 2, ink);
  const { balloon = 'tulip', pilot, basket: seat } = outfit;
  const fx = {
    t: time,
    level: lift ? level : 0,
    boost: gust > 0.01 ? gust : 0,
    sad: action === 'timeout' || action === 'miss',
  };
  if (!fabric.has(balloon)) fabric.set(balloon, makeCanopy(balloon));
  c.drawImage(fabric.get(balloon), 0, 0);
  if (balloon === 'tulip') {
    const motif = outfit.motif || 'tulip';
    stamp(motif, motif==='tulip'?30:28, 13);
  }
  canopy(pen(c), balloon, fx);
  const [dark, bright] = scarf(pilot);
  // Wind ripples across the three stripes independently of the basket swing.
  const flagX = round(48 + ((x + 10 - 48) * 10) / 43) + 1;
  for (let i = 0; i < 13; i++) {
    const y = round(35 + sin(time * 6 - i * 0.55) * Math.min(i * 0.28, 1.4));
    box(flagX + i, y, 1, 8, ink);
    box(flagX + i, y + 1, 1, 2, '#ec4743');
    box(flagX + i, y + 3, 1, 2, white);
    box(flagX + i, y + 5, 1, 2, '#4474ca');
  }
  c.save();
  c.translate(x, 68);
  const headY = -13 + round(0.6 * sin(time * 3) - gust * (big ? 2 : 1) + (action === 'timeout' ? 3 : 0));
  const headX = action === 'miss' ? round(2 * sin(age * PI * 6)) : 0;
  // A scarf trailing to port.
  for (let i = 0; i < 20; i++) {
    const y = round(headY + 9 + sin(time * 5 - i * 0.45) * i * 0.12 + gust * i * 0.34);
    box(-6 - i, y, 1, i > 17 ? 4 : 6, ink);
    box(-6 - i, y + 1, 1, i > 17 ? 2 : 4, dark);
    box(-6 - i, y + 1, 1, 2, bright);
    if (i === 15) box(-6 - i, y + 1, 1, 4, cream);
  }
  box(-9, -7, 18, 10, ink);
  box(-8, -6, 16, 8, leaf);
  box(-5, -6, 10, 8, cream);
  box(-10, headY + 7, 20, 5, ink);
  box(-9, headY + 8, 18, 3, dark);
  box(-8, headY + 9, 13, 1, bright);
  box(-10, headY + 8, 4, 4, '#bb313c');
  let expression = 'smile';
  if (action === 'miss' || action === 'hurry') expression = 'surprise';
  if (action === 'timeout') expression = 'sad';
  if (lift || action === 'wave') expression = 'cheer';
  if (action === 'hint' || action === 'hello') expression = 'wink';
  c.save();
  c.translate(headX, headY);
  frog(c, { blink: time % 4.2 > 4.04, look, down: action === 'type' ? 2 : lift ? -1 : 0, expression });
  costume(pen(c), pilot, fx);
  c.restore();
  if (!seat || seat === 'reed') basket(c);
  else gondola(pen(c), seat, fx);
  for (const side of [-1, 1]) {
    if ((wave && side === 1) || lift) {
      const swing = sin(age * PI * 6),
        px = side * round(17 + (wave ? 2 * swing : 0));
      const py = round(-10 - (wave ? 4 : gust * 7) + swing * 2);
      for (let i = 0; i <= 8; i++) {
        const armX = side * 9 + ((px - side * 9) * i) / 8,
          armY = -2 + ((py + 2) * i) / 8;
        box(armX - 2, armY - 2, 5, 5, ink);
      }
      for (let i = 0; i <= 8; i++)
        box(side * 9 + ((px - side * 9) * i) / 8 - 1, -3 + ((py + 2) * i) / 8, 3, 3, leaf);
      stamp('hand', px - 3, py - 3);
    } else stamp('paw', side * 8 - 3, -2);
  }
  if (action === 'wave') stamp('heart', -28, -22 - round(age * 12));
  if (action === 'miss') stamp('question', -25, -24 - round(age * 4));
  if (action === 'hurry' || action === 'timeout') stamp('sweat', 14, -17 + round(age * 5));
  if (big) {
    for (const side of [-1, 1]) {
      const sy = (side === 1 ? -17 : -28) + round(sin(age * PI * 5 + side) * 2),
        sx = side * 25;
      box(sx - 3, sy, 7, 1, cream);
      box(sx, sy - 3, 1, 7, cream);
      box(sx - 1, sy - 1, 3, 3, gold);
      box(sx, sy, 1, 1, white);
    }
  }
  c.restore();
}

export function pilotAnimator(button, outfit = () => ({})) {
  const c = button.querySelector('canvas').getContext('2d');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let home = true,
    action = 'idle',
    since = 0,
    duration = 0,
    last = 0,
    frame,
    reset;
  let visible = true,
    level = 0;
  function draw(now) {
    const t = reduced.matches ? 0 : now / 1000;
    const elapsed = Math.max(0, now - since);
    let pose = elapsed < duration ? action : 'idle';
    let phase = elapsed / (duration || 1);
    // Greet the player after the landing screen has settled.
    const greeting = (elapsed + 5500) % 8000;
    if (home && pose === 'idle' && !reduced.matches && greeting > 6500) {
      pose = 'hello';
      phase = (greeting - 6500) / 1500;
    }
    const glance = pose === 'idle' ? round(sin(t * 1.4) * 0.85) : 0;
    paintPilot(c, t, pose, reduced.matches ? 0.5 : phase, glance, outfit(), level);
  }
  function tick(now) {
    if (now - last > 65) {
      last = now;
      draw(now);
    }
    frame = requestAnimationFrame(tick);
  }
  function motion() {
    cancelAnimationFrame(frame);
    clearTimeout(reset);
    if (!visible) return;
    const now = performance.now();
    draw(now);
    if (!reduced.matches) frame = requestAnimationFrame(tick);
    else if (now < since + duration) reset = setTimeout(motion, since + duration - now + 10);
  }
  function react(pose, ms = 0, tier = 0) {
    level = tier;
    if (pose === 'home' || pose === 'ask') home = pose === 'home';
    action = pose;
    since = performance.now();
    duration = ms;
    motion();
  }
  button.onpointerdown = (e) => e.preventDefault();
  button.onclick = () => react('wave', 1500);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    motion();
  }).observe(button);
  reduced.addEventListener('change', motion);
  motion();
  return react;
}
