export type Point = [number, number];

/**
 * The CSS transform that lays a flat w × h element exactly over a four-sided shape on screen
 * (corners clockwise from the top left). It puts the real, clickable board grid on the 3D board.
 */
export function quadTransform(w: number, h: number, [a, b, c, d]: [Point, Point, Point, Point]): string {
  const dx1 = b[0] - c[0], dx2 = d[0] - c[0], sx = a[0] - b[0] + c[0] - d[0];
  const dy1 = b[1] - c[1], dy2 = d[1] - c[1], sy = a[1] - b[1] + c[1] - d[1];
  const det = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(det) < 1e-9) return 'none';
  const g = (sx * dy2 - dx2 * sy) / det, k = (dx1 * sy - sx * dy1) / det;
  const m = [
    (b[0] - a[0] + g * b[0]) / w, (b[1] - a[1] + g * b[1]) / w, 0, g / w,
    (d[0] - a[0] + k * d[0]) / h, (d[1] - a[1] + k * d[1]) / h, 0, k / h,
    0, 0, 1, 0,
    a[0], a[1], 0, 1,
  ];
  return `matrix3d(${m.map(n => +n.toFixed(9)).join(',')})`;
}
