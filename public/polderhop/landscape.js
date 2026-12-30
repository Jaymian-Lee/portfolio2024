// All scenery is painted on the same pixel grid as the mill and its reflection.
// Static plants live on the cached shoreline. Only moving objects run per frame.
const { sin, cos, floor, round, PI, min, max } = Math;
const tau = PI * 2;
const gold = '#ffcb59',
  cream = '#fff6c1',
  ink = '#23213f';
const candy = ['#ff6885', gold, '#62f2ce', '#c599ff'];
const dutch = ['#ef5144', '#fff4d6', '#457ed6'];
export function landscape(theme, w, h, { rect, line, disc, glow }) {
  const has = (key) => theme.effects.includes(key);
  const winter = theme.season === 'winter',
    summer = theme.season === 'zomer';
  const leaves = theme.season === 'herfst';
  const colors = theme.trees;
  const lights = has('christmas') || has('lanterns');
  const flags = has('orange')
    ? ['#ff8125', '#ffad25', '#ff6217', cream]
    : has('freedom')
      ? dutch
      : has('carnival')
        ? candy
        : null;
  const scale = min(h / 395, w / 310);
  function trees(y) {
    for (const [pos, size] of [
      [0.013, 1.05],
      [0.058, 0.72],
      [0.21, 0.68],
      [0.24, 0.5],
      [0.71, 0.56],
      [0.737, 0.89],
      [0.985, 1.14],
    ]) {
      const x = round(pos * w),
        r = max(4, round(size * scale * 15));
      rect(x - 1, y - r * 2, 3, r * 2, ink);
      if (winter) {
        for (let j = 0; j < 3; j++) {
          const tip = y - r * (3.25 - j * 0.86);
          for (let i = 0; i < r * 1.43; i++) {
            const b = floor(i * (0.43 + 0.09 * j));
            rect(x - b, tip + i, 2 * b + 1, 1, colors[0]);
            rect(x - b, tip + i, b + 1, 1, colors[1]);
            if (i < r * 0.8) rect(x - b, tip + i, 2 * b + 1, 1, colors[2]);
            rect(x - b, tip + i, 1 + floor(b * 0.55), 1, colors[3]);
            if (lights && i % 4 === 2 && b > 1) {
              rect(x - b + ((i * 3 + j) % (b * 2)), tip + i, 2, 2, candy[((j + i / 4) | 0) % 4]);
              rect(x + b - 2, tip + i, 1, 1, cream);
            }
          }
        }
        if (lights) {
          const top = y - r * 3.25;
          glow(x, top, 9, '#ffb53799');
          rect(x - 2, top, 5, 1, gold);
          rect(x, top - 3, 1, 7, cream);
          rect(x - 1, top - 1, 3, 3, cream);
        }
      } else {
        for (let i = 0; i < 14; i++) {
          const a = i * 2.4,
            dx = sin(a) * r * (i / 16) ** 0.5,
            dy = cos(a) * r * (i / 13) ** 0.5;
          const cx = x + dx,
            cy = y - r * 1.85 + dy,
            b = max(2, floor(r * (0.32 + 0.17 * sin(a))));
          disc(cx, cy, b + 1, colors[0]);
          disc(cx, cy - 1, b, colors[1]);
          disc(cx - 1, cy - b * 0.48, b * 0.7, colors[2]);
          rect(cx - 2, cy - b, 3, 1, colors[3]);
        }
      }
    }
    if (winter) rect(0, y - 1, w, 1, '#daefff');
  }
  function plant(x, y, i) {
    if (winter) {
      rect(x - 2, y - 2, 4, 2, '#9cc0e7');
      rect(x - 1, y - 3, 3, 1, '#f1ffff');
    } else if (leaves) {
      rect(x - 2, y - 3, 5, 3, '#913c29');
      rect(x - 1, y - 4, 2, 2, '#fb8328');
    } else {
      const c = summer ? gold : ['#fd4b5a', '#ff9db7', '#ffc02e'][i % 3];
      rect(x - 2, y - 3, 5, 4, c);
      rect(x - 2, y - 4, 2, 2, cream);
      rect(x + 2, y - 4, 1, 2, c);
      rect(x - 1, y, 3, 1, '#964444');
      if (summer) {
        rect(x - 1, y - 2, 3, 2, '#87422a');
        rect(x, y - 5, 2, 2, c);
      }
    }
  }
  function bank(y, distant = false) {
    if (distant && !(has('eggs') || has('gifts') || has('spooky') || has('christmas'))) return;
    const places = distant
      ? [0.83, 0.93]
      : w > 375
        ? [0.046, 0.09, 0.16, 0.795, 0.847, 0.9, 0.962]
        : [0.055, 0.946];
    for (const [i, pos] of places.entries()) {
      const x = round(pos * w),
        base = distant ? y - 1 : y - round(h * (0.021 + 0.019 * (i % 2)));
      const c = candy[i % 4];
      if (!distant) {
        rect(x - 7, base, 14, y - base, '#0e192c');
        rect(x - 10, base + 4, 20, y - base, '#0e192c');
      }
      if (has('gifts') || has('christmas')) {
        rect(x - 7, base - 10, 15, 12, ink);
        rect(x - 6, base - 9, 13, 10, c);
        rect(x - 7, base - 10, 15, 3, '#ef4658');
        rect(x - 1, base - 10, 3, 11, cream);
        rect(x - 4, base - 13, 3, 3, gold);
        rect(x + 2, base - 13, 3, 3, gold);
      } else if (has('eggs')) {
        disc(x, base - 4, 6, ink);
        disc(x, base - 4, 5, c);
        disc(x, base - 8, 4, c);
        rect(x - 4, base - 8, 9, 2, cream);
        rect(x - 5, base - 3, 11, 2, cream);
        for (let k = -3; k <= 3; k += 3) rect(x + k, base - 6, 2, 2, '#993479');
      } else if (has('spooky')) {
        rect(x, base - 14, 2, 5, '#8bd948');
        disc(x, base - 5, 7, '#c64817');
        disc(x - 1, base - 5, 6, '#ff8625');
        rect(x - 4, base - 7, 3, 2, ink);
        rect(x + 2, base - 7, 3, 2, ink);
        rect(x - 3, base - 3, 7, 2, cream);
        rect(x, base - 4, 1, 2, ink);
      } else if (leaves) {
        rect(x - 1, base - 6, 3, 7, '#ffdfa1');
        disc(x, base - 7, 5, '#d94c30');
        rect(x - 6, base - 6, 13, 3, '#fe7444');
        rect(x, base - 4, 6, 3, ink);
        rect(x - 2, base - 10, 2, 2, cream);
        rect(x + 2, base - 7, 2, 2, cream);
      } else if (winter) {
        for (let j = 0; j < 5; j++) rect(x - 8 + j, base - j, 17 - j * 2, 2, j === 4 ? '#e1faff' : '#7698bd');
      }
    }
  }
  function garland(y) {
    if (!flags && !lights && !has('gifts')) return;
    for (const dir of [-1, 1]) {
      const span = round(w * 0.29),
        length = max(8, round(span / 14));
      for (let i = 0; i < span; i++) {
        const p = i / span,
          x = dir === 1 ? i : w - 1 - i;
        const v = round(y + h * (0.075 * sin(p * PI) - 0.115 * p * p));
        if (v < -15 || v > h) continue;
        rect(x, v, 1, 1, '#31274b');
        const k = i % length,
          j = floor(i / length);
        if (flags && k < length * 0.75)
          rect(x, v + 1, 1, round((1 - Math.abs(k / length - 0.37) * 2.5) * length), flags[j % flags.length]);
        else if (!flags && k === 2) {
          rect(x, v, 1, 3, ink);
          glow(x, v + 4, 7, '#ffad4277');
          rect(x - 1, v + 2, 3, 3, j % 3 ? cream : gold);
        }
      }
    }
  }
  function lantern(x, y, s) {
    glow(x, y, 6 * s, '#ff963476');
    rect(x - s, y - 2 * s, 2 * s, 4 * s, '#ff7032');
    rect(x - s - 1, y - s, 2 * s + 2, 2 * s + 1, '#ffab40');
    rect(x - s + 1, y - s, 2 * s - 2, 2 * s + 1, cream);
    rect(x - s, y + 2 * s, 2 * s, 1, '#813344');
    rect(x, y + 2 * s + 1, 1, s, gold);
  }
  function fireworks(t, y) {
    for (let i = 0; i < 4; i++) {
      const p = (t * 0.24 + i * 0.27 + 0.15) % 1;
      if (p > 0.68) continue;
      const x = w * [0.14, 0.84, 0.27, 0.68][i],
        cy = y - h * (0.23 + 0.085 * sin(i * 7)),
        r = min(h * 0.145, w * 0.135);
      const c = candy[i];
      if (p < 0.12) {
        const height = cy + (y - cy) * (1 - p / 0.12);
        rect(x, height, 1, 7, cream);
        rect(x, height + 7, 1, 6, c);
        continue;
      }
      const u = (p - 0.12) / 0.56;
      for (let j = 0; j < 34; j++) {
        const a = (tau * j) / 34,
          d = r * (1 - (1 - u) ** 3) * (j % 2 ? 0.72 : 1);
        const dx = d * cos(a),
          dy = d * sin(a),
          py = cy + u * u * r * 0.55;
        rect(x + dx, py + dy, 2, 2, j % 4 ? c : cream);
        rect(x + dx * 0.9, py + dy * 0.9, 1, 1, gold);
        if (u > 0.38) rect(x + dx, py + dy + 3, 1, 1, cream);
      }
    }
  }
  function air(t, y) {
    if (y > h * 1.7) return;
    if (has('fireworks')) fireworks(t, y);
    if (lights)
      for (let i = 0; i < 10; i++) {
        const p = (i * 0.373 + t * 0.035) % 1;
        lantern(
          w * (i % 2 ? 0.76 + 0.21 * sin(i * 9) : 0.16 + 0.13 * sin(i * 7)) + sin(i + t * 0.42) * 6,
          y - h * (0.08 + p * 0.65),
          i % 3 === 0 ? 3 : 2,
        );
      }
    const kites = has('kites') ? 3 : summer && !theme.night ? 1 : 0;
    for (let k = 0; k < kites; k++) {
      const x = [0.81, 0.215, 0.93][k] * w + sin(t * 0.72 + k) * w * 0.028,
        v = y - h * [0.28, 0.35, 0.2][k] + cos(t + k) * 5;
      line(x + 0.045 * w, y, x, v, '#fff6dba0');
      for (let j = -9; j <= 10; j++) {
        const a = round((1 - Math.abs(j / 10)) * 7);
        rect(x - a, v + j, a + 1, 1, j < 0 ? cream : '#e44740');
        rect(x, v + j, a + 1, 1, j < 0 ? candy[k] : gold);
      }
      for (let j = 0; j < 17; j++)
        rect(x + sin(t * 3 - j * 0.35) * j * 0.35, v + 11 + j, j % 5 ? 1 : 4, 1, j % 5 ? ink : '#f24347');
    }
    if (has('spooky'))
      for (let i = 0; i < 5; i++) {
        const x = (t * 12 + i * w * 0.222) % w,
          v = y - h * (0.22 + 0.055 * sin(i * 7 + t));
        const d = sin(t * 6 + i) * 4;
        rect(x - 1, v - 1, 3, 4, ink);
        for (const s of [-1, 1])
          for (let j = 1; j <= 6; j++) rect(x + s * j, v + (j * d) / 6 - 2, 1, 5 - (j % 3), ink);
      }
  }
  function dust(ctx, t, lift) {
    if (has('meteors'))
      for (let i = 0; i < 6; i++) {
        const p = (t * 0.35 + i * 0.172) % 1;
        if (p > 0.56) continue;
        const x = w * (0.12 + i * 0.141) - h * p * 0.4,
          y = h * (0.035 + p * 0.5 + 0.17 * sin(i * 12));
        for (let k = 0; k < 30; k++) {
          ctx.globalAlpha = (1 - k / 30) * sin((p * PI) / 0.56);
          rect(x + k, y - k, 1, 1, '#edfdff');
        }
      }
    const confetti = has('orange') || has('carnival');
    const heart = has('hearts');
    const float = heart || (summer && !confetti);
    const count = min(128, floor((w * h) / 1900) + 16);
    for (let i = 0; i < count; i++) {
      const p = (i * 0.618034) % 1;
      const x = (p * w + t * (winter ? 2 : 6) + sin(i + t * (0.5 + p)) * 9 + w) % w;
      const y = (h * 3 + i * 137 + t * (float ? -1 : 1) * (8 + 13 * p) + lift) % h;
      const v = y < 0 ? y + h : y;
      ctx.globalAlpha = 0.38 + p * 0.52;
      if (heart && i % 3 === 0) {
        rect(x - 2, v, 2, 2, '#f5506b');
        rect(x + 1, v, 2, 2, '#f5506b');
        rect(x - 1, v + 2, 3, 1, '#f5506b');
        rect(x, v + 3, 1, 1, '#f5506b');
      } else if (confetti) rect(x, v, 1 + round(p * 2), 3, flags[i % flags.length]);
      else if (winter) {
        rect(x, v, 1 + (i % 6 === 0), 1 + (i % 6 === 0), '#ffffff');
        if (i % 17 === 0) {
          rect(x - 2, v, 5, 1, '#e6ffff');
          rect(x, v - 2, 1, 5, '#e6ffff');
        }
      } else if (summer) {
        ctx.globalAlpha = 0.4 + 0.37 * sin(t * 2 + i);
        rect(x, v, 2, 1, cream);
      } else {
        const c = has('flowers') ? candy[i % 4] : colors[2 + (i % 2)];
        rect(x, v, 2, 1, c);
        rect(x + round(sin(t * 3 + i)), v + 1, 2, 1, c);
        if (leaves) rect(x + 1, v + 2, 1, 1, gold);
      }
    }
    ctx.globalAlpha = 1;
  }
  return { trees, plant, bank, air, dust, garland };
}
