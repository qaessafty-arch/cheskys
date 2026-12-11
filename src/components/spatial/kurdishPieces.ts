/**
 * The Kurdish figure set in 3D, after the carved set in public/kurdish/pieces:
 *
 *   king    a turbaned ruler in a long coat with a sash, a curved khanjar at the belt and a sceptre
 *   queen   a woman in a long gown with a coin headdress, a veil and layered necklaces
 *   bishop  a bearded scholar in a robe and turban, holding a scroll
 *   knight  a helmeted rider with a sun shield and a spear on a rearing horse
 *   rook    a round stone tower with crenellations, an arched door and windows
 *   pawn    a spearman in a short tunic, sash and baggy trousers, with a round shield
 *
 * Every figure stands on the same turned plinth and is built from smooth primitives (lathed
 * bodies, spheres, capsules, tubes), so it stays light enough for phones. The parts use the
 * slots of spatialPieces: 'body' takes the side's ivory or walnut, 'accent' is the gilded trim,
 * and 'felt' (dark) is used for recesses: the door, windows and eyes. Figures are modelled
 * facing +z; SpatialBoard turns each side toward its opponent.
 */
import * as THREE from 'three';
import { turned, type PiecePart } from '../spatialPieces';

type Pt = [number, number];
type V3 = [number, number, number];

const body = (geo: THREE.BufferGeometry): PiecePart => ({ geo, slot: 'body' });
const gold = (geo: THREE.BufferGeometry): PiecePart => ({ geo, slot: 'accent' });
const dark = (geo: THREE.BufferGeometry): PiecePart => ({ geo, slot: 'felt' });

const ball = (r: number, [x, y, z]: V3, [sx, sy, sz]: V3 = [1, 1, 1], w = 24, h = 16) => {
  const g = new THREE.SphereGeometry(r, w, h);
  g.scale(sx, sy, sz);
  g.translate(x, y, z);
  return g;
};

/** A rounded rod between two points. */
function rod(a: V3, b: V3, r: number, radial = 12): THREE.BufferGeometry {
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const len = va.distanceTo(vb);
  const g = new THREE.CapsuleGeometry(r, Math.max(0.001, len), 4, radial);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize()));
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return g;
}

/** A plain cylinder between two points (sceptre and spear shafts). */
function shaft(a: V3, b: V3, r: number): THREE.BufferGeometry {
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const g = new THREE.CylinderGeometry(r, r, va.distanceTo(vb), 10);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize()));
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return g;
}

/** A smooth tube along points. */
const tube = (pts: V3[], r: number, segs = 24) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), segs, r, 8, false);

/** A flat ring lying around the y axis (bands, sashes, necklaces). */
const ring = (radius: number, thick: number, y: number, tiltX = 0, z = 0) =>
  new THREE.TorusGeometry(radius, thick, 8, 40).rotateX(Math.PI / 2 + tiltX).translate(0, y, z);

/** The turned plinth every figure stands on, with a gilded line and the felt underneath. */
const PLINTH_TOP = 0.16;
function plinth(): PiecePart[] {
  return [
    dark(new THREE.CylinderGeometry(0.335, 0.335, 0.012, 40).translate(0, 0.004, 0)),
    body(turned([[0, 0], [0.36, 0], [0.39, 0.02], [0.39, 0.05], [0.37, 0.075], [0.34, 0.09], [0.34, 0.12], [0.32, 0.145], [0.3, PLINTH_TOP], [0, PLINTH_TOP]], 48)),
    gold(ring(0.383, 0.008, 0.052)),
  ];
}

/** A sun disc: a boss, a ring and short rays, facing +z, centred at `c` with radius `r`. */
function sunShield(c: V3, r: number, yaw = 0): PiecePart[] {
  const [x, y, z] = c;
  const turn = (g: THREE.BufferGeometry) => g.rotateY(yaw).translate(x, y, z);
  const parts: PiecePart[] = [
    body(turn(new THREE.CylinderGeometry(r, r * 0.96, 0.035, 32).rotateX(Math.PI / 2))),
    gold(turn(new THREE.TorusGeometry(r * 0.95, 0.012, 6, 32).translate(0, 0, 0.018))),
    gold(turn(ball(r * 0.26, [0, 0, 0.02], [1, 1, 0.6], 16, 12))),
  ];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const ray = new THREE.BoxGeometry(0.012, r * 0.32, 0.01).translate(0, r * 0.48, 0.022).rotateZ(a);
    parts.push(gold(turn(ray)));
  }
  return parts;
}

/** A head with a face turned to +z: skull, nose, eyes, ears. */
function head(y: number, r: number, beard = false): PiecePart[] {
  const parts: PiecePart[] = [
    body(ball(r, [0, y, 0], [0.92, 1.05, 0.95])),
    body(rod([0, y + r * 0.08, r * 0.85], [0, y - r * 0.22, r * 1.0], r * 0.14, 8)),
    dark(ball(r * 0.1, [-r * 0.36, y + r * 0.18, r * 0.82], [1, 0.7, 0.6], 8, 6)),
    dark(ball(r * 0.1, [r * 0.36, y + r * 0.18, r * 0.82], [1, 0.7, 0.6], 8, 6)),
    body(ball(r * 0.2, [-r * 0.92, y, 0], [0.5, 1, 0.8], 10, 8)),
    body(ball(r * 0.2, [r * 0.92, y, 0], [0.5, 1, 0.8], 10, 8)),
  ];
  if (beard) parts.push(body(turned([[0, 0], [r * 0.55, r * 0.15], [r * 0.6, r * 0.55], [r * 0.4, r * 0.95], [0, r * 1.05]], 20).rotateX(Math.PI).translate(0, y - r * 0.35, r * 0.42).scale(1, 1, 0.75)));
  return parts;
}

/** A wound turban: a full crown, three wraps and a knot at the front. */
function turban(y: number, r: number, plume = false): PiecePart[] {
  // a full, high crown wound over the head: four thick wraps narrowing to a domed top
  const parts: PiecePart[] = [body(ball(r * 1.2, [0, y + r * 0.75, -r * 0.04], [1, 0.95, 1]))];
  for (let i = 0; i < 4; i++) parts.push(body(ring(r * (1.18 - i * 0.13), r * 0.24, y + r * (0.35 + i * 0.32), 0.16 - i * 0.02, r * 0.02)));
  parts.push(body(ball(r * 0.62, [0, y + r * 1.58, -r * 0.05])));
  // a gilded jewel where the wraps cross at the brow
  parts.push(gold(ball(r * 0.2, [0, y + r * 0.72, r * 1.12], [1, 1.25, 0.6], 12, 10)));
  if (plume) parts.push(body(new THREE.ConeGeometry(r * 0.2, r * 1.0, 12).rotateX(-0.25).translate(0, y + r * 1.95, r * 0.42)), gold(ball(r * 0.13, [0, y + r * 1.42, r * 0.8], [1, 1, 1], 10, 8)));
  return parts;
}

/** Two arms from the shoulders, ending at the given hands. */
function arms(shoulderY: number, spread: number, left: V3, right: V3, r: number): PiecePart[] {
  const ls: V3 = [-spread, shoulderY, 0];
  const rs: V3 = [spread, shoulderY, 0];
  const le: V3 = [(ls[0] + left[0]) / 2 - 0.03, (ls[1] + left[1]) / 2 - 0.02, (ls[2] + left[2]) / 2];
  const re: V3 = [(rs[0] + right[0]) / 2 + 0.03, (rs[1] + right[1]) / 2 - 0.02, (rs[2] + right[2]) / 2];
  return [
    body(rod(ls, le, r)), body(rod(le, left, r * 0.9)), body(ball(r * 1.05, left)),
    body(rod(rs, re, r)), body(rod(re, right, r * 0.9)), body(ball(r * 1.05, right)),
    body(ball(r * 1.35, ls)), body(ball(r * 1.35, rs)),
  ];
}

/* ------------------------------------------------------------------ figures */

function king(): PiecePart[] {
  const y0 = PLINTH_TOP;
  const parts: PiecePart[] = [...plinth()];
  // boots and legs under an open knee-length coat
  for (const s of [-1, 1]) {
    parts.push(body(rod([s * 0.07, y0 + 0.04, 0.02], [s * 0.075, y0 + 0.36, 0], 0.055)));
    parts.push(body(ball(0.06, [s * 0.07, y0 + 0.035, 0.05], [1, 0.6, 1.5])));
  }
  parts.push(body(turned([[0.22, y0 + 0.3], [0.2, y0 + 0.42], [0.16, y0 + 0.62], [0.15, y0 + 0.78], [0.17, y0 + 0.92], [0.17, y0 + 0.98], [0.11, y0 + 1.03], [0.05, y0 + 1.05], [0, y0 + 1.05]], 40)));
  parts.push(gold(ring(0.2, 0.01, y0 + 0.34)));
  // sash, tasselled at the front, and the khanjar tucked in it
  parts.push(body(ring(0.155, 0.032, y0 + 0.66)), gold(ring(0.158, 0.008, y0 + 0.69)), gold(ring(0.158, 0.008, y0 + 0.63)));
  parts.push(gold(tube([[0.04, y0 + 0.7, 0.16], [0.08, y0 + 0.6, 0.17], [0.1, y0 + 0.5, 0.15], [0.07, y0 + 0.43, 0.13]], 0.016)));
  // embroidered placket down the coat
  parts.push(gold(new THREE.BoxGeometry(0.02, 0.5, 0.01).translate(0, y0 + 0.78, 0.168)));
  parts.push(...arms(y0 + 0.95, 0.17, [-0.04, y0 + 0.7, 0.15], [0.24, y0 + 0.66, 0.06], 0.045));
  parts.push(...head(y0 + 1.15, 0.1, true));
  parts.push(...turban(y0 + 1.17, 0.1, true));
  // the sceptre, held at the right hand and standing on the plinth
  parts.push(gold(shaft([0.25, y0 + 0.02, 0.06], [0.25, y0 + 1.12, 0.06], 0.014)));
  parts.push(gold(ball(0.04, [0.25, y0 + 1.16, 0.06])), gold(new THREE.ConeGeometry(0.03, 0.08, 10).translate(0.25, y0 + 1.22, 0.06)));
  return parts;
}

function queen(): PiecePart[] {
  const y0 = PLINTH_TOP;
  const parts: PiecePart[] = [...plinth()];
  // a long gown to the plinth, fitted at the waist
  parts.push(body(turned([[0.27, y0], [0.27, y0 + 0.06], [0.22, y0 + 0.3], [0.15, y0 + 0.55], [0.12, y0 + 0.66], [0.135, y0 + 0.78], [0.14, y0 + 0.86], [0.09, y0 + 0.92], [0.04, y0 + 0.94], [0, y0 + 0.94]], 44)));
  parts.push(gold(ring(0.268, 0.01, y0 + 0.05)), gold(ring(0.235, 0.008, y0 + 0.24)));
  parts.push(gold(ring(0.125, 0.012, y0 + 0.66)));
  // hands clasped at the front, under wide sleeves that hang from the forearms
  parts.push(...arms(y0 + 0.86, 0.14, [-0.03, y0 + 0.62, 0.15], [0.03, y0 + 0.62, 0.15], 0.042));
  for (const sx of [-1, 1]) parts.push(body(rod([sx * 0.15, y0 + 0.74, 0.04], [sx * 0.07, y0 + 0.6, 0.13], 0.05, 14)));
  // layered necklaces of coins
  for (let i = 0; i < 3; i++) parts.push(gold(ring(0.1 + i * 0.022, 0.007, y0 + 0.9 - i * 0.045, 0.5, 0.02 + i * 0.01)));
  parts.push(...head(y0 + 1.04, 0.092));
  // a veil hanging from the headdress down the back to the shoulders: a half shell behind the head
  const veil: THREE.Vector2[] = [[0.088, 0.0], [0.1, -0.08], [0.13, -0.2], [0.165, -0.32], [0.15, -0.33], [0.115, -0.2], [0.085, -0.08], [0.074, 0.0]].map(([x, yy]) => new THREE.Vector2(x, yy));
  parts.push(body(new THREE.LatheGeometry(veil, 24, Math.PI / 2, Math.PI).scale(1.15, 1, 1.15).translate(0, y0 + 1.15, -0.005)));
  // the coin headdress: a band with a row of coins and a rounded crown
  parts.push(body(new THREE.CylinderGeometry(0.1, 0.104, 0.055, 32).translate(0, y0 + 1.12, 0)));
  parts.push(body(ball(0.098, [0, y0 + 1.15, 0], [1, 0.6, 1])));
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    parts.push(gold(new THREE.CylinderGeometry(0.013, 0.013, 0.004, 10).rotateX(Math.PI / 2).rotateY(-a).translate(Math.sin(a) * 0.107, y0 + 1.1, Math.cos(a) * 0.107)));
  }
  parts.push(gold(ring(0.105, 0.007, y0 + 1.145)));
  // a raised crown of the headdress with a gilded finial, so the queen stands second only to the king
  parts.push(body(turned([[0.075, 0], [0.07, 0.06], [0.05, 0.11], [0.02, 0.14], [0, 0.145]], 24).translate(0, y0 + 1.17, 0)));
  parts.push(gold(ring(0.072, 0.006, y0 + 1.19)), gold(ball(0.026, [0, y0 + 1.33, 0])), gold(new THREE.ConeGeometry(0.014, 0.05, 10).translate(0, y0 + 1.38, 0)));
  return parts;
}

function bishop(): PiecePart[] {
  const y0 = PLINTH_TOP;
  const parts: PiecePart[] = [...plinth()];
  // a scholar's robe to the plinth, open coat over it
  parts.push(body(turned([[0.23, y0], [0.23, y0 + 0.05], [0.19, y0 + 0.3], [0.16, y0 + 0.6], [0.16, y0 + 0.78], [0.15, y0 + 0.84], [0.08, y0 + 0.9], [0.04, y0 + 0.91], [0, y0 + 0.91]], 40)));
  parts.push(gold(ring(0.228, 0.008, y0 + 0.045)));
  parts.push(gold(new THREE.BoxGeometry(0.018, 0.7, 0.01).translate(-0.05, y0 + 0.42, 0.2).rotateZ(0.02)));
  parts.push(gold(new THREE.BoxGeometry(0.018, 0.7, 0.01).translate(0.05, y0 + 0.42, 0.2).rotateZ(-0.02)));
  parts.push(body(ring(0.16, 0.02, y0 + 0.6)));
  // hands holding an open scroll in front of the chest
  parts.push(...arms(y0 + 0.84, 0.15, [-0.08, y0 + 0.66, 0.17], [0.08, y0 + 0.66, 0.17], 0.042));
  parts.push(body(new THREE.BoxGeometry(0.16, 0.2, 0.012).translate(0, y0 + 0.7, 0.19).rotateX(-0.1)));
  parts.push(body(new THREE.CylinderGeometry(0.018, 0.018, 0.17, 12).rotateZ(Math.PI / 2).translate(0, y0 + 0.8, 0.19)));
  parts.push(body(new THREE.CylinderGeometry(0.018, 0.018, 0.17, 12).rotateZ(Math.PI / 2).translate(0, y0 + 0.6, 0.2)));
  for (let i = 0; i < 4; i++) parts.push(gold(new THREE.BoxGeometry(0.11, 0.006, 0.004).translate(0, y0 + 0.75 - i * 0.035, 0.2)));
  parts.push(...head(y0 + 1.02, 0.095, true));
  parts.push(...turban(y0 + 1.04, 0.095));
  return parts;
}

function rook(): PiecePart[] {
  const y0 = PLINTH_TOP;
  const top = y0 + 0.78;
  const parts: PiecePart[] = [...plinth()];
  // a round stone tower, slightly battered at the foot, with a corbelled parapet
  parts.push(body(turned([[0.27, y0], [0.26, y0 + 0.06], [0.235, y0 + 0.12], [0.225, y0 + 0.5], [0.22, top - 0.12], [0.26, top - 0.06], [0.275, top], [0, top]], 48)));
  // courses of stone
  for (let i = 1; i < 7; i++) parts.push(gold(ring(0.229 - i * 0.0015, 0.004, y0 + 0.1 + i * 0.075)));
  // merlons around the parapet
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    parts.push(body(new THREE.BoxGeometry(0.11, 0.11, 0.07).translate(0, 0, 0.235).rotateY(a).translate(0, top + 0.055, 0)));
  }
  parts.push(dark(new THREE.CylinderGeometry(0.2, 0.2, 0.01, 32).translate(0, top - 0.004, 0)));
  // an arched door at the front and windows around
  const door = new THREE.Shape();
  door.moveTo(-0.06, 0); door.lineTo(0.06, 0); door.lineTo(0.06, 0.11); door.absarc(0, 0.11, 0.06, 0, Math.PI, false); door.lineTo(-0.06, 0);
  parts.push(dark(new THREE.ExtrudeGeometry(door, { depth: 0.03, bevelEnabled: false }).translate(0, y0 + 0.06, 0.21)));
  parts.push(gold(new THREE.TorusGeometry(0.068, 0.008, 6, 20, Math.PI).translate(0, y0 + 0.17, 0.238)));
  for (const [a, y] of [[0, 0.5], [Math.PI / 2, 0.42], [-Math.PI / 2, 0.42], [Math.PI, 0.5], [Math.PI / 4, 0.62], [-Math.PI / 4, 0.62]] as [number, number][]) {
    const win = new THREE.Shape();
    win.moveTo(-0.022, 0); win.lineTo(0.022, 0); win.lineTo(0.022, 0.05); win.absarc(0, 0.05, 0.022, 0, Math.PI, false); win.lineTo(-0.022, 0);
    parts.push(dark(new THREE.ExtrudeGeometry(win, { depth: 0.03, bevelEnabled: false }).translate(0, y0 + y, 0.205).rotateY(a)));
  }
  return parts;
}

function pawn(): PiecePart[] {
  const y0 = PLINTH_TOP;
  const parts: PiecePart[] = [...plinth()];
  // baggy shalwar trousers gathered at the ankle, and boots
  for (const s of [-1, 1]) {
    parts.push(body(turned([[0.035, 0], [0.05, 0.03], [0.075, 0.14], [0.07, 0.26], [0.0, 0.3]], 16).translate(s * 0.06, y0 + 0.04, 0)));
    parts.push(body(ball(0.048, [s * 0.06, y0 + 0.03, 0.035], [1, 0.6, 1.5], 12, 10)));
  }
  // short tunic and a wide wrapped sash
  parts.push(body(turned([[0.15, y0 + 0.28], [0.14, y0 + 0.36], [0.115, y0 + 0.48], [0.125, y0 + 0.58], [0.13, y0 + 0.62], [0.08, y0 + 0.66], [0.035, y0 + 0.67], [0, y0 + 0.67]], 36)));
  parts.push(body(ring(0.122, 0.03, y0 + 0.4)), gold(ring(0.124, 0.006, y0 + 0.43)));
  parts.push(gold(tube([[-0.07, y0 + 0.62, 0.1], [0, y0 + 0.5, 0.125], [0.07, y0 + 0.4, 0.11]], 0.007, 12)));
  // right hand on the spear, left arm behind the shield
  parts.push(...arms(y0 + 0.6, 0.13, [-0.17, y0 + 0.46, 0.08], [0.17, y0 + 0.46, 0.06], 0.035));
  parts.push(gold(shaft([0.17, y0 + 0.02, 0.06], [0.17, y0 + 0.98, 0.06], 0.011)));
  parts.push(gold(new THREE.ConeGeometry(0.022, 0.08, 10).translate(0.17, y0 + 1.02, 0.06)));
  parts.push(...sunShield([-0.2, y0 + 0.42, 0.08], 0.11, -0.5));
  parts.push(...head(y0 + 0.76, 0.085));
  parts.push(...turban(y0 + 0.78, 0.08));
  return parts;
}

function knight(): PiecePart[] {
  const y0 = PLINTH_TOP;
  const parts: PiecePart[] = [...plinth()];
  // A rearing horse in profile along x, facing +z after the figure's quarter turn: hind legs
  // planted, forelegs raised, neck arched, the tail swept down.
  const hx = 0; // horse runs along z: head toward +z
  parts.push(body(ball(0.13, [hx, y0 + 0.42, -0.02], [0.85, 0.95, 1.55])));
  // hind legs on the plinth
  for (const s of [-1, 1]) {
    parts.push(body(rod([s * 0.06, y0 + 0.36, -0.16], [s * 0.06, y0 + 0.2, -0.2], 0.04)));
    parts.push(body(rod([s * 0.06, y0 + 0.2, -0.2], [s * 0.06, y0 + 0.03, -0.12], 0.03)));
    parts.push(body(ball(0.032, [s * 0.06, y0 + 0.02, -0.1], [1, 0.7, 1.3], 10, 8)));
  }
  // raised forelegs, bent at the knee
  parts.push(body(rod([-0.06, y0 + 0.48, 0.15], [-0.06, y0 + 0.4, 0.27], 0.033)), body(rod([-0.06, y0 + 0.4, 0.27], [-0.06, y0 + 0.28, 0.24], 0.026)));
  parts.push(body(rod([0.06, y0 + 0.5, 0.15], [0.06, y0 + 0.47, 0.29], 0.033)), body(rod([0.06, y0 + 0.47, 0.29], [0.06, y0 + 0.36, 0.31], 0.026)));
  // neck, head and muzzle
  parts.push(body(rod([0, y0 + 0.5, 0.14], [0, y0 + 0.74, 0.22], 0.075)));
  parts.push(body(ball(0.07, [0, y0 + 0.78, 0.27], [0.8, 0.85, 1.5])));
  parts.push(body(ball(0.05, [0, y0 + 0.74, 0.36], [0.85, 0.8, 1.1])));
  for (const s of [-1, 1]) {
    parts.push(body(new THREE.ConeGeometry(0.022, 0.07, 8).translate(s * 0.03, y0 + 0.86, 0.22)));
    parts.push(dark(ball(0.012, [s * 0.05, y0 + 0.8, 0.3], [1, 1, 1], 8, 6)));
  }
  parts.push(body(tube([[0, y0 + 0.82, 0.2], [0, y0 + 0.72, 0.13], [0, y0 + 0.56, 0.1]], 0.03, 16)));
  parts.push(body(tube([[0, y0 + 0.45, -0.22], [0, y0 + 0.36, -0.3], [0, y0 + 0.2, -0.3], [0, y0 + 0.1, -0.26]], 0.03, 16)));
  // saddle cloth and bridle
  parts.push(gold(ball(0.135, [0, y0 + 0.47, -0.02], [0.92, 0.5, 0.9])));
  parts.push(gold(tube([[0, y0 + 0.78, 0.33], [0, y0 + 0.66, 0.2], [0, y0 + 0.62, 0.06]], 0.006, 12)));
  // the rider: torso, legs astride, helmeted head
  const ry = y0 + 0.54;
  for (const s of [-1, 1]) parts.push(body(rod([s * 0.1, ry + 0.02, 0.0], [s * 0.12, ry - 0.14, 0.06], 0.035)));
  parts.push(body(turned([[0.09, 0], [0.1, 0.1], [0.095, 0.2], [0.11, 0.25], [0.06, 0.29], [0, 0.3]], 28).translate(0, ry, -0.02)));
  parts.push(...arms(ry + 0.24, 0.11, [-0.17, ry + 0.12, 0.05], [0.14, ry + 0.16, 0.05], 0.032));
  parts.push(...head(ry + 0.37, 0.075, true));
  parts.push(body(ball(0.082, [0, ry + 0.41, -0.005], [1, 0.85, 1])));
  parts.push(gold(ring(0.08, 0.009, ry + 0.385)));
  parts.push(gold(new THREE.ConeGeometry(0.018, 0.09, 10).translate(0, ry + 0.52, 0)));
  // the sun shield on the left arm and the spear upright in the right hand
  parts.push(...sunShield([-0.2, ry + 0.12, 0.05], 0.1, -Math.PI / 2 + 0.25));
  parts.push(gold(shaft([0.14, y0 + 0.3, 0.05], [0.14, y0 + 1.12, 0.05], 0.01)));
  parts.push(gold(new THREE.ConeGeometry(0.02, 0.07, 10).translate(0.14, y0 + 1.15, 0.05)));
  return parts;
}

export function kurdishParts(type: string): PiecePart[] {
  switch (type) {
    case 'k': return king();
    case 'q': return queen();
    case 'b': return bishop();
    case 'n': return knight();
    case 'r': return rook();
    case 'p': return pawn();
    default: return [];
  }
}
