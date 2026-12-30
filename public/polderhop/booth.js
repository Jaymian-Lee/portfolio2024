import { umbrella, bead } from './rain.js';
// The shop shares the canal's pixel grid and camera. Only its hit area lives in the DOM.
const { sin, cos, round, floor, min, max } = Math;
const ink = '#201d36',
  plum = '#41283e',
  wood = '#874344',
  oak = '#bf6851',
  sun = '#ffb758',
  cream = '#ffedbd',
  red = '#d14838',
  teal = '#30636a';
const letters = [
  [17, 17, 17, 21, 21, 21, 10],
  [7, 2, 2, 2, 2, 2, 7],
  [17, 25, 25, 21, 19, 19, 17],
  [17, 18, 20, 24, 20, 18, 17],
  [31, 16, 16, 30, 16, 16, 31],
  [16, 16, 16, 16, 16, 16, 31],
];
function surface() {
  const c = document.createElement('canvas');
  return c.getContext('2d');
}
export function shopBoat(ctx) {
  const art = surface(),
    boat = surface();
  art.canvas.width = 120;
  art.canvas.height = 80;
  let x, depth, length, height, button, room;
  function layout(width, heightPx, shore) {
    const sx = innerWidth / width,
      sy = innerHeight / heightPx;
    button = document.querySelector('.stall');
    const menu = document.querySelector('.menu')?.getBoundingClientRect();
    const space = menu?.left ?? (innerWidth - 384) / 2;
    // Keep the hull above the menu on narrow screens, beside it on wider ones.
    room = space / sx;
    const small = space < 90 || (space < 210 && menu?.top > shore * sy + innerHeight * 0.11);
    const span = small
      ? min(innerWidth * 0.273, innerHeight * 0.38, 190)
      : min(innerWidth * 0.184, innerHeight * 0.39, space * 0.74);
    length = round(max(48, span / sx));
    height = round((length * 2) / 3);
    x = round((small ? 0.157 * width : min(width * 0.19, (space * 0.51) / sx)) - length / 2);
    depth = round(
      small
        ? min(heightPx * 0.193, (menu?.top ?? innerHeight * 0.72) / sy - shore - height * 0.38)
        : heightPx * 0.235,
    );
    depth = max(6, depth);
    if (x + length > space / sx && menu && menu.top / sy < shore + depth + 5) {
      depth = max(3, floor(menu.top / sy - shore - 5));
    }
    boat.canvas.width = length;
    boat.canvas.height = height;
    boat.imageSmoothingEnabled = false;
    const world = ctx.canvas.parentElement;
    world.style.setProperty('--boat-left', x * sx + 'px');
    world.style.setProperty('--boat-width', length * sx + 'px');
    world.style.setProperty('--boat-height', height * sy + 'px');
    world.style.setProperty('--boat-waterline', (shore + depth) * sy + 'px');
  }
  function mooring(t, water, y) {
    // A fixed wooden piling, with slack in the line as the hull rises and falls.
    if (x < 14) return;
    const left = max(6, round(x * 0.49)),
      base = water + depth + 3;
    const mark = (x, y, w, h, c) => {
      ctx.fillStyle = c;
      ctx.fillRect(round(x), round(y), w, h);
    };
    const distance = round(x + length * 0.08 - left);
    for (let i = 0; i < distance; i++) {
      const p = i / distance;
      const v = (base - 16) * (1 - p) + (y - height * 0.24) * p + sin(p * Math.PI) * min(distance * 0.28, 12);
      mark(left + i, v, 1, 2, ink);
      mark(left + i, v, 1, 1, '#e5a165');
    }
    mark(left - 4, base - 23, 8, 24, ink);
    mark(left - 3, base - 22, 5, 21, '#513346');
    mark(left + 1, base - 22, 2, 20, wood);
    mark(left - 4, base - 23, 8, 2, oak);
    mark(left - 2, base - 24, 5, 1, sun);
    for (let i = 0; i < 3; i++) mark(left - 5, base - 18 + i * 2, 10, 1, i === 0 ? cream : '#e59350');
    for (let i = 1; i < 17; i++) {
      mark(left - 3 + sin(t * 2 + i * 4) * i * 0.25, base + i, 7, 1, i % 3 ? '#1e213597' : '#934d465e');
    }
    mark(left - 7 + sin(t * 2) * 2, base, 14, 1, '#ffdea6b5');
  }
  function duck(t, y) {
    if (room - x - length < 39) return;
    const u = x + length + 19 + round(sin(t * 0.45) * 9),
      v = y + round(5 + sin(t * 2.35));
    const dir = cos(t * 0.45) > 0 ? 1 : -1;
    const mark = (a, b, w, h, c) => {
      ctx.fillStyle = c;
      ctx.fillRect(u + (dir > 0 ? a : -a - w), v + b, w, h);
    };
    mark(-13, 1, 23, 1, '#ffe6b37c');
    mark(-15, 3, 7, 1, '#fff6bb70');
    mark(-6, -2, 12, 3, ink);
    mark(-7, -3, 13, 2, '#684450');
    mark(-4, -3, 6, 2, '#ecd096');
    mark(2, -7, 5, 5, '#123b40');
    mark(3, -7, 3, 2, '#398764');
    mark(5, -6, 1, 1, cream);
    mark(7, -5, 3, 2, sun);
    mark(2, -3, 4, 1, cream);
    mark(-5, 2, 10, 2, '#1d283c88');
    mark(2, 5, 4, 2, '#193d4688');
  }
  function draw(t, water, theme) {
    if (!length || water + depth - height > ctx.canvas.height) return;
    const active = button?.isConnected && button.matches(':hover,:focus-visible');
    const y = water + depth + round(sin(t * 1.6) * length * 0.009 + sin(t * 3) * 0.33);
    const box = (x, y, w, h, color) => {
      art.fillStyle = color;
      art.fillRect(round(x), round(y), round(w), round(h));
    };
    const gleam = (a, b, r) => {
      const g = art.createRadialGradient(a, b, 0, a, b, r);
      g.addColorStop(0, '#ffb23993');
      g.addColorStop(1, '#ff842100');
      box(a - r, b - r, 2 * r, 2 * r, g);
    };
    art.clearRect(0, 0, 120, 80);
    // A mast and pennant string tied to the cabin.
    box(106, 14, 2, 49, ink);
    box(106, 15, 1, 44, oak);
    box(105, 13, 4, 3, ink);
    for (let i = 0; i < 12; i++) {
      const v = round(sin(t * 5 - i * 0.45) * i * 0.12);
      box(108 + i, 16 + v, 1, 8 - floor(i * 0.62), i < 3 ? cream : theme.accent);
    }
    for (let i = 0; i < 28; i++) {
      const v = round(14 + i * 0.28 + sin((i / 27) * Math.PI) * 9);
      box(80 + i, v, 1, 1, ink);
      if (i % 7 < 5)
        box(80 + i, v + 1, 1, 5 - 2 * Math.abs((i % 7) - 2), [red, cream, '#4272a3', sun][floor(i / 7)]);
    }
    // Cabin planks, panelling and a warm, backlit shop window.
    box(17, 24, 75, 40, ink);
    box(19, 31, 71, 31, wood);
    for (let i = 0; i < 7; i++) box(19, 36 + i * 4, 71, 2, '#633245');
    box(25, 34, 59, 23, plum);
    box(28, 38, 53, 18, '#cf663c');
    for (let i = 0; i < 5; i++) {
      box(29 + i * 10, 39, 9, 16, i % 2 ? '#f89948' : '#ffb94e');
      box(30 + i * 10, 42, 1, 9, '#ffdf84');
    }
    box(28, 44, 53, 1, wood);
    box(22, 33, 3, 25, oak);
    box(22, 33, 1, 24, sun);
    box(83, 33, 3, 25, '#502f40');
    // Canvas awning with shaped scallops.
    for (let j = 0; j < 14; j++) {
      const margin = floor((13 - j) * 0.7);
      box(10 + margin, 21 + j, 89 - margin * 2, 1, ink);
      if (j)
        for (let k = 0; k < 9; k++) {
          const dx = (85 - margin * 2) / 9;
          const a = round(k * dx),
            b = round((k + 1) * dx);
          box(
            12 + margin + a,
            21 + j,
            b - a,
            1,
            k % 2 ? (j < 11 ? '#ffdda0' : '#e79b65') : j < 11 ? theme.shade : '#552d43',
          );
        }
    }
    for (let i = 0; i < 9; i++) {
      const u = 11 + i * 9.5;
      box(u, 35, 10, 3, ink);
      box(u + 1, 38, 8, 2, ink);
      box(u + 1, 34, 9, 3, i % 2 ? '#ffc383' : theme.shade);
      box(u + 2, 37, 7, 1, i % 2 ? '#e79659' : '#942d36');
      if (theme.season === 'winter') {
        box(u+1,33,9,2,'#d7f6ff');
        box(u+2,35,2,2+i%3,'#b3def4');
      }
      if (theme.night) {
        box(u+5,38,1,3,ink);
        box(u+4,40,3,3,sin(t*3+i)>0 ? cream : sun);
      }
    }
    // Pim keeps the umbrella open, even under the awning.
    const tip = 39 + round(sin(t * 2) * (active ? 2 : 1));
    for (let i = 0; i < 22; i++) box(tip + i * 0.23, 31 + i, 2, 1, ink);
    umbrella(box, tip, 29, 18);
    // Shopkeeper peeks over the counter and waves at passing pilots.
    const blink = t % 4.5 > 4.28;
    const hop = active ? round(2 + sin(t * 6) * 2) : round(sin(t * 2) * 0.75);
    box(44, 47 - hop, 20, 11, ink);
    box(45, 48 - hop, 18, 9, '#8dc755');
    for (const a of [46, 56]) {
      box(a, 43 - hop, 7, 7, ink);
      box(a + 1, 44 - hop, 5, 6, '#bde967');
      box(a + 1, 45 - hop, 5, 4, blink ? '#91c657' : cream);
      box(a + 2, 46 - hop, 3, blink ? 1 : 3, ink);
    }
    box(51, 51 - hop, 1, 1, ink);
    box(56, 51 - hop, 1, 1, ink);
    box(52, 52 - hop, 4, 1, ink);
    box(47, 51 - hop, 3, 1, '#ff9065');
    box(58, 51 - hop, 3, 1, '#ff9065');
    if (active) {
      for (let i = 0; i < 6; i++) box(62 + i, 52 - i, 3, 3, '#64933c');
      box(66 + sin(t * 10) * 2, 44, 5, 5, '#c6eb63');
    }
    box(42, 51 - hop, 5, 4, ink);
    box(43, 51 - hop, 3, 3, '#bde967');
    // Counter, water drops and tulips.
    box(21, 55, 66, 5, ink);
    box(20, 55, 68, 2, '#ffd280');
    box(21, 57, 66, 2, oak);
    for (const a of [29, 36]) bead(box, a, 47 + sin(t * 3 + a));
    for (const [a, b] of [
      [72, 55],
      [6, 61],
      [91, 61],
    ]) {
      box(a - 1, b - 5, 11, 6, plum);
      box(a, b - 4, 9, 4, teal);
      for (let i = 0; i < 3; i++) {
        const u = a + i * 3,
          v = b - 10 + (i % 2) * 2;
        box(u + 1, v, 1, b - v - 4, '#578742');
        box(u, v, 3, 4, i === 1 ? '#ffc14a' : '#ee4347');
        box(u, v, 1, 2, '#ffbc74');
      }
    }
    // Lamps on the portico and bow, with soft light over neighbouring pixels.
    for (const a of [20, 87, 107]) {
      const v = a === 107 ? 41 : 39;
      box(a - 1, v - 1, 2, 4, ink);
      box(a - 4, v + 2, 8, 10, ink);
      box(a - 3, v + 3, 6, 7, sun);
      gleam(a, v + 6, 10 + sin(t * 3 + a) * 1.6);
      box(a - 2, v + 4, 4, 5, cream);
    }
    // Dark painted hull with copper rub rail, red waterline and a life ring.
    for (let j = 0; j < 20; j++) {
      const inset = floor(j * j * 0.037);
      box(1 + inset, 60 + j, 118 - 2 * inset, 1, ink);
      if (j > 0 && j < 19)
        box(
          3 + inset,
          60 + j,
          114 - 2 * inset,
          1,
          j === 1
            ? cream
            : j < 4
              ? oak
              : j < 7
                ? '#367379'
                : j < 14
                  ? '#254054'
                  : j === 14
                    ? '#ee8c50'
                    : '#a43836',
        );
    }
    for (let j = 0; j < 5; j++) {
      box(34 + j * 12, 68, 5, 4, ink);
      box(35 + j * 12, 68, 3, 3, sun);
    }
    for (const a of [23, 96]) {
      for (let j = -7; j <= 7; j++) {
        const r = round(Math.sqrt(49 - j * j));
        box(a - r, 68 + j, 2 * r + 1, 1, ink);
        if (r > 0) box(a - r + 1, 68 + j, 2 * r - 1, 1, Math.abs(j) < 3 || Math.abs(j) > 5 ? red : cream);
        if (Math.abs(j) <= 3) {
          const d = round(Math.sqrt(9 - j * j));
          box(a - d, 68 + j, 2 * d + 1, 1, ink);
        }
      }
    }
    boat.clearRect(0, 0, length, height);
    boat.drawImage(art.canvas, 0, 0, length, height);
    // Hand-letter the wooden sign at the actual resolution so it stays legible.
    const size = length >= 110 ? 2 : 1;
    const left = round(length * 0.45 - 16.5 * size),
      top = round(height * 0.14);
    const mark = (a, b, w, h, c) => {
      boat.fillStyle = c;
      boat.fillRect(left + a * size, top + b * size, w * size, h * size);
    };
    mark(-5, -2, 43, 11, ink);
    mark(-4, -3, 41, 13, ink);
    mark(-4, -2, 41, 11, '#854232');
    mark(-3, -2, 39, 1, '#ffbf72');
    mark(-3, -1, 39, 9, '#5e3034');
    mark(-3, 8, 39, 1, '#bd6743');
    for (const a of [-3, 35]) {
      mark(a, 3, 1, 1, sun);
    }
    let offset = 0;
    for (const glyph of letters) {
      const width = glyph === letters[1] ? 3 : 5;
      glyph.forEach((bits, j) => {
        for (let k = 0; k < width; k++)
          if (bits & (1 << (width - k - 1))) mark(offset + k, j, 1, 1, active ? '#fffbd5' : '#ffd584');
      });
      offset += width + 1;
    }
    ctx.drawImage(boat.canvas, x, y - height);
    // Reflect the same frame below the hull, broken by the canal's waves.
    const reach = min(ctx.canvas.height - y, round(height * 0.85));
    for (let d = 0; d < reach; d++) {
      const phase = sin(d * 3.4 + t * 2) + cos(d * 11 - t * 1.3);
      ctx.globalAlpha = (0.62 + 0.1 * phase) * (1 - d / reach);
      const src = height - 1 - floor(d * 1.1);
      if (src >= 0)
        ctx.drawImage(boat.canvas, 0, src, length, 1, x + round(phase * (0.8 + d * 0.065)), y + d, length, 1);
    }
    ctx.globalAlpha = 1;
    // Trails of lamplight break up in the ripples below the cabin.
    for (let i = 1; i < reach * 0.77; i += 2) {
      ctx.fillStyle = i % 6 === 1 ? '#ffcf7666' : '#ed935746';
      for (const lamp of [0.17, 0.73, 0.89]) {
        const width = round(length * (0.02 + 0.032 * Math.abs(sin(i + t * 2 + lamp))));
        ctx.fillRect(x + round(length * lamp + sin(i * 7 + t * 2) * 2 - width / 2), y + i, width, 1);
      }
    }
    for (let i = 0; i < 12; i++) {
      const a = x + (i % 2 ? 0.89 : 0.02) * length + sin(t * 1.4 + i * 8) * length * 0.064;
      ctx.fillStyle = i % 3 ? '#ffdd9c9c' : '#b5ebfdb3';
      ctx.fillRect(
        round(a),
        y + round((i / 12) ** 2 * height * 0.25),
        round(length * (0.05 + 0.04 * sin(t + i))),
        1,
      );
    }
    mooring(t, water, y);
    duck(t, y);
  }
  return { layout, draw };
}
