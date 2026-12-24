/**
 * The scroll tour as numbers. One unit is one screen of scrolling.
 * Order: the closed building, each floor in turn, the building closing again.
 */
import type { FloorId, RoomId } from "../building-map/model";

export type TourStop = { floor: FloorId; rooms: RoomId[] };
export type Chapter = { start: number; length: number };
export type Step = { chapter: number; room: number };

const INTRO = 1.15;
const FINALE = 0.95;
/** Scroll on each floor before its first room lights up, for all its rooms, and after the last one. */
const ARRIVE = 0.2;
const PER_ROOM = 0.19;
const LEAVE = 0.12;

export class Timeline {
  readonly chapters: Chapter[] = [];
  readonly length: number;

  constructor(readonly stops: TourStop[]) {
    let at = 0;
    const add = (length: number) => { this.chapters.push({ start: at, length }); at += length; };
    add(INTRO);
    for (const stop of stops) add(ARRIVE + PER_ROOM * Math.max(stop.rooms.length, 1.6) + LEAVE);
    add(FINALE);
    this.length = at;
  }

  /** Which chapter and which room the scroll position is on. Chapter 0 is the opening. */
  stepAt(at: number): Step {
    let chapter = 0;
    while (chapter < this.chapters.length - 1 && at >= this.chapters[chapter + 1].start) chapter++;
    const stop = this.stops[chapter - 1];
    if (!stop) return { chapter, room: 0 };
    const c = this.chapters[chapter], t = (at - c.start - ARRIVE) / (c.length - ARRIVE - LEAVE);
    return { chapter, room: Math.min(stop.rooms.length - 1, Math.max(0, Math.floor(t * stop.rooms.length))) };
  }

  /** The scroll position in the middle of a room. */
  positionOf(chapter: number, room = 0): number {
    const c = this.chapters[chapter], stop = this.stops[chapter - 1];
    if (!stop) return c.start;
    return c.start + ARRIVE + ((room + 0.5) / stop.rooms.length) * (c.length - ARRIVE - LEAVE);
  }
}
