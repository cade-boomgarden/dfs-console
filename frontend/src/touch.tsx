import { ReactNode, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

/** Responsive rules of the app, in one place:
 *  - width decides layout (Tailwind md/lg/xl, or useMedia when the markup differs)
 *  - input type decides sizing (the `touch:` variant and index.css)
 *  - anything that needs a hover or a modifier key has a touch path here. */

export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (cb) => { const m = window.matchMedia(query); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); },
    () => window.matchMedia(query).matches,
  );
}
/** Below Tailwind's md: one column. */
export const usePhone = () => useMedia("(max-width: 767.98px)");
/** The main pointer is a finger. */
export const useTouch = () => useMedia("(pointer: coarse)");

const HOLD_MS = 400, SLOP = 10;

/** Press-and-hold and tap, for fingers only; a mouse never triggers these.
 *  A handler returns true when it used the gesture, and the click that would
 *  follow is dropped, so holding a Builder row does not also pick it. */
export function useHold({ onHold, onTap }: {
  onHold: (el: Element) => boolean; onTap?: (el: Element) => boolean;
}) {
  const s = useRef({ timer: 0, x: 0, y: 0, live: false, held: false }).current;
  useEffect(() => () => window.clearTimeout(s.timer), [s]);
  const cancel = () => { window.clearTimeout(s.timer); s.live = false; };
  return {
    onTouchStart: (e: React.TouchEvent) => {
      window.clearTimeout(s.timer);
      s.held = false;
      s.live = e.touches.length === 1;
      if (!s.live) return;
      const el = e.target as Element;
      s.x = e.touches[0].clientX; s.y = e.touches[0].clientY;
      s.timer = window.setTimeout(() => { s.held = onHold(el); s.live = false; }, HOLD_MS);
    },
    onTouchMove: (e: React.TouchEvent) => {
      const t = e.touches[0];
      if (Math.hypot(t.clientX - s.x, t.clientY - s.y) > SLOP) cancel();
    },
    onTouchEnd: (e: React.TouchEvent) => {
      const tapped = s.live;
      cancel();
      if ((s.held || (tapped && onTap?.(e.target as Element))) && e.cancelable) e.preventDefault();
    },
    onTouchCancel: cancel,
    // Android opens its own menu on a long press
    onContextMenu: (e: React.MouseEvent) => { if (s.held) e.preventDefault(); },
  };
}

const CONTROL = "button, a, input, select, label, summary, [role=button], .cursor-pointer";

/** `title` tooltips for touch. Browsers only show them on hover, so here a
 *  tap shows the one on plain text or a disabled button, and a hold shows the
 *  one on a working control. Portals bubble through React, so wrapping the app
 *  once covers the drawer too. */
export function TouchTips({ children }: { children: ReactNode }) {
  const [tip, setTip] = useState<{ text: string; at: DOMRect } | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const show = (el: Element) => {
    const t = el.closest("[title]");
    const text = t?.getAttribute("title");
    if (!t || !text) return false;
    setTip({ text, at: t.getBoundingClientRect() });
    return true;
  };
  const hold = useHold({
    onHold: show,
    onTap: (el) => {
      const c = el.closest(CONTROL);
      return !c || (c as HTMLButtonElement).disabled === true ? show(el) : false;
    },
  });

  useLayoutEffect(() => {
    if (!tip || !box.current) { setPos(null); return; }
    const { width, height } = box.current.getBoundingClientRect();
    const { at } = tip, m = 8;
    setPos({
      left: Math.max(m, Math.min(at.left + at.width / 2 - width / 2, window.innerWidth - width - m)),
      top: at.top - height - m > m ? at.top - height - m : at.bottom + m,
    });
  }, [tip]);
  useEffect(() => {
    if (!tip) return;
    const close = () => setTip(null);
    document.addEventListener("touchstart", close, true);
    document.addEventListener("scroll", close, true);
    return () => { document.removeEventListener("touchstart", close, true); document.removeEventListener("scroll", close, true); };
  }, [tip]);

  return (
    <div className="contents" {...hold}>
      {children}
      {tip && createPortal(
        <div ref={box} role="tooltip"
          className="fixed z-[60] max-w-[min(300px,calc(100vw-16px))] panel !bg-[var(--raised)] px-3 py-2 text-xs leading-snug shadow-xl shadow-black/60"
          style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999 }}>{tip.text}</div>,
        document.body,
      )}
    </div>
  );
}

/** Player names are not dictionary words: keep phone keyboards from
 *  correcting or capitalizing them. */
export const nameInput = { autoComplete: "off", autoCorrect: "off", autoCapitalize: "none", spellCheck: false } as const;

/** A finger-sized target around a table checkbox; nothing extra for a mouse. */
export function BoxTap({ children }: { children: ReactNode }) {
  return <label className="contents touch:inline-flex touch:items-center touch:justify-center touch:w-9 touch:h-10 touch:-my-0.5">{children}</label>;
}
