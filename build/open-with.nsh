; Offers the app under "Open with" without taking over the file types you already use
!macro OpenWith EXT
  WriteRegStr HKCU "Software\Classes\.${EXT}\OpenWithProgids" "${PRODUCT_NAME}.File" ""
!macroend
!macro NoOpenWith EXT
  DeleteRegValue HKCU "Software\Classes\.${EXT}\OpenWithProgids" "${PRODUCT_NAME}.File"
!macroend
!macro customInstall
  WriteRegStr HKCU "Software\Classes\${PRODUCT_NAME}.File" "" "${PRODUCT_NAME} file"
  WriteRegStr HKCU "Software\Classes\${PRODUCT_NAME}.File\DefaultIcon" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME},0"
  WriteRegStr HKCU "Software\Classes\${PRODUCT_NAME}.File\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
  !if "${PRODUCT_NAME}" == "Ledger"
    !insertmacro OpenWith "xlsx"
    !insertmacro OpenWith "csv"
  !else
    !insertmacro OpenWith "docx"
    !insertmacro OpenWith "txt"
  !endif
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend
!macro customUnInstall
  DeleteRegKey HKCU "Software\Classes\${PRODUCT_NAME}.File"
  !if "${PRODUCT_NAME}" == "Ledger"
    !insertmacro NoOpenWith "xlsx"
    !insertmacro NoOpenWith "csv"
  !else
    !insertmacro NoOpenWith "docx"
    !insertmacro NoOpenWith "txt"
  !endif
!macroend
