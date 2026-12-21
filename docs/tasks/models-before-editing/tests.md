# DUB-67 tests

`tests/ui/models-before-editing.test.tsx`, each failing before the fix:

- A model missing after an update covers the editor with "Download the models" (over the pane only), with what is
  left and Download; the project isn't brought up to date and keys don't reach the editor.
- Download shows the percent and Stop; once it ends the cover goes and the project is brought up to date.
- A failed download keeps the cover, says why in red, and offers Download again.
- With every model here the editor opens at once (kept passing).
