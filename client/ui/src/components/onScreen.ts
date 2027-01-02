// Keeps menus and lists inside the window: moved in at the edges, and scrolling when there is no room for every item.

const EDGE = 4;
/** Menus stay under the title bar: on a Mac the system's window buttons are drawn over the page. */
const TOP = 40;

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(v, max));

function limitHeight(el: HTMLElement, room: number) {
  const tall = el.getBoundingClientRect().height > room;
  el.style.maxHeight = tall ? `${room}px` : "";
  el.style.overflowY = tall ? "auto" : "";
}

function reset(el: HTMLElement) {
  el.style.left = el.style.top = "0px";
  el.style.maxHeight = el.style.overflowY = "";
}

/** A list under its field: above it when only that side has room for all of it, otherwise on the side with more room. */
export function placeUnder(el: HTMLElement, field: DOMRect) {
  const scrolled = el.scrollTop;
  reset(el);
  const below = innerHeight - EDGE - (field.bottom + EDGE);
  const above = field.top - EDGE - TOP;
  const up = el.getBoundingClientRect().height > below && above > below;
  limitHeight(el, Math.max(0, up ? above : below));
  // Measured again: a scrollbar can make it wider.
  const { width, height } = el.getBoundingClientRect();
  // Too wide to start at the field's left edge: it ends at the field's right edge instead.
  const left = field.left + width > innerWidth - EDGE ? field.right - width : field.left;
  el.style.left = `${clamp(left, EDGE, Math.max(EDGE, innerWidth - EDGE - width))}px`;
  el.style.top = `${up ? field.top - EDGE - height : field.bottom + EDGE}px`;
  el.scrollTop = scrolled;
}

/** A menu at a point, moved left and up as far as it needs. With `over`, one that has no room under its button ends there, above it. */
export function placeAt(el: HTMLElement, at: { x: number; y: number; over?: number }) {
  const scrolled = el.scrollTop;
  reset(el);
  limitHeight(el, innerHeight - EDGE - TOP);
  const { width, height } = el.getBoundingClientRect();
  el.style.left = `${clamp(at.x, EDGE, Math.max(EDGE, innerWidth - EDGE - width))}px`;
  const y = at.over !== undefined && at.y + height > innerHeight - EDGE && at.over - height >= TOP ? at.over - height : at.y;
  el.style.top = `${clamp(y, TOP, Math.max(TOP, innerHeight - EDGE - height))}px`;
  el.scrollTop = scrolled;
}

/** A submenu where it fits: to the left near the right edge, moved up near the bottom, and scrolling when taller than the window. */
export function placeBeside(el: HTMLElement) {
  if (el.getBoundingClientRect().right > innerWidth - EDGE) {
    el.dataset.left = "";
    // No room on the left either: the side with more room.
    const l = el.getBoundingClientRect();
    if (l.left < EDGE && l.left < innerWidth - l.right) delete el.dataset.left;
  }
  const r = el.getBoundingClientRect();
  const room = innerHeight - 2 * EDGE;
  limitHeight(el, room);
  const top = Math.max(EDGE, Math.min(r.top, innerHeight - EDGE - Math.min(r.height, room)));
  if (top !== r.top) el.style.top = `${-5 + top - r.top}px`;
  // Neither side has room for all of it: over the menu it opened from.
  const left = clamp(r.left, EDGE, Math.max(EDGE, innerWidth - EDGE - r.width));
  if (left !== r.left) el.style.translate = `${left - r.left}px`;
}
