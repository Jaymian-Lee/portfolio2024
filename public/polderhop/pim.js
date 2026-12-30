import { umbrella, bead } from './rain.js';
const { sin, cos, round, floor, abs, sqrt } = Math;
const ink = '#201932',
  lime = '#b5e759',
  leaf = '#68b740',
  cream = '#fff0c8',
  gold = '#ffc03d',
  teal = '#227d8e',
  wood = '#773d41',
  coral = '#ff7753';
export function merchant(canvas) {
  const c = canvas.getContext('2d');
  function box(x, y, w, h, color) {
    c.fillStyle = color;
    c.fillRect(round(x), round(y), round(w), round(h));
  }
  function line(x, y, end, bottom, width, color) {
    const n = Math.max(abs(x - end), abs(y - bottom), 1);
    for (let i = 0; i <= n; i++)
      box(x + ((end - x) * i) / n, y + ((bottom - y) * i) / n, width, width, color);
  }
  function disc(x, y, r, color) {
    for (let i = -r; i <= r; i++) {
      const w = round(sqrt(r * r - i * i));
      box(x - w, y + i, 2 * w + 1, 1, color);
    }
  }
  function sparkle(x, y) {
    box(x - 2, y, 5, 1, cream);
    box(x, y - 2, 1, 5, cream);
    box(x, y, 1, 1, '#fff');
  }
  function background(t) {
    const g = c.createLinearGradient(0, 0, 0, 76);
    g.addColorStop(0, '#bf7490');
    g.addColorStop(0.63, '#ffb170');
    g.addColorStop(0.8, '#ffdd8a');
    g.addColorStop(1, '#393662');
    box(0, 0, 180, 90, g);
    disc(135, 45, 11, '#fff3b3');
    for (let i = 0; i < 15; i++) {
      const x = ((i * 49 + t * 1.1) % 218) - 35;
      box(x, 7 + ((i * 19) % 34), 8 + (i % 6) * 5, 1 + (i % 3), '#ffdfa56a');
    }
    // A mill on the far bank and a glimmering stripe of canal.
    for (let i = 0; i < 24; i++) box(32 - i * 0.21, 36 + i, 6 + i * 0.44, 1, '#65364c');
    for (let i = 0; i < 4; i++) {
      const a = t * 0.45 + (i * Math.PI) / 2;
      line(34, 40, 34 + cos(a) * 15, 40 + sin(a) * 15, 1, ink);
      line(34 + cos(a) * 5, 40 + sin(a) * 5, 34 + cos(a) * 14, 40 + sin(a) * 14, 2, '#633548');
    }
    for (let i = 0; i < 18; i++) {
      const h = 4 + ((i * 17) % 11);
      box(i * 11, 60 - h, 11, h, '#713c52');
      for (let j = 0; j < 5; j++) box(i * 11 + j, 60 - h - j, 11 - j * 2, 1, '#51334e');
      for (const k of [3, 7]) box(i * 11 + k, 62 - h, 1, 3, i % 2 ? gold : ink);
    }
    box(0, 59, 180, 22, '#31617b');
    for (let i = 0; i < 63; i++)
      box(
        ((i * 37) % 180) + sin(t + i) * 4,
        60 + ((i * 7) % 16),
        (i % 7) + 2,
        1,
        i % 3 ? '#7fa4ad' : '#f3a978',
      );
    for (let i = 0; i < 16; i++) box(132 + sin(t * 2 + i * 31) * 6, 60 + i, 6 + (i % 3) * 3, 1, '#ffd583');
    // Timber frame and a string of lights.
    for (const x of [0, 169]) {
      box(x, 0, 11, 80, ink);
      box(x + 1, 0, 8, 80, wood);
      box(x + 2, 0, 2, 80, '#b56348');
    }
    for (let i = 0; i < 180; i++) {
      const y = round(3 + 7 * abs(sin((i * Math.PI) / 85)));
      box(i, y, 1, 1, ink);
      if (i % 14 === 7) {
        box(i - 1, y, 3, 3, ink);
        disc(i, y + 4, 2, gold);
        box(i - 1, y + 3, 2, 2, cream);
        if (sin(i + t * 2) > 0.78) sparkle(i, y + 4);
      }
    }
    for (const x of [15, 164]) {
      box(x, 0, 1, 22, ink);
      box(x - 3, 20, 7, 3, ink);
      box(x - 5, 23, 11, 14, ink);
      box(x - 4, 24, 9, 11, '#ff9142');
      box(x - 2, 25, 5, 9, cream);
      box(x - 1, 37, 3, 2, ink);
      const g = c.createRadialGradient(x, 29, 1, x, 29, 13 + sin(t * 4));
      g.addColorStop(0, '#fff69c9c');
      g.addColorStop(1, '#ffad3d00');
      box(x - 16, 13, 32, 32, g);
    }
  }
  function paint(t, age, pose, look) {
    const talking = age < 1.6;
    const waving = age < 2 && ['hello', 'wave', 'dance'].includes(pose);
    const dance = pose === 'dance' && age < 3;
    const bob = round(sin(t * 3) + (dance ? 3 * sin(age * 12) : 0));
    background(t);
    if (dance) {
      for (let i = 0; i < 51; i++) {
        const y = (age * 85 + i * 13) % 92;
        const x = (i * 37 - y * 0.15 + 180) % 180;
        box(x, y, 1, 4, '#c7ffffc9');
      }
    }
    const tip = round(68 + sin(t * 2) * 2 + (dance ? sin(age * 10) * 6 : 0));
    const capY = 7 + bob;
    line(tip, capY, 74, 70, 3, ink);
    line(tip + 1, capY, 75, 70, 1, cream);
    umbrella(box, tip, capY, 39);
    for (let i = 0; i < 3; i++) {
      const f = (t * 0.65 + i * 0.37) % 1;
      if (f < 0.78) bead(box, tip + (i === 0 ? -37 : i === 1 ? 36 : -22), capY + 25 + 60 * f * f);
    }
    c.save();
    c.translate(95 + round(sin(t * 2) * (dance ? 4 : 1)), 45 + bob);
    // Oilskin with a lapel and a blue water-drop pin.
    box(-14, 12, 29, 21, ink);
    box(-13, 13, 27, 19, gold);
    box(-3, 16, 6, 16, '#e78a26');
    box(0, 16, 1, 16, cream);
    box(-12, 16, 25, 4, teal);
    bead(box, 8, 20);
    for (const side of [-1, 1]) {
      const handY = side === 1 && waving ? 1 + round(sin(age * 12) * 3) : 22;
      const handX = side === 1 && waving ? 25 + round(sin(age * 9) * 3) : side * 20;
      line(side * 10 - 4, 18, handX - 4, handY - 2, 9, ink);
      line(side * 10 - 3, 19, handX - 3, handY - 1, 7, gold);
      disc(handX, handY, 5, ink);
      disc(handX, handY, 4, lime);
      for (let f = -1; f <= 1; f++) {
        const x = handX + 3 * f;
        box(x - 1, handY - 6, 3, 5, ink);
        box(x, handY - 5, 1, 4, leaf);
      }
    }
    // Round cheeks and shiny eyes. Look at the pointer while chatting.
    const r = [11, 15, 17, 18, 19, 20, 20, 20, 20, 20, 20, 19, 18, 17, 16, 14, 11, 7];
    r.forEach((v, i) => {
      box(-v, i - 1, v * 2, 1, ink);
      if (i > 0 && i < 17) box(-v + 1, i - 1, v * 2 - 2, 1, i < 11 ? lime : i < 13 ? leaf : '#f2f28b');
    });
    for (const s of [-1, 1]) {
      const x = 10 * s;
      disc(x, -3, 9, ink);
      disc(x, -3, 8, lime);
      box(x - 7, 1, 14, 5, lime);
      const wink = t % 4.7 > 4.51 || (s === 1 && age < 0.72 && pose === 'wink') || dance;
      if (wink) {
        box(x - 5, -2, 10, 2, ink);
        box(x - 4, -3, 8, 1, ink);
      } else {
        disc(x, -3, 6, ink);
        disc(x, -3, 5, cream);
        disc(x + look, -3, 4, ink);
        box(x + look - 2, -6, 3, 3, '#ffffff');
        box(x + look + 1, -2, 1, 1, '#91ceff');
      }
      box(14 * s - 3, 6, 6, 3, '#ff9369');
      box(14 * s - 2, 6, 2, 1, cream);
      box(3 * s, 4, 1, 1, '#397b45');
    }
    box(-7, 7, 2, 2, ink);
    box(5, 7, 2, 2, ink);
    const open = dance || (talking && sin(age * 24) > -0.25);
    box(-5, 8, 10, open ? 4 : 2, ink);
    if (open) {
      box(-4, 11, 8, 2, ink);
      box(-3, 11, 6, 2, '#ff8262');
    }
    if (pose === 'wave' && age < 1.5) {
      const y = round(-age * 10);
      for (let j = 0; j < 4; j++) box(29 + j, y + j, 8 - 2 * j, 1, '#ff4468');
      box(29, y - 2, 3, 2, '#ff4468');
      box(34, y - 2, 3, 2, '#ff4468');
    }
    c.restore();
    // Counter with a glass jar of drops and a pot of tulips.
    box(0, 76, 180, 14, ink);
    box(0, 77, 180, 2, '#ffcb76');
    box(0, 79, 180, 6, '#ac5841');
    box(0, 85, 180, 1, '#582e3c');
    box(0, 86, 180, 4, wood);
    for (let i = 0; i < 13; i++) box(5 + i * 14, 81 + (i % 3), 7, 1, wood);
    box(25, 60, 21, 17, ink);
    box(26, 61, 19, 15, '#99ececa1');
    box(27, 65, 17, 10, '#2774af');
    for (let i = 0; i < 3; i++) bead(box, 30 + 5 * i, 67 - sin(t * 2 + i) * 1.5);
    box(27, 57, 17, 4, ink);
    box(28, 58, 15, 2, '#db8855');
    box(27, 62, 2, 6, cream);
    if (sin(t * 3) > 0.32) sparkle(43, 63);
    for (let i = 0; i < 3; i++) {
      const x = 142 + 7 * i,
        y = 52 - (i % 2) * 6;
      box(x - 1, y + 4, 2, 15, '#256049');
      box(x - 4, y, 9, 7, ink);
      box(x - 3, y + 1, 7, 6, i === 1 ? gold : coral);
      box(x - 2, y - 2, 2, 7, '#ffde87');
      box(x + 2, y - 2, 2, 7, i === 1 ? gold : coral);
    }
    box(137, 65, 25, 12, ink);
    box(138, 66, 23, 10, teal);
    box(139, 67, 21, 2, '#6fedcf');
    if (pose === 'gift' || pose === 'tip')
      for (let i = 0; i < 8; i++)
        if (age < 2.8) sparkle(41 + ((i * 17) % 102), 21 + ((i * 33) % 50) + sin(age * 6 + i) * 4);
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const dialog = canvas.closest('dialog');
  let since = performance.now(),
    last = 0,
    pose = 'hello',
    look = 0,
    frame;
  function tick(now) {
    if (!canvas.isConnected || !dialog.open) return;
    if (now - last > 60) {
      last = now;
      paint(now / 1000, (now - since) / 1000, pose, look);
    }
    if (!reduced.matches) frame = requestAnimationFrame(tick);
  }
  function react(next) {
    since = performance.now();
    pose = next;
    cancelAnimationFrame(frame);
    paint(reduced.matches ? 0 : since / 1000, 0.08, pose, 0);
    if (!reduced.matches) frame = requestAnimationFrame(tick);
  }
  canvas.onpointermove = (e) => {
    look = round(4 * (e.offsetX / canvas.clientWidth - 0.5));
  };
  canvas.onpointerleave = () => {
    look = 0;
  };
  dialog.addEventListener('close', () => cancelAnimationFrame(frame), { once: true });
  react('hello');
  return react;
}
