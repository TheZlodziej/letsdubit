# DUB-35: Join a party redesign (Jakub, 18 Dec)

Canvas: P1 Join a party, redesign (JoinWeb, JoinWebNoLobby, JoinWebTaken, JoinWebBlocked, JoinWebPhone, JoinWebLight) and P1 redesign: desktop app (HomeJoin).

- **Browser:** Join a party looks like the setup wizard: the form on the left, the wizard's picture on the right, no sidebar. Under 860 px the picture goes and the form fills the width.
- **Desktop app:** the same form without the picture, centred in the Join a party tab.
- **One screen, no steps.** Lobby code (or Party server), Name and Microphone are all on it. Fields sit 14 px apart, and an error shows under a field only when there is one.
- **Microphone:** no Allowed or Blocked label. When the browser blocks the mic or there is none, the picker shows disabled, Try again (the redo arrow) sits next to it and asks again, and a red line says why:
  - blocked: "Let's dub it! needs your microphone to record your lines."
  - missing: "No microphone found. Plug one in, then try again."
- **Setup wizard:** the numbered steps become dashes, one per step. The current and earlier steps are filled. Each dash keeps the step's name for screen readers.

Wording was checked with the avoid-ai-writing skill.
