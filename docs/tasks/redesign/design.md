# DUB-81: Redesign of the whole app

Jakub, 22 Dec: "branch of dev to redesign whole app. [...] It must be clean but contain the same options as now. We
should start with new another design sheet and put all the screens there."

Canvas: https://claude.ai/artifact/3MHxUpQMEGN2LZyW3L66qd . It replaces the old one.
Its first page has the colours, type, corners, spacing, icons and parts. Its second page has every screen.

## Rules every screen follows

- Type: Geist, Geist Mono for codes, times and numbers. 22 screen title, 16 panel and dialog title, 14 text and
  buttons, 12 labels. 32 is only for the lobby code; the countdown before a take is bigger still.
- Corners: 4 swatches and timeline lines, 8 buttons and fields, 12 cards, dialogs and menus. Something
  right inside a rounded box has the box's radius minus its border and padding, never under 4 (Jakub, 22 Dec: "it should be
  outer_radius-padding to make it look clean"): 7 for a menu's items in its corners (12 minus 1
  border and 4 padding), 4 for a field's buttons and tabs (8 minus 1 and 3), 4 for buttons in the corner of a card, dialog, player bar or notification. It holds for every
  button, icon square, row and inner box ("this rule has to apply to everything"); one further from the edge than the box's radius keeps 8.
- Tight gaps are the same on every side and round the arc (Jakub, 22 Dec: "It should have equal gap with the outer box",
  "until the arc is equal in width"): 4 inside a menu, list or pop-up and between a row and the divider, 3 inside a field
  or a set of tabs. The gap is what shows inside the border. The arc is even only if the border counts in the radius too.
- Uneven padding: each corner takes the padding of its own side, top left the top's, top right the right's, bottom right
  the bottom's, bottom left the left's (Jakub, 22 Dec, with this CSS: `calc(var(--radius) - 8px) calc(var(--radius) - 16px)
  calc(var(--radius) - 12px) calc(var(--radius) - 24px)` for `padding: 8px 16px 12px 24px`), never under 4. Buttons in
  list rows, bars and pop-ups with uneven padding (12 and 16, 16 and 24) come out at 4. It holds on every screen
  ("Apply the unequal padding rule everywhere").
  Only a corner that sits in the box's own corner is rounded by the rule. The others get 4 (Jakub, 22 Dec, on a hovered
  Delete at the end of a menu: "This button does not follow the pading rule"). So a menu's first option is 7 7 4 4, its last
  4 4 7 7, the ones between 4; a field's buttons and tabs are 4 all round; the icon square in a pop-up is 7 4 4 7; rows in
  the bell's list are 4.
  In boxes with the same 20 to 28 padding on both sides of the corner (dialogs, Play's cards, Settings) buttons and fields keep 8 (Jakub picked it, 22 Dec).
- Progress bars: 4 high in the status bar, 6 in lists and cards, 8 in dialogs. Accent while running, green when
  done, amber when stopped, red when failed. A moving piece when there is no percentage yet. The microphone level
  has steps, so it doesn't look like progress.
- Statuses (Jakub, 22 Dec: "this should also be standardized"): an icon and a word in one colour, or the icon alone with
  the word on hover where there's no room. The icon is 16, the word 14, 8 apart, on every screen; only
  the second line of a project's row is 12. Status icons are solid shapes, picked by Jakub from four sets
  (22 Dec); icons on buttons stay outlined. No dots or pills, except the green dot
  on the Local server icon in the sidebar while it runs (Jakub, 22 Dec: "I wanted the online dot to be near the icon"). Green is good, accent is under way, amber needs you, red
  failed, grey is off or not yet. The same status looks the same in a list, the status bar and a notification. The
  Statuses artboards list them all. A word that marks a row and isn't a status is a pill: Current on a take, No lines on
  a character (Jakub, 24 Dec). A player who dropped out is "Disconnected" on Progress too, in place of "Away".
- Spacing: 4, 8, 12, 16, 20, 24, 32. Buttons and fields are 36 high, toolbar buttons 28.
- Icons: our own set, 24 grid, 1.75 line. One icon has one meaning everywhere; the Icons artboard lists them.
- Dialogs: an icon for the type, title, Close, text, then the buttons with the main one last. Red means it deletes or
  ends something. Widths 400, 560 and 720.
- A field's buttons are inside it, at its right end (Jakub, 22 Dec: "I'd like the inputs to have the copy, clear (etc.)
  buttons integrated"): Paste, Clear while there's text to clear in a field you type in, Use default, Copy on what you can only read,
  Regenerate, Change on folders, −0.5 and +0.5 around a time. After Copy the icon is a tick for a moment. The Inputs
  artboards have every input and its states.
- Labels stay as the app has them.

## New

- **Notifications.** A bell in the top bar of every screen, with a dot when something is new. It opens a list with All,
  Errors, Warnings and Info, Mark all as read and Clear all. Each one has a button to its screen. A new one also shows
  in the corner: good news and info for 5 seconds, warnings and errors until they're fixed or closed. A connection has
  one notification that changes: Connection lost turns into Connected again, Sam lost connection into Sam is back.
  Its icon is 22 on a 48 square (40 in the bell's list) tinted with the status's colour, with corners from the rule above:
  7 on the pop-up's side (12 minus 1 and 4) and 4 for the rest, 4 for rows in the list and the square in them (Jakub, 22 Dec: "the icons are either too small or they
  are missing some background").
  Nothing pops up for what the open screen already shows. The Status notifications artboards have them all.
- **Hovered options.** In menus and open lists the hovered option gets the grey button colour, a red one (Delete,
  Disconnect, Remove line) a red tint, and the picked one keeps the accent tint and a tick at the end.
- **Status bar.** Each message has its own frame: 36 high like the buttons, corners 8, 8 apart, problems first. When they
  don't fit, only the messages scroll (arrows at both ends, mouse wheel, dragging); the buttons stay put, and so do the
  time and microphone level in Record. This replaces the pipes between messages (Jakub, 22 Dec: "put into a frame or
  something to separate them", "always keep the navigation buttons"). See the Status bar artboards.
- **Colours.** Settings, Appearance: Light and Dark are the two defaults, System follows the computer. Each has an accent,
  background, panels and text of your choice, each with Use default. Text on the accent turns dark or light by itself.
  Every other colour is worked out from those four (`theme()` in the canvas's source), and links and quiet text get
  lighter or darker until they have a contrast of 4.5. Status colours stay green, amber and red, and characters keep
  theirs. What each colour changes is on the canvas, with five example themes.
- Settings has sections on the left: Profile, Audio, Appearance, Storage, Models. Below them, after a line,
  is Run setup again, which opens the setup wizard straight away and has no screen of its own (Jakub, 22 Dec).
  The open section fills the rest of the width (Jakub, 22 Dec: "I don't like how the settings are not full width").
- The microphone's level, Test mic and Hear myself sit under the Microphone picker as one setting, laid out as in the
  lobby and the setup wizard. They only help you test it, so they have no rows of their own (Jakub, 22 Dec).
- The list of models has no "Speech processing models" label above it, in Settings and in the setup wizard: the section
  is already called Models (Jakub, 22 Dec: "this could disappear"). Screen readers still get the name.
- **Search in Settings**, above the sections ("very important thing to have in this kind of setup"). It finds sections and
  settings by name, shows them right there grouped by section and ready to change, marks the matching letters and dims
  sections without a match. Clear brings the open section back.

- The browser link in the lobby and both addresses on Local server are fields with Copy, in place of the Copy buttons.

- Questions that list people put them right after the text, on the same line, with commas. With more than three, it shows the first three and counts
  the rest: "Ola, Sam, Marek, … (2 more)" (Jakub, 22 Dec). Names inside a sentence follow the same limit.
- **Esc for Finish early** on Record (Jakub, 22 Dec: "Probably should add a shortcut to that (escape or something)"). It
  opens the "Finish early?" question. While a take records or plays, Esc still only stops it.
- Record's panels keep the regular background. The character's colour is only an accent: the current line, the subtitle,
  your take, the name, Next line, and the sliders and ticks on that screen (Jakub, 22 Dec: "used as accent color to indicate the character you are using").
- On Record the microphone picker is in the Take start row, so every shortcut fits in the bar below.

## Same place, other words

Not drawn one by one, they take the place of a text that is: "Joining…" on Join party; the steps "Reading the sound…",
"Detecting characters…" and "Assigning lines to characters…" in a project's row; "No project picked" and "Code copied" in the lobby's
status bar; "The host removed you from the party."; "Saved to Library"; "Muted" at the end of the Mix slider.

## Next

Jakub approved the canvas on 22 Dec at 16:23: "i think the design looks nice. you can start implementing". What is built and
in which order: [core.md](core.md), [plan.md](plan.md).
