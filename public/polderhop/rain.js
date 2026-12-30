// The same blue-and-ivory umbrella on the boat and at the counter.
export function umbrella(box, x, y, radius) {
  const ink = '#192445',
    height = Math.round(radius * 0.5);
  box(x - 1, y - Math.max(2, radius * 0.09), 3, Math.max(3, radius * 0.13), ink);
  for (let i = -radius; i <= radius; i++) {
    const u = Math.abs(i / radius);
    const top = Math.round(height * (1 - Math.sqrt(1 - u * u)));
    const stripe = Math.min(2, Math.floor(u * 2.5 + 0.5));
    const rim = Math.round(height + Math.abs(Math.cos((i / radius) * Math.PI * 2.5)) * radius * 0.095);
    const light = stripe === 1 ? '#fff5cd' : i < 0 ? '#62eaff' : '#3bacfa';
    const shade = stripe === 1 ? '#e7b874' : i < 0 ? '#158bc9' : '#27539c';
    box(x + i, y + top, 1, rim - top + 2, ink);
    if (u > 0.97) continue;
    box(x + i, y + top + 1, 1, rim - top, shade);
    box(x + i, y + top + 1, 1, Math.max(0, rim - top - Math.round(radius * 0.1)), light);
    if (u > 0.15 && u < 0.24) box(x + i, y + top + 2, 1, Math.max(1, radius * 0.065), '#c9ffff');
  }
}
export function bead(box, x, y) {
  box(x, y, 1, 1, '#e1ffff');
  box(x - 1, y + 1, 3, 2, '#70edff');
  box(x - 2, y + 3, 5, 3, '#27a9f1');
  box(x - 1, y + 6, 3, 1, '#1c6bd1');
  box(x - 1, y + 3, 1, 2, '#e1ffff');
}
