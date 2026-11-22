/**
 * The studio: a seamless curved backdrop (floor sweeping up into the wall),
 * soft light boxes on stands and a glossy cylindrical plinth. The backdrop is
 * tinted with a colour from the chosen board theme, so the board sits in a
 * room that matches it.
 */
import * as THREE from 'three';
import { mixHex } from '../../utils/boardPalette';
import { FLOOR_Y, Room, RoomMood, TABLE_TOP_Y, makeKit } from './kit';

/** A floor that curves up into a wall: a strip swept along a (z, y) profile. */
function sweep(profile: [number, number][], width: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  profile.forEach(([z, y], j) => {
    pos.push(-width / 2, y, z, width / 2, y, z);
    uv.push(0, j / (profile.length - 1), 1, j / (profile.length - 1));
  });
  for (let j = 0; j < profile.length - 1; j++) {
    const a = j * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function buildStudio(mood: RoomMood, tint = '#5b6b88'): Room {
  const night = mood === 'night';
  const k = makeKit();
  const back = night ? mixHex(tint, '#000000', 0.72) : mixHex(tint, '#ffffff', 0.5);
  const floorCol = night ? mixHex(tint, '#000000', 0.82) : mixHex(tint, '#ffffff', 0.4);

  // Backdrop: floor, a quarter-circle coving, then a wall
  const R = 16;
  const wallZ = -26;
  const profile: [number, number][] = [[60, FLOOR_Y], [wallZ + R, FLOOR_Y]];
  for (let i = 1; i <= 24; i++) {
    const a = (i / 24) * (Math.PI / 2);
    profile.push([wallZ + R - Math.sin(a) * R, FLOOR_Y + R - Math.cos(a) * R]);
  }
  profile.push([wallZ, FLOOR_Y + 60]);
  const back3d = k.add(sweep(profile, 220), k.std(back, { roughness: 0.95, side: THREE.DoubleSide }));
  back3d.receiveShadow = true;
  // a slightly glossier, darker floor disc under the plinth for a soft reflection
  const pool = k.add(new THREE.CircleGeometry(14, 96), k.phys(floorCol, { roughness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.35 }), 0, FLOOR_Y + 0.01, 0);
  pool.rotation.x = -Math.PI / 2;
  pool.receiveShadow = true;

  // Plinth: a turned cylinder with a chamfered top and a stepped foot
  const plinthMat = k.phys(night ? '#15171b' : '#f3f1ec', { roughness: 0.18, clearcoat: 0.9, clearcoatRoughness: 0.1, metalness: night ? 0.3 : 0 });
  const trimMat = k.std(night ? '#8d8f95' : '#b9bcc2', { roughness: 0.25, metalness: 0.85 });
  const topY = TABLE_TOP_Y - 0.4;
  const plinth = k.cyl(6.9, 6.9, 0.4, plinthMat, 0, TABLE_TOP_Y - 0.2, 0, 128);
  plinth.receiveShadow = true;
  const lip = k.add(new THREE.TorusGeometry(6.9, 0.07, 12, 128), trimMat, 0, TABLE_TOP_Y - 0.01, 0);
  lip.rotation.x = Math.PI / 2;
  k.cyl(5.2, 5.4, topY - FLOOR_Y - 0.5, plinthMat, 0, (topY + FLOOR_Y + 0.5) / 2, 0, 96);
  k.cyl(6.6, 6.8, 0.5, plinthMat, 0, FLOOR_Y + 0.25, 0, 96);
  const foot = k.add(new THREE.TorusGeometry(5.3, 0.08, 12, 96), trimMat, 0, FLOOR_Y + 0.6, 0);
  foot.rotation.x = Math.PI / 2;

  // Light boxes on stands, left and right
  const boxGlow = k.basic(new THREE.Color(night ? '#cfd9ff' : '#ffffff').multiplyScalar(night ? 1.3 : 1.6));
  const standMat = k.std('#2a2c31', { roughness: 0.4, metalness: 0.7 });
  for (const s of [-1, 1]) {
    const x = s * 17;
    const z = -6;
    const panel = k.box(0.25, 9, 6, boxGlow, x, FLOOR_Y + 8.5, z);
    panel.rotation.y = s * 0.55;
    k.cyl(0.14, 0.14, 8.2, standMat, x + s * 0.4, FLOOR_Y + 4.1, z - 0.2, 12);
    k.cyl(0.14, 0.14, 4.4, standMat, x + s * 0.4, FLOOR_Y + 0.15, z - 0.2, 8).rotation.z = Math.PI / 2;
    const l = k.light(new THREE.SpotLight(night ? '#aebdff' : '#fff6ea', night ? 55 : 70, 60, 0.8, 0.9, 1.4));
    l.position.set(x - s * 0.6, FLOOR_Y + 8.5, z);
    l.target.position.set(0, 0, 0);
    k.group.add(l.target);
  }

  return {
    group: k.group,
    fog: new THREE.Fog(back, 55, 120),
    background: new THREE.Color(back),
    lighting: night ? { exposure: 0.95, key: '#e9eeff', keyIntensity: 1.5, env: 0.5 } : { exposure: 0.85, key: '#ffffff', keyIntensity: 1.5, env: 0.6 },
    dispose: k.dispose,
  };
}
