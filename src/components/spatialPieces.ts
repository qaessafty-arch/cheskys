/**
 * Staunton chess pieces, built from smooth turned profiles.
 *
 * Each body is a lathe of a Catmull-Rom curve through the profile points, so
 * collars, necks and bases have soft shoulders instead of straight facets.
 * Extra details are separate parts: the rook's crenellated crown, the
 * queen's coronet, the king's rounded cross, the bishop's mitre band and the
 * knight's modelled horse head. Heights follow the usual proportions (pawn
 * lowest, king tallest).
 *
 * A part's `slot` says which material it takes: the piece's own wood or
 * ceramic ('body'), a contrasting inlay ('accent': eyes, the bishop's band) or
 * the felt on the underside ('felt').
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export type PartSlot = 'body' | 'accent' | 'felt';
export interface PiecePart {
  geo: THREE.BufferGeometry;
  slot: PartSlot;
}

type Pt = [number, number];

/** A smooth turned body of revolution through [radius, height] points. */
export function turned(points: Pt[], segments = 64): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map(([r, y]) => new THREE.Vector3(r, y, 0)), false, 'centripetal');
  const samples = curve.getPoints(points.length * 9).map(p => new THREE.Vector2(Math.max(0, p.x), p.y));
  return new THREE.LatheGeometry(samples, segments);
}

/** A bead or ball. */
const ball = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => {
  const g = new THREE.SphereGeometry(r, 32, 24);
  g.scale(sx, sy, sz);
  g.translate(x, y, z);
  return g;
};

/** The plinth every piece stands on: rounded edge, a step, then a fillet into the stem. */
const BASE: Pt[] = [[0, 0], [0.355, 0], [0.385, 0.014], [0.39, 0.04], [0.372, 0.066], [0.338, 0.08], [0.332, 0.096], [0.3, 0.118], [0.275, 0.145]];

const felt = (): PiecePart => ({ geo: new THREE.CylinderGeometry(0.335, 0.335, 0.012, 48).translate(0, 0.004, 0), slot: 'felt' });

/** An annular sector (a crenel's tooth) standing on the y axis, `h` high. */
function merlon(inner: number, outer: number, a0: number, a1: number, h: number, y: number) {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outer, a0, a1, false);
  shape.absarc(0, 0, inner, a1, a0, true);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2, curveSegments: 10 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  return g;
}

function horseHead(): THREE.BufferGeometry {
  // Side silhouette facing +x; a smooth closed curve through these points
  const pts: Pt[] = [
    [-0.2, 0.15], [0.0, 0.15], [0.2, 0.15], [0.225, 0.3], [0.185, 0.43], [0.2, 0.52],
    [0.3, 0.6], [0.4, 0.655], [0.425, 0.72], [0.385, 0.775], [0.29, 0.83], [0.215, 0.925],
    [0.15, 0.99], [0.06, 0.96], [-0.04, 0.9], [-0.13, 0.78], [-0.21, 0.6], [-0.235, 0.4], [-0.225, 0.26],
  ];
  const curve = new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const outline = curve.getPoints(140);
  const shape = new THREE.Shape(outline);
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.17, bevelEnabled: true, bevelThickness: 0.055, bevelSize: 0.05, bevelSegments: 6, curveSegments: 4 });
  g.translate(0, 0, -0.085);
  return g;
}

export function pieceParts(type: string): PiecePart[] {
  const body = (geo: THREE.BufferGeometry): PiecePart => ({ geo, slot: 'body' });
  const accent = (geo: THREE.BufferGeometry): PiecePart => ({ geo, slot: 'accent' });
  switch (type) {
    case 'p':
      return [
        felt(),
        body(turned([...BASE, [0.235, 0.18], [0.172, 0.25], [0.122, 0.36], [0.112, 0.44], [0.135, 0.478], [0.205, 0.5], [0.212, 0.516], [0.196, 0.534], [0.12, 0.55], [0.09, 0.572], [0, 0.585]])),
        body(ball(0.168, 0, 0.69, 0)),
      ];
    case 'r': {
      const parts: PiecePart[] = [
        felt(),
        body(turned([...BASE, [0.265, 0.18], [0.225, 0.26], [0.2, 0.42], [0.198, 0.6], [0.222, 0.65], [0.27, 0.7], [0.286, 0.735], [0.292, 0.77], [0.292, 0.83], [0.2, 0.83], [0, 0.83]])),
      ];
      const tooth = Math.PI / 4.4;
      for (let i = 0; i < 4; i++) {
        const mid = (i * Math.PI) / 2 + Math.PI / 4;
        parts.push(body(merlon(0.205, 0.292, mid - tooth / 2, mid + tooth / 2, 0.14, 0.83)));
      }
      return parts;
    }
    case 'b':
      return [
        felt(),
        body(turned([...BASE, [0.255, 0.18], [0.205, 0.26], [0.145, 0.42], [0.112, 0.6], [0.118, 0.66], [0.2, 0.69], [0.208, 0.71], [0.192, 0.73], [0.12, 0.75], [0.1, 0.78], [0, 0.8]])),
        body(ball(0.158, 0, 0.97, 0, 1, 1.38, 1)),
        body(ball(0.048, 0, 1.28, 0)),
        // the mitre's diagonal slit: a thin inlaid band tilted across the head
        accent(new THREE.TorusGeometry(0.158, 0.011, 8, 40).rotateX(Math.PI / 2 - 0.62).translate(0, 0.99, 0)),
      ];
    case 'q': {
      const parts: PiecePart[] = [
        felt(),
        body(turned([...BASE, [0.27, 0.18], [0.215, 0.27], [0.155, 0.5], [0.12, 0.8], [0.128, 0.9], [0.215, 0.93], [0.224, 0.95], [0.205, 0.97], [0.14, 0.99], [0.18, 1.04], [0.25, 1.15], [0.252, 1.17], [0.235, 1.18], [0.17, 1.13], [0.1, 1.1], [0, 1.09]])),
        body(ball(0.056, 0, 1.17, 0)),
      ];
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        parts.push(body(ball(0.032, Math.cos(a) * 0.243, 1.195, Math.sin(a) * 0.243)));
      }
      return parts;
    }
    case 'k': {
      const cross = (w: number, h: number, d: number, y: number) => body(new RoundedBoxGeometry(w, h, d, 3, 0.016).translate(0, y, 0));
      return [
        felt(),
        body(turned([...BASE, [0.275, 0.18], [0.22, 0.28], [0.162, 0.52], [0.128, 0.86], [0.136, 0.95], [0.225, 0.985], [0.234, 1.005], [0.214, 1.03], [0.15, 1.05], [0.19, 1.11], [0.245, 1.2], [0.238, 1.225], [0.2, 1.23], [0.1, 1.22], [0, 1.215]])),
        body(ball(0.07, 0, 1.27, 0)),
        cross(0.075, 0.27, 0.075, 1.4),
        cross(0.2, 0.075, 0.075, 1.43),
      ];
    }
    case 'n': {
      const parts: PiecePart[] = [
        felt(),
        body(turned([...BASE, [0.265, 0.17], [0.255, 0.2], [0.24, 0.23], [0, 0.23]])),
        body(horseHead()),
        // cheek, ears and mane give the head volume beyond the flat extrusion
        body(ball(0.12, 0.27, 0.68, 0, 1.15, 0.95, 1.05)),
        // muzzle and chin, so the face is a snout and not a flat cut
        body(ball(0.092, 0.372, 0.705, 0, 1.35, 0.95, 0.92)),
        body(ball(0.058, 0.318, 0.612, 0, 1.25, 0.9, 0.95)),
        // brow and a fuller, rounder neck and chest in front of and behind the flat profile
        body(ball(0.1, 0.2, 0.86, 0, 1.2, 1, 1.15)),
        body(ball(0.17, -0.02, 0.58, 0, 0.85, 1.55, 1.0)),
        body(ball(0.19, 0.1, 0.33, 0, 1.05, 1.1, 1.0)),
      ];
      for (const s of [-1, 1]) {
        const ear = new THREE.ConeGeometry(0.045, 0.16, 16);
        ear.rotateZ(-0.15);
        ear.translate(0.11, 1.05, s * 0.055);
        parts.push(body(ear));
        // eye and nostril
        parts.push(accent(ball(0.022, 0.255, 0.86, s * 0.098)));
        parts.push(accent(ball(0.016, 0.41, 0.705, s * 0.05)));
      }
      const mane = new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(0.1, 0.97, 0), new THREE.Vector3(0.0, 0.9, 0), new THREE.Vector3(-0.1, 0.78, 0),
          new THREE.Vector3(-0.19, 0.6, 0), new THREE.Vector3(-0.215, 0.4, 0),
        ]),
        28, 0.04, 10, false
      );
      parts.push(body(mane));
      return parts;
    }
    default:
      return [];
  }
}
