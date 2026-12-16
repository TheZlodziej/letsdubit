# Feature test, 14 Dec 2026

Every feature tried one at a time in the real apps, built from this branch:
two desktop apps (host "Jakub", player "Sam", each with its own profile
folder through `LETSDUBIT_DATA_DIR`), the browser client from
`deploy/web` (player "Ola", headless Edge with a fake microphone), and the
relay in Docker. Pages were driven through the WebView2/Edge DevTools port
and checked for page errors after each area.

Result: 4 bugs found and fixed (each with a regression test), 2 known limits.

## First launch

| Feature | Result |
|---|---|
| Fresh profile shows "Set up Let's dub it!" with Name and Relay server | Pass |
| Continue is disabled with an empty name | Pass |
| Continue opens the app; Settings shows the name and a new UUID computer ID | Pass |

## Settings

| Feature | Result |
|---|---|
| Opens with Save disabled | Pass |
| Name: empty, over 24 characters | Pass: "Type a name", "Use 24 characters or fewer", Save disabled |
| Name: symbols like "Jakub<3" | Pass: allowed (only control characters are refused) |
| Name: spaces around it are trimmed | Pass |
| Relay server: empty, http://, ws:// with no host, a good wss:// address | Pass: each shows its message, the good one none |
| Browser link base: empty, ws://, http:// with no host, https://…/ | Pass |
| Save shows "Saved" in the status bar and disables Save again | Pass |
| Saved values survive a restart | Pass |
| Link base saved with a trailing slash kept the slash on screen | **Bug, fixed**: saved and shown without it |
| Leaving with changes asks (sidebar tabs, Host a party, title bar home) | Pass |
| Keep editing has focus; Escape keeps editing | Pass |
| Leave without saving goes where you clicked and drops the change | Pass |
| Undoing the change by hand disables Save again | Pass |
| Clicking a tab right after Save still asked "Leave without saving?" | **Bug, fixed**: Save clears the unsaved state at once, also while saving |
| Regenerate makes a new UUID and keeps unsaved edits | Pass |
| Microphone list, Test mic, Stop, Play back | Pass |
| Hear myself is off by default | Pass |

## Joining a party

| Feature | Result |
|---|---|
| Host gets a code; browser link uses the saved link base | Pass: `http://localhost:8080/j/YMG-548` |
| Join form is filled with the profile name | Pass |
| Unknown code | Pass: "No party with this code" |
| Code typed lowercase without the dash | Pass: joins |
| Desktop player joins; host sees "Sam, Desktop" | Pass |
| Browser link fills in the code; browser player joins; host sees "Ola, Browser" | Pass |
| Every seat sees all three people | Pass |
| Browser page reload: back on Join with the name remembered; rejoining doesn't duplicate | Pass |
| Join page in the browser has no section names | Pass |
| Host removes a player; host list updates; player is told | Pass |
| After being removed, the sidebar said Offline and still showed the party | **Bug, fixed**: shows the relay status and no party (desktop and browser) |

## Rest of the app

| Feature | Result |
|---|---|
| Sidebar collapses and expands | Pass |
| Projects and Dubbed videos tabs show their empty states | Pass |
| Relay status shows Connected at launch on all three seats | Pass |
| Relay stopped: players see "Connection lost. Reconnecting…", browser sidebar Offline | Pass |
| Relay stopped: the host's status bar said nothing | **Bug, fixed**: "Connection lost. Reconnecting…" (or "Can't reach the relay server") |
| Relay started again: seats reconnect | Pass |
| No page errors on any seat | Pass |

## Known limits (not fixed)

- Restarting the relay ends every party: the relay keeps rooms in memory. The
  host sees "This lobby closed. Host a new party" and players "The party ended."
- Picking a theme in Settings applies after Save, like the other fields.
