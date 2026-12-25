/** What was under the mouse when the last click, double-click or triple-click began. */
let began: EventTarget[] | null = null;
document.addEventListener("mousedown", (e) => { if (e.detail === 1) began = e.composedPath(); }, true);

/**
 * Whether both clicks of a double-click were on the element that handles it. The first one can close a dialog over
 * it (DUB-124: Create project double-clicked also opened the project behind the button).
 */
export const bothClicks = (e: { currentTarget: EventTarget }) => !began || began.includes(e.currentTarget);
