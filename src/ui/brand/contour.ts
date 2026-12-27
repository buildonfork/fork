/** Fine parallel lines that flow like raked sand. They lie close together, open up, and never cross. Returns svg paths for a 1600 x 600 field */
export function contour(rows = 26, seed = 0): string[] {
  const out: string[] = [];
  for (let r = 0; r < rows; r++) {
    const v = r / (rows - 1), pts: [number, number][] = [];
    for (let i = 0; i <= 20; i++) {
      const u = i / 20, spread = 150 + 210 * (0.5 + 0.5 * Math.sin(u * 5.1 + seed)), mid = 300 + 95 * Math.sin(u * 4.2 + 0.8 + seed) + 40 * Math.sin(u * 9.1 + 2 * seed);
      pts.push([u * 1600, mid + (v - 0.5) * spread + 16 * Math.sin(u * 7 + v * 2.4)]);
    }
    let d = `M${pts[0].map((n) => n.toFixed(1)).join(' ')}`;
    for (let i = 0; i < 20; i++) { const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], e = pts[Math.min(20, i + 2)]; d += `C${[b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6, c[0], c[1]].map((n) => n.toFixed(1)).join(' ')}`; }
    out.push(d);
  }
  return out;
}
