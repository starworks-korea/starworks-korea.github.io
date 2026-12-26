; 스타웍스 프로그램 설치 파일 (윈도우)
;   makensis -DVERSION=2026.12.25 -DSTAGE=<bundle.mjs 결과> -DEXE=<starworks.exe> -DNODE=<윈도우용 node 폴더> -DICON=<ico> -DOUT=<나갈 파일> setup.nsi
Unicode true
ManifestDPIAware true
SetCompressor /SOLID lzma
SetCompressorDictSize 64
!include MUI2.nsh
!include LogicLib.nsh
!include FileFunc.nsh
!include x64.nsh

; 프로그램별 설치판(program.nsi)이 깔려 있으면 www 를 통째로 지우지 않음 (www\__installed 에 그 표시 파일이 있음)
!macro OTHERS out
  FindFirst $8 $9 "$INSTDIR\www\__installed\*"
  StrCpy ${out} ""
  ${DoWhile} $9 != ""
    ${If} $9 != "."
    ${AndIf} $9 != ".."
    ${AndIf} $9 != "all"
      StrCpy ${out} $9
      ${Break}
    ${EndIf}
    FindNext $8 $9
  ${Loop}
  FindClose $8
!macroend

!define APPKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\StarWorksOffline"
!define HOMEDIR "$LOCALAPPDATA\Programs\StarWorksOffline"
!define STARCAM "$LOCALAPPDATA\Microsoft\WindowsApps\starcam.cmd"
Name "스타웍스 프로그램"
OutFile "${OUT}"
InstallDir "${HOMEDIR}"
InstallDirRegKey HKCU "${APPKEY}" "InstallLocation"
RequestExecutionLevel user      ; 관리자 권한 없이 내 계정에만 설치
BrandingText "STAR Works ${VERSION}"

!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_ABORTWARNING
!define MUI_COMPONENTSPAGE_NODESC
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\starworks.exe"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Korean"
!insertmacro MUI_LANGUAGE "English"
VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=0 "ProductName" "STAR Works Offline"
VIAddVersionKey /LANG=0 "CompanyName" "STAR Works"
VIAddVersionKey /LANG=0 "FileDescription" "STAR Works Offline Setup"
VIAddVersionKey /LANG=0 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=0 "LegalCopyright" "STAR Works"

LangString NEED64 ${LANG_KOREAN} "64비트 윈도우에서만 설치할 수 있습니다."
LangString NEED64 ${LANG_ENGLISH} "64-bit Windows is required."
LangString CAMCLI ${LANG_KOREAN} "터미널용 CAM (starcam)"
LangString CAMCLI ${LANG_ENGLISH} "CAM for the terminal (starcam)"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "$(NEED64)" /SD IDOK
    Abort
  ${EndIf}
FunctionEnd

Section "-base"
  ; 이미 설치된 판이면 끄고, 옛 화면 파일을 지운 뒤 새로 넣음
  ${If} ${FileExists} "$INSTDIR\starworks.exe"
    ExecWait '"$INSTDIR\starworks.exe" quit'
    Sleep 500
    nsExec::Exec '"$SYSDIR\taskkill.exe" /F /IM starworks.exe'   ; 화면 서버가 아직 남아 있으면 끔 (실행 파일을 지우거나 덮어쓰려면 필요)
    Pop $0
    Sleep 300
    !insertmacro OTHERS $7
    ${If} $7 == ""
      RMDir /r "$INSTDIR\www"
    ${EndIf}
    RMDir /r "$INSTDIR\bin"
    Delete "${STARCAM}"
  ${EndIf}
  SetOutPath "$INSTDIR"
  File "/oname=starworks.exe" "${EXE}"
  File "/oname=app.ico" "${ICON}"
  SetOutPath "$INSTDIR\www"
  File /r "${STAGE}/base/*.*"
  CreateDirectory "$INSTDIR\www\__installed"
  FileOpen $0 "$INSTDIR\www\__installed\all" w
  FileWrite $0 "${VERSION}"
  FileClose $0
  WriteRegStr HKCU "Software\StarWorks\Offline" "Dir" "$INSTDIR"
  SetOutPath "$INSTDIR"
  WriteUninstaller "$INSTDIR\uninstall.exe"
  CreateShortCut "$DESKTOP\스타웍스 프로그램.lnk" "$INSTDIR\starworks.exe" "" "$INSTDIR\app.ico"
  CreateShortCut "$SMPROGRAMS\스타웍스 프로그램.lnk" "$INSTDIR\starworks.exe" "" "$INSTDIR\app.ico"
  WriteRegStr HKCU "${APPKEY}" "DisplayName" "스타웍스 프로그램"
  WriteRegStr HKCU "${APPKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${APPKEY}" "Publisher" "STAR Works"
  WriteRegStr HKCU "${APPKEY}" "DisplayIcon" "$INSTDIR\app.ico"
  WriteRegStr HKCU "${APPKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${APPKEY}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegStr HKCU "${APPKEY}" "QuietUninstallString" '"$INSTDIR\uninstall.exe" /S'
  WriteRegDWORD HKCU "${APPKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${APPKEY}" "NoRepair" 1
SectionEnd

!macro PART id title
Section "${title}"
  SetOutPath "$INSTDIR\www"
  File /r "${STAGE}/${id}/*.*"
SectionEnd
!macroend
!include "${STAGE}/parts.nsh"

Section "$(CAMCLI)"
  SetOutPath "$INSTDIR\bin"
  File "${NODE}/node.exe"
  File "/oname=node-LICENSE.txt" "${NODE}/LICENSE"
  File "../starcam-latest.mjs"   ; makensis 는 이 폴더에서 돎
  SetOutPath "$INSTDIR\www\tools\cam"          ; CAM 화면을 뺐어도 터미널판은 작동하도록
  File /r "${STAGE}/cam2d/tools/cam/*.*"
  ; WindowsApps 폴더는 기본으로 명령 경로에 들어 있어 PATH 를 고치지 않아도 됨
  CreateDirectory "$LOCALAPPDATA\Microsoft\WindowsApps"
  StrCpy $1 "$INSTDIR"
  ${If} $INSTDIR == "${HOMEDIR}"
    StrCpy $1 "%LOCALAPPDATA%\Programs\StarWorksOffline"   ; 사용자 이름이 한글이어도 안전하게
  ${EndIf}
  FileOpen $0 "${STARCAM}" w
  FileWrite $0 '@"$1\bin\node.exe" "$1\bin\starcam-latest.mjs" %*$\r$\n'
  FileClose $0
SectionEnd

Section "-size"
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${APPKEY}" "EstimatedSize" "$0"
SectionEnd

Section "Uninstall"
  Delete "$INSTDIR\www\__installed\all"
  !insertmacro OTHERS $7
  ${If} $7 == ""
    ExecWait '"$INSTDIR\starworks.exe" quit'
    Sleep 500
    nsExec::Exec '"$SYSDIR\taskkill.exe" /F /IM starworks.exe'   ; 화면 서버가 아직 남아 있으면 끔 (실행 파일을 지우거나 덮어쓰려면 필요)
    Pop $0
    Sleep 300
    RMDir /r "$INSTDIR\www"
    RMDir /r "$INSTDIR\update"   ; 자동 업데이트로 받은 것
    Delete "$INSTDIR\starworks.exe"
    DeleteRegKey HKCU "Software\StarWorks\Offline"
  ${EndIf}
  RMDir /r "$INSTDIR\bin"
  Delete "$INSTDIR\app.ico"
  Delete "$INSTDIR\uninstall.exe"
  RMDir "$INSTDIR"
  Delete "${STARCAM}"
  Delete "$DESKTOP\스타웍스 프로그램.lnk"
  Delete "$SMPROGRAMS\스타웍스 프로그램.lnk"
  DeleteRegKey HKCU "${APPKEY}"
SectionEnd
