/**
 * The 3D model of 10 W. Auglaize St.: the three floors families use, the A-Z
 * Enterprises offices on top, and the outside of the building. Room sizes and positions come from the measured
 * architect sheet A1.0, so the map matches the walk through the real building.
 * Units: 1 = 2 feet. +z is the street side (W. Auglaize St.), +y is up.
 *
 * Everything here is plain geometry. No textures, no network requests.
 * Used by BuildingMap.tsx on the site and by the video renders.
 */
import * as THREE from "three";

export type FloorId = "ground" | "first" | "second" | "third";
export const FLOOR_IDS: FloorId[] = ["ground", "first", "second", "third"];

type Rect = { x1: number; z1: number; x2: number; z2: number; cx: number; cz: number; w: number; d: number };
type Rot = { rx?: number; ry?: number; rz?: number };
type Side = "n" | "s" | "e" | "w";

const K = 0.5 / 5.97; // sheet pixels to units
const ORIGIN: Record<FloorId, [number, number]> = { first: [1016, 770], ground: [199, 770], second: [200, 68], third: [1016, 68] };
const rect = (floor: FloorId, a: number, b: number, c: number, d: number): Rect => {
  const [ox, oy] = ORIGIN[floor];
  const x1 = (a - ox - 206) * K, x2 = (c - ox - 206) * K, z1 = (b - oy - 268) * K, z2 = (d - oy - 268) * K;
  return { x1, x2, z1, z2, cx: (x1 + x2) / 2, cz: (z1 + z2) / 2, w: x2 - x1, d: z2 - z1 };
};
const random = (seed: number) => { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; };

/* ------------------------------------------------------------------ parts */

/** Collects small shapes and bakes them into one mesh, so a whole room is one or two draw calls. */
class Kit {
  private pos: number[] = []; private nor: number[] = []; private col: number[] = [];
  private pivot: number[] = []; private order: number[] = [];
  private glowPos: number[] = []; private glowCol: number[] = []; private glowPivot: number[] = []; private glowOrder: number[] = [];
  private count = 0;
  private fixed = false;
  /** Parts added inside are part of the empty room: they never pop in, they only change color. */
  shell(fn: () => void) { this.fixed = true; fn(); this.fixed = false; }

  add(geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, rot: Rot = {}, glow = false) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (rot.rx || rot.ry || rot.rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rot.rx ?? 0, rot.ry ?? 0, rot.rz ?? 0)));
    g.translate(x, y, z);
    const p = g.attributes.position.array, n = g.attributes.normal.array, c = new THREE.Color(color);
    const base = g.boundingBox ?? (g.computeBoundingBox(), g.boundingBox!);
    const t = this.fixed ? -1 : this.count++;
    const P = glow ? this.glowPos : this.pos, C = glow ? this.glowCol : this.col, V = glow ? this.glowPivot : this.pivot, O = glow ? this.glowOrder : this.order;
    for (let i = 0; i < p.length; i += 3) {
      P.push(p[i], p[i + 1], p[i + 2]);
      if (!glow) this.nor.push(n[i], n[i + 1], n[i + 2]);
      C.push(c.r, c.g, c.b); V.push(x, base.min.y, z); O.push(t);
    }
    g.dispose(); if (g !== geo) geo.dispose();
  }
  box(w: number, h: number, d: number, c: number, x: number, y: number, z: number, rot?: Rot, glow?: boolean) { this.add(new THREE.BoxGeometry(w, h, d), c, x, y + h / 2, z, rot, glow); }
  cyl(r: number, h: number, c: number, x: number, y: number, z: number, seg = 14, top = r, rot?: Rot, glow?: boolean) { this.add(new THREE.CylinderGeometry(top, r, h, seg), c, x, y + h / 2, z, rot, glow); }
  ball(r: number, c: number, x: number, y: number, z: number, detail = 2, scale?: [number, number, number], glow?: boolean) {
    const g = new THREE.IcosahedronGeometry(r, detail);
    if (scale) g.scale(...scale);
    this.add(g, c, x, y, z, {}, glow);
  }
  /** Rounded block, flat on the floor at y. */
  soft(w: number, h: number, d: number, r: number, c: number, x: number, y: number, z: number, rot?: Rot) {
    const s = new THREE.Shape(), b = Math.min(0.1, h * 0.3, r), a = w / 2 - b, e = d / 2 - b, q = Math.max(0.01, Math.min(r, a, e));
    s.moveTo(-a + q, -e); s.lineTo(a - q, -e); s.quadraticCurveTo(a, -e, a, -e + q); s.lineTo(a, e - q); s.quadraticCurveTo(a, e, a - q, e);
    s.lineTo(-a + q, e); s.quadraticCurveTo(-a, e, -a, e - q); s.lineTo(-a, -e + q); s.quadraticCurveTo(-a, -e, -a + q, -e);
    const g = new THREE.ExtrudeGeometry(s, { depth: h - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 2, curveSegments: 4 });
    g.rotateX(-Math.PI / 2); g.translate(0, b - h / 2, 0);
    this.add(g, c, x, y + h / 2, z, rot);
  }
  tube(points: [number, number, number][], r: number, colors: number[]) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    const n = colors.length;
    for (let i = 0; i < n; i++) {
      const sub = new THREE.CatmullRomCurve3(Array.from({ length: 6 }, (_, k) => curve.getPoint((i + k / 5) / n)));
      this.add(new THREE.TubeGeometry(sub, 8, r, 12, false), colors[i], 0, 0, 0);
    }
  }
  /** Small peg person, for scale and life. */
  peg(x: number, z: number, shirt: number, kid = true, y = 0, hair = 0x5b3a1e, skin = 0xf0c39b) {
    const s = kid ? 0.72 : 1.05;
    this.cyl(0.34 * s, 1.15 * s, shirt, x, y, z, 12, 0.22 * s);
    this.ball(0.3 * s, skin, x, y + 1.42 * s, z);
    this.ball(0.31 * s, hair, x, y + 1.52 * s, z - 0.05 * s, 2, [1, 0.8, 1]);
  }

  build(fill: { value: number }): THREE.Group {
    const out = new THREE.Group();
    const total = Math.max(1, this.count);
    const attr = (o: number[]) => new THREE.Float32BufferAttribute(o.map((t) => (t < 0 ? -1 : t / total)), 1);
    if (this.pos.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
      g.setAttribute("aPivot", new THREE.Float32BufferAttribute(this.pivot, 3));
      g.setAttribute("aOrder", attr(this.order));
      const m = new THREE.Mesh(g, popMaterial(new THREE.MeshLambertMaterial({ vertexColors: true }), fill));
      m.castShadow = m.receiveShadow = true;
      m.customDepthMaterial = popMaterial(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), fill);
      out.add(m);
    }
    if (this.glowPos.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(this.glowPos, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(this.glowCol, 3));
      g.setAttribute("aPivot", new THREE.Float32BufferAttribute(this.glowPivot, 3));
      g.setAttribute("aOrder", attr(this.glowOrder));
      out.add(new THREE.Mesh(g, popMaterial(new THREE.MeshBasicMaterial({ vertexColors: true }), fill)));
    }
    return out;
  }
}

/** Adds the "furnish the room" effect: at fill 0 the room is bare gray walls, at 1 every piece has popped in. */
function popMaterial<T extends THREE.Material>(material: T, fill: { value: number }): T {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFill = fill;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
        attribute vec3 aPivot; attribute float aOrder; uniform float uFill;
        float popScale(float t) { t = clamp(t, 0.0, 1.0); float u = t - 1.0; return t <= 0.0 ? 0.0 : 1.0 + 2.4 * u * u * u + 1.4 * u * u; }`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        if (aOrder >= 0.0) transformed = aPivot + (transformed - aPivot) * popScale(uFill * 3.0 - aOrder * 2.0);`)
      .replace("#include <color_vertex>", `#include <color_vertex>
        #ifdef USE_COLOR
        if (aOrder < 0.0) vColor.rgb = mix(vec3(0.30, 0.31, 0.34) * (0.5 + dot(vColor.rgb, vec3(0.33))), vColor.rgb, clamp(uFill * 2.5, 0.0, 1.0));
        #endif`);
  };
  material.customProgramCacheKey = () => "pop";
  return material;
}

/* ------------------------------------------------------------------ walls */

const WALL = 1.9, T = 0.26, CREAM = 0xfff4e2;
type Door = { side: Side; at: number; w?: number };
type WallOptions = { cap?: number; wall?: number; open?: string; doors?: Door[]; height?: number };

function walls(k: Kit, r: Rect, o: WallOptions = {}) {
  const h = o.height ?? WALL, i = T / 2;
  const sides: Record<Side, [number, number, number, number]> = {
    n: [r.x1, r.z1 + i, r.x2, r.z1 + i], s: [r.x1, r.z2 - i, r.x2, r.z2 - i], w: [r.x1 + i, r.z1, r.x1 + i, r.z2], e: [r.x2 - i, r.z1, r.x2 - i, r.z2],
  };
  k.shell(() => {
    for (const side of Object.keys(sides) as Side[]) {
      if (o.open?.includes(side)) continue;
      const [ax, az, bx, bz] = sides[side], flat = side === "n" || side === "s", len = flat ? bx - ax : bz - az;
      let from = 0;
      const pieces: [number, number][] = [];
      for (const d of (o.doors ?? []).filter((x) => x.side === side).sort((p, q) => p.at - q.at)) {
        const half = (d.w ?? 1.7) / 2;
        pieces.push([from, d.at * len - half]); from = d.at * len + half;
      }
      pieces.push([from, len]);
      for (const [s, e] of pieces) {
        const l = e - s; if (l < 0.08) continue;
        const mid = (s + e) / 2, x = flat ? ax + mid : ax, z = flat ? az : az + mid;
        k.box(flat ? l : T, h, flat ? T : l, o.wall ?? CREAM, x, 0, z);
        k.box(flat ? l : T + 0.03, 0.13, flat ? T + 0.03 : l, o.cap ?? 0xffffff, x, h, z);
      }
    }
  });
}

/* ------------------------------------------------------------------ rooms */

export type RoomSpec = {
  id: string; floor: FloorId; rect: Rect; floorColor: number; walls?: WallOptions; noWalls?: boolean;
  /** Rooms a visitor can tap. The rest are drawn plain. */
  tap?: boolean;
  /** A spot inside a bigger room: its floor sits on top of that room's floor, and it wins the tap. */
  patch?: boolean;
  dress?: (k: Kit, r: Rect) => void;
};

const RAINBOW = [0xff3b3b, 0xff8a1f, 0xffd23f, 0x34c759, 0x2f80ff, 0x9d4edd];
const BALLS = [0xff6a1a, 0xf5b800, 0xff3dae, 0xffffff, 0x9d4edd];
const NEON = [0xff3fd8, 0x29f0ff, 0x7dff4a, 0xffe14a, 0xff5a3c];

function chair(k: Kit, x: number, z: number, c: number, ry = 0) {
  k.soft(0.7, 0.12, 0.7, 0.15, c, x, 0.62, z, { ry });
  k.cyl(0.07, 0.62, 0xd7dbe3, x, 0, z, 6);
  k.box(0.68, 0.62, 0.1, c, x + Math.sin(ry) * -0.32, 0.72, z + Math.cos(ry) * -0.32, { ry });
}
function table(k: Kit, w: number, d: number, c: number, x: number, z: number, leg = 0xc9ced8) {
  k.soft(w, 0.14, d, 0.2, c, x, 0.98, z);
  for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(0.1, 0.98, 0.1, leg, x + a * (w / 2 - 0.25), 0, z + b * (d / 2 - 0.25));
}
function treadmill(k: Kit, x: number, z: number) {
  k.soft(1.1, 0.22, 2.5, 0.1, 0x23283a, x, 0, z); k.box(0.8, 0.03, 2.2, 0x0d0f16, x, 0.22, z);
  for (const a of [-0.48, 0.48]) k.box(0.1, 1.5, 0.1, 0x9aa3b5, x + a, 0.2, z - 1.0, { rx: -0.12 });
  k.box(1.1, 0.5, 0.12, 0xe04444, x, 1.55, z - 1.1, { rx: -0.5 });
}

const R1 = (a: number, b: number, c: number, d: number) => rect("first", a, b, c, d);
const RG = (a: number, b: number, c: number, d: number) => rect("ground", a, b, c, d);
const R2 = (a: number, b: number, c: number, d: number) => rect("second", a, b, c, d);
const R3 = (a: number, b: number, c: number, d: number) => rect("third", a, b, c, d);

/** The elevator: one shaft, same spot on every floor, with gold up and down arrows on the car floor. */
const elevator = (id: string, floor: FloorId, r: Rect): RoomSpec => ({
  id, floor, rect: r, floorColor: 0x24304f, walls: { cap: 0xf5b800, wall: 0xaeb8cc, height: 1.9, doors: [{ side: "e", at: 0.5, w: 1.9 }] },
  dress(k) {
    for (const [z, turn] of [[r.cz - 0.75, 0], [r.cz + 0.75, Math.PI]] as const) k.add(new THREE.CylinderGeometry(0.62, 0.62, 0.06, 3), 0xffc928, r.cx, 0.04, z, { ry: turn + Math.PI }, true);
  },
});
function desk(k: Kit, x: number, z: number, screens = 1, top = 0xffffff, seat = 0x20242f) {
  table(k, 2.4, 1.1, top, x, z, 0x2b303f);
  for (let i = 0; i < screens; i++) { const u = x + (i - (screens - 1) / 2) * 0.95; k.box(0.85, 0.55, 0.07, 0x11141d, u, 1.3, z - 0.3); k.box(0.75, 0.45, 0.03, 0x4fb3ff, u, 1.35, z - 0.25, {}, true); }
  chair(k, x, z + 1.05, seat, Math.PI);
}

export const ROOM_SPECS: RoomSpec[] = [
  /* ---------------- first floor, street level ---------------- */
  {
    id: "lobby", floor: "first", rect: R1(1288, 1205, 1374, 1274), floorColor: 0xffc928, tap: false,
    walls: { cap: 0xf5b800, open: "n", doors: [{ side: "s", at: 0.55, w: 2.6 }] },
    dress(k, r) {
      k.soft(3.6, 1.15, 0.95, 0.3, 0x14213d, r.cx - 0.6, 0, r.cz - 0.6); k.soft(3.8, 0.13, 1.15, 0.3, 0xffffff, r.cx - 0.6, 1.15, r.cz - 0.6);
      k.box(0.8, 0.55, 0.08, 0x111827, r.cx - 1.3, 1.4, r.cz - 0.6, { rx: -0.2 });
      k.box(2.2, 0.05, 1.2, 0xff6a1a, r.cx + 0.4, 0, r.z2 - 1.1);
      k.peg(r.cx - 0.4, r.cz - 1.6, 0xff6a1a, false);
    },
  },
  {
    id: "jungle", floor: "first", rect: R1(1078, 1145, 1248, 1300), floorColor: 0x2b6fd6, tap: true,
    walls: { cap: 0x9d4edd, open: "nw", doors: [{ side: "e", at: 0.2, w: 4.6 }] },
    dress(k, r) {
      const purple = 0x7a2fd0, x0 = r.cx - 1.2, x1 = r.x2 - 1.5, z0 = r.z1 + 2.5, z1 = r.z2 - 3.4, xs = [x0, (x0 + x1) / 2, x1], zs = [z0, (z0 + z1) / 2, z1];
      // ball pit
      const px = r.x1 + 3.7, pz = r.cz + 0.5;
      k.soft(6.4, 0.95, 6.6, 0.6, 0x1f9fe0, px, 0, pz); k.soft(5.4, 0.2, 5.6, 0.5, 0xffe9b0, px, 0.82, pz);
      const rr = random(11);
      for (let i = 0; i < 190; i++) k.ball(0.23, BALLS[i % 5], px + (rr() - 0.5) * 5, 1.02 + rr() * 0.22, pz + (rr() - 0.5) * 5.2, 1);
      // climbing tower
      for (const x of xs) for (const z of zs) k.cyl(0.14, 5.4, purple, x, 0, z, 8);
      for (const y of [0.45, 2.5, 4.0, 5.3]) { for (const z of zs) k.box(x1 - x0, 0.16, 0.16, purple, r.cx + (x0 + x1) / 2 - r.cx, y, z); for (const x of xs) k.box(0.16, 0.16, z1 - z0, purple, x, y, (z0 + z1) / 2); }
      const hw = (x1 - x0) / 2, hd = (z1 - z0) / 2;
      k.soft(hw - 0.2, 0.2, hd - 0.2, 0.15, 0xf5b800, x0 + hw / 2, 2.55, z0 + hd / 2); k.soft(hw - 0.2, 0.2, hd - 0.2, 0.15, 0x2dcf6e, x1 - hw / 2, 2.55, z0 + hd / 2);
      k.soft(hw - 0.2, 0.2, hd - 0.2, 0.15, 0x38c8ff, x1 - hw / 2, 2.55, z1 - hd / 2); k.soft(hw - 0.2, 0.2, hd - 0.2, 0.15, 0xff3dae, x0 + hw / 2, 4.05, z1 - hd / 2);
      for (let i = 0; i < 6; i++) k.box(0.05, 1.4, 0.05, 0xffffff, x0 + 0.3 + (i * (x1 - x0 - 0.6)) / 5, 2.7, z1);
      for (let i = 0; i < 3; i++) k.box(x1 - x0, 0.05, 0.05, 0xffffff, (x0 + x1) / 2, 3.0 + i * 0.4, z1);
      k.add(new THREE.ConeGeometry(2.0, 1.3, 4), 0xf5b800, x0 + hw / 2, 6.0, z1 - hd / 2, { ry: Math.PI / 4 });
      // tube slide into the pit
      k.tube([[x0 + 0.6, 4.8, z0 + 1.0], [x0 - 1.0, 4.5, z0 + 0.6], [x0 - 2.1, 3.7, z0 + 1.8], [x0 - 1.4, 2.9, z0 + 3.2], [x0 - 2.0, 2.0, z0 + 4.4], [x0 - 3.2, 1.35, z0 + 4.7]], 0.62, [0xe0315a, 0x8b2fc9, 0xe0315a, 0x8b2fc9, 0xf5b800]);
      k.peg(x1 - 1, z1 - 1.0, 0x38c8ff, true, 2.75); k.peg(px - 1, pz + 1.4, 0x2dcf6e, true, 0.9, 0x2b1b10); k.peg(px + 1.2, pz - 1.8, 0xff3dae, true, 0.9, 0xd9a441);
    },
  },
  {
    id: "villages", floor: "first", rect: R1(1016, 1145, 1078, 1300), floorColor: 0x3a4468, tap: true,
    walls: { cap: 0xff6a1a, open: "ne" },
    dress(k, r) {
      const x = r.x1 + 1.35, step = (r.d - 0.7) / 4, zz = (i: number) => r.z1 + 0.5 + step * (i + 0.5);
      const shop = (i: number, wall: number, roof: number, trim: number) => {
        const z = zz(i);
        k.box(2.0, 2.7, step - 0.18, wall, x, 0, z); k.box(0.12, 1.55, 0.95, 0x2b1b10, x + 1.0, 0, z + 0.3); k.box(0.14, 0.7, 0.75, 0x9fe6ff, x + 1.0, 1.0, z - 0.85);
        k.box(0.2, 0.42, step - 0.5, trim, x + 1.05, 2.05, z); return { z, roof };
      };
      const a = shop(0, 0xf3dcb4, 0xc9582a, 0xff6a1a); // market
      for (let i = 0; i < 6; i++) k.box(0.9, 0.1, 0.42, i % 2 ? 0xffffff : 0xff6a1a, x + 1.35, 1.85, a.z - 1.05 + i * 0.42, { rz: -0.4 });
      k.box(2.1, 0.22, step - 0.1, 0xc9582a, x, 2.7, a.z);
      const b = shop(1, 0xffe9cf, 0xffffff, 0xffffff); k.box(0.16, 0.6, 0.18, 0xe03131, x + 1.12, 2.8, b.z); k.box(0.16, 0.18, 0.6, 0xe03131, x + 1.12, 3.0, b.z); k.box(2.1, 0.22, step - 0.1, 0xe8c79a, x, 2.7, b.z); // hospital
      const c = shop(2, 0xd22f2f, 0xd22f2f, 0xffffff); k.add(new THREE.CylinderGeometry(1.15, 1.15, 2.0, 18, 1, false, 0, Math.PI), 0xd22f2f, x, 2.7, c.z, { rz: Math.PI / 2, rx: 0 }); // fire station
      const d = shop(3, 0xf0c98f, 0xb5482f, 0x8b2f1f); k.add(new THREE.ConeGeometry(1.75, 1.3, 4), 0xb5482f, x, 3.35, d.z, { ry: Math.PI / 4 }); k.cyl(0.3, 0.5, 0xffffff, x, 3.8, d.z, 8); // school
      for (let i = 0; i < 6; i++) k.box(0.14, 0.03, 0.9, 0xffd23f, r.x2 - 1.0, 0, r.z1 + 1.4 + i * 2.1);
      // little car
      const cz = r.z1 + 5.4; k.soft(0.9, 0.5, 1.4, 0.3, 0xff6a1a, r.x2 - 0.9, 0.2, cz); k.soft(0.7, 0.45, 0.7, 0.2, 0xffe14a, r.x2 - 0.9, 0.7, cz);
      for (const u of [-0.45, 0.45]) for (const v of [-0.45, 0.45]) k.cyl(0.2, 0.12, 0x222222, r.x2 - 0.9 + u, 0.14, cz + v, 10, 0.2, { rz: Math.PI / 2 });
      k.peg(r.x2 - 1.1, r.z1 + 8.6, 0xf5b800); k.peg(r.x2 - 0.6, r.z1 + 10.3, 0x9d4edd, false, 0, 0x3a2414);
    },
  },
  {
    id: "softplay", floor: "first", rect: R1(1016, 957, 1130, 1125), floorColor: 0xa8e08a, tap: true,
    walls: { cap: 0x2dcf6e, doors: [{ side: "s", at: 0.55, w: 3.6 }] },
    dress(k, r) {
      const mats = [0xff8fb8, 0x7fd4ff, 0xffe08a, 0xb9f5a0, 0xd5b8ff];
      const nx = 5, nz = 6, w = (r.w - 1.2) / nx, d = (r.d - 2.6) / nz;
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) k.box(w - 0.05, 0.07, d - 0.05, mats[(i * 2 + j) % 5], r.x1 + 0.6 + w * (i + 0.5), 0, r.z1 + 2.0 + d * (j + 0.5));
      // mountain wall
      for (const [x, h, c] of [[1.9, 3.4, 0x2fbf4a], [4.4, 4.4, 0x3fd05a], [6.9, 3.2, 0x27a840]] as const) { k.add(new THREE.ConeGeometry(1.7, h, 4), c, r.x1 + x, h / 2, r.z1 + 0.9, { ry: Math.PI / 4 }); k.add(new THREE.ConeGeometry(0.5, h * 0.28, 4), 0xffffff, r.x1 + x, h * 0.875, r.z1 + 0.9, { ry: Math.PI / 4 }); }
      k.cyl(0.75, 0.15, 0xffd23f, r.x1 + 8.4, 2.6, r.z1 + 0.5, 18, 0.75, { rx: Math.PI / 2 });
      // climbing triangle with rainbow rungs
      for (const s of [-1, 1]) { for (const z of [-1.1, 1.1]) k.box(0.14, 3.0, 0.14, 0xe2b277, r.x1 + 2.4 + s * 0.75, 0, r.cz - 1 + z, { rz: s * 0.5 }); for (let i = 0; i < 6; i++) k.cyl(0.08, 2.2, RAINBOW[i], r.x1 + 2.4 + s * (1.35 - i * 0.23), -0.65 + i * 0.44, r.cz - 1, 8, 0.08, { rx: Math.PI / 2 }); }
      // foam blocks, arch, ramp and steps
      k.soft(1.3, 1.3, 1.3, 0.2, 0xff6a1a, r.x2 - 1.4, 0.07, r.cz - 2.2); k.soft(1.1, 1.1, 1.1, 0.2, 0xff3dae, r.x2 - 2.6, 0.07, r.cz - 1.0, { ry: 0.5 });
      for (let i = 0; i < 3; i++) k.soft(1.0, 0.45 * (i + 1), 2.0, 0.12, [0x38c8ff, 0xf5b800, 0x9d4edd][i], r.cx + 0.1 + i * 1.0, 0.07, r.z2 - 3.0);
      k.add(new THREE.TorusGeometry(1.15, 0.34, 8, 18, Math.PI), 0x9d4edd, r.x1 + 2.6, 0.07, r.z2 - 3.4);
      k.cyl(0.6, 1.8, 0x2dcf6e, r.x2 - 1.6, 0.5, r.cz + 1.2, 16, 0.6, { rx: Math.PI / 2 });
      k.peg(r.cx - 0.2, r.cz + 1.3, 0xff6a1a, true, 0, 0xd9a441); k.peg(r.x1 + 4.6, r.cz - 2.6, 0x2f80ff); k.peg(r.x1 + 1.2, r.z2 - 1.3, 0x14213d, false);
    },
  },
  {
    id: "suitup", floor: "first", rect: R1(1132, 1050, 1248, 1127), floorColor: 0x9c7bff, tap: true,
    walls: { cap: 0x9d4edd, doors: [{ side: "s", at: 0.8, w: 2.2 }] },
    dress(k, r) {
      k.cyl(1.6, 0.05, 0x14213d, r.cx, 0, r.cz + 0.7, 28); k.cyl(1.1, 0.07, 0xff6a1a, r.cx, 0, r.cz + 0.7, 24); k.cyl(0.65, 0.09, 0xf5b800, r.cx, 0, r.cz + 0.7, 20);
      // two racks of capes along the back wall
      for (const x of [r.cx - 1.9, r.cx + 2.3]) {
        k.box(3.4, 0.1, 0.1, 0xe2b277, x, 1.95, r.z1 + 0.65); for (const u of [-1.65, 1.65]) k.box(0.1, 2.0, 0.1, 0xe2b277, x + u, 0, r.z1 + 0.65);
        RAINBOW.forEach((c, i) => k.box(0.38, 1.3, 0.18, c, x - 1.25 + i * 0.5, 0.6, r.z1 + 0.65, { rz: i % 2 ? 0.06 : -0.06 }));
      }
      // costume cubbies, mirror, prop bins
      for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { k.box(0.8, 0.78, 1.0, 0xe2b277, r.x1 + 0.72, j * 0.82, r.z1 + 1.7 + i * 1.05); k.box(0.1, 0.48, 0.66, RAINBOW[(i + j * 3) % 6], r.x1 + 1.14, j * 0.82 + 0.14, r.z1 + 1.7 + i * 1.05); }
      k.box(0.12, 2.3, 1.5, 0xf5b800, r.x2 - 0.4, 0, r.cz + 0.2); k.box(0.06, 2.0, 1.2, 0xcdeeff, r.x2 - 0.48, 0.15, r.cz + 0.2, {}, true);
      for (let i = 0; i < 3; i++) k.soft(0.8, 0.6, 0.7, 0.15, [0xe03131, 0x2f80ff, 0x2dcf6e][i], r.x1 + 2.4 + i * 1.0, 0, r.z2 - 0.8);
      k.peg(r.cx + 1.9, r.cz + 0.2, 0xe03131); k.add(new THREE.ConeGeometry(0.42, 1.0, 10), 0x2f80ff, r.cx + 1.9, 0.45, r.cz);
      k.peg(r.cx - 1.6, r.cz + 1.0, 0x2dcf6e, true, 0, 0xd9a441); k.add(new THREE.ConeGeometry(0.42, 1.0, 10), 0xf5b800, r.cx - 1.6, 0.45, r.cz + 0.8);
    },
  },
  {
    id: "jump", floor: "first", rect: R1(1250, 900, 1428, 1188), floorColor: 0x38c8ff, tap: true,
    walls: { cap: 0x1f9fe0, open: "ns", doors: [{ side: "w", at: 0.88, w: 4.6 }] },
    dress(k, r) {
      const x = r.x2 - 4.7, w = 7.6, top = r.z1 + 1.4;
      // trampoline court, two by two
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
        const bx = x + (i - 0.5) * 3.8, bz = top + 2.2 + j * 4.3;
        k.soft(3.7, 0.7, 4.2, 0.25, (i + j) % 2 ? 0x7a2fd0 : 0x1f4fd1, bx, 0, bz); k.box(2.6, 0.05, 3.1, 0x10131f, bx, 0.7, bz); k.box(0.7, 0.02, 0.12, 0xffffff, bx, 0.76, bz); k.box(0.12, 0.02, 0.7, 0xffffff, bx, 0.76, bz);
      }
      // foam pit
      const fz = top + 11.6; k.soft(w, 1.05, 5.0, 0.35, 0xf5b800, x, 0, fz); k.soft(w - 1, 0.1, 4.0, 0.25, 0x14213d, x, 1.0, fz);
      const rr = random(7), foam = [0x2dcf6e, 0x1f9fe0, 0xe03131, 0x38c8ff, 0xf5b800];
      for (let i = 0; i < 120; i++) k.box(0.62, 0.62, 0.62, foam[i % 5], x + (rr() - 0.5) * (w - 1.7), 0.75 + rr() * 0.35, fz + (rr() - 0.5) * 3.3, { rx: rr() * 3, ry: rr() * 3, rz: rr() * 3 });
      // net posts and hoops
      for (let i = 0; i < 5; i++) k.cyl(0.11, 4.0, 0x7a2fd0, x - w / 2 - 0.25, 0, top + 0.2 + i * 3.45, 8);
      for (const y of [2.0, 3.0, 3.9]) k.box(0.05, 0.06, 13.8, 0xd8dcf2, x - w / 2 - 0.25, y, top + 7.1);
      for (let i = 0; i < 20; i++) k.box(0.03, 2.4, 0.03, 0xd8dcf2, x - w / 2 - 0.25, 1.5, top + 0.4 + i * 0.7);
      for (const s of [-1.9, 1.9]) { k.box(0.14, 3.6, 0.14, 0x333a4d, x + s, 0, r.z1 + 0.5); k.box(1.5, 1.0, 0.1, 0xffffff, x + s, 2.9, r.z1 + 0.62); k.add(new THREE.TorusGeometry(0.36, 0.06, 6, 16), 0xff5a1f, x + s, 3.1, r.z1 + 1.1, { rx: Math.PI / 2 }); }
      // light strips on the net, the posts and the hoops
      const glow = 0x29e6ff, nx = x - w / 2 - 0.25;
      k.box(0.16, 0.16, 14.0, glow, nx, 4.0, top + 7.1, {}, true);
      for (const i of [0, 2, 4]) k.box(0.1, 3.9, 0.1, glow, nx - 0.14, 0.05, top + 0.2 + i * 3.45, {}, true);
      for (const s of [-1.9, 1.9]) { for (const y of [2.82, 3.9]) k.box(1.7, 0.1, 0.12, glow, x + s, y, r.z1 + 0.7, {}, true); for (const u of [-0.8, 0.8]) k.box(0.1, 1.16, 0.12, glow, x + s + u, 2.82, r.z1 + 0.7, {}, true); }
      // steps, shoe shelves and the rose bears, outside the net
      for (let i = 0; i < 3; i++) k.box(0.5, 0.3 * (i + 1), 1.7, 0xff2f8f, nx - 1.35 + i * 0.5, 0, top + 6.3);
      for (const z of [top + 4.3, top + 8.3]) { k.box(0.7, 1.05, 2.1, 0xff9a1f, nx - 0.5, 0, z); for (const y of [0.16, 0.6]) for (const u of [-0.5, 0.5]) k.box(0.04, 0.32, 0.86, 0x7a3a08, nx - 0.86, y, z + u); }
      const bz = top + 10.5, bear = (y: number, z: number, c: number, heart: number, f = 1) => {
        k.ball(0.27 * f, c, nx - 0.85, y + 0.24 * f, z, 1); k.ball(0.2 * f, c, nx - 0.87, y + 0.62 * f, z, 1);
        for (const u of [-0.15, 0.15]) k.ball(0.08 * f, c, nx - 0.85, y + 0.8 * f, z + u * f, 0);
        k.ball(0.11 * f, heart, nx - 0.85 - 0.24 * f, y + 0.28 * f, z, 0);
      };
      k.box(0.08, 3.0, 1.1, 0xffffff, nx - 0.4, 0, bz); for (const u of [-0.55, 0.55]) k.box(0.8, 3.0, 0.08, 0xffffff, nx - 0.8, 0, bz + u);
      for (let i = 0; i < 4; i++) k.box(0.8, 0.08, 1.1, 0xffffff, nx - 0.8, i * 0.97, bz);
      for (let i = 0; i < 3; i++) bear(0.08 + i * 0.97, bz, i % 2 ? 0xffffff : 0xd81e34, i % 2 ? 0xd81e34 : 0xffffff);
      bear(3.0, bz - 0.28, 0xd81e34, 0xffffff, 1.25); bear(3.0, bz + 0.35, 0xffffff, 0xd81e34, 0.9);
      // the clear bump balls
      for (const [u, z] of [[1.7, top + 4.6], [-1.6, top + 7.6]] as const) { k.ball(0.75, 0xc9f4ff, x + u, 1.5, z, 2); for (const a of [0, 1.05, 2.1]) k.add(new THREE.TorusGeometry(0.78, 0.05, 6, 22), 0x7fdcff, x + u, 1.5, z, { ry: a }); }
      // climbing holds and bench on the walkway wall
      k.box(0.35, 3.6, 3.4, 0x55617f, r.x1 + 0.5, 0, r.z1 + 2.2); for (let i = 0; i < 22; i++) k.ball(0.15, RAINBOW[i % 6], r.x1 + 0.72, 0.35 + rr() * 3.0, r.z1 + 0.8 + rr() * 2.8, 0);
      k.soft(0.9, 0.55, 3.6, 0.2, 0xffffff, r.x1 + 1.0, 0, r.cz + 0.5);
      k.peg(x - 1.9, top + 2.4, 0xff6a1a, true, 1.5, 0xd9a441); k.peg(x + 1.9, top + 6.3, 0xff3dae, true, 1.1); k.peg(x + 1.5, fz - 0.6, 0xffffff, true, 0.9, 0x2b1b10); k.peg(r.x1 + 2.6, r.cz + 1.6, 0x14213d, false);
    },
  },
  {
    id: "lounge", floor: "first", rect: R1(1269, 845, 1428, 900), floorColor: 0xf3e4c8, tap: false, noWalls: true,
    dress(k, r) { for (const u of [0.63, 0.92]) { const x = r.x1 + r.w * u - 0.4; k.cyl(0.95, 0.12, 0xffffff, x, 0.98, r.cz, 20); k.cyl(0.12, 1, 0xaab2c2, x, 0, r.cz, 8); for (const s of [-1, 1]) chair(k, x + s * 1.35, r.cz, 0xff6a1a, s * -Math.PI / 2); } k.peg(r.x1 + 9.9, r.cz - 1.2, 0x2dcf6e, false); },
  },
  {
    // the row of cabinets between the walkway and the trampolines, from the party tables down
    id: "arcade", floor: "first", rect: R1(1287, 858, 1321, 966), floorColor: 0x3a2a86, tap: true, noWalls: true, patch: true,
    dress(k, r) {
      const x = r.x2 - 0.75, body = [0x1b2152, 0xc4262e, 0x5a1fa8, 0x0f7a5a, 0xd9480f], lit = [0x29f0ff, 0xffe14a, 0xff3fd8, 0x7dff4a, 0xffffff];
      for (let i = 0; i < 4; i++) {
        const z = r.z1 + 0.95 + i * 1.75;
        k.box(1.2, 1.2, 1.35, body[i], x, 0, z); k.box(0.75, 2.75, 1.35, body[i], x + 0.23, 0, z);
        k.box(0.75, 0.14, 1.3, 0x11141d, x - 0.32, 1.15, z, { rz: 0.16 }); // controls
        for (let b = 0; b < 4; b++) k.ball(0.09, RAINBOW[(b + i) % 6], x - 0.38, 1.36, z - 0.42 + b * 0.28, 1);
        k.box(0.06, 0.85, 1.05, lit[i], x - 0.2, 1.45, z, { rz: -0.16 }, true); // screen
        k.box(0.5, 0.42, 1.35, lit[(i + 1) % 5], x - 0.1, 2.5, z, {}, true); // marquee
      }
      k.peg(x - 1.35, r.z1 + 2.7, 0xff6a1a, true, 0, 0xd9a441); k.peg(x - 1.35, r.z1 + 6.2, 0x2f80ff, true, 0, 0x2b1b10);
    },
  },
  {
    // on the walkway wall, just above the Suit Up Station
    id: "vending", floor: "first", rect: R1(1252, 956, 1274, 1012), floorColor: 0xf5b800, tap: true, noWalls: true, patch: true,
    dress(k, r) {
      const x = r.x1 + 0.75, z = r.cz - 0.4, snacks = [0xe03131, 0xffd23f, 0x2dcf6e, 0xff6a1a, 0x2f80ff, 0xff3dae];
      k.box(1.3, 3.0, 2.6, 0x1d2030, x, 0, z); k.box(0.05, 2.1, 1.75, 0xdff6ff, x + 0.66, 0.65, z - 0.3);
      for (let s = 0; s < 4; s++) for (let i = 0; i < 5; i++) k.box(0.08, 0.34, 0.26, snacks[(i + s * 2) % 6], x + 0.7, 0.75 + s * 0.5, z - 0.98 + i * 0.34);
      // the same snacks on the end panel, so it reads as a vending machine from the street side
      k.box(1.0, 1.9, 0.05, 0xffffff, x, 0.7, z + 1.31); for (let s = 0; s < 3; s++) for (let i = 0; i < 3; i++) k.box(0.22, 0.36, 0.08, snacks[(i * 2 + s) % 6], x - 0.3 + i * 0.3, 0.85 + s * 0.56, z + 1.34);
      k.box(0.06, 0.6, 0.4, 0x7dff4a, x + 0.67, 1.6, z + 0.92, {}, true); k.box(1.1, 0.3, 2.4, 0xc06bff, x, 3.0, z, {}, true);
      k.cyl(0.42, 1.0, 0x2b303f, x - 0.1, 0, r.z2 - 0.55, 14);
    },
  },
  {
    id: "dino", floor: "first", rect: R1(1269, 770, 1335, 845), floorColor: 0x7ccf4a, tap: true,
    walls: { cap: 0x2dcf6e, doors: [{ side: "s", at: 0.25 }] },
    dress(k, r) {
      const g = 0xb8a24a, x = r.x2 - 1.7, z = r.z1 + 1.7;
      k.soft(3.0, 0.1, 2.6, 0.4, 0x2fae3f, x + 0.1, 0, z);
      k.ball(0.75, g, x, 1.5, z, 2, [1.5, 1, 0.95]); for (const a of [-0.55, 0.55]) for (const b of [-0.35, 0.35]) k.cyl(0.2, 1.1, g, x + a, 0, z + b, 8);
      k.cyl(0.38, 2.7, g, x - 1.15, 1.75, z, 10, 0.2, { rz: 0.35 }); k.ball(0.36, g, x - 1.75, 4.35, z, 2, [1.5, 0.9, 0.9]); k.cyl(0.32, 1.7, g, x + 1.45, 0.75, z, 8, 0.05, { rz: -1.25 });
      for (let i = 0; i < 9; i++) { k.box(0.32, 1.1 + (i % 3) * 0.4, 0.14, [0x2fae3f, 0x4cc95a, 0x1f8a30][i % 3], r.x1 + 0.6 + i * 0.55, 0.9 - (i % 3) * 0.2, r.z1 + 0.42); }
      k.cyl(1.0, 0.12, 0x2b303f, r.x1 + 1.7, 0.98, r.z2 - 2.0, 22); k.cyl(0.12, 1, 0x2b303f, r.x1 + 1.7, 0, r.z2 - 2.0, 8);
      for (const [a, c] of [[0.4, 0xff6a1a], [1.9, 0xf5b800], [3.6, 0x2dcf6e]] as const) chair(k, r.x1 + 1.7 + Math.cos(a) * 1.3, r.z2 - 2.0 + Math.sin(a) * 1.2, c, -a + Math.PI / 2 + Math.PI);
      k.cyl(0.32, 0.4, 0xffffff, r.x1 + 1.7, 1.1, r.z2 - 2.0, 14); k.cyl(0.05, 0.25, 0xff3dae, r.x1 + 1.7, 1.5, r.z2 - 2.0, 6);
      k.peg(r.x2 - 0.9, r.z2 - 1.0, 0xffd23f);
    },
  },
  {
    id: "neon", floor: "first", rect: R1(1335, 770, 1428, 845), floorColor: 0x241a5e, tap: true,
    walls: { cap: 0xff3fd8, wall: 0x2a2166, doors: [{ side: "s", at: 0.8 }] },
    dress(k, r) {
      const rr = random(5);
      for (let i = 0; i < 26; i++) k.box(0.85, 0.07, 0.07, NEON[i % 5], r.x1 + 0.9 + rr() * (r.w - 1.8), 0.35 + rr() * 1.35, r.z1 + 0.34, { rz: rr() * 3 }, true);
      for (let i = 0; i < 12; i++) k.box(0.07, 0.07, 0.8, NEON[i % 5], r.x2 - 0.34, 0.35 + rr() * 1.35, r.z1 + 0.8 + rr() * (r.d - 1.8), { rx: rr() * 3 }, true);
      k.soft(3.6, 0.14, 1.4, 0.25, 0xf4f0ff, r.cx, 1.0, r.cz + 0.4); k.box(3.3, 0.06, 1.44, NEON[0], r.cx, 0.94, r.cz + 0.4, {}, true); for (const s of [-1.4, 1.4]) k.box(0.12, 1, 0.9, 0x4b3fa0, r.cx + s, 0, r.cz + 0.4);
      for (let i = 0; i < 6; i++) k.cyl(0.36, 0.62, NEON[i % 5], r.cx - 1.2 + (i % 3) * 1.2, 0, r.cz + 0.4 + (i < 3 ? -1.25 : 1.25), 14, 0.36, {}, true);
      for (let i = 0; i < 4; i++) { k.ball(0.36, NEON[i], r.x1 + 0.9 + (i % 2) * 0.55, 2.5 + i * 0.28, r.z2 - 1.1 - (i > 1 ? 0.5 : 0), 2, undefined, true); }
      for (let i = 0; i < 22; i++) k.ball(0.07, NEON[i % 5], r.x1 + 0.6 + rr() * (r.w - 1.2), 0.05, r.z1 + 0.7 + rr() * (r.d - 1.4), 0, undefined, true);
      k.peg(r.x2 - 1.5, r.z2 - 1.3, 0xffffff);
    },
  },
  {
    id: "lego", floor: "first", rect: R1(1086, 770, 1177, 866), floorColor: 0xffd75e, tap: true,
    walls: { cap: 0xf5b800, doors: [{ side: "s", at: 0.2 }] },
    dress(k, r) {
      const c4 = [0xe03131, 0x2f80ff, 0xffd23f, 0x2dcf6e];
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) k.box(0.72, 0.05, 0.72, c4[(i * 3 + j) % 4], r.cx - 1.1 + i * 0.74, 0, r.z2 - 3.6 + j * 0.74);
      table(k, 2.6, 1.6, 0xffffff, r.cx, r.cz - 0.4); k.box(1.9, 0.06, 1.1, 0x2f80ff, r.cx, 1.12, r.cz - 0.4);
      for (let i = 0; i < 9; i++) k.box(0.32, 0.24, 0.24, c4[i % 4], r.cx - 0.7 + (i % 5) * 0.34, 1.18 + Math.floor(i / 5) * 0.24, r.cz - 0.4 + (i % 2) * 0.24);
      ([[-0.7, -1.3, 0], [0.7, -1.3, 0], [-0.7, 1.3, Math.PI], [0.7, 1.3, Math.PI]] as const).forEach(([a, b, ry], i) => chair(k, r.cx + a, r.cz - 0.4 + b, c4[i], ry));
      // brick towers and the big brick figure
      for (let t = 0; t < 4; t++) for (let i = 0; i < 6 - t; i++) { k.box(0.62, 0.42, 0.5, c4[(i + t) % 4], r.x1 + 0.8 + t * 0.8, i * 0.44, r.z1 + 0.7); }
      const x = r.x2 - 1.2, z = r.z1 + 1.3; k.box(0.95, 0.95, 0.6, 0x2f80ff, x, 0, z); k.box(1.15, 1.1, 0.65, 0xe03131, x, 0.98, z); for (const s of [-0.78, 0.78]) k.box(0.3, 1.0, 0.4, 0xffd23f, x + s, 1.05, z); k.cyl(0.42, 0.72, 0xffd23f, x, 2.1, z, 16); k.cyl(0.2, 0.18, 0xffd23f, x, 2.82, z, 12);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) k.box(0.7, 0.5, 0.75, [0xffffff, 0x2dcf6e, 0xff6a1a, 0xffd23f][(i + j) % 4], r.x2 - 0.75, j * 0.56, r.cz + 0.3 + i * 0.85);
      k.peg(r.cx - 1.9, r.cz + 0.8, 0x2f80ff); k.peg(r.cx + 1.6, r.cz + 1.9, 0xff3dae, true, 0, 0xd9a441);
    },
  },
  {
    id: "craft", floor: "first", rect: R1(1016, 770, 1086, 866), floorColor: 0xffa25c, tap: true,
    walls: { cap: 0xff6a1a, doors: [{ side: "s", at: 0.75 }] },
    dress(k, r) {
      const rr = random(29);
      for (let i = 0; i < 12; i++) k.cyl(0.18 + rr() * 0.3, 0.03, RAINBOW[i % 6], r.x1 + 0.7 + rr() * (r.w - 1.4), 0, r.z1 + 0.9 + rr() * (r.d - 1.8), 12);
      table(k, 2.0, 1.2, 0xf0cf98, r.cx - 0.6, r.cz + 0.1, 0xd8a45c); k.box(1.5, 0.03, 0.9, 0xffffff, r.cx - 0.6, 1.12, r.cz + 0.1);
      for (let i = 0; i < 5; i++) k.cyl(0.09, 0.32, RAINBOW[i], r.cx - 1.2 + i * 0.28, 1.12, r.cz - 0.2, 8);
      for (const [a, b] of [[-0.6, 1.0], [0.5, 1.0], [-0.1, -0.95]] as const) k.box(0.55, 0.6, 0.55, 0xd8a45c, r.cx - 0.6 + a, 0, r.cz + 0.1 + b);
      // rainbow curtain, easel, cardboard playhouse, giant four in a row
      RAINBOW.forEach((c, i) => k.box(0.26, 2.7, 0.18, c, r.cx + 0.1 + i * 0.27, 0, r.z1 + 0.45));
      k.box(1.1, 1.3, 0.08, 0xffffff, r.x1 + 1.1, 0.9, r.z1 + 0.9, { rx: -0.16 }); k.box(0.7, 0.12, 0.06, 0xff3dae, r.x1 + 1.1, 1.6, r.z1 + 1.0, { rx: -0.16 }); for (const s of [-0.4, 0.4]) k.box(0.09, 1.7, 0.09, 0xd8a45c, r.x1 + 1.1 + s, 0, r.z1 + 1.0);
      const hx = r.x2 - 1.2, hz = r.cz - 0.4; k.box(1.5, 1.5, 1.7, 0xfafafa, hx, 0, hz); k.add(new THREE.ConeGeometry(1.35, 0.9, 4), 0xe9e9ee, hx, 1.95, hz, { ry: Math.PI / 4 }); k.box(0.5, 0.95, 0.05, 0x2b303f, hx, 0, hz + 0.86);
      k.box(1.5, 1.1, 0.2, 0x2f5fe0, r.x1 + 1.2, 0.25, r.z2 - 1.0); for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) k.cyl(0.11, 0.24, (i + j) % 2 ? 0xffd23f : 0xe03131, r.x1 + 0.68 + i * 0.35, 0.33 + j * 0.31, r.z2 - 1.0, 10, 0.11, { rx: Math.PI / 2 });
      k.peg(r.cx + 0.9, r.z2 - 1.7, 0x9d4edd, true, 0, 0x2b1b10);
    },
  },
  // plain areas, never labeled
  { id: "f-hall", floor: "first", rect: R1(1016, 868, 1269, 898), floorColor: 0xd9dfea, noWalls: true },
  { id: "f-hall2", floor: "first", rect: R1(1250, 1188, 1288, 1224), floorColor: 0xd9dfea, noWalls: true },
  { id: "f-stairs", floor: "first", rect: R1(1179, 770, 1267, 866), floorColor: 0x7e8aa6, walls: { doors: [{ side: "e", at: 0.85, w: 1.6 }] }, dress: (k, r) => { for (let i = 0; i < 9; i++) k.box(0.55, 0.16 * (i + 1), 2.2, 0xb9c2d4, r.x1 + 1.0 + i * 0.58, 0, r.z2 - 1.7); } },
  { id: "f-store", floor: "first", rect: R1(1075, 900, 1246, 955), floorColor: 0xaab4c8, walls: {} },
  { id: "f-rest", floor: "first", rect: R1(1132, 957, 1248, 1048), floorColor: 0xaab4c8, walls: { doors: [{ side: "e", at: 0.4, w: 1.5 }] } },
  elevator("f-elev", "first", R1(1252, 1224, 1287, 1274)),
  { id: "f-front-stairs", floor: "first", rect: R1(1376, 1190, 1428, 1274), floorColor: 0x9aa6bd, walls: { doors: [{ side: "w", at: 0.7, w: 1.5 }] }, dress: (k, r) => { for (let i = 0; i < 7; i++) k.box(1.6, 0.18 * (i + 1), 0.55, 0xb9c2d4, r.x2 - 1.3, 0, r.z2 - 1.4 - i * 0.6); } },

  /* ---------------- ground floor ---------------- */
  {
    id: "sand", floor: "ground", rect: RG(481, 1120, 607, 1188), floorColor: 0x8a6a45, tap: true,
    walls: { cap: 0xf5b800, doors: [{ side: "w", at: 0.55 }] },
    dress(k, r) {
      const rr = random(13), x = r.cx + 0.7; k.soft(r.w - 3.2, 0.5, r.d - 1.9, 0.3, 0x5a4024, x, 0, r.cz); k.soft(r.w - 3.7, 0.18, r.d - 2.4, 0.25, 0xf3dca8, x, 0.42, r.cz);
      for (let i = 0; i < 7; i++) k.cyl(0.55 + rr() * 0.5, 0.35 + rr() * 0.4, 0xecd096, x + (rr() - 0.5) * 5.8, 0.55, r.cz + (rr() - 0.5) * 2.2, 14, 0.12);
      k.cyl(0.42, 0.5, 0xecd096, x + 2.6, 0.58, r.cz + 0.7, 12, 0.34); k.cyl(0.42, 0.5, 0xecd096, x + 2.6, 1.05, r.cz + 0.7, 12, 0.25);
      // digger
      const dx = x - 1.6, dz = r.cz + 0.3; k.box(1.1, 0.3, 0.8, 0x222831, dx, 0.6, dz); k.box(0.85, 0.6, 0.65, 0xf5b800, dx, 0.9, dz); k.box(1.0, 0.16, 0.16, 0xf5b800, dx + 0.75, 1.35, dz, { rz: 0.55 }); k.box(0.8, 0.15, 0.15, 0xf5b800, dx + 1.35, 1.2, dz, { rz: -0.8 }); k.box(0.3, 0.32, 0.4, 0x222831, dx + 1.6, 0.75, dz);
      k.cyl(0.24, 0.42, 0xe03131, x + 0.6, 0.6, r.cz - 0.9, 12, 0.32); k.cyl(0.24, 0.42, 0x2f80ff, x + 1.3, 0.6, r.cz - 0.5, 12, 0.32);
      for (let i = 0; i < 3; i++) k.soft(1.15, 0.5, 1.1, 0.2, 0xffd23f, r.x1 + 1.0, 0, r.z1 + 1.0 + i * 1.3 + (i === 2 ? 0.4 : 0));
      k.peg(x + 0.2, r.cz + 1.0, 0x2dcf6e, true, 0.45); k.peg(x - 2.8, r.cz - 0.8, 0xff6a1a, true, 0.45, 0xd9a441);
    },
  },
  {
    id: "gym", floor: "ground", rect: RG(481, 772, 607, 1120), floorColor: 0x4a5470, tap: true,
    walls: { cap: 0x38c8ff, doors: [{ side: "w", at: 0.1 }] },
    dress(k, r) {
      for (let i = 0; i < 4; i++) treadmill(k, r.x2 - 1.7 - i * 1.6, r.z1 + 2.2);
      k.box(0.7, 0.14, 8.4, 0x20242f, r.x2 - 0.75, 0.55, r.cz + 1); k.box(0.7, 0.14, 8.4, 0x20242f, r.x2 - 0.75, 1.15, r.cz + 1);
      for (let i = 0; i < 12; i++) for (const y of [0.7, 1.3]) k.cyl(0.19, 0.6, i % 3 ? 0x3b4256 : 0xe04444, r.x2 - 0.75, y - 0.1, r.cz - 2.8 + i * 0.7, 8, 0.19, { rz: Math.PI / 2 });
      const bench = (x: number, z: number) => { k.soft(0.7, 0.24, 2.0, 0.12, 0x181b26, x, 0.6, z); k.box(0.2, 0.6, 1.3, 0xe04444, x, 0, z); for (const s of [-0.75, 0.75]) k.box(0.13, 1.9, 0.13, 0x9aa3b5, x + s, 0, z - 0.9); k.cyl(0.06, 2.9, 0xd7dbe3, x, 0.35, z - 0.9, 8, 0.06, { rz: Math.PI / 2 }); for (const s of [-1.3, 1.3]) k.cyl(0.5, 0.18, 0x20242f, x + s, 1.7, z - 0.9, 16, 0.5, { rz: Math.PI / 2 }); };
      bench(r.x2 - 4.2, r.cz - 3.2); bench(r.x2 - 4.2, r.cz + 1.0); bench(r.x2 - 4.2, r.cz + 5.0);
      const sx = r.x1 + 2.2, sz = r.z2 - 2.6; for (const a of [-1.2, 1.2]) for (const b of [-1.2, 1.2]) k.box(0.16, 3.2, 0.16, 0xe04444, sx + a, 0, sz + b); for (const b of [-1.2, 1.2]) k.box(2.5, 0.16, 0.16, 0xe04444, sx, 3.1, sz + b); for (const a of [-1.2, 1.2]) k.box(0.16, 0.16, 2.5, 0xe04444, sx + a, 3.1, sz);
      k.peg(r.x2 - 4.9, r.cz - 0.9, 0x38c8ff, false); k.peg(r.x2 - 3.3, r.z1 + 2.5, 0xff3dae, false, 0.2, 0xd9a441);
    },
  },
  { id: "g-gymside", floor: "ground", rect: RG(481, 897, 521, 1048), floorColor: 0x8a96b0, walls: { wall: 0xdfe5ef } },
  { id: "g-hall", floor: "ground", rect: RG(437, 772, 480, 1190), floorColor: 0xc3ccdc, noWalls: true },
  { id: "g-hall2", floor: "ground", rect: RG(474, 1190, 560, 1272), floorColor: 0xc3ccdc, noWalls: true },
  elevator("g-elev", "ground", RG(438, 1222, 473, 1272)),
  { id: "g-stairs", floor: "ground", rect: RG(560, 1190, 607, 1272), floorColor: 0x9aa6bd, walls: { doors: [{ side: "w", at: 0.8, w: 1.5 }] }, dress: (k, r) => { for (let i = 0; i < 7; i++) k.box(1.6, 0.18 * (i + 1), 0.55, 0xb9c2d4, r.x2 - 1.3, 0, r.z1 + 1.2 + i * 0.6); } },
  { id: "g-back", floor: "ground", rect: RG(362, 772, 450, 893), floorColor: 0xaab4c8, walls: { open: "e" } },
  { id: "g-rest", floor: "ground", rect: RG(201, 772, 362, 963), floorColor: 0x8f9bb4, walls: {} },
  { id: "g-rest2", floor: "ground", rect: RG(201, 965, 285, 1300), floorColor: 0x8f9bb4, walls: {} },
  { id: "g-rest3", floor: "ground", rect: RG(287, 895, 435, 1300), floorColor: 0x8f9bb4, walls: {} },

  /* ---------------- second floor ---------------- */
  {
    id: "gaming", floor: "second", rect: R2(341, 468, 431, 604), floorColor: 0x4353c9, tap: true,
    walls: { cap: 0x38c8ff, wall: 0x2b3478, doors: [{ side: "n", at: 0.75 }] },
    dress(k, r) {
      const rr = random(3);
      for (let i = 0; i < 11; i++) k.add(new THREE.CircleGeometry(0.5 + rr() * 0.4, 3), [0x5b6ae0, 0x1b2152, 0x8089e8][i % 3], r.x1 + 0.29, 0.95, r.z1 + 1.0 + i * 0.95, { ry: Math.PI / 2, rx: 0 });
      k.box(r.w - 0.6, 0.07, 0.07, 0x38c8ff, r.cx, 1.75, r.z1 + 0.32, {}, true); k.box(0.07, 0.07, r.d - 0.6, 0x38c8ff, r.x1 + 0.32, 1.78, r.cz, {}, true); k.box(0.07, 0.07, r.d - 0.6, 0x9d4edd, r.x2 - 0.32, 1.78, r.cz, {}, true);
      const tv = (z: number, c: number) => { k.box(0.14, 1.35, 2.2, 0x0b0d16, r.x1 + 0.45, 0.85, z); k.box(0.06, 1.1, 1.95, c, r.x1 + 0.54, 0.97, z, {}, true); };
      tv(r.z1 + 2.4, 0x29f0ff); tv(r.cz + 0.4, 0xff3fd8); tv(r.z2 - 2.2, 0x7dff4a);
      const seat = (z: number, c: number) => { k.soft(0.95, 0.5, 0.95, 0.2, c, r.x1 + 2.9, 0.3, z); k.soft(0.3, 1.35, 0.9, 0.14, c, r.x1 + 3.35, 0.45, z, { rz: -0.12 }); k.cyl(0.4, 0.3, 0x111318, r.x1 + 2.9, 0, z, 10); };
      seat(r.z1 + 2.4, 0xe04444); seat(r.cz + 0.4, 0x38c8ff); seat(r.z2 - 2.2, 0xf5b800);
      k.soft(1.4, 0.65, 4.2, 0.3, 0x171a28, r.x2 - 1.4, 0, r.cz); k.soft(0.5, 1.4, 4.2, 0.2, 0x20253a, r.x2 - 0.75, 0, r.cz);
      k.peg(r.x1 + 2.8, r.z1 + 2.4, 0xffffff, true, 0.55); k.peg(r.x1 + 2.8, r.z2 - 2.2, 0x9d4edd, true, 0.55, 0xd9a441); k.peg(r.x2 - 1.5, r.cz + 0.7, 0xff6a1a, false, 0.4);
    },
  },
  {
    id: "library", floor: "second", rect: R2(201, 399, 293, 513), floorColor: 0xe0b97f, tap: true,
    walls: { cap: 0xf5b800, doors: [{ side: "e", at: 0.35 }] },
    dress(k, r) {
      const rr = random(17), books = [0xe03131, 0x2f80ff, 0x2dcf6e, 0xf5b800, 0xff6a1a, 0x9d4edd, 0xffffff];
      const caseN = (x: number) => { k.box(1.65, 2.7, 0.55, 0x1d212c, x, 0, r.z1 + 0.55); for (let s = 0; s < 4; s++) { k.box(1.65, 0.06, 0.6, 0xd9a62e, x, 0.1 + s * 0.66, r.z1 + 0.58); let u = -0.7; while (u < 0.6) { const w = 0.1 + rr() * 0.12; k.box(w, 0.34 + rr() * 0.2, 0.2, books[Math.floor(rr() * 7)], x + u, 0.16 + s * 0.66, r.z1 + 0.82); u += w + 0.03; } } };
      for (let i = 0; i < 4; i++) caseN(r.x1 + 1.2 + i * 1.75);
      for (let i = 0; i < 4; i++) { const z = r.z1 + 2.0 + i * 1.75; k.box(0.55, 2.7, 1.65, 0x1d212c, r.x1 + 0.55, 0, z); for (let s = 0; s < 4; s++) { k.box(0.6, 0.06, 1.65, 0xd9a62e, r.x1 + 0.58, 0.1 + s * 0.66, z); for (let b = 0; b < 6; b++) if (rr() > 0.25) k.box(0.2, 0.34 + rr() * 0.2, 0.16, books[Math.floor(rr() * 7)], r.x1 + 0.82, 0.16 + s * 0.66, z - 0.65 + b * 0.24); } }
      table(k, 3.6, 1.7, 0xffffff, r.cx + 0.7, r.cz + 1.0, 0x2b303f);
      for (const s of [-1, 0.1, 1.2]) { chair(k, r.cx + 0.7 + s, r.cz + 2.4, 0xff6a1a, Math.PI); chair(k, r.cx + 0.7 + s, r.cz - 0.4, 0xff6a1a, 0); }
      k.box(0.6, 0.06, 0.42, 0x2f80ff, r.cx + 0.2, 1.13, r.cz + 1.1, { ry: 0.3 }); k.box(0.6, 0.06, 0.42, 0xff3dae, r.cx + 1.5, 1.13, r.cz + 0.8, { ry: -0.4 });
      k.peg(r.cx - 0.3, r.cz + 2.5, 0x2dcf6e, true, 0.25); k.peg(r.x2 - 1.0, r.z2 - 1.2, 0x9d4edd, false, 0, 0xd9a441);
    },
  },
  {
    id: "sensory", floor: "second", rect: R2(201, 515, 293, 604), floorColor: 0xf3c6df, tap: true,
    walls: { cap: 0xff9ed2, wall: 0xdff3ff, doors: [{ side: "e", at: 0.35 }] },
    dress(k, r) {
      const pastel = [0xffb3d1, 0xb5e8ff, 0xfff0a8, 0xc9f7c0, 0xdcc6ff];
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) k.box(1.15, 0.05, 1.15, pastel[(i * 2 + j) % 5], r.x1 + 1.5 + i * 1.18, 0, r.cz - 0.8 + j * 1.18);
      for (let i = 0; i < 7; i++) k.cyl(0.42, 0.24, RAINBOW[i % 6], r.x1 + 1.3 + i * 0.85, 0.05, r.cz + 0.5 + Math.sin(i * 1.1) * 0.9, 6, 0.34);
      k.cyl(0.36, 2.7, 0x8fe9ff, r.x2 - 0.9, 0.25, r.z2 - 1.0, 16, 0.36, {}, true); k.cyl(0.55, 0.3, 0xffffff, r.x2 - 0.9, 0, r.z2 - 1.0, 16); k.cyl(0.3, 2.3, 0xe3b6ff, r.x1 + 0.9, 0.25, r.z2 - 1.0, 16, 0.3, {}, true); k.cyl(0.5, 0.3, 0xffffff, r.x1 + 0.9, 0, r.z2 - 1.0, 16);
      table(k, 2.6, 0.9, 0x5bbcf0, r.cx + 0.4, r.z1 + 1.0, 0x2f80ff); for (const s of [-0.8, 0.2, 1.1]) k.cyl(0.3, 0.55, 0x2f80ff, r.cx + 0.4 + s, 0, r.z1 + 2.0, 12);
      k.ball(0.75, 0xffd9ec, r.x1 + 1.3, 0.45, r.z1 + 1.3, 2, [1.2, 0.7, 1.1]); k.ball(0.65, 0xb5e8ff, r.x2 - 1.2, 0.4, r.cz + 0.5, 2, [1.2, 0.7, 1.1]);
      k.peg(r.cx - 0.4, r.cz + 1.3, 0xffffff, true, 0.05, 0xd9a441); k.peg(r.x2 - 2.2, r.z2 - 1.2, 0x2dcf6e, false);
    },
  },
  {
    id: "photo", floor: "second", rect: R2(201, 264, 293, 397), floorColor: 0xd9c7a8, tap: true,
    walls: { cap: 0xff3fd8, wall: 0x2b2e3c, doors: [{ side: "e", at: 0.88 }] },
    dress(k, r) {
      // 360 booth: round stage, swing arm with the camera, ring light
      const x = r.cx + 0.4, z = r.z2 - 3.4;
      k.cyl(1.9, 0.12, 0xff3fd8, x, 0, z, 32, 1.9, {}, true); k.cyl(1.75, 0.4, 0x11141d, x, 0, z, 32); k.cyl(1.5, 0.06, 0x3d4358, x, 0.4, z, 32);
      k.box(2.9, 0.12, 0.2, 0xd7dbe3, x - 1.3, 0.2, z + 0.3, { ry: 0.25 }); k.box(0.14, 2.6, 0.14, 0xd7dbe3, x - 2.65, 0.2, z + 0.65); k.box(0.2, 0.62, 0.4, 0x11141d, x - 2.6, 2.4, z + 0.65);
      k.add(new THREE.TorusGeometry(0.62, 0.09, 8, 28), 0xffffff, x - 2.55, 2.7, z + 0.65, { ry: Math.PI / 2 }, true);
      k.peg(x - 0.45, z, 0xff6a1a, true, 0.45); k.peg(x + 0.45, z + 0.2, 0x29b6ff, true, 0.45, 0xd9a441);
      // family picture corner: paper backdrop, bench, camera and lights
      const bz = r.z1 + 0.7; k.box(4.6, 2.9, 0.1, 0xfff4e2, r.cx, 0, bz); k.box(4.6, 0.05, 2.0, 0xfff4e2, r.cx, 0, bz + 1.0); k.cyl(0.12, 5.0, 0xb9c2d4, r.cx, 0.4, bz, 8, 0.12, { rz: Math.PI / 2 });
      k.soft(2.6, 0.55, 0.8, 0.15, 0xe2b277, r.cx, 0, bz + 0.9);
      k.peg(r.cx - 0.8, bz + 0.95, 0x14213d, false, 0.2); k.peg(r.cx, bz + 1.1, 0xf5b800, true, 0.35, 0xd9a441); k.peg(r.cx + 0.8, bz + 0.95, 0xff3dae, false, 0.2, 0x8a5a2b);
      for (const u of [-3.0, 3.0]) { k.cyl(0.06, 2.2, 0x2b303f, r.cx + u, 0, bz + 2.4, 6); k.box(0.9, 0.9, 0.3, 0x11141d, r.cx + u, 2.0, bz + 2.4, { ry: -u * 0.25 }); k.box(0.78, 0.78, 0.06, 0xfff7d6, r.cx + u * 0.97, 2.06, bz + 2.22, { ry: -u * 0.25 }, true); }
      for (const t of [0, 2.1, 4.2]) k.cyl(0.05, 1.4, 0x2b303f, r.cx + Math.sin(t) * 0.25, 0, bz + 3.6 + Math.cos(t) * 0.25, 6); k.box(0.5, 0.4, 0.5, 0x11141d, r.cx, 1.4, bz + 3.6);
    },
  },
  {
    id: "vault", floor: "second", rect: R2(295, 264, 400, 360), floorColor: 0x3d404c, tap: true,
    walls: { cap: 0xe04444, wall: 0xc9d2d4, doors: [{ side: "s", at: 0.12 }] },
    dress(k, r) {
      // the black and white chevron wall
      for (let i = 0; i < 5; i++) for (const m of [-1, 1]) k.box(1.15, 0.24, 0.06, i % 2 ? 0xffffff : 0x14161d, r.x2 - 2.1 + m * 0.45, 0.1 + i * 0.36, r.z1 + 0.31, { rz: m * 0.62 });
      for (let i = 0; i < 7; i++) k.box(0.62, 1.2, 0.12, i % 2 ? 0x2b303f : 0xe04444, r.x1 + 0.9 + i * 0.68, 0.4, r.z1 + 0.33);
      // podcast table with four mics
      const x = r.cx - 0.2, z = r.cz + 0.3; k.soft(4.0, 0.14, 1.8, 0.6, 0x7a4a2b, x, 0.98, z); for (const u of [-1.3, 1.3]) k.box(0.2, 0.98, 1.0, 0x20242f, x + u, 0, z);
      k.box(1.1, 0.03, 0.5, 0xff3b3b, x, 1.13, z, {}, true);
      for (const u of [-1.1, 1.1]) for (const v of [-1, 1]) {
        k.cyl(0.2, 0.06, 0x11141d, x + u, 1.12, z + v * 0.45, 12); k.cyl(0.04, 0.6, 0x11141d, x + u, 1.12, z + v * 0.45, 6); k.ball(0.19, 0xd7dbe3, x + u, 1.85, z + v * 0.45, 2, [1, 1.35, 1]);
        chair(k, x + u, z + v * 1.5, 0xe9ecf2, v > 0 ? Math.PI : 0);
      }
      k.peg(x - 1.1, z - 1.5, 0x14213d, false, 0.35); k.peg(x + 1.1, z + 1.5, 0xff6a1a, false, 0.35, 0x8a5a2b);
      // recording desk
      k.box(0.9, 1.0, 2.6, 0x20242f, r.x2 - 0.8, 0, r.cz + 1.0); for (const v of [-0.6, 0.6]) { k.box(0.08, 0.7, 1.0, 0x0d0f16, r.x2 - 0.7, 1.1, r.cz + 1.0 + v); k.box(0.04, 0.55, 0.85, v < 0 ? 0x7dff4a : 0x4fb3ff, r.x2 - 0.76, 1.17, r.cz + 1.0 + v, {}, true); }
    },
  },
  {
    id: "store", floor: "second", rect: R2(440, 318, 541, 380), floorColor: 0xf6d9d5, tap: true,
    walls: { cap: 0xd9a62e, wall: 0xfff7f2, doors: [{ side: "s", at: 0.9, w: 1.5 }] },
    dress(k, r) {
      const bags = [0x8b5a2b, 0xd9a62e, 0x14213d, 0xe8a0a8, 0x5b2333, 0x2f6b5a];
      // purse wall
      for (let s = 0; s < 2; s++) { k.box(4.6, 0.08, 0.55, 0xd9a62e, r.x1 + 2.8, 0.75 + s * 0.95, r.z1 + 0.55); for (let i = 0; i < 6; i++) { const x = r.x1 + 0.9 + i * 0.76; k.soft(0.52, 0.42, 0.3, 0.1, bags[(i + s * 2) % 6], x, 0.83 + s * 0.95, r.z1 + 0.55); k.add(new THREE.TorusGeometry(0.17, 0.035, 6, 14, Math.PI), bags[(i + s * 2) % 6], x, 1.24 + s * 0.95, r.z1 + 0.55); } }
      // clothes rack
      const x = r.x2 - 2.0; k.box(2.6, 0.09, 0.09, 0xd9a62e, x, 1.9, r.z1 + 0.9); for (const u of [-1.25, 1.25]) k.box(0.09, 1.95, 0.09, 0xd9a62e, x + u, 0, r.z1 + 0.9);
      for (let i = 0; i < 8; i++) k.box(0.16, 1.15, 0.6, [0xe8a0a8, 0xffffff, 0x14213d, 0xd9a62e][i % 4], x - 1.0 + i * 0.29, 0.7, r.z1 + 0.9);
      // glass counter with watches
      k.soft(3.4, 1.0, 1.0, 0.15, 0xffffff, r.cx - 0.7, 0, r.cz + 0.9); k.box(3.2, 0.06, 0.86, 0xbfe9ff, r.cx - 0.7, 1.0, r.cz + 0.9, {}, true);
      for (let i = 0; i < 6; i++) k.add(new THREE.TorusGeometry(0.15, 0.05, 6, 14), i % 2 ? 0xd9a62e : 0x2b303f, r.cx - 1.95 + i * 0.5, 1.12, r.cz + 0.9, { rx: Math.PI / 2 });
      k.peg(r.cx - 0.7, r.cz - 0.35, 0x5b2333, false, 0, 0x8a5a2b); k.peg(r.cx + 2.3, r.cz + 0.6, 0x2f80ff, false, 0, 0xd9a441);
    },
  },
  {
    id: "sauna", floor: "second", rect: R2(541, 407, 612, 495), floorColor: 0x8a5a3a, tap: true,
    walls: { cap: 0xe2a45c, wall: 0x2b2e3c, doors: [{ side: "w", at: 0.75, w: 1.5 }] },
    dress(k, r) {
      const wood = 0xe2b277, x = r.cx + 0.3, z = r.z1 + 2.2, w = 3.8, d = 2.8, h = 2.9;
      k.box(w, 0.2, d, wood, x, 0, z); k.box(w, h, 0.16, wood, x, 0, z - d / 2); for (const u of [-1, 1]) k.box(0.16, h, d, wood, x + (u * w) / 2, 0, z);
      k.box(w - 0.4, 0.95, 0.9, 0xc98f52, x, 0.2, z - 0.75); // bench
      for (let i = 0; i < 5; i++) k.box(0.5, 1.5, 0.05, i % 2 ? 0x3f7bff : 0x7a5cff, x - 1.3 + i * 0.65, 1.2, z - d / 2 + 0.12, {}, true); // infrared panels
      k.box(w - 0.4, 0.05, d - 0.5, 0x5a6bff, x, 0.21, z + 0.1, {}, true);
      for (const u of [-1, 1]) k.box(0.6, h, 0.14, wood, x + u * (w / 2 - 0.3), 0, z + d / 2); k.box(0.1, 1.0, 0.1, 0x8a5a2b, x + 0.9, 1.0, z + d / 2 + 0.1); k.box(w + 0.3, 0.3, 0.5, wood, x, h, z + d / 2);
      k.peg(x - 0.6, z - 0.5, 0xffffff, false, 0.7);
      k.soft(2.4, 0.5, 0.8, 0.15, wood, r.x1 + 2.6, 0, r.z2 - 0.9); for (let i = 0; i < 3; i++) k.soft(0.7, 0.16, 0.5, 0.08, i % 2 ? 0x9fd8d0 : 0xffffff, r.x1 + 2.0, 0.5 + i * 0.16, r.z2 - 0.9);
      k.cyl(0.35, 0.6, 0xffffff, r.x2 - 0.8, 0, r.z2 - 0.9, 12); k.ball(0.55, 0x2fae3f, r.x2 - 0.8, 1.05, r.z2 - 0.9, 1);
    },
  },
  { id: "s-lobby", floor: "second", rect: R2(295, 362, 431, 466), floorColor: 0xe6ebf4, noWalls: true, dress: (k, r) => { k.soft(3.4, 0.7, 1.2, 0.25, 0x5b77b8, r.cx + 1, 0, r.cz); k.soft(3.4, 1.3, 0.4, 0.15, 0x4b66a6, r.cx + 1, 0, r.cz - 0.55); k.cyl(0.3, 0.6, 0xffffff, r.x2 - 1, 0, r.z1 + 1.2, 12); k.ball(0.55, 0x2fae3f, r.x2 - 1, 1.1, r.z1 + 1.2, 1); } },
  { id: "s-hall", floor: "second", rect: R2(295, 466, 339, 604), floorColor: 0xe6ebf4, noWalls: true },
  { id: "s-hall2", floor: "second", rect: R2(400, 264, 431, 362), floorColor: 0xd3dae7, noWalls: true },
  { id: "s-off2", floor: "second", rect: R2(541, 318, 612, 407), floorColor: 0xaab4c8, walls: {} },
  { id: "s-lobby2", floor: "second", rect: R2(431, 380, 541, 495), floorColor: 0xd3dae7, noWalls: true },
  { id: "s-lobby3", floor: "second", rect: R2(472, 495, 560, 580), floorColor: 0xd3dae7, noWalls: true },
  elevator("s-elev", "second", R2(437, 528, 472, 580)),
  { id: "s-stairs", floor: "second", rect: R2(560, 497, 612, 580), floorColor: 0x9aa6bd, walls: { doors: [{ side: "w", at: 0.8, w: 1.5 }] }, dress: (k, r) => { for (let i = 0; i < 7; i++) k.box(1.6, 0.18 * (i + 1), 0.55, 0xb9c2d4, r.x2 - 1.3, 0, r.z2 - 1.4 - i * 0.6); } },

  /* ---------------- third floor, the A-Z Enterprises offices ---------------- */
  {
    id: "hq", floor: "third", rect: R3(1016, 264, 1247, 603), floorColor: 0xa9764a, tap: true,
    walls: { cap: 0xd9a62e, wall: 0xf1ede4, doors: [{ side: "e", at: 0.72, w: 2.2 }] },
    dress(k, r) {
      const room = (a: number, b: number, c: number, d: number, doors: Door[], open = "", floor?: number) => {
        const q = R3(a, b, c, d); walls(k, q, { cap: 0xd9a62e, wall: 0xf1ede4, doors, open });
        if (floor !== undefined) k.shell(() => k.box(q.w - 0.2, 0.03, q.d - 0.2, floor, q.cx, 0, q.cz));
        return q;
      };
      // big office: conference table, screen, work desks
      const big = room(1016, 264, 1110, 470, [{ side: "e", at: 0.3 }, { side: "e", at: 0.85 }], "nw");
      k.soft(2.6, 0.14, 6.0, 0.5, 0xffffff, big.cx + 0.2, 0.98, big.cz + 3.1); for (const v of [-2.2, 2.2]) k.box(1.4, 0.98, 0.16, 0x2b303f, big.cx + 0.2, 0, big.cz + 3.1 + v);
      for (let i = 0; i < 4; i++) for (const u of [-1, 1]) chair(k, big.cx + 0.2 + u * 1.85, big.cz + 0.95 + i * 1.42, 0x20242f, u > 0 ? -Math.PI / 2 : Math.PI / 2);
      k.box(0.12, 1.5, 2.9, 0x0d0f16, big.x1 + 0.4, 0.75, big.cz + 3.1); k.box(0.05, 1.3, 2.65, 0x2f80ff, big.x1 + 0.49, 0.85, big.cz + 3.1, {}, true);
      desk(k, big.x1 + 2.0, big.z1 + 1.5, 2); desk(k, big.x2 - 2.0, big.z1 + 1.5, 2); desk(k, big.x1 + 2.0, big.z1 + 4.8, 1);
      k.peg(big.x1 + 2.0, big.z1 + 2.6, 0x14213d, false, 0.3); k.peg(big.cx + 2.05, big.cz + 2.4, 0xd9a62e, false, 0.35, 0x8a5a2b); k.peg(big.cx - 1.65, big.cz + 3.8, 0x2f80ff, false, 0.35, 0x2b1b10);
      // storage, then the three street side offices
      const st = room(1016, 470, 1110, 505, [{ side: "e", at: 0.5, w: 1.3 }], "w", 0x7e8aa6); for (let i = 0; i < 5; i++) k.box(1.1, 0.7 + (i % 3) * 0.35, 0.9, [0xc98f52, 0xe2b277][i % 2], st.x1 + 1.0 + i * 1.25, 0, st.z1 + 0.85);
      const a = room(1016, 505, 1074, 603, [{ side: "e", at: 0.14, w: 1.3 }], "ws"), b = room(1074, 531, 1145, 603, [{ side: "n", at: 0.7, w: 1.4 }], "s"), c = room(1145, 531, 1247, 603, [{ side: "n", at: 0.25, w: 1.4 }], "es");
      desk(k, a.cx, a.cz, 1, 0x5b3a26); desk(k, b.cx, b.cz + 0.1, 1); desk(k, c.cx - 0.6, c.cz + 0.1, 2, 0x5b3a26);
      k.peg(c.cx - 0.6, c.cz + 1.2, 0x5b2333, false, 0.3, 0x8a5a2b); k.soft(0.9, 0.6, 2.2, 0.25, 0x14213d, c.x2 - 0.9, 0, c.cz); for (const q of [a, b]) { k.cyl(0.28, 0.5, 0xffffff, q.x1 + 0.7, 0, q.z2 - 0.8, 12); k.ball(0.45, 0x2fae3f, q.x1 + 0.7, 0.9, q.z2 - 0.8, 1); }
      // kitchenette, small offices, mechanical
      room(1138, 264, 1215, 360, [{ side: "s", at: 0.2, w: 1.3 }], "n", 0x7e8aa6);
      const kit = room(1138, 360, 1170, 454, [{ side: "s", at: 0.5, w: 1.4 }], "n", 0xdfe5ef); k.box(0.7, 1.0, 4.0, 0x2b303f, kit.x1 + 0.6, 0, kit.cz - 0.6); k.box(0.76, 0.1, 4.05, 0xffffff, kit.x1 + 0.6, 1.0, kit.cz - 0.6); k.box(0.8, 2.2, 0.8, 0xd7dbe3, kit.x1 + 0.6, 0, kit.z2 - 1.1);
      const s1 = room(1170, 360, 1215, 408, [{ side: "e", at: 0.5, w: 1.3 }], "nw"), s2 = room(1170, 408, 1215, 454, [{ side: "e", at: 0.5, w: 1.3 }], "nw"); for (const q of [s1, s2]) { k.box(0.8, 1.0, 2.2, 0xffffff, q.x1 + 0.7, 0, q.cz); k.box(0.07, 0.55, 0.8, 0x4fb3ff, q.x1 + 0.6, 1.1, q.cz, {}, true); }
      // lobby with the A-Z name in gold on the floor
      const l = R3(1110, 454, 1247, 531), bar = (x1: number, z1: number, x2: number, z2: number) => k.box(Math.hypot(x2 - x1, z2 - z1) + 0.3, 0.14, 0.5, 0xffc928, (x1 + x2) / 2, 0.03, (z1 + z2) / 2, { ry: -Math.atan2(z2 - z1, x2 - x1) }, true);
      k.shell(() => k.box(l.w - 0.5, 0.03, l.d - 0.5, 0x14161d, l.cx, 0, l.cz));
      const y1 = l.cz - 1.75, y2 = l.cz + 1.75, x = l.cx;
      bar(x - 4.4, y2, x - 2.9, y1); bar(x - 2.9, y1, x - 1.4, y2); bar(x - 3.7, l.cz + 0.6, x - 2.1, l.cz + 0.6); bar(x - 0.6, l.cz, x + 0.6, l.cz); bar(x + 1.5, y1, x + 4.0, y1); bar(x + 4.0, y1, x + 1.5, y2); bar(x + 1.5, y2, x + 4.0, y2);
    },
  },
  { id: "t-lobby", floor: "third", rect: R3(1250, 495, 1376, 580), floorColor: 0xd3dae7, noWalls: true, dress: (k, r) => { k.soft(3.2, 0.7, 1.1, 0.25, 0x14213d, r.cx + 2.2, 0, r.cz + 1.6); k.soft(3.2, 1.3, 0.35, 0.15, 0x0f1830, r.cx + 2.2, 0, r.cz + 2.15); k.peg(r.cx + 0.4, r.cz - 1.2, 0x2f80ff, false); } },
  elevator("t-elev", "third", R3(1252, 531, 1287, 580)),
  { id: "t-stairs", floor: "third", rect: R3(1378, 497, 1428, 580), floorColor: 0x9aa6bd, walls: { doors: [{ side: "w", at: 0.2, w: 1.5 }] }, dress: (k, r) => { for (let i = 0; i < 7; i++) k.box(1.6, 0.18 * (i + 1), 0.55, 0xb9c2d4, r.x2 - 1.3, 0, r.z2 - 1.4 - i * 0.6); } },
];

/** The rooms a visitor can tap, in tour order: street level first, then up to the top, then down. */
export const TOUR = ["jungle", "villages", "softplay", "jump", "arcade", "vending", "suitup", "lego", "craft", "dino", "neon", "gaming", "library", "sensory", "photo", "vault", "store", "sauna", "hq", "sand", "gym"] as const;
export type RoomId = (typeof TOUR)[number];
/** The elevator on each floor. Marked on the map, not a room to open. */
export const ELEVATORS: Record<FloorId, string> = { ground: "g-elev", first: "f-elev", second: "s-elev", third: "t-elev" };

/* ------------------------------------------------------------------ outside */

/** The outside of the real building: light stone fins, dark glass, brown fascia, door canopy. */
function buildShell(): THREE.Group {
  const k = new Kit(), stone = 0xe6ddd2, glass = 0x4f8fc4, dark = 0x2a2422, brown = 0x5f4032, brownLite = 0x6d4c3c, brick = 0x7a3426;
  // A touch wider than the slabs, so the closed building hides every room wall.
  const x0 = -17.95, xm = 2.5, x1 = 17.95, zf = 23.2, zr = 21.3, back = -23.0, HL = 16.2, HR = 12.4;
  k.shell(() => {
    // solid bodies behind the glass
    k.box(xm - x0 - 0.3, HL - 0.4, zf - back - 9.5, 0xcfc6bb, (x0 + xm) / 2, 0, (zf + back + 9.5) / 2 - 0.6);
    k.box(x1 - xm - 0.3, HR - 0.4, zr - back - 9.5, 0xcfc6bb, (x1 + xm) / 2, 0, (zr + back + 9.5) / 2 - 0.6);
    k.box(x1 - x0 - 0.2, 4.4, 10.6, 0xbfb6ab, 0, 0, back + 5.2);
    // left block glass and fins
    k.box(xm - x0 - 0.5, HL - 3, 0.3, glass, (x0 + xm) / 2, 0.8, zf - 0.7); k.box(xm - x0, 0.8, 1.2, brick, (x0 + xm) / 2, 0, zf - 0.45);
    const fin = (x: number, w: number, z: number, h: number, c = stone) => { k.box(w, h - 0.8, 0.9, c, x, 0.8, z); if (c === stone) { k.box(w + 0.7, 0.5, 0.88, c, x, h - 0.5, z); k.box(w + 0.7, 0.5, 0.88, c, x, 0.8, z); } };
    const L = xm - x0; for (const [u, w] of [[0.035, 1.3], [0.375, 1.0], [0.475, 0.0], [0.57, 1.0], [0.965, 1.4]] as const) if (w) fin(x0 + L * u, w, zf - 0.35, HL - 3);
    for (const u of [0.13, 0.25, 0.69, 0.82]) fin(x0 + L * u, 0.7, zf - 0.4, HL - 3, dark);
    for (const y of [3.4, 6.2, 9.0, 11.6]) k.box(L - 0.6, 0.12, 0.1, dark, (x0 + xm) / 2, y, zf - 0.52);
    // right block
    const W = x1 - xm; k.box(W - 0.5, HR - 2.8, 0.3, glass, (x1 + xm) / 2, 0.8, zr - 0.7); k.box(W, 0.8, 1.6, brick, (x1 + xm) / 2, 0, zr - 0.7);
    fin(xm + 0.9, 1.6, zr - 0.35, HR - 2.8); fin(x1 - 0.9, 1.6, zr - 0.35, HR - 2.8);
    for (const u of [0.2, 0.36, 0.5, 0.64, 0.8]) fin(xm + W * u, 0.35, zr - 0.5, HR - 2.8, dark); for (const y of [3.8, 6.6]) k.box(W - 3, 0.14, 0.12, dark, (x1 + xm) / 2, y, zr - 0.5);
    // brown fascia with vertical slats
    k.box(L + 1.0, 3.3, zf - back - 7.0, brown, (x0 + xm) / 2, HL - 2.9, (zf + back + 7.0) / 2 + 0.7); k.box(W + 0.4, 3.0, zr - back - 7.0, brown, (x1 + xm) / 2 + 0.2, HR - 2.7, (zr + back + 7.0) / 2 + 0.9);
    for (let i = 0; i < 40; i++) k.box(0.16, 3.2, 0.1, brownLite, x0 - 0.3 + i * ((L + 0.6) / 39), HL - 2.85, zf + 0.72); for (let i = 0; i < 32; i++) k.box(0.16, 2.9, 0.1, brownLite, xm + 0.2 + i * ((W + 0.1) / 31), HR - 2.65, zr + 0.92);
    // door canopy
    const dx = xm + W * 0.5; k.box(5.6, 1.7, 2.2, brown, dx, 3.0, zr + 0.3); k.box(4.2, 0.95, 0.1, 0x1c1512, dx, 3.4, zr + 1.42); for (const s of [-2.2, 2.2]) k.box(0.85, 3.0, 1.6, stone, dx + s, 0, zr + 0.2); k.box(3.4, 2.8, 0.2, 0x1a2230, dx, 0.1, zr - 0.2); k.box(0.1, 2.8, 0.24, 0xb9c2d4, dx, 0.1, zr - 0.18);
    k.box(3.4, 0.16, 0.06, 0xf5b800, dx, 3.95, zr + 1.5, {}, true); k.box(2.6, 0.1, 0.06, 0xffe9b0, dx, 3.65, zr + 1.5, {}, true);
  });
  return k.build({ value: 1 });
}

function buildStreet(): THREE.Group {
  const k = new Kit();
  k.shell(() => {
    k.box(39, 0.3, 5.0, 0xd8d3ca, 0, -0.42, 24.4); k.box(17, 0.3, 2.0, 0xd8d3ca, 11, -0.43, 21.0); k.box(39, 0.3, 0.35, 0xf5b800, 0, -0.4, 27.0); k.box(39, 0.3, 6.6, 0x566079, 0, -0.56, 30.4);
    for (let i = 0; i < 7; i++) k.box(2.6, 0.04, 0.25, 0xffd23f, -16.5 + i * 5.5, -0.25, 30.4);
    k.box(4.2, 0.05, 6.4, 0x9a4a3c, 9.7, -0.26, 30.4); for (const s of [-2.5, 2.5]) k.box(0.5, 0.06, 6.4, 0xffffff, 9.7 + s, -0.26, 30.4);
    k.cyl(0.14, 5.2, 0x20242f, -8, -0.1, 25.6, 8); k.ball(0.45, 0xfff3c9, -8, 5.4, 25.6, 2, [1, 1.2, 1]); k.cyl(0.55, 0.9, 0xc9c3b8, 2.6, -0.1, 24.0, 12, 0.7); k.ball(0.6, 0x3fae49, 2.6, 1.2, 24.0, 1);
    k.cyl(0.2, 2.0, 0x6b4a2f, -15.5, -0.1, 25.2, 8); k.ball(1.5, 0x9cc93c, -15.5, 3.1, 25.2, 1); k.ball(1.1, 0xb4d94f, -14.7, 3.9, 25.0, 1);
  });
  return k.build({ value: 1 });
}

/* ------------------------------------------------------------------ building */

export type BuiltRoom = { spec: RoomSpec; fill: { value: number }; group: THREE.Group; floorMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>; anchor: THREE.Object3D };
export type Building = {
  root: THREE.Group; shell: THREE.Group; street: THREE.Group;
  floors: Record<FloorId, THREE.Group>; rooms: Map<string, BuiltRoom>;
  /** Middle of each floor plate. The floors are drawn where they really sit over each other. */
  centers: Record<FloorId, THREE.Vector3>;
  /** 0 = bare gray room, 1 = finished room. */
  setFill(id: string, value: number): void;
  setAllFill(value: number): void;
  /** 0 = plain, 1 = lit up. */
  setGlow(id: string, value: number): void;
  /** Meshes to raycast against. userData.room holds the room id. */
  targets: THREE.Mesh[];
  dispose(): void;
};

const SLABS: Record<FloorId, [Rect, ...Rect[]]> = {
  first: [R1(1012, 766, 1250, 1304), R1(1250, 766, 1432, 1278)],
  ground: [RG(197, 768, 437, 1304), RG(437, 768, 611, 1276)],
  second: [R2(197, 260, 435, 608), R2(435, 314, 616, 584)],
  third: [R3(1012, 260, 1250, 608), R3(1250, 491, 1432, 584)],
};
const BARE = new THREE.Color(0x8b909c);

export function createBuilding(): Building {
  const root = new THREE.Group(), rooms = new Map<string, BuiltRoom>(), targets: THREE.Mesh[] = [];
  const floors = {} as Record<FloorId, THREE.Group>;
  for (const id of FLOOR_IDS) {
    const g = (floors[id] = new THREE.Group()); root.add(g);
    const k = new Kit();
    k.shell(() => { for (const s of SLABS[id]) { k.box(s.w, 0.55, s.d, 0xf4f6fb, s.cx, -0.72, s.cz); k.box(s.w - 0.02, 0.22, s.d - 0.02, 0xff6a1a, s.cx, -0.95, s.cz); } });
    g.add(k.build({ value: 1 }));
  }
  for (const spec of ROOM_SPECS) {
    const { rect: r } = spec, group = new THREE.Group(), fill = { value: 1 }, k = new Kit();
    if (!spec.noWalls) walls(k, r, spec.tap === undefined ? { cap: 0xdfe5ef, wall: 0xc8d0de, height: 1.3, ...spec.walls } : spec.walls);
    spec.dress?.(k, r);
    group.add(k.build(fill));
    const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(r.w, 0.18, r.d), new THREE.MeshLambertMaterial({ color: spec.floorColor }));
    floorMesh.position.set(r.cx, spec.patch ? -0.06 : -0.09, r.cz); floorMesh.receiveShadow = true; group.add(floorMesh);
    if (spec.tap) {
      const hit = new THREE.Mesh(new THREE.BoxGeometry(r.w, spec.patch ? 3.4 : 3, r.d), new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.set(r.cx, spec.patch ? 1.7 : 1.5, r.cz); hit.userData.room = spec.id; group.add(hit); targets.push(hit);
    }
    const anchor = new THREE.Object3D(); anchor.position.set(r.cx, 2.6, r.cz); group.add(anchor);
    floors[spec.floor].add(group);
    rooms.set(spec.id, { spec, fill, group, floorMesh, anchor });
  }
  const centers = {} as Record<FloorId, THREE.Vector3>;
  for (const id of FLOOR_IDS) {
    const s = SLABS[id];
    centers[id] = new THREE.Vector3((Math.min(...s.map((q) => q.x1)) + Math.max(...s.map((q) => q.x2))) / 2, 0, (Math.min(...s.map((q) => q.z1)) + Math.max(...s.map((q) => q.z2))) / 2);
  }
  const street = buildStreet(), shell = buildShell();
  floors.first.add(street, shell);
  const color = new THREE.Color();
  const setFill = (id: string, value: number) => {
    const room = rooms.get(id); if (!room) return;
    room.fill.value = value;
    room.floorMesh.material.color.copy(BARE).lerp(color.set(room.spec.floorColor), Math.min(1, value * 2.5));
  };
  return {
    root, shell, street, floors, centers, rooms, targets, setFill,
    setAllFill: (v) => rooms.forEach((_, id) => setFill(id, v)),
    setGlow: (id, v) => { const room = rooms.get(id); if (room) room.floorMesh.material.emissive.copy(room.floorMesh.material.color).multiplyScalar(v * 0.55); },
    dispose: () => root.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: THREE.Material) => m.dispose()); o.customDepthMaterial?.dispose(); } }),
  };
}

/** Same lights everywhere the model is shown. */
export function addLights(scene: THREE.Scene, shadowSize = 2048) {
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8d97c4, 2.1));
  const sun = new THREE.DirectionalLight(0xfff6e6, 2.3);
  sun.position.set(-26, 60, 34); sun.castShadow = true; sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05; sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  return sun;
}
