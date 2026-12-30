import { shopBoat } from './booth.js';
import { landscape } from './landscape.js';
// The sky is one continuous pixel map. Render the terrain once per viewport,
// then move the camera and animate the sails, water, flock and stars separately.
export function panorama(canvas, initial) {
  let theme = initial,
    scenery;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const ctx = canvas.getContext('2d', { alpha: false });
  const shop = shopBoat(ctx);
  const map = document.createElement('canvas'),
    sky = map.getContext('2d');
  const { sin, cos, PI, round, floor, abs, sqrt } = Math;
  const tau = PI * 2,
    clamp = (x) => Math.min(1, Math.max(0, x));
  let w,
    h,
    top,
    bank,
    sun,
    millX,
    radius,
    seed,
    stars,
    frame,
    last = 0;
  let start = 0,
    from = 0,
    camera = 0,
    goal = 0;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = (a) => a[floor(random() * a.length)];
  let brush;
  function rect(x, y, width, height, color) {
    brush.fillStyle = color;
    brush.fillRect(round(x), round(y), round(width), round(height));
  }
  function line(x, y, X, Y, color) {
    const n = Math.max(abs(X - x), abs(Y - y), 1);
    for (let i = 0; i <= n; i++) rect(x + ((X - x) * i) / n, y + ((Y - y) * i) / n, 1, 1, color);
  }
  function disc(x, y, r, color) {
    for (let i = -floor(r); i <= r; i++) {
      const d = round(sqrt(r * r - i * i));
      rect(x - d, y + i, d * 2 + 1, 1, color);
    }
  }
  function glow(x, y, r, color) {
    const g = brush.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, color.slice(0, 7) + '00');
    rect(x - r, y - r, 2 * r, 2 * r, g);
  }

  // Multi-scale noise gives each bank of clouds a stepped, stippled edge.
  // Noise seeds are consumed in the original order so the skyline stays
  // identical. The clouds themselves are above the initial viewport.
  let cloudJob;
  function* cloudsLayer(level, depth, color, shade, scale, initialSeed) {
    const a = new Float32Array(65536);
    let s = initialSeed;
    for (let i = 0; i < a.length; i++) a[i] = (s = (s * 16807) % 2147483647) / 2147483647;
    const noise = (x, y) => {
      const i = (floor(x) + floor(y) * 256) & 65535;
      x -= floor(x);
      y -= floor(y);
      x *= x * (3 - 2 * x);
      y *= y * (3 - 2 * y);
      return (
        (a[i] * (1 - x) + a[(i + 1) & 65535] * x) * (1 - y) +
        (a[(i + 256) & 65535] * (1 - x) + a[(i + 257) & 65535] * x) * y
      );
    };
    const layer = document.createElement('canvas');
    const spread = depth * h;
    const origin = floor(top + level * h - spread * 1.25);
    layer.width = w;
    layer.height = Math.ceil(spread * 2.5) + 2;
    const painter = layer.getContext('2d');
    const pixels = painter.createImageData(w, layer.height);
    const rgba = (hex) =>
      hex
        .slice(1)
        .match(/../g)
        .map((pair) => parseInt(pair, 16));
    const light = rgba(color),
      dark = rgba(shade);
    for (let x = 0; x < w; x++) {
      if (x % 32 === 0) yield;
      const u = x / scale;
      const center = top + level * h + sin((x / h) * 4 + level * 3) * depth * h * 0.24;
      for (let y = -floor(spread); y <= spread; y++) {
        const v = 12 + (y / scale) * 2.7;
        const n =
          noise(u, v) * 0.56 +
          noise(u * 3, v * 3) * 0.26 +
          noise(u * 8, v * 8) * 0.13 +
          noise(u * 18, v * 18) * 0.05;
        const value = n - 0.41 - abs(y / spread) * 0.28 + ((x + y) % 2 === 0 ? 0.025 : -0.025);
        if (value <= 0) continue;
        const c = value > 0.14 && y < spread * 0.3 ? dark : light;
        const k = 4 * ((round(center + y) - origin) * w + x);
        pixels.data[k] = c[0];
        pixels.data[k + 1] = c[1];
        pixels.data[k + 2] = c[2];
        pixels.data[k + 3] = c[3] * Math.min(0.94, Math.ceil(value * 16) * 0.16);
      }
    }
    painter.putImageData(pixels, 0, 0);
    sky.drawImage(layer, 0, origin);
  }
  let cloudStride = 16807n;
  for (let i = 0; i < 16; i++) cloudStride = (cloudStride * cloudStride) % 2147483647n;
  function heavens() {
    const layers = [];
    function clouds(...params) {
      layers.push(cloudsLayer(...params, seed));
      // Skip the layer's 65536 PRNG steps in logarithmic time.
      seed = Number((BigInt(seed) * cloudStride) % 2147483647n);
    }
    const g = sky.createLinearGradient(0, 0, 0, bank);
    for (const [p, c] of [
      [0, '#080919'],
      [0.19, '#20122f'],
      [0.32, '#101427'],
      [0.46, '#101c36'],
      [0.6, '#23345a'],
      [0.71, theme.sky[0]],
      [0.8, theme.sky[1]],
      [0.87, theme.sky[2]],
      [0.945, theme.sky[3]],
      [1, theme.sky[4]],
    ])
      g.addColorStop(p, c);
    rect(0, 0, w, map.height, g);
    stars = [];
    for (let i = 0; i < (w * h) / 76; i++) {
      const x = random() * w,
        y = random() * (bank - 0.24 * h);
      sky.globalAlpha = clamp((bank - y) / h - 0.28) * (0.18 + random() * 0.68);
      rect(x, y, 1, 1, pick(['#fff9ce', '#a4cef9', '#c9bbff', '#fcf8ff']));
      if (i % 18 === 0) stars.push([x, y]);
    }
    sky.globalAlpha = 1;
    // A tilted spiral with two arms and a luminous central bulge.
    const gx = w * 0.76,
      gy = h * 0.49;
    glow(gx, gy, h * 0.41, '#a3589750');
    for (let i = 0; i < 13000; i++) {
      const d = random(),
        angle = d * 7 + PI * (i % 2) + random() ** 3 * 3;
      const a = cos(angle) * d * h * 0.34,
        b = sin(angle) * d * h * 0.1 + (random() - 0.5) * h * 0.034;
      sky.globalAlpha = random() * (1 - d * 0.8) * 0.83;
      rect(
        gx + a + b * 0.4,
        gy + b - a * 0.36,
        1,
        1,
        d < 0.18 ? '#fff5cd' : pick(['#84b3ff', '#e1badf', '#d293ed']),
      );
    }
    sky.globalAlpha = 1;
    glow(gx, gy, h * 0.1, '#ffd3c593');
    for (let i = 0; i < 2; i++) {
      const y0 = 1.96 - i * 0.3;
      for (let x = 0; x < w; x++) {
        const u = (x / h) * 7;
        const y = h * (y0 + 0.08 * sin(u * 0.8 + i) + 0.022 * cos(u * 3 + i) + 0.009 * sin(u * 6));
        const l = h * (0.12 + random() * 0.22 + 0.09 * sin(u));
        const opacity = (0.38 + 0.23 * sin(u * 2) + random() * 0.38) * (i ? 0.46 : 0.64);
        const c = sky.createLinearGradient(0, y - l, 0, y + 6);
        c.addColorStop(0, '#4de4cf00');
        c.addColorStop(0.8, i ? '#8f85ee99' : '#42e4c8ab');
        c.addColorStop(1, '#30febe00');
        sky.globalAlpha = opacity;
        rect(x, y - l, 1, l + 7, c);
      }
    }
    sky.globalAlpha = 1;
    const mx = 0.19 * w,
      my = 2.68 * h,
      r = h * 0.061;
    glow(mx, my, r * 3.4, '#ddeaff36');
    disc(mx, my, r, '#efe7cb');
    for (let i = 0; i < 50; i++) {
      const a = random() * tau,
        d = random() * r * 0.8;
      disc(mx + cos(a) * d, my + sin(a) * d, random() * r * 0.18, '#b7a3a344');
    }
    clouds(-3.48, 0.46, '#ad537b74', '#553e788f', h * 0.26);
    clouds(-2.87, 0.22, '#8596ff5e', '#583671a6', h * 0.21);
    clouds(-1.5, 0.27, '#9382b48a', '#373b71b3', h * 0.3);
    clouds(-0.98, 0.17, '#fbafb77d', '#6d59899e', h * 0.24);
    clouds(-0.57, 0.14, '#ffc39999', '#a55877ba', h * 0.22);
    const dusk = theme.night;
    const orb = bank - h * (dusk ? 0.12 : 0.073);
    glow(sun, orb, h * 0.52, dusk ? '#bcbaff52' : '#ffce658a');
    glow(sun, orb, h * 0.19, dusk ? '#fff1bb88' : '#fff37ac0');
    disc(sun, orb, h * 0.043, dusk ? '#fff1d3' : '#fffac4');
    if (dusk) {
      disc(sun - h * 0.014, orb - h * 0.013, h * 0.008, '#dbcadd');
      disc(sun + h * 0.019, orb + h * 0.008, h * 0.012, '#e8d9d4');
    }
    clouds(-0.32, 0.11, '#ffede880', theme.sky[1] + '91', h * 0.15);
    clouds(-0.19, 0.065, '#fff0df91', theme.sky[2] + '99', h * 0.15);
    for (let i = 0; i < w * 0.3; i++) {
      const y = bank - random() ** 2 * 0.21 * h;
      rect(random() * w, y, random() * h * 0.12, 1, pick(['#fff5c140', '#f38c7540']));
    }
    // Preserve the original paint order. Leave room for keyboard, input and
    // animation work between chunks, and discard obsolete resize jobs.
    const job = (cloudJob = layers);
    function drawClouds() {
      if (job !== cloudJob) return;
      const end = performance.now() + 4;
      do {
        if (job[0].next().done) job.shift();
      } while (job.length && performance.now() < end);
      if (job.length) setTimeout(drawClouds, 0);
      else if (reduced.matches) paint(0);
    }
    setTimeout(drawClouds, 0);
  }
  function windmill(x, y, r, far) {
    const ink = far ? '#945668' : '#28243b',
      dark = far ? ink : '#473147',
      light = far ? '#b16c67' : '#b26449';
    const base = y + 1.36 * r;
    for (let j = 0; j < 1.46 * r; j++) {
      const b = floor(r * 0.16 + j * 0.126);
      rect(x - b, y + j, 2 * b + 1, 1, dark);
      rect(x - b, y + j, b, 1, ink);
      rect(x + b - 2, y + j, 2, 1, light);
      if (!far && j % 3 === 0) rect(x - b, y + j, 2 * b + 1, 1, '#160f292f');
    }
    disc(x, y, r * 0.2, ink);
    rect(x - r * 0.23, y, r * 0.46, r * 0.1, ink);
    rect(x - 1, y + r * 0.25, 2, r * 0.12, '#ffc467');
    rect(x + 2, y + r * 0.68, 2, 3, '#ffdf7b');
    if (far) {
      for (let j = 0; j < 4; j++)
        line(x, y, x + r * cos((j * PI) / 2 - 0.45), y + r * sin((j * PI) / 2 - 0.45), ink);
      return;
    }
    for (let j = -1; j <= 1; j += 2) {
      line(x + j * r * 0.46, y + r * 0.96, x + j * r * 0.23, base - 0.5, ink);
      rect(x + j * r * 0.45, y + r * 0.82, 1, r * 0.14, ink);
    }
    rect(x - r * 0.46, y + r * 0.96, r * 0.95, 2, ink);
    rect(x - r * 0.46, y + r * 0.84, r * 0.95, 1, dark);
    rect(x - 3, base - r * 0.24, 6, r * 0.3, ink);
    rect(x - 2, base - r * 0.2, 3, 4, '#fda957');
  }
  function sails(x, y, r, t) {
    for (let i = 0; i < 4; i++) {
      const a = t * 0.22 + 0.55 + (i * PI) / 2,
        c = cos(a),
        s = sin(a);
      for (let j = 0; j <= r; j++) {
        const px = x + c * j,
          py = y + s * j;
        if (j > r * 0.27) {
          const width = r * 0.116;
          line(px, py, px - s * width, py + c * width, j % 3 === 0 ? '#372737' : '#764348');
          rect(px - s * width, py + c * width, 1, 1, '#362337');
          if (j > r * 0.43) line(px, py, px + s * r * 0.069, py - c * r * 0.069, '#e6a56c');
        }
        rect(px, py, 2, 2, '#241f35');
      }
    }
    disc(x, y, r * 0.1, '#282137');
    rect(x, y, 2, 2, '#e89854');
  }
  function house(x, y, size) {
    const b = floor(size * 0.45),
      roof = floor(size * 0.48);
    const wall = pick(['#573342', '#78404a', '#442f48', '#824b4e']);
    rect(x - b, y - size, b * 2, size, wall);
    rect(x + b, y - size, b * 0.7, size, '#26233a');
    for (let j = 0; j < roof; j++) {
      const edge = round(((j / roof) * b) / 2) * 2;
      rect(x - b + edge, y - size - j, 2 * b - edge, 1, '#251f36');
      rect(x - b + edge, y - size - j, 2 * (b - edge), 1, wall);
      rect(x - b + edge, y - size - j, 1, 1, '#eb9964');
      if (theme.season === 'winter') {
        rect(x - b + edge, y - size - j, 3, 1, '#e1faff');
        rect(x + b - edge, y - size - j, 2, 1, '#a5cbef');
        if (j === roof - 1) rect(x, y - size - j - 1, b + 1, 2, '#d7f0ff');
      }
    }
    rect(x - 2, y - size - roof, 4, 2, '#372539');
    rect(x + b, y - size - roof, 2, roof, '#2c2338');
    for (let j = 1; j <= 2; j++) {
      for (let k = -1; k <= 1; k++) {
        rect(
          x - 1 + k * b * 0.65,
          y - j * size * 0.43,
          2,
          size * 0.24,
          random() < 0.63 ? '#ffbf68' : '#251f36',
        );
      }
    }
    rect(x - b, y - size + 1, 1, size, '#b96c57');
  }
  function shore() {
    for (let i = 0; i < 3; i++) {
      const color = ['#ce806d', '#a05e65', '#6e455a'][i];
      const y = bank - (2 - i) * h * 0.011;
      for (let x = 0; x < w; x++) {
        const height = (0.65 + sin(x * 0.06 + i) * 0.3 + random() * 0.48) * h * 0.014;
        rect(x, y - height, 1, height + 12, color);
        if (random() < 0.055) rect(x, y - height * 1.65, 2, height * 1.65, color);
      }
    }
    windmill(0.87 * w, bank - 0.06 * h, 0.035 * h, true);
    windmill(0.26 * w, bank - 0.041 * h, 0.026 * h, true);
    const cx = w * 0.68;
    rect(cx - 6, bank - h * 0.04, 18, h * 0.04, '#764557');
    rect(cx - 2, bank - h * 0.088, 5, h * 0.09, '#764557');
    for (let i = -3; i <= 3; i++) line(cx + i, bank - h * 0.084, cx, bank - h * 0.131, '#664056');
    rect(cx, bank - h * 0.15, 1, h * 0.04, '#664056');
    rect(cx - 1, bank - h * 0.142, 3, 1, '#664056');
    rect(cx, bank - h * 0.079, 1, 3, '#ffda80');
    for (let x = 0; x < w; x++) {
      const edge = Math.max(0.31 - x / w, x / w - 0.72);
      if (edge > 0) {
        const y = bank - (0.018 + edge * 0.075 + sin(x * 0.19) * 0.007 + random() * 0.009) * h;
        rect(x, y, 1, bank - y + 1, '#3a2a43');
        if (random() < 0.085) {
          const size = (0.02 + random() * 0.085) * h;
          for (let j = 0; j < size; j++) {
            const l = sin((j / size) * PI) * size * 0.125 + random();
            rect(x - l, y - j, 2 * l, 1, '#36283f');
          }
        }
      }
    }
    scenery.trees(bank);
    windmill(millX, bank - radius * 1.56, radius, false);
    for (let x = w * 0.766; x < w; x += floor(h * 0.062) + 2)
      house(x, bank - h * 0.014, h * (0.05 + random() * 0.034));
    const flagX = 0.94 * w;
    rect(flagX, bank - 0.174 * h, 1, h * 0.16, '#2a2438');
    if (theme.effects.includes('orange')) rect(flagX, bank - 0.174 * h - 3, 21, 2, '#ff8118');
    ['#bf4040', '#ffedc8', '#39467b'].forEach((c, i) => rect(flagX, bank - 0.174 * h + i * 3, 14, 3, c));
    for (let i = 0; i < w; i++) {
      const d = Math.min(i, w - i) / w;
      if (d < 0.32) rect(i, bank - 1 - random() * (0.32 - d) * 0.064 * h, 1, h * 0.023, '#211f36');
    }
    rect(0, bank, w, 2, '#442e48');
    if (theme.season === 'winter') rect(0, bank - 1, w, 1, '#c7e9ff');
    scenery.bank(bank, true);
  }
  function foreground() {
    // Near-bank rushes and red tulips.
    for (let i = 0; i < w * 0.74; i++) {
      const x = random() * w,
        d = abs(x / w - 0.5) * 2;
      const y = map.height - (random() * 0.9 + 0.1) * h * (0.014 + 0.25 * d ** 5);
      const color = pick(['#0d192a', '#142637', '#101c2b']);
      const end = x + (random() - 0.5) * h * 0.056;
      line(x, map.height, end, y, color);
      if (i % 5 === 0) rect(end - 1, y - 5, 2, 7, '#151826');
      if (i % 13 === 0) scenery.plant(end, y, i);
    }
    scenery.bank(map.height);
  }
  let plants, trim;
  const reflection = document.createElement('canvas'),
    mirror = reflection.getContext('2d');
  function resize(force = false) {
    const pixel = Math.max(1.65, innerWidth / 760, Math.min(innerWidth / 310, innerHeight / 378));
    const width = round(innerWidth / pixel),
      height = round(innerHeight / pixel);
    if (!force && w === width && h === height) {
      shop.layout(w, h, bank - top);
      return;
    }
    w = canvas.width = width;
    h = canvas.height = height;
    top = 4 * h;
    bank = top + round(h * 0.56);
    sun = round(w * 0.32);
    millX = round(w * 0.14);
    radius = round(Math.min(h * 0.122, w * 0.125));
    ctx.imageSmoothingEnabled = false;
    reflection.width = w;
    reflection.height = h;
    map.width = w;
    map.height = top + h;
    seed = 14289;
    scenery = landscape(theme, w, h, { rect, line, disc, glow });
    brush = sky;
    heavens();
    shore();
    const water = sky.createLinearGradient(0, bank, 0, map.height);
    [0, 0.17, 0.58, 1].forEach((stop, i) => water.addColorStop(stop, theme.water[i]));
    rect(0, bank + 1, w, map.height - bank, water);
    for (let i = 0; i < w * 3; i++) {
      const distance = random() ** 1.5 * h * 0.44;
      rect(
        random() * w,
        bank + distance,
        random() * (3 + distance * 0.09),
        1,
        pick(['#17283f33', '#e9c7b428', '#fdb07322']),
      );
    }
    plants = document.createElement('canvas');
    plants.width = w;
    plants.height = h;
    brush = plants.getContext('2d');
    brush.translate(0, -top);
    foreground();
    trim = document.createElement('canvas');
    trim.width = w;
    trim.height = Math.ceil(h * 0.21);
    brush = trim.getContext('2d');
    scenery.garland(h * 0.1);
    brush = ctx;
    shop.layout(w, h, bank - top);
    paint(reduced.matches ? 0 : last * 0.001);
  }
  function waterline(y, t) {
    sails(millX, y - radius * 1.56, radius, t);
    const boat = w * 0.59 + sin(t * 0.033) * w * 0.09;
    line(boat, y, boat, y - h * 0.063, '#3c2b43');
    for (let i = 0; i < h * 0.041; i++) rect(boat + 1, y - h * 0.051 + i, i * 0.63 + 1, 1, '#ffe6ad');
    rect(boat - 5, y - 2, 14, 2, '#352438');
    rect(boat - 3, y, 10, 1, '#352438');
    if (y >= h) return;
    const depth = Math.min(h - y, Math.ceil(h * 0.36));
    mirror.drawImage(canvas, 0, y - depth, w, depth, 0, 0, w, depth);
    for (let i = 1; i < depth; i++) {
      const wiggle = sin(i * 4.85 + t * 1.2) + cos(i * 13 + t);
      const dx = round(wiggle * (0.6 + i * 0.041));
      ctx.globalAlpha = 0.6 * clamp(1 - i / (h * 0.32));
      if (ctx.globalAlpha > 0.005) ctx.drawImage(reflection, 0, depth - i, w, 1, dx, y + i, w, 1);
      ctx.globalAlpha = clamp(1 - i / (h * 0.36)) * 0.88;
      if (wiggle > -0.76) {
        const width = (sin(i * 2.53) + 1.4) * h * 0.022;
        rect(sun + dx * 3 - width / 2, y + i, width, 1, i % 4 ? '#ffe89a' : '#fffad1');
      }
    }
    ctx.globalAlpha = 1;
    shop.draw(t, y, theme);
    ctx.drawImage(plants, 0, y - round(h * 0.56));
  }
  function paint(t) {
    const offset = round(top * (1 - camera));
    ctx.drawImage(map, 0, offset, w, h, 0, 0, w, h);
    scenery.air(t, bank - offset);
    if (bank - offset < h + radius * 3) waterline(bank - offset, t);
    for (const [x, y] of stars) {
      const b = sin(t * 1.7 + x);
      if (y < offset || y > offset + h || b < 0) continue;
      ctx.globalAlpha = b * 0.84;
      rect(x - 1, y - offset, 3, 1, '#fcfff2');
      rect(x, y - offset - 1, 1, 3, '#fcfff2');
    }
    ctx.globalAlpha = 1;
    if (camera < 0.443 && !theme.night) {
      for (let i = 0; i < 9; i++) {
        const x = ((t * 4 + 0.67 * w + i * 7) % (w + 80)) - 40,
          y = round(0.367 * h + abs(i - 4) * 3 + sin(t + i) * 1.5 + (top - offset) * 0.33);
        const flap = round(sin(t * 4 + i) * 1.8);
        line(x - 2, y - flap, x, y, '#432c43');
        line(x, y, x + 2, y - flap, '#432c43');
      }
    } else {
      const k = (t / 6) % 1;
      if (k < 0.34) {
        const x = w * (0.12 + k),
          y = h * (0.26 + k * 0.8);
        for (let i = 0; i < 26; i++) {
          ctx.globalAlpha = (1 - i / 26) * sin((k / 0.34) * PI);
          rect(x - i, y - (i * 0.8 * h) / w, 1, 1, '#ffe2ac');
        }
        ctx.globalAlpha = 1;
      }
    }
    scenery.dust(ctx, t, top - offset);
    ctx.drawImage(trim, 0, 0);
    for (let i = 1; i < 24; i++) {
      const x = (i * 371 + sin(t * 0.4 + i) * 6) % w,
        y = (i * 763 + top - offset + cos(t * 0.55 + i) * 7) % h;
      ctx.globalAlpha = clamp(sin(t + i * 32)) * 0.84;
      rect(x, y, 1, 1, '#ffe196');
    }
    ctx.globalAlpha = 1;
  }
  let launch = 0;
  function burst(p) {
    const power = launch / 6,
      x = w / 2,
      y = h * 0.49;
    const hue = launch === 6 ? '#ffd352' : launch === 5 ? '#ffa3d8' : '#c7a2ff';
    const palette = ['#fff5cd', hue, '#fffef3', hue, theme.accent];
    const speed = clamp((p - 0.1) * 5) * clamp((0.88 - p) * 3);
    ctx.globalAlpha = speed * 0.9;
    // Nearer streaks cross the screen much faster than the distant stars.
    for (let i = 0; i < 95 * power; i++) {
      const u = (i * 0.618034) % 1,
        z = (i * 0.3819) % 1;
      const px = u * w;
      if (abs(px - x) < h * 0.06) continue;
      const py = ((i * 0.137 + p * (2 + 5 * z) * power) % 1) * h;
      ctx.globalAlpha = speed * (0.16 + 0.62 * z);
      rect(px, py, 1 + Number(i % 13 === 0), 1 + h * 0.17 * speed * z, palette[i % 5]);
    }
    // Burner plume and embers follow the basket.
    ctx.globalAlpha = speed;
    glow(x, y + h * 0.06, h * 0.16, hue + 'b0');
    for (let i = 0; i < 56 * power; i++) {
      const life = (i * 0.431 + p * 3) % 1;
      ctx.globalAlpha = (1 - life) * speed;
      rect(
        x + sin(i * 31) * (3 + life * h * 0.07),
        y + h * (0.01 + 0.28 * life),
        2,
        3 + life * 6,
        palette[i % 5],
      );
    }
    for (let j = 0; j < (launch === 6 ? 3 : 1); j++) {
      const age = clamp((p - [0.1, 0.38, 0.48][j]) * 1.94);
      if (!age || age === 1) continue;
      const ox = x + [0, -0.25, 0.25][j] * w,
        oy = y - [0, 0.073, 0.03][j] * h;
      const radius = (1 - (1 - age) ** 3) * h * power * (j === 0 ? 0.34 : 0.18);
      for (let i = 0; i < 64; i++) {
        const angle = i * 2.39996,
          d = radius * (0.37 + ((i * 31) % 63) / 100);
        const sx = cos(angle) * d,
          sy = sin(angle) * d;
        const py = oy + age * age * h * 0.16;
        ctx.globalAlpha = (1 - age) ** 1.5;
        line(ox + sx, py + sy, ox + sx * 0.88, py + sy * 0.88, palette[i % 5]);
        ctx.globalAlpha = 1 - age * age;
        rect(ox + sx, py + sy, 2, 2, palette[(i + 2) % 5]);
      }
    }
    ctx.globalAlpha = 1;
  }
  function draw(now) {
    if (now - last >= (launch ? 15 : camera === goal ? 65 : 30) || reduced.matches) {
      last = now;
      const p = reduced.matches ? 1 : clamp((now - start) / (launch ? 1850 : 1480));
      const travel = launch ? clamp((p - 0.11) * 1.3) : p;
      const fraction = launch ? 1 - (1 - travel * travel) ** 4 : (1 - cos(p * PI)) / 2;
      camera = p === 1 ? goal : from + (goal - from) * fraction;
      paint(reduced.matches ? 0 : now * 0.001);
      if (p === 1) launch = 0;
      if (launch) burst(p);
    }
    if (!reduced.matches) frame = requestAnimationFrame(draw);
  }
  function restart() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(draw);
  }
  resize();
  restart();
  let debounce;
  window.addEventListener('resize', () => {
    clearTimeout(debounce);
    debounce = setTimeout(resize, 90);
  });
  reduced.addEventListener('change', restart);
  function ascend(progress, level) {
    if (progress === 0 && document.querySelector('.stall')) shop.layout(w, h, bank - top);
    if (progress === goal && !level && (launch || (camera === goal && !reduced.matches))) return;
    launch = level >= 4 && !reduced.matches ? level : 0;
    from = camera;
    goal = progress;
    start = performance.now();
    if (!level || reduced.matches) {
      camera = from = progress;
      paint(reduced.matches ? 0 : last * 0.001);
    }
  }
  function changeTheme(next) {
    if (theme.key === next.key) return;
    theme = next;
    resize(true);
  }
  return { ascend, changeTheme };
}
