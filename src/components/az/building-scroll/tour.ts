/**
 * Draws the 3D building for the scroll tour: closed on the street, apart in the
 * air, one floor at a time, closed again. The scroll position decides everything,
 * so scrolling back plays it backward. Knows nothing about React, and only draws
 * while something is moving.
 */
import * as THREE from "three";
import { FLOOR_IDS, TOUR, addLights, createBuilding, type FloorId, type RoomId } from "../building-map/model";
import type { Timeline } from "./timeline";

type Options = { timeline: Timeline; slot: HTMLElement; tag: HTMLElement; onPick: (room: RoomId) => void; onLost: () => void };

const FOV = 24;
const TAN = Math.tan((FOV * Math.PI) / 360);
const REST_SPIN = 0.36;
const STACK: Record<FloorId, number> = { ground: -5, first: 0, second: 5, third: 10 };
const LEVEL: Record<FloorId, number> = { ground: 0, first: 1, second: 2, third: 3 };
const MIDDLE = 1.45;
const APART = 17; // space between the floors when the whole building is apart
const UP = new THREE.Vector3(0, 1, 0);

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (t: number) => { const x = clamp(t); return x * x * x * (x * (x * 6 - 15) + 10); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export class BuildingTour {
  readonly building = createBuilding();
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 1, 900);
  private sun: THREE.DirectionalLight;
  private width = 1;
  private height = 1;
  /** The part of the stage the card leaves free, in pixels. */
  private free = { x: 0, y: 0, w: 1, h: 1 };
  private at = 0;
  private goal = 0;
  private turn = 0;
  private turnGoal = 0;
  private lookX = 0;
  private lookZ = 0;
  private near = 0;
  private glow = new Map<RoomId, number>(TOUR.map((id) => [id, 0]));
  private active: RoomId | null = null;
  private drag: { id: number; x: number; y: number; turn: number; moved: boolean } | null = null;
  private frame = 0;
  private last = 0;
  private running = false;
  private lost = false;
  private ratio = Math.min(window.devicePixelRatio || 1, 2);
  private slow = 0;
  private resize: ResizeObserver;

  constructor(private host: HTMLElement, private options: Options) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    const canvas = this.renderer.domElement;
    canvas.setAttribute("aria-hidden", "true");
    host.prepend(canvas);
    this.sun = addLights(this.scene, window.innerWidth < 700 ? 1024 : 2048);
    this.scene.add(this.building.root);
    host.addEventListener("pointerdown", this.down);
    host.addEventListener("pointermove", this.move);
    host.addEventListener("pointerup", this.up);
    host.addEventListener("pointercancel", this.cancel);
    canvas.addEventListener("webglcontextlost", this.contextLost);
    this.resize = new ResizeObserver(() => this.measure());
    this.resize.observe(host);
    this.resize.observe(options.slot);
    this.measure();
  }

  /* ---------------------------------------------------------------- outside calls */

  /** Where the page is scrolled to, in screens from the start of the tour. */
  setPosition(at: number, jump = false) {
    if (at !== this.goal && !this.drag) this.turnGoal = 0; // scrolling on puts the building straight again
    this.goal = at;
    if (jump) this.settle();
    this.wake();
  }

  setRunning(on: boolean) { this.running = on; if (on) this.wake(); }

  /** Everything where it is going, with no movement in between. */
  settle() { this.at = this.goal; this.turn = this.turnGoal; this.follow(1e3); this.draw(); }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.running = false;
    this.lost = true;
    this.resize.disconnect();
    this.host.removeEventListener("pointerdown", this.down);
    this.host.removeEventListener("pointermove", this.move);
    this.host.removeEventListener("pointerup", this.up);
    this.host.removeEventListener("pointercancel", this.cancel);
    this.renderer.domElement.removeEventListener("webglcontextlost", this.contextLost);
    this.building.dispose();
    this.sun.shadow.map?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  /* ---------------------------------------------------------------- layout */

  private measure() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h || this.lost) return;
    this.width = w; this.height = h;
    const stage = this.host.getBoundingClientRect(), card = this.options.slot.getBoundingClientRect();
    // The card sits under the building on a phone and beside it on a wide screen.
    this.free = card.width > w * 0.6
      ? { x: 0, y: 44, w, h: Math.max(120, card.top - stage.top - 48) }
      : { x: card.right - stage.left, y: 0, w: Math.max(200, stage.right - card.right - 40), h };
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.draw();
    this.wake();
  }

  /** Distance that fits a box of this half size into the free part of the stage. */
  private fit(halfW: number, halfH: number) {
    return Math.max((halfH * this.height) / (TAN * this.free.h), (halfW * this.height) / (TAN * this.free.w));
  }

  /* ---------------------------------------------------------------- the move */

  /** How open the building is, and which level the ride is at, for a scroll position. */
  private pose(at: number) {
    const { chapters, stops } = this.options.timeline;
    const intro = at / chapters[0].length, last = chapters[chapters.length - 1], finale = (at - last.start) / last.length;
    const closing = smooth((finale - 0.2) / 0.55);
    const roof = Math.min(smooth((intro - 0.2) / 0.36), 1 - smooth((finale - 0.42) / 0.4));
    const apart = Math.min(smooth((intro - 0.3) / 0.36), 1 - closing);
    const single = Math.min(smooth((intro - 0.78) / 0.3), 1 - smooth((finale + 0.08) / 0.34));
    let level = LEVEL[stops[0].floor];
    for (let i = 1; i < stops.length; i++) {
      level = mix(level, LEVEL[stops[i].floor], smooth((at - chapters[i + 1].start + 0.24) / 0.34));
    }
    const mid = chapters[0].length, end = last.start;
    const spin = at < mid ? mix(-0.62, REST_SPIN, smooth(intro)) : at > end ? mix(REST_SPIN, 0.3, smooth(finale)) : REST_SPIN + Math.sin(((at - mid) / (end - mid)) * Math.PI * 4) * 0.16;
    return { roof, apart, single, level: mix(MIDDLE, level, single), spin, fill: intro };
  }

  /** Eases the parts that trail the scroll. True while they still move. */
  private follow(dt: number) {
    const { timeline } = this.options, step = timeline.stepAt(this.at), stop = timeline.stops[step.chapter - 1];
    const room = stop ? stop.rooms[step.room] : null, k = 1 - Math.exp(-5 * dt);
    this.active = room;
    let x = 0, z = 0, near = 0, moving = false;
    if (room) {
      const spec = this.building.rooms.get(room)!.spec, c = this.building.centers[spec.floor];
      if (stop.rooms.length > 1) { x = (spec.rect.cx - c.x) * 0.55; z = (spec.rect.cz - c.z) * 0.55; near = 1; }
    }
    const ease = (from: number, to: number) => { const v = mix(from, to, k); if (Math.abs(to - v) < 0.002) return to; moving = true; return v; };
    this.lookX = ease(this.lookX, x); this.lookZ = ease(this.lookZ, z); this.near = ease(this.near, near);
    for (const [id, g] of this.glow) this.glow.set(id, ease(g, id === room ? 1 : 0));
    return moving;
  }

  private wake() {
    if (this.frame || !this.running || this.lost) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  private tick = (now: number) => {
    this.frame = 0;
    const real = (now - this.last) / 1000;
    this.last = now;
    if (this.advance(Math.min(0.2, real)) && this.running) this.frame = requestAnimationFrame(this.tick);
    // A device that cannot keep up gets fewer pixels, not a jerky ride.
    this.slow = real > 0.034 ? this.slow + 1 : Math.max(0, this.slow - 1);
    if (this.slow > 18 && this.ratio > 0.8) { this.slow = 0; this.ratio = Math.max(0.8, this.ratio * 0.72); this.measure(); }
  };

  /** Moves on by dt seconds and draws. True while there is more to do. */
  advance(dt: number) {
    const k = 1 - Math.exp(-8 * dt);
    this.at = Math.abs(this.goal - this.at) < 0.0006 ? this.goal : mix(this.at, this.goal, k);
    this.turn = Math.abs(this.turnGoal - this.turn) < 0.0006 ? this.turnGoal : mix(this.turn, this.turnGoal, k);
    const moving = this.follow(dt);
    this.draw();
    return moving || this.at !== this.goal || this.turn !== this.turnGoal || this.drag !== null;
  }

  private draw() {
    if (this.lost) return;
    const { building, camera } = this, p = this.pose(this.at);
    const spin = p.spin + this.turn;
    const whole = this.fit(27, 42), one = this.fit(24.5, 25.5) * mix(1, 0.82, this.near);
    const distance = mix(mix(this.fit(33, 20), whole, p.apart), one, p.single);
    const tilt = mix(mix(0.2, 0.52, p.apart), 0.95, p.single);
    const screenUp = new THREE.Vector3(0, Math.cos(tilt), -Math.sin(tilt)).lerp(UP, 1 - p.single);
    // One floor at a time: the next one waits just past the edge of the stage.
    const middle = (this.free.y + this.free.h / 2) / this.height;
    const gap = mix(APART, 2 * TAN * distance * Math.max(middle, 1 - middle) + 24, p.single);

    for (const id of FLOOR_IDS) {
      const floor = building.floors[id];
      // Apart, each floor turns about its own middle. Together, they turn as one building.
      floor.position.copy(building.centers[id]).applyAxisAngle(UP, spin).multiplyScalar(-p.apart);
      floor.position.y = STACK[id] * (1 - p.apart);
      floor.position.addScaledVector(screenUp, (LEVEL[id] - p.level) * gap * p.apart);
      floor.rotation.y = spin;
      floor.visible = p.single < 0.98 || Math.abs(LEVEL[id] - p.level) < 0.99;
    }
    building.shell.rotation.y = 0;
    building.shell.position.y = p.roof * p.roof * 62;
    building.shell.visible = p.roof < 0.97;
    building.street.position.y = -70 * p.apart * p.apart;
    building.street.visible = p.apart < 0.9;
    TOUR.forEach((id, i) => building.setFill(id, smooth((p.fill - 0.42 - (i / TOUR.length) * 0.26) / 0.2)));
    this.glow.forEach((g, id) => building.setGlow(id, g));

    const look = new THREE.Vector3(this.lookX, 0.6, this.lookZ).applyAxisAngle(UP, spin).multiplyScalar(p.single);
    look.y += (1 - p.apart) * 5.5;
    camera.position.set(look.x, look.y + Math.sin(tilt) * distance, look.z + Math.cos(tilt) * distance);
    camera.lookAt(look);
    camera.far = distance + 260; camera.near = Math.max(1, distance - 170);
    const { x, y, w, h } = this.free;
    camera.setViewOffset(this.width, this.height, this.width / 2 - (x + w / 2), this.height / 2 - (y + h / 2), this.width, this.height);
    camera.updateMatrixWorld();

    const s = this.sun.shadow.camera, wide = p.single > 0.98 ? 40 : 74;
    if (s.right !== wide) { s.left = -wide; s.right = wide; s.top = wide; s.bottom = -wide; s.near = 1; s.far = 260; s.updateProjectionMatrix(); }
    this.sun.position.set(-39, 90, 51);
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.render(this.scene, camera);
    this.placeTag(p.single, p.level);
  }

  /** The name over the room that is lit. */
  private placeTag(single: number, level: number) {
    const { tag } = this.options, id = this.active;
    const on = id !== null && single > 0.9 && this.glow.get(id)! > 0.35 && Math.abs(LEVEL[this.building.rooms.get(id)!.spec.floor] - level) < 0.04;
    tag.dataset.on = String(on);
    if (!on) return;
    const point = this.building.rooms.get(id)!.anchor.getWorldPosition(new THREE.Vector3()).project(this.camera);
    const half = tag.offsetWidth / 2 + 8;
    const x = clamp(((point.x + 1) / 2) * this.width, this.free.x + half, this.free.x + this.free.w - half);
    const y = clamp(((1 - point.y) / 2) * this.height, this.free.y + 24, this.free.y + this.free.h - 20);
    tag.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
  }

  /* ---------------------------------------------------------------- touch and mouse */

  private roomAt(e: PointerEvent): RoomId | null {
    const box = this.renderer.domElement.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2), this.camera);
    const hit = ray.intersectObjects(this.building.targets.filter((m) => m.parent?.parent?.visible), false)[0];
    return (hit?.object.userData.room as RoomId | undefined) ?? null;
  }
  private onCanvas = (e: PointerEvent) => e.target === this.renderer.domElement;
  private down = (e: PointerEvent) => {
    if (!this.onCanvas(e) || (e.pointerType === "mouse" && e.button !== 0)) return;
    this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, turn: this.turnGoal, moved: false };
  };
  private move = (e: PointerEvent) => {
    const d = this.drag;
    if (!d || d.id !== e.pointerId) {
      if (e.pointerType === "mouse" && this.onCanvas(e)) this.renderer.domElement.style.cursor = this.active && this.roomAt(e) ? "pointer" : "grab";
      return;
    }
    const dx = e.clientX - d.x;
    if (!d.moved && Math.hypot(dx, e.clientY - d.y) > 7) { d.moved = true; this.renderer.domElement.setPointerCapture(e.pointerId); }
    if (d.moved) { this.turnGoal = d.turn + (dx / Math.min(this.width, 900)) * Math.PI * 1.3; this.wake(); }
  };
  private up = (e: PointerEvent) => {
    const d = this.drag;
    this.drag = null;
    if (!d || d.id !== e.pointerId || d.moved || !this.active) return;
    const room = this.roomAt(e);
    if (room) this.options.onPick(room);
  };
  private cancel = () => { this.drag = null; };
  private contextLost = (e: Event) => { e.preventDefault(); this.lost = true; cancelAnimationFrame(this.frame); this.frame = 0; this.options.onLost(); };
}
