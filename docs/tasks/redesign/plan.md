# Plan: Redesign (DUB-81)

| Module | Change |
| --- | --- |
| client/core profile | `Colours`, `ThemeColours` on `Profile`; `save_profile` takes them |
| client/adapters/profile-file | `profile.json` version 2 with the colours |
| client/desktop | The colours cross the bridge with the profile |
| client/ui tokens | The canvas's colours, light and dark, under the canvas's names |
| client/ui theme | The other colours from the four you pick; puts them on the page |
| client/ui components | Icon set, buttons in fields, StatusBar with a frame for each message, Status, dialogs with an icon and Close, menus, switches, ticks |
| client/ui notifications | The list, the bell, the pop-ups, and what the party sends |
| client/ui features | Each screen laid out as on its artboards |

Order: colours and shared parts, top bar and notifications, then the screens one group at a time, Settings last.
The behaviour behind each screen stays; only what shows it changes.
