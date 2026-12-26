; 프로그램 하나만 까는 설치 파일 (윈도우)
;   makensis -DVERSION=2026.12.25 -DSTAGE=<bundle.mjs 결과> -DEXE=<starworks.exe> -DKEY=cad -DTITLE="스타캐드 크래프트 CAD" -DURL=/tools/cadpro/index.html -DOUT=<나갈 파일> program.nsi
; 모든 프로그램이 한 폴더(StarWorksOffline)의 실행기·화면 서버를 나눠 씁니다. 전체 묶음(setup.nsi)과 같이 깔려도 됩니다.
; 깔린 프로그램은 www\__installed\<key> 표시 파일로 압니다. 마지막 프로그램을 지울 때만 실행기와 화면 파일을 모두 지웁니다.
Unicode true
ManifestDPIAware true
SetCompressor /SOLID lzma
SetCompressorDictSize 64
!include MUI2.nsh
!include LogicLib.nsh
!include FileFunc.nsh
!include x64.nsh

!define ALLKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\StarWorksOffline"
!define APPKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\StarWorksOffline.${KEY}"
!define DIRKEY "Software\StarWorks\Offline"
!define HOMEDIR "$LOCALAPPDATA\Programs\StarWorksOffline"
Name "${TITLE}"
OutFile "${OUT}"
InstallDir "${HOMEDIR}"
RequestExecutionLevel user
BrandingText "STAR Works ${VERSION}"

!define MUI_ICON "${STAGE}/prog/${KEY}.ico"
!define MUI_UNICON "${STAGE}/prog/${KEY}.ico"
!define MUI_ABORTWARNING
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\starworks.exe"
!define MUI_FINISHPAGE_RUN_PARAMETERS "open ${URL}"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Korean"
!insertmacro MUI_LANGUAGE "English"
VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=0 "ProductName" "STAR Works ${KEY}"
VIAddVersionKey /LANG=0 "CompanyName" "STAR Works"
VIAddVersionKey /LANG=0 "FileDescription" "STAR Works ${KEY} Setup"
VIAddVersionKey /LANG=0 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=0 "LegalCopyright" "STAR Works"

LangString NEED64 ${LANG_KOREAN} "64비트 윈도우에서만 설치할 수 있습니다."
LangString NEED64 ${LANG_ENGLISH} "64-bit Windows is required."

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "$(NEED64)" /SD IDOK
    Abort
  ${EndIf}
  ; 다른 프로그램이나 전체 묶음이 이미 깔린 폴더를 함께 씀
  ReadRegStr $0 HKCU "${DIRKEY}" "Dir"
  ${If} $0 == ""
    ReadRegStr $0 HKCU "${ALLKEY}" "InstallLocation"
  ${EndIf}
  ${If} $0 != ""
    StrCpy $INSTDIR $0
  ${EndIf}
FunctionEnd

Section "-main"
  ${If} ${FileExists} "$INSTDIR\starworks.exe"
    ExecWait '"$INSTDIR\starworks.exe" quit'
    Sleep 500
    nsExec::Exec '"$SYSDIR\taskkill.exe" /F /IM starworks.exe'   ; 화면 서버가 아직 남아 있으면 끔 (실행 파일을 지우거나 덮어쓰려면 필요)
    Pop $0
    Sleep 300
  ${EndIf}
  SetOutPath "$INSTDIR"
  File "/oname=starworks.exe" "${EXE}"
  SetOutPath "$INSTDIR\www"
  File /r "${STAGE}/base/*.*"
  !include "${STAGE}/prog/${KEY}.nsh"
  CreateDirectory "$INSTDIR\www\__installed"
  FileOpen $0 "$INSTDIR\www\__installed\${KEY}" w
  FileWrite $0 "${VERSION}"
  FileClose $0
  SetOutPath "$INSTDIR\icons"
  File "/oname=${KEY}.ico" "${STAGE}/prog/${KEY}.ico"
  SetOutPath "$INSTDIR"
  WriteUninstaller "$INSTDIR\uninstall-${KEY}.exe"
  CreateShortCut "$DESKTOP\${TITLE}.lnk" "$INSTDIR\starworks.exe" "open ${URL}" "$INSTDIR\icons\${KEY}.ico"
  CreateShortCut "$SMPROGRAMS\${TITLE}.lnk" "$INSTDIR\starworks.exe" "open ${URL}" "$INSTDIR\icons\${KEY}.ico"
  WriteRegStr HKCU "${DIRKEY}" "Dir" "$INSTDIR"
  WriteRegStr HKCU "${APPKEY}" "DisplayName" "${TITLE}"
  WriteRegStr HKCU "${APPKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${APPKEY}" "Publisher" "STAR Works"
  WriteRegStr HKCU "${APPKEY}" "DisplayIcon" "$INSTDIR\icons\${KEY}.ico"
  WriteRegStr HKCU "${APPKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${APPKEY}" "UninstallString" '"$INSTDIR\uninstall-${KEY}.exe"'
  WriteRegStr HKCU "${APPKEY}" "QuietUninstallString" '"$INSTDIR\uninstall-${KEY}.exe" /S'
  WriteRegDWORD HKCU "${APPKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${APPKEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR\www" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${APPKEY}" "EstimatedSize" "$0"
SectionEnd

Section "Uninstall"
  Delete "$DESKTOP\${TITLE}.lnk"
  Delete "$SMPROGRAMS\${TITLE}.lnk"
  Delete "$INSTDIR\www\__installed\${KEY}"
  Delete "$INSTDIR\icons\${KEY}.ico"
  Delete "$INSTDIR\uninstall-${KEY}.exe"
  DeleteRegKey HKCU "${APPKEY}"
  ; 다른 프로그램(또는 전체 묶음)이 남아 있으면 같이 쓰는 파일은 둠
  FindFirst $0 $1 "$INSTDIR\www\__installed\*"
  StrCpy $2 ""
  ${DoWhile} $1 != ""
    ${If} $1 != "."
    ${AndIf} $1 != ".."
      StrCpy $2 $1
      ${Break}
    ${EndIf}
    FindNext $0 $1
  ${Loop}
  FindClose $0
  ${If} $2 == ""
    ExecWait '"$INSTDIR\starworks.exe" quit'
    Sleep 500
    nsExec::Exec '"$SYSDIR\taskkill.exe" /F /IM starworks.exe'   ; 화면 서버가 아직 남아 있으면 끔 (실행 파일을 지우거나 덮어쓰려면 필요)
    Pop $0
    Sleep 300
    RMDir /r "$INSTDIR\www"
    RMDir /r "$INSTDIR\update"   ; 자동 업데이트로 받은 것
    RMDir /r "$INSTDIR\icons"
    Delete "$INSTDIR\starworks.exe"
    RMDir "$INSTDIR"
    DeleteRegKey HKCU "${DIRKEY}"
  ${EndIf}
SectionEnd
