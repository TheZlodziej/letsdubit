# Core: Join a party redesign (DUB-35)

Core sentence: A player joining a party sees every field on one screen that looks like the setup wizard, and can ask for the microphone again when it was blocked, so that they don't have to reload the page.

## Acceptance criteria

AC1 Given the browser, when Join a party opens, then there is no sidebar and the wizard's picture is next to the form.
AC2 Given the desktop app, when Join a party opens, then the form has no picture.
AC3 Given any mic state, when Join a party shows, then there is no Allowed or Blocked label.
AC4 Given a blocked or missing mic, when Join a party shows, then the picker is disabled, a red line says why, and Join party is off.
AC5 Given a blocked mic, when the player presses Try again and allows it, then the picker works and Join party turns on.
AC6 Given the setup wizard, when it shows, then the steps are dashes with no numbers, and each keeps its name.

## In scope

client/ui: JoinScreen, MicField, useMic (try again), SetupWizard steps, App (no sidebar while joining in the browser).

## Deferred to backlog

The Join art with the lobby code and the player's own lane (the canvas JoinWeb picture); for now both screens use the wizard's picture.

## Modules touched (rough)

client/ui only. No core change.
