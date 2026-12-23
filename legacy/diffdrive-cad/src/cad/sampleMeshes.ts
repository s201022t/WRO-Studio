import { CadMesh } from '../types/robot';

interface MeshBuilder {
  positions: number[];
  normals: number[];
}

function addTriangle(
  b: MeshBuilder,
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  cx: number, cy: number, cz: number
) {
  const ux = bx - ax;
  const uy = by - ay;
  const uz = bz - az;
  const vx = cx - ax;
  const vy = cy - ay;
  const vz = cz - az;
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  nx /= len;
  ny /= len;
  nz /= len;

  b.positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  b.normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
}

function addQuad(
  b: MeshBuilder,
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  cx: number, cy: number, cz: number,
  dx: number, dy: number, dz: number
) {
  addTriangle(b, ax, ay, az, bx, by, bz, cx, cy, cz);
  addTriangle(b, ax, ay, az, cx, cy, cz, dx, dy, dz);
}

/** Axis-aligned box centered at (cx, cy, cz) with sizes (sx, sy, sz) in mm */
function addBox(
  b: MeshBuilder,
  cx: number, cy: number, cz: number,
  sx: number, sy: number, sz: number
) {
  const hx = sx / 2;
  const hy = sy / 2;
  const hz = sz / 2;
  const x0 = cx - hx, x1 = cx + hx;
  const y0 = cy - hy, y1 = cy + hy;
  const z0 = cz - hz, z1 = cz + hz;

  // Top (+Z)
  addQuad(b, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1);
  // Bottom (-Z)
  addQuad(b, x0, y1, z0, x1, y1, z0, x1, y0, z0, x0, y0, z0);
  // Front (+Y)
  addQuad(b, x1, y1, z0, x0, y1, z0, x0, y1, z1, x1, y1, z1);
  // Back (-Y)
  addQuad(b, x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1);
  // Right (+X)
  addQuad(b, x1, y0, z0, x1, y1, z0, x1, y1, z1, x1, y0, z1);
  // Left (-X)
  addQuad(b, x0, y1, z0, x0, y0, z0, x0, y0, z1, x0, y1, z1);
}

/** Cylinder oriented along Z axis (vertical) or X axis (wheel axle) */
function addCylinder(
  b: MeshBuilder,
  cx: number, cy: number, cz: number,
  radius: number, length: number,
  axis: 'z' | 'x' = 'z',
  segments = 24
) {
  const half = length / 2;
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    const c0 = Math.cos(a0) * radius;
    const s0 = Math.sin(a0) * radius;
    const c1 = Math.cos(a1) * radius;
    const s1 = Math.sin(a1) * radius;

    if (axis === 'z') {
      const z0 = cz - half;
      const z1 = cz + half;
      // Side
      addQuad(b, cx + c0, cy + s0, z0, cx + c1, cy + s1, z0, cx + c1, cy + s1, z1, cx + c0, cy + s0, z1);
      // Top cap
      addTriangle(b, cx, cy, z1, cx + c0, cy + s0, z1, cx + c1, cy + s1, z1);
      // Bottom cap
      addTriangle(b, cx, cy, z0, cx + c1, cy + s1, z0, cx + c0, cy + s0, z0);
    } else {
      // Wheel oriented with axle along X
      const x0 = cx - half;
      const x1 = cx + half;
      // Tire tread surface
      addQuad(b, x0, cy + c0, cz + s0, x1, cy + c0, cz + s0, x1, cy + c1, cz + s1, x0, cy + c1, cz + s1);
      // Right cap
      addTriangle(b, x1, cy, cz, x1, cy + c0, cz + s0, x1, cy + c1, cz + s1);
      // Left cap
      addTriangle(b, x0, cy, cz, x0, cy + c1, cz + s1, x0, cy + c0, cz + s0);
    }
  }
}

/** Chamfered octagonal prism plate along Z for sleek robot decks */
function addChamferedPlate(
  b: MeshBuilder,
  cx: number, cy: number, cz: number,
  sx: number, sy: number, sz: number,
  chamfer: number
) {
  const hx = sx / 2;
  const hy = sy / 2;
  const c = Math.min(chamfer, hx * 0.45, hy * 0.45);
  const z0 = cz - sz / 2;
  const z1 = cz + sz / 2;

  const pts: [number, number][] = [
    [cx - hx + c, cy - hy],
    [cx + hx - c, cy - hy],
    [cx + hx, cy - hy + c],
    [cx + hx, cy + hy - c],
    [cx + hx - c, cy + hy],
    [cx - hx + c, cy + hy],
    [cx - hx, cy + hy - c],
    [cx - hx, cy - hy + c],
  ];

  for (let i = 0; i < pts.length; i++) {
    const [xA, yA] = pts[i];
    const [xB, yB] = pts[(i + 1) % pts.length];
    addTriangle(b, cx, cy, z1, xA, yA, z1, xB, yB, z1);
    addTriangle(b, cx, cy, z0, xB, yB, z0, xA, yA, z0);
    addQuad(b, xA, yA, z0, xB, yB, z0, xB, yB, z1, xA, yA, z1);
  }
}

export interface PresetRobotInfo {
  id: string;
  name: string;
  subtitle: string;
  recommendedTrackWidthMm: number;
  recommendedAxleOffsetMm: number;
  recommendedTireDiameterMm: number;
  buildMesh: () => CadMesh;
}

function finalizeBuilder(b: MeshBuilder, name: string, start: number): CadMesh {
  const positions = new Float32Array(b.positions);
  const normals = new Float32Array(b.normals);
  // Align built-in presets with the 180°-shifted 0° yaw baseline (-Y forward in raw CAD)
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] = -positions[i];
    positions[i + 1] = -positions[i + 1];
    normals[i] = -normals[i];
    normals[i + 1] = -normals[i + 1];
  }
  return {
    positions,
    normals,
    triangleCount: positions.length / 9,
    name,
    format: 'PRESET',
    parseTimeMs: performance.now() - start,
  };
}

export const PRESET_ROBOTS: PresetRobotInfo[] = [
  {
    id: 'rover-mk2',
    name: 'Rover MK-II（標準差動ロボット）',
    subtitle: '220 × 260 mm · LiDAR搭載 · 標準トレッド',
    recommendedTrackWidthMm: 200,
    recommendedAxleOffsetMm: -10,
    recommendedTireDiameterMm: 72,
    buildMesh: () => {
      const t0 = performance.now();
      const b: MeshBuilder = { positions: [], normals: [] };
      // Main lower deck (chamfered)
      addChamferedPlate(b, 0, 0, 32, 174, 246, 26, 22);
      // Upper sensor deck
      addChamferedPlate(b, 0, 12, 60, 148, 190, 12, 16);
      // Drive wheels (Left & Right at y = -10)
      addCylinder(b, -100, -10, 36, 36, 26, 'x', 28);
      addCylinder(b, 100, -10, 36, 36, 26, 'x', 28);
      // Wheel hubs / motor housings
      addCylinder(b, -78, -10, 36, 18, 22, 'x', 16);
      addCylinder(b, 78, -10, 36, 18, 22, 'x', 16);
      // LiDAR turret near front
      addCylinder(b, 0, 62, 84, 28, 28, 'z', 24);
      addCylinder(b, 0, 62, 100, 22, 8, 'z', 24);
      // Front bumper / ultrasonic bar
      addBox(b, 0, 122, 34, 118, 14, 18);
      addCylinder(b, -32, 130, 34, 7, 10, 'z', 14);
      addCylinder(b, 32, 130, 34, 7, 10, 'z', 14);
      // Rear battery pack + caster housing
      addBox(b, 0, -72, 74, 96, 54, 20);
      addCylinder(b, 0, -102, 18, 16, 14, 'z', 16);
      return finalizeBuilder(b, 'Rover_MK2_Differential.cad', t0);
    },
  },
  {
    id: 'explorer-wide',
    name: 'Explorer Wide（ワイドトレッド機）',
    subtitle: '300 × 240 mm · 外装バンパー · 安定旋回',
    recommendedTrackWidthMm: 274,
    recommendedAxleOffsetMm: 0,
    recommendedTireDiameterMm: 90,
    buildMesh: () => {
      const t0 = performance.now();
      const b: MeshBuilder = { positions: [], normals: [] };
      // Wide H-frame chassis
      addChamferedPlate(b, 0, 0, 38, 240, 210, 28, 24);
      // Cutout-style upper bridge & electronics bay
      addBox(b, 0, 0, 66, 180, 130, 22);
      // Large outer drive wheels
      addCylinder(b, -137, 0, 45, 45, 32, 'x', 30);
      addCylinder(b, 137, 0, 45, 45, 32, 'x', 30);
      // Front & rear caster pods
      addCylinder(b, 0, 92, 22, 18, 18, 'z', 16);
      addCylinder(b, 0, -92, 22, 18, 18, 'z', 16);
      // Stereo depth camera mast on front
      addBox(b, 0, 86, 86, 94, 22, 18);
      // Twin top cooling fins / payload rails
      addBox(b, -55, -18, 84, 16, 110, 12);
      addBox(b, 55, -18, 84, 16, 110, 12);
      return finalizeBuilder(b, 'Explorer_Wide_Chassis.cad', t0);
    },
  },
  {
    id: 'line-tracer',
    name: 'LineTracer Pro（高速競技機）',
    subtitle: '168 × 220 mm · 前方センサーアレイ · 後輪駆動',
    recommendedTrackWidthMm: 152,
    recommendedAxleOffsetMm: -42,
    recommendedTireDiameterMm: 56,
    buildMesh: () => {
      const t0 = performance.now();
      const b: MeshBuilder = { positions: [], normals: [] };
      // Narrow carbon-style main body
      addChamferedPlate(b, 0, -10, 22, 122, 168, 12, 18);
      // Forward nose boom & wide line sensor bar
      addBox(b, 0, 82, 16, 36, 56, 8);
      addChamferedPlate(b, 0, 102, 14, 148, 26, 10, 6);
      // Rear high-grip drive wheels at y = -42
      addCylinder(b, -76, -42, 28, 28, 20, 'x', 26);
      addCylinder(b, 76, -42, 28, 28, 20, 'x', 26);
      // Motor gearbox blocks
      addBox(b, -42, -42, 26, 44, 26, 22);
      addBox(b, 42, -42, 26, 44, 26, 22);
      // Controller MCU board + IMU
      addBox(b, 0, 12, 34, 68, 72, 10);
      addCylinder(b, 0, 18, 44, 12, 8, 'z', 16);
      return finalizeBuilder(b, 'LineTracer_Pro.cad', t0);
    },
  },
];

/** Export a CadMesh to Binary STL bytes so users can download and test real CAD file upload */
export function exportMeshToBinarySTL(mesh: CadMesh): Uint8Array {
  const triCount = mesh.indices ? Math.floor(mesh.indices.length / 3) : mesh.triangleCount;
  const buffer = new ArrayBuffer(84 + triCount * 50);
  const view = new DataView(buffer);
  const headerText = `DiffDrive CAD Binary STL - ${mesh.name}`;
  for (let i = 0; i < Math.min(80, headerText.length); i++) {
    view.setUint8(i, headerText.charCodeAt(i));
  }
  view.setUint32(80, triCount, true);

  const pos = mesh.positions;
  const idx = mesh.indices;
  let offset = 84;

  for (let t = 0; t < triCount; t++) {
    const i0 = idx ? idx[t * 3] : t * 3;
    const i1 = idx ? idx[t * 3 + 1] : t * 3 + 1;
    const i2 = idx ? idx[t * 3 + 2] : t * 3 + 2;

    const ax = pos[i0 * 3], ay = pos[i0 * 3 + 1], az = pos[i0 * 3 + 2];
    const bx = pos[i1 * 3], by = pos[i1 * 3 + 1], bz = pos[i1 * 3 + 2];
    const cx = pos[i2 * 3], cy = pos[i2 * 3 + 1], cz = pos[i2 * 3 + 2];

    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;

    view.setFloat32(offset, nx, true);
    view.setFloat32(offset + 4, ny, true);
    view.setFloat32(offset + 8, nz, true);

    view.setFloat32(offset + 12, ax, true);
    view.setFloat32(offset + 16, ay, true);
    view.setFloat32(offset + 20, az, true);

    view.setFloat32(offset + 24, bx, true);
    view.setFloat32(offset + 28, by, true);
    view.setFloat32(offset + 32, bz, true);

    view.setFloat32(offset + 36, cx, true);
    view.setFloat32(offset + 40, cy, true);
    view.setFloat32(offset + 44, cz, true);

    view.setUint16(offset + 48, 0, true);
    offset += 50;
  }

  return new Uint8Array(buffer);
}
