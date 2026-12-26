# DUB-183: A window has the focus as soon as it opens

A test for "Regenerate the voices" failed once in several full runs on 26 Dec: Not now didn't have the focus yet. The app was late, not only the test. The cause is the same as New project's old name after Cancel (fixed in e97d7f6): React runs `useEffect` a moment after its draw is on the screen.

A window that opens put the focus on its button in such an effect, so a key pressed in that moment went to what is under it. Now it's done together with the draw (`useLayoutEffect`), in every window that did it late: a question, Regenerate the voices, Saved, the update, Watch, New project and Regenerate.

The moment is a few milliseconds, so this is rare. The test looks at exactly that moment, so it fails every time without the fix.

Test: `tests/ui/window-focus.test.tsx`.
