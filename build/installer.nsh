; Ahtapot kurulumu: PDF'ler için Gezgin sağ tık menüsü ve "Birlikte aç" kaydı.
; Kullanıcı başına kurulum olduğu için HKCU'ya yazılır; varsayılan PDF uygulaması değiştirilmez.

!macro customInstall
  ; Sağ tık: "Ahtapot ile düzenle" (Windows 11'de "Diğer seçenekleri göster" altında)
  WriteRegStr HKCU "Software\Classes\SystemFileAssociations\.pdf\shell\Ahtapot.PdfEdit" "" "Ahtapot ile düzenle"
  WriteRegStr HKCU "Software\Classes\SystemFileAssociations\.pdf\shell\Ahtapot.PdfEdit" "Icon" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}",0'
  WriteRegStr HKCU "Software\Classes\SystemFileAssociations\.pdf\shell\Ahtapot.PdfEdit\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --pdf-edit "%1"'

  ; "Birlikte aç" listesi: kullanıcı isterse Ahtapot'u varsayılan PDF uygulaması seçebilir
  WriteRegStr HKCU "Software\Classes\Ahtapot.pdf" "" "PDF belgesi"
  WriteRegStr HKCU "Software\Classes\Ahtapot.pdf\DefaultIcon" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}",0'
  WriteRegStr HKCU "Software\Classes\Ahtapot.pdf\shell\open" "FriendlyAppName" "Ahtapot"
  WriteRegStr HKCU "Software\Classes\Ahtapot.pdf\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --pdf-edit "%1"'
  WriteRegStr HKCU "Software\Classes\.pdf\OpenWithProgids" "Ahtapot.pdf" ""
  WriteRegStr HKCU "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}\SupportedTypes" ".pdf" ""
  WriteRegStr HKCU "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --pdf-edit "%1"'

  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro customUnInstall
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.pdf\shell\Ahtapot.PdfEdit"
  DeleteRegValue HKCU "Software\Classes\.pdf\OpenWithProgids" "Ahtapot.pdf"
  DeleteRegKey HKCU "Software\Classes\Ahtapot.pdf"
  DeleteRegKey HKCU "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
