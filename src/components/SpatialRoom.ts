/**
 * The room around the Spatial Chess board: a library with a round table, wood
 * floor, panelled walls, bookshelves, a tall window, two armchairs and warm
 * lamps. Built from simple shapes (no model or texture downloads) and static,
 * so it costs nothing while the board is idle. Books are instanced, so a few
 * hundred of them draw in one call.
 *
 * 'night' is an evening library for the Midnight theme; 'day' a daylit one.
 */
import * as THREE from 'three';

export type RoomMood = 'night' | 'day';

interface Palette {
  wall: string;
  panel: string;
  floor: string;
  wood: string;
  table: string;
  chair: string;
  windowGlass: string;
  windowGlow: number;
  sky: string;
  lamp: string;
  lampIntensity: number;
  books: string[];
  fog: string;
}

const PALETTES: Record<RoomMood, Palette> = {
  night: {
    wall: '#2a241f', panel: '#3a2c20', floor: '#4b3424', wood: '#3a2819', table: '#6a4426', chair: '#1f6f6a',
    windowGlass: '#1d3557', windowGlow: 0.6, sky: '#0d1626', lamp: '#ffb066', lampIntensity: 26,
    books: ['#6b2d2a', '#2f4a3a', '#2a3a5c', '#7a5a2a', '#4a2f4f', '#8a7a5a', '#3d3d3d', '#5c3a1e'],
    fog: '#0b0d12',
  },
  day: {
    wall: '#e8e0d2', panel: '#b08c62', floor: '#9b7553', wood: '#7a5638', table: '#8a5a32', chair: '#2a9d8f',
    windowGlass: '#fff4d9', windowGlow: 1.4, sky: '#cfe4f5', lamp: '#fff1d6', lampIntensity: 8,
    books: ['#9c3d36', '#3f6b52', '#36507f', '#b38a3e', '#6a4572', '#c2b28f', '#5a5a5a', '#8a5a2e'],
    fog: '#dfe6ee',
  },
};

/** Deterministic pseudo-random numbers, so the shelves look the same every time. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const HALF = 22; // half the room's width and depth
const HEIGHT = 15;
const FLOOR_Y = -5.6;

export interface Room {
  group: THREE.Group;
  fog: THREE.Fog;
  dispose: () => void;
}

export function buildRoom(mood: RoomMood): Room {
  const p = PALETTES[mood];
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const geo = <T extends THREE.BufferGeometry>(g: T) => (geometries.push(g), g);
  const mat = <T extends THREE.Material>(m: T) => (materials.push(m), m);
  const box = (w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number, rotY = 0) => {
    const mesh = new THREE.Mesh(geo(new THREE.BoxGeometry(w, h, d)), material);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    group.add(mesh);
    return mesh;
  };

  const wallMat = mat(new THREE.MeshStandardMaterial({ color: p.wall, roughness: 0.9 }));
  const panelMat = mat(new THREE.MeshStandardMaterial({ color: p.panel, roughness: 0.75 }));
  const woodMat = mat(new THREE.MeshStandardMaterial({ color: p.wood, roughness: 0.7 }));
  const floorMat = mat(new THREE.MeshStandardMaterial({ color: p.floor, roughness: 0.6, metalness: 0.05 }));

  // Floor with plank seams
  const floor = new THREE.Mesh(geo(new THREE.PlaneGeometry(HALF * 2, HALF * 2)), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = FLOOR_Y;
  floor.receiveShadow = true;
  group.add(floor);
  const seamMat = mat(new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.12 }));
  for (let x = -HALF + 1.6; x < HALF; x += 1.6) {
    const seam = new THREE.Mesh(geo(new THREE.PlaneGeometry(0.03, HALF * 2)), seamMat);
    seam.rotation.x = -Math.PI / 2;
    seam.position.set(x, FLOOR_Y + 0.005, 0);
    group.add(seam);
  }

  // Walls, ceiling and wainscot panels on all four sides
  const wallGeo = geo(new THREE.PlaneGeometry(HALF * 2, HEIGHT));
  const sides: [number, number, number][] = [[0, -HALF, 0], [0, HALF, Math.PI], [-HALF, 0, Math.PI / 2], [HALF, 0, -Math.PI / 2]];
  for (const [x, z, rot] of sides) {
    const wall = new THREE.Mesh(wallGeo, wallMat);
    wall.position.set(x, FLOOR_Y + HEIGHT / 2, z);
    wall.rotation.y = rot;
    group.add(wall);
    const wx = x === 0 ? 0 : x - Math.sign(x) * 0.08;
    const wz = z === 0 ? 0 : z - Math.sign(z) * 0.08;
    box(x === 0 ? HALF * 2 : 0.16, 2.4, x === 0 ? 0.16 : HALF * 2, panelMat, wx, FLOOR_Y + 1.2, wz);
  }
  const ceiling = new THREE.Mesh(geo(new THREE.PlaneGeometry(HALF * 2, HALF * 2)), mat(new THREE.MeshStandardMaterial({ color: p.wall, roughness: 1 })));
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = FLOOR_Y + HEIGHT;
  group.add(ceiling);

  // Tall window in the middle of the back wall, with mullions and a glowing sky
  const windowW = 9;
  const windowH = 9;
  const windowY = FLOOR_Y + 2.6 + windowH / 2;
  const sky = new THREE.Mesh(
    geo(new THREE.PlaneGeometry(windowW, windowH)),
    mat(new THREE.MeshBasicMaterial({ color: new THREE.Color(p.windowGlass).multiplyScalar(p.windowGlow) }))
  );
  sky.position.set(0, windowY, -HALF + 0.05);
  group.add(sky);
  const frameMat = mat(new THREE.MeshStandardMaterial({ color: mood === 'night' ? '#2b2018' : '#f4efe6', roughness: 0.6 }));
  for (let i = 0; i <= 4; i++) box(0.18, windowH, 0.2, frameMat, -windowW / 2 + (i * windowW) / 4, windowY, -HALF + 0.12);
  for (let j = 0; j <= 5; j++) box(windowW, 0.16, 0.2, frameMat, 0, windowY - windowH / 2 + (j * windowH) / 5, -HALF + 0.12);
  box(windowW + 0.8, 0.3, 0.6, frameMat, 0, windowY - windowH / 2 - 0.15, -HALF + 0.3);

  // Bookshelves along the back and side walls; books are one instanced mesh
  const rand = seeded(2026);
  const bookGeo = geo(new THREE.BoxGeometry(1, 1, 1));
  const bookMat = mat(new THREE.MeshStandardMaterial({ roughness: 0.8 }));
  const books: { m: THREE.Matrix4; c: THREE.Color }[] = [];
  const shelfUnit = (cx: number, cz: number, width: number, rotY: number) => {
    const unit = new THREE.Group();
    unit.position.set(cx, FLOOR_Y, cz);
    unit.rotation.y = rotY;
    group.add(unit);
    const levels = 6;
    const unitH = 11;
    const depth = 1.2;
    const sideGeo = geo(new THREE.BoxGeometry(0.2, unitH, depth));
    for (const sx of [-width / 2, width / 2]) {
      const side = new THREE.Mesh(sideGeo, woodMat);
      side.position.set(sx, unitH / 2, 0);
      unit.add(side);
    }
    const back = new THREE.Mesh(geo(new THREE.BoxGeometry(width, unitH, 0.1)), panelMat);
    back.position.set(0, unitH / 2, -depth / 2);
    unit.add(back);
    const boardGeo = geo(new THREE.BoxGeometry(width, 0.16, depth));
    for (let l = 0; l <= levels; l++) {
      const y = 0.3 + (l * (unitH - 0.6)) / levels;
      const shelf = new THREE.Mesh(boardGeo, woodMat);
      shelf.position.set(0, y, 0);
      unit.add(shelf);
      if (l === levels) continue;
      // Fill the shelf with books of varied height, thickness and colour
      let x = -width / 2 + 0.2;
      while (x < width / 2 - 0.4) {
        const t = 0.14 + rand() * 0.18;
        const h = 1.05 + rand() * 0.45;
        if (rand() < 0.06) { x += 0.4; continue; } // a gap now and then
        const lean = rand() < 0.05 ? (rand() - 0.5) * 0.4 : 0;
        const local = new THREE.Matrix4()
          .makeTranslation(x + t / 2, y + 0.08 + h / 2, -0.05 + rand() * 0.1)
          .multiply(new THREE.Matrix4().makeRotationZ(lean))
          .multiply(new THREE.Matrix4().makeScale(t, h, 0.8));
        unit.updateMatrixWorld(true);
        books.push({ m: new THREE.Matrix4().multiplyMatrices(unit.matrixWorld, local), c: new THREE.Color(p.books[Math.floor(rand() * p.books.length)]).multiplyScalar(0.75 + rand() * 0.4) });
        x += t + 0.01;
      }
    }
  };
  shelfUnit(-12.5, -HALF + 0.7, 7, 0);
  shelfUnit(12.5, -HALF + 0.7, 7, 0);
  shelfUnit(-HALF + 0.7, -9, 8, Math.PI / 2);
  shelfUnit(-HALF + 0.7, 3, 8, Math.PI / 2);
  shelfUnit(HALF - 0.7, -9, 8, -Math.PI / 2);
  shelfUnit(HALF - 0.7, 3, 8, -Math.PI / 2);
  group.updateMatrixWorld(true);
  const bookMesh = new THREE.InstancedMesh(bookGeo, bookMat, books.length);
  books.forEach((b, i) => { bookMesh.setMatrixAt(i, b.m); bookMesh.setColorAt(i, b.c); });
  bookMesh.instanceMatrix.needsUpdate = true;
  if (bookMesh.instanceColor) bookMesh.instanceColor.needsUpdate = true;
  group.add(bookMesh);

  // Round table under the board
  const tableMat = mat(new THREE.MeshPhysicalMaterial({ color: p.table, roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.25 }));
  const top = new THREE.Mesh(geo(new THREE.CylinderGeometry(7.2, 7.2, 0.45, 64)), tableMat);
  top.position.y = -0.5;
  top.receiveShadow = true;
  group.add(top);
  const feltMat = mat(new THREE.MeshStandardMaterial({ color: mood === 'night' ? '#4a1f1c' : '#6b2a24', roughness: 1 }));
  const felt = new THREE.Mesh(geo(new THREE.CylinderGeometry(6.4, 6.4, 0.02, 64)), feltMat);
  felt.position.y = -0.26;
  felt.receiveShadow = true;
  group.add(felt);
  const pedestal = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.7, 1.1, -0.7 - FLOOR_Y, 24)), tableMat);
  pedestal.position.y = (FLOOR_Y - 0.7) / 2;
  group.add(pedestal);
  const foot = new THREE.Mesh(geo(new THREE.CylinderGeometry(2.6, 2.9, 0.3, 32)), tableMat);
  foot.position.y = FLOOR_Y + 0.15;
  group.add(foot);

  // Two armchairs facing the table, either side of the window
  const chairMat = mat(new THREE.MeshStandardMaterial({ color: p.chair, roughness: 0.85 }));
  const legMat = mat(new THREE.MeshStandardMaterial({ color: p.wood, roughness: 0.6 }));
  const armchair = (x: number, z: number, rotY: number) => {
    const chair = new THREE.Group();
    chair.position.set(x, FLOOR_Y, z);
    chair.rotation.y = rotY;
    group.add(chair);
    const part = (w: number, h: number, d: number, px: number, py: number, pz: number, material = chairMat) => {
      const mesh = new THREE.Mesh(geo(new THREE.BoxGeometry(w, h, d)), material);
      mesh.position.set(px, py, pz);
      chair.add(mesh);
    };
    part(3.6, 1.1, 3.2, 0, 1.6, 0); // seat
    part(3.6, 4.2, 0.8, 0, 3.4, -1.3); // back
    part(0.7, 1.9, 3.2, -1.9, 2.3, 0); // arms
    part(0.7, 1.9, 3.2, 1.9, 2.3, 0);
    for (const [lx, lz] of [[-1.6, -1.3], [1.6, -1.3], [-1.6, 1.3], [1.6, 1.3]]) part(0.3, 1.0, 0.3, lx, 0.5, lz, legMat);
  };
  armchair(-9.5, -11, 0.5);
  armchair(9.5, -11, -0.5);

  // Warm lamps: a small shade and bulb on each side; the light itself
  const lights: THREE.Light[] = [];
  const shadeMat = mat(new THREE.MeshStandardMaterial({ color: '#f1d9b0', emissive: new THREE.Color(p.lamp), emissiveIntensity: mood === 'night' ? 0.9 : 0.25, roughness: 0.9, side: THREE.DoubleSide }));
  for (const sx of [-15.5, 15.5]) {
    const pole = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.08, 0.08, 7, 12)), legMat);
    pole.position.set(sx, FLOOR_Y + 3.5, -14);
    group.add(pole);
    const shade = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.7, 1.2, 1.3, 24, 1, true)), shadeMat);
    shade.position.set(sx, FLOOR_Y + 7.2, -14);
    group.add(shade);
    const light = new THREE.PointLight(p.lamp, p.lampIntensity, 22, 2);
    light.position.set(sx, FLOOR_Y + 6.9, -14);
    group.add(light);
    lights.push(light);
  }
  // Light from the window across the room
  const windowLight = new THREE.SpotLight(p.windowGlass, mood === 'night' ? 30 : 120, 45, 0.7, 0.8, 1.6);
  windowLight.position.set(0, windowY, -HALF + 1);
  windowLight.target.position.set(0, -1, 2);
  group.add(windowLight, windowLight.target);
  lights.push(windowLight);

  const fog = new THREE.Fog(p.fog, 30, 70);

  return {
    group,
    fog,
    dispose: () => {
      geometries.forEach(g => g.dispose());
      materials.forEach(m => m.dispose());
      bookMesh.dispose();
      lights.forEach(l => l.dispose());
    },
  };
}
