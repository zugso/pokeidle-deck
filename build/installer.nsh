; O electron-builder guarda uma copia do instalador em %LOCALAPPDATA%, para um tipo de atualizacao que
; este app nao usa. Sao mais de 100 MB, entao ela sai no fim da instalacao.
!macro customInstall
  Delete "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"
  ${GetParent} "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}" $R9
  RMDir "$R9"
!macroend
