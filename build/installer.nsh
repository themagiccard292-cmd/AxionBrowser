; Registers AX Browser in Windows "Default apps" as a web browser (per-user install → HKCU).
; This block is Windows-only and could not be executed in the Linux build environment — see README.
!macro customInstall
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\AX Browser" "" "AX Browser"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\AX Browser\DefaultIcon" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME},0"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\AX Browser\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}"'
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\AX Browser\Capabilities" "ApplicationName" "AX Browser"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\AX Browser\Capabilities" "ApplicationDescription" "A customizable browser with a built-in AI sidebar, by DZA Devs."
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\AX Browser\Capabilities" "ApplicationIcon" "$INSTDIR\${APP_EXECUTABLE_FILENAME},0"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\AX Browser\Capabilities\URLAssociations" "http" "AXBrowserURL"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\AX Browser\Capabilities\URLAssociations" "https" "AXBrowserURL"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\AX Browser\Capabilities\FileAssociations" ".htm" "AXBrowserHTML"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\AX Browser\Capabilities\FileAssociations" ".html" "AXBrowserHTML"
  WriteRegStr SHCTX "Software\RegisteredApplications" "AX Browser" "Software\Clients\StartMenuInternet\AX Browser\Capabilities"
  WriteRegStr SHCTX "Software\Classes\AXBrowserURL" "" "AX Browser URL"
  WriteRegStr SHCTX "Software\Classes\AXBrowserURL" "URL Protocol" ""
  WriteRegStr SHCTX "Software\Classes\AXBrowserURL\DefaultIcon" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME},0"
  WriteRegStr SHCTX "Software\Classes\AXBrowserURL\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
  WriteRegStr SHCTX "Software\Classes\AXBrowserHTML" "" "AX Browser HTML Document"
  WriteRegStr SHCTX "Software\Classes\AXBrowserHTML\DefaultIcon" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME},0"
  WriteRegStr SHCTX "Software\Classes\AXBrowserHTML\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
!macroend
!macro customUnInstall
  DeleteRegKey SHCTX "Software\Clients\StartMenuInternet\AX Browser"
  DeleteRegValue SHCTX "Software\RegisteredApplications" "AX Browser"
  DeleteRegKey SHCTX "Software\Classes\AXBrowserURL"
  DeleteRegKey SHCTX "Software\Classes\AXBrowserHTML"
!macroend
