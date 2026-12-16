# Core: Setup wizard (DUB-21)

Core sentence: A host opening the app for the first time goes through a setup wizard that covers everything in Settings except where to host, so that they can start without knowing about relay servers, and can run it again from Settings.

## Acceptance criteria

AC1 Given no profile, when the app opens, then the wizard shows Profile, Audio, Appearance, Storage and Lines recognition, in that order, with Back, Next and Skip (no Skip on Profile).
AC2 Given an empty or invalid name, when on Profile, then Next is off and the field says why (same rules as Settings).
AC3 Given the wizard, when the host presses Finish, then the name, theme, mic and folder are saved, a computer ID is made, and Projects opens; the relay address is not asked for.
AC4 Given Lines recognition, when the host presses Download now, then the model downloads and keeps going after Finish; Later downloads nothing.
AC5 Given Settings, when the host scrolls to the bottom, then the last group is Setup with Run setup again; it opens the wizard with the current values; Cancel changes nothing; Finish saves.
AC6 Given Settings and the wizard, when a test lists Settings groups and wizard steps, then they match in name and order (Setup and the removed Connection group aside).
AC7 Given a profile from before this change, when the app opens, then Projects opens (no wizard) and the relay address is still there for Online hosting.
AC8 Given the wizard and Settings, when compared with the canvas in light and dark at the smallest window, then they match.

## In scope

Wizard screen; Settings Setup group; Connection group removed from Settings; profile no longer needs a relay address.

## Deferred to backlog

Hosting choice in the wizard (it lives in Host a party, DUB-22); importing settings from another computer.

## Modules touched (rough)

client/core (profile: relay optional), client/ui (features/welcome becomes the wizard, settings), desktop profile file (optional relay).
