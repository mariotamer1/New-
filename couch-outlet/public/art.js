'use strict';
// Original couch illustrations, used when a listing has no photo.
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c) => Math.max(0, Math.min(255, Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt)));
  return '#' + [n >> 16, (n >> 8) & 255, n & 255].map((c) => f(c).toString(16).padStart(2, '0')).join('');
}
// The couch is grouped into parts so the opening animation can assemble it.
function couchParts(category, hex) {
  const seats = { Chair: 1, Recliner: 1, Loveseat: 2 }[category] || 3;
  const seatW = seats === 1 ? 150 : seats === 2 ? 130 : 120;
  const w = seats * seatW, x = 300 - w / 2;
  const light = shade(hex, 0.12), dark = shade(hex, -0.28);
  const rect = (rx, ry, rw, rh, fill, r = 14) => `<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" rx="${r}" fill="${fill}"/>`;
  let back = '', cushions = '';
  for (let i = 0; i < seats; i++) {
    back += rect(x + i * seatW + 3, 112, seatW - 6, 110, hex, category === 'Recliner' ? 40 : 22);
    cushions += rect(x + i * seatW + 2, 205, seatW - 4, 44, light, 12);
  }
  let base = rect(x - 8, 240, w + 16, 52, dark, 10);
  if (category === 'Sectional') base += rect(x + w - seatW, 240, seatW + 40, 82, dark, 12) + rect(x + w - seatW + 2, 236, seatW + 36, 46, light, 12);
  const arms = rect(x - 46, 170, 48, 122, hex, 22) + rect(x + w - 2, 170, 48, 122, hex, 22);
  const legY = category === 'Sectional' ? 320 : 290;
  const legs = [x - 30, x + w + 18].map((lx) => `<path d="M${lx} 290h14l-4 ${legY - 266}h-6z" fill="#909090"/>`).join('');
  const pillows = `<g transform="rotate(-10 ${x + 40} 185)">${rect(x + 8, 156, 62, 56, '#cacaca', 16)}</g>` +
    (seats > 1 ? `<g transform="rotate(9 ${x + w - 40} 185)">${rect(x + w - 70, 156, 62, 56, '#f1f1f1', 16)}</g>` : '');
  return { legs, base, back, cushions, arms, pillows };
}
function couchSVG(category, hex, label) {
  const p = couchParts(category, hex);
  return `<svg viewBox="0 0 600 400" role="img" aria-label="${label}" preserveAspectRatio="xMidYMid meet">
    <ellipse cx="300" cy="326" rx="250" ry="14" fill="#000000" opacity=".16"/>${p.legs}${p.back}${p.base}${p.cushions}${p.arms}${p.pillows}</svg>`;
}
