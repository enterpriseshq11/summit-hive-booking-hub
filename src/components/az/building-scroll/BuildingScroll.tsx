import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { FloorId, RoomId } from "../building-map/model";
import { Timeline, type Step } from "./timeline";
import type { BuildingTour } from "./tour";
import "./building-scroll.css";

export type ScrollRoom = { id: RoomId; name: string; short?: string; text: string; media: ReactNode; action?: ReactNode };
export type ScrollFloor = { floor: FloorId; name: string; short?: string; text: string; rooms: ScrollRoom[] };

type Props = {
  /** In the order people ride through them. */
  floors: ScrollFloor[];
  label: string;
  intro: ReactNode;
  finale: ReactNode;
  id?: string;
  className?: string;
};

/**
 * The 3D building as a scroll tour. The section is several screens tall and its
 * stage stays put while the page scrolls, so scrolling opens the building and
 * rides through it. With reduced motion, or with no 3D on the device, the same
 * cards show as a plain list and nothing is pinned.
 */
export function BuildingScroll({ floors, label, intro, finale, id, className = "" }: Props) {
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const tag = useRef<HTMLSpanElement>(null);
  const tour = useRef<BuildingTour | null>(null);
  const timeline = useMemo(() => new Timeline(floors.map((f) => ({ floor: f.floor, rooms: f.rooms.map((r) => r.id) }))), [floors]);
  const [step, setStep] = useState<Step>({ chapter: 0, room: 0 });
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [flat, setFlat] = useState(false);
  const [ready, setReady] = useState(false);

  /** How far into the tour the page is, in screens. */
  const position = useCallback(() => {
    const s = section.current, st = stage.current;
    if (!s || !st) return 0;
    const top = parseFloat(getComputedStyle(st).top) || 0;
    return Math.min(timeline.length, Math.max(0, (top - s.getBoundingClientRect().top) / st.offsetHeight));
  }, [timeline]);

  const goTo = useCallback((chapter: number, room = 0) => {
    const s = section.current, st = stage.current;
    if (!s || !st) return;
    const top = parseFloat(getComputedStyle(st).top) || 0;
    window.scrollTo({ top: s.getBoundingClientRect().top + window.scrollY - top + timeline.positionOf(chapter, room) * st.offsetHeight, behavior: "smooth" });
  }, [timeline]);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => { if (query.matches) setFlat(true); };
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (flat) return;
    const sync = () => {
      const at = position(), next = timeline.stepAt(at);
      setStep((now) => (now.chapter === next.chapter && now.room === next.room ? now : next));
      tour.current?.setPosition(at);
    };
    sync();
    window.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    return () => { window.removeEventListener("scroll", sync); window.removeEventListener("resize", sync); };
  }, [flat, position, timeline]);

  useEffect(() => {
    const node = section.current;
    if (flat || !node) return;
    let gone = false, asked = false;
    const load = async () => {
      asked = true;
      try {
        const { BuildingTour: Tour } = await import("./tour");
        if (gone || !stage.current || !slot.current || !tag.current) return;
        const made = new Tour(stage.current, {
          timeline, slot: slot.current, tag: tag.current,
          onPick: (room) => {
            const chapter = floors.findIndex((f) => f.rooms.some((r) => r.id === room));
            if (chapter >= 0) goTo(chapter + 1, floors[chapter].rooms.findIndex((r) => r.id === room));
          },
          onLost: () => setFlat(true),
        });
        tour.current = made;
        made.setPosition(position(), true);
        made.setRunning(true);
        setReady(true);
      } catch {
        if (!gone) setFlat(true);
      }
    };
    // The 3D code comes down shortly before the section is reached. It rests while off screen.
    const soon = new IntersectionObserver(([e]) => { if (e.isIntersecting && !asked) void load(); }, { rootMargin: "50% 0px" });
    const seen = new IntersectionObserver(([e]) => tour.current?.setRunning(e.isIntersecting));
    const start = () => { soon.observe(node); seen.observe(node); };
    if (document.readyState === "complete") start(); else window.addEventListener("load", start, { once: true });
    return () => {
      gone = true;
      window.removeEventListener("load", start);
      soon.disconnect(); seen.disconnect();
      tour.current?.dispose(); tour.current = null;
      setReady(false);
    };
  }, [flat, floors, goTo, position, timeline]);

  /** Keeps the lit room in sight in the row of room buttons, without moving the page. */
  useEffect(() => {
    if (flat) return;
    const on = slot.current?.querySelector<HTMLElement>('[data-on="true"] [aria-pressed="true"]'), row = on?.closest("ul");
    if (on && row) row.scrollTo({ left: on.offsetLeft - row.offsetLeft - (row.clientWidth - on.offsetWidth) / 2, behavior: "smooth" });
  }, [flat, step]);

  const last = floors.length + 1;
  const lit = floors[step.chapter - 1]?.rooms[step.room];

  return (
    <section
      ref={section} id={id} aria-label={label}
      className={`bscroll ${className}`} data-flat={flat} data-ready={ready}
      data-riding={!flat && step.chapter > 0 && step.chapter < last}
      style={{ "--bs-screens": timeline.length + 1 } as CSSProperties}
    >
      <div className="bscroll__stage" ref={stage}>
        <span className="bscroll__tag" ref={tag} data-on="false" aria-hidden="true">{lit ? lit.short ?? lit.name : ""}</span>

        <nav className="bscroll__rail" aria-label="Parts of the building">
          {floors.map((f, i) => (
            <button key={f.floor} type="button" aria-current={step.chapter === i + 1 ? "step" : undefined} onClick={() => goTo(i + 1)}>{f.short ?? f.name}</button>
          ))}
          <button type="button" className="bscroll__skip" onClick={() => {
            const s = section.current;
            if (s) window.scrollTo({ top: s.getBoundingClientRect().bottom + window.scrollY - (parseFloat(getComputedStyle(stage.current!).top) || 0), behavior: "smooth" });
          }}>Skip</button>
        </nav>

        <div className="bscroll__slot" ref={slot}>
          <div className="bscroll__card bscroll__card--open" data-on={flat || step.chapter === 0}>{intro}</div>
          {floors.map((f, i) => {
            const on = step.chapter === i + 1;
            const index = flat ? picked[f.floor] ?? 0 : on ? step.room : step.chapter > i + 1 ? f.rooms.length - 1 : 0;
            const room = f.rooms[index];
            return (
              <div className="bscroll__card" key={f.floor} data-on={flat || on}>
                <h3>{f.name}</h3>
                <p className="bscroll__lead">{f.text}</p>
                <div className="bscroll__room">
                  <div className="bscroll__media" key={room.id}>{flat || Math.abs(step.chapter - i - 1) < 2 ? room.media : null}</div>
                  <div className="bscroll__words">
                    <h4>{room.name}</h4>
                    <p>{room.text}</p>
                    {room.action}
                  </div>
                </div>
                {f.rooms.length > 1 && (
                  <ul className="bscroll__rooms" aria-label={`Rooms, ${f.name}`}>
                    {f.rooms.map((r, n) => (
                      <li key={r.id}>
                        <button type="button" aria-pressed={n === index} onClick={() => (flat ? setPicked((p) => ({ ...p, [f.floor]: n })) : goTo(i + 1, n))}>{r.short ?? r.name}</button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
          <div className="bscroll__card bscroll__card--open" data-on={flat || step.chapter === last}>{finale}</div>
        </div>

        <p className="bscroll__hint" data-on={ready && step.chapter > 0 && step.chapter < last}>Drag to spin it. Tap a room.</p>
      </div>
    </section>
  );
}
