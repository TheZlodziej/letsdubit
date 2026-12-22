# Core: Redesign (DUB-81)

Core sentence: Everyone sees one cohesive app that looks like the canvas, with everything it could do before, plus a list of
notifications on every screen and colours of their own.

## Acceptance criteria

AC1 Given any screen, dialog or menu in Light or Dark, when it's compared with its artboard, then colours, type, spacing,
corners and icons are the same.
AC2 Given a button, row or box inside a rounded one, then its corner follows the radius rule in design.md.
AC3 Given any screen, then the bell is in the top bar. When something finishes, fails or changes while another screen is open,
then it pops up in the corner and stays in the bell's list with a button to its screen.
AC4 Given a connection that drops and comes back, then the same notification changes; there is no second one.
AC5 Given Settings, Appearance, when you change a theme's accent, background, panels or text and press Save, then the whole app
uses it, it's still there after a restart, and Use default puts it back. The other theme keeps its own.
AC6 Given any colours you pick, then text, links and statuses stay readable (contrast of 4.5 or more against what they're on). Text that can't be read moves towards white or black,
and a background too far from the panels moves towards them.
AC7 Given Settings, when you search, then only settings whose name or section matches show, ready to change.
AC8 Given more status messages than fit, then only the messages scroll and the buttons stay.
AC9 Given Record with nothing recording or playing, when you press Esc, then "Finish early?" opens (alone or as host).
AC10 Given every option the app had before, then it is still there with the same name.

## Where things are kept

- Own colours are part of the profile, beside the theme: up to four `#RRGGBB` for Light and four for Dark. Only changed ones
  are written. `profile.json` goes to version 2; its step adds none. A colour that can't be read is the theme's own.
- Working out the other colours is the UI's job (`client/ui/src/theme`), a pure function with no library.
- Notifications last until the app closes. Nothing about them is saved.

## Not in this

Own colours in the browser version (it has no Settings); sounds or system notifications; sharing a theme.
