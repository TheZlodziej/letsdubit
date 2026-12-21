# DUB-67: The editor needs every model first

Jakub, 21 Dec 19:12: "when you dont have all of the models (after update) it allowed me to edit even though it should
not do that (it should force me to download the models first)".

## Why it happened

An update can add a model file (DUB-56 added the voice split ones, DUB-61 the voice print one). Opening the editor
brings an older project up to date (`upgrade`) and remakes the voices after a Save, but both quietly do nothing when the
voice split files are missing. So the editor opened as if all was well, with no voices, and nothing asked for the
models.

## What changes

1. **Edit asks for the models first.** When any model file is missing, the editor opens covered, over the editor pane
   only (the same cover as Updating project, DUB-63), so the sidebar and title bar still work and you can go back to
   Projects. The cover is a dialog titled "Download the models" with the speech processing models box New project
   already uses: what is missing and its size, Download, then the percent, a bar and Stop. Nothing under it takes
   clicks or keys.
2. **Once they are here, the editor opens.** When the download ends, the cover goes, and the project is brought up to
   date (Updating project) as it is opened today.
3. **A download that fails or is stopped** leaves the cover up with Download, and says why in red, as in New project.
4. Nothing changes when every model is here, or in the web app (it has no models).

## Not in this

Host party with missing models: the Lobby already brings the project up to date, and Export makes the voices once the
models are here. Asked separately if wanted.
