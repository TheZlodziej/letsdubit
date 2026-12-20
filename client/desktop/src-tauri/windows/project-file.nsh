; DUB-52: .dubit project files get their own icon. Tauri registers the file type
; (bundle.fileAssociations, class LetsDubIt.Project) with the app's icon; this puts the
; project-file icon in its place, and tells Explorer to show it.
!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr SHCTX "Software\Classes\LetsDubIt.Project\DefaultIcon" "" "$\"$INSTDIR\project-file.ico$\",0"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
