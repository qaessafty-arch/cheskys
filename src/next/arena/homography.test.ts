import assert from 'node:assert';
import { quadTransform, type Point } from './homography';

const apply = (css: string, x: number, y: number): Point => {
  const m = css.slice(9, -1).split(',').map(Number);
  const w = m[3] * x + m[7] * y + m[15];
  return [(m[0] * x + m[4] * y + m[12]) / w, (m[1] * x + m[5] * y + m[13]) / w];
};
const near = (p: Point, q: Point) => assert(Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.01, `${p} is not ${q}`);

// A board seen in perspective: every corner lands where it should, and the centre on the diagonals' crossing.
const quad: [Point, Point, Point, Point] = [[300, 100], [700, 100], [900, 600], [100, 600]];
const css = quadTransform(800, 800, quad);
near(apply(css, 0, 0), quad[0]); near(apply(css, 800, 0), quad[1]); near(apply(css, 800, 800), quad[2]); near(apply(css, 0, 800), quad[3]);
near(apply(css, 400, 400), [500, 100 + 500 / 3]);
near(apply(quadTransform(8, 8, [[0, 0], [80, 0], [80, 80], [0, 80]]), 3, 5), [30, 50]);
assert.equal(quadTransform(8, 8, [[0, 0], [0, 0], [0, 0], [0, 0]]), 'none');
console.log('homography: ok');
