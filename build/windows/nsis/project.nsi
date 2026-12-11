Unicode true
SetCompressor zlib

# Wails generates this include from build/config.yml in the packaging directory.
!include /CHARSET=UTF8 "wails_tools.nsh"

# Windows version resources use four numeric components.
VIProductVersion "${INFO_PRODUCTVERSION}.0"
VIFileVersion    "${INFO_PRODUCTVERSION}.0"

VIAddVersionKey "CompanyName"     "${INFO_COMPANYNAME}"
VIAddVersionKey "FileDescription" "${INFO_PRODUCTNAME} Installer"
VIAddVersionKey "ProductVersion"  "${INFO_PRODUCTVERSION}"
VIAddVersionKey "FileVersion"     "${INFO_PRODUCTVERSION}"
VIAddVersionKey "LegalCopyright"  "${INFO_COPYRIGHT}"
VIAddVersionKey "ProductName"     "${INFO_PRODUCTNAME}"
!ifndef INSTALLER_FILENAME
    !define INSTALLER_FILENAME "Folio_V2-installer.exe"
!endif
VIAddVersionKey "OriginalFilename" "${INSTALLER_FILENAME}"
VIAddVersionKey "InternalName"    "FolioSetup"

# Enable HiDPI support. https://nsis.sourceforge.io/Reference/ManifestDPIAware
ManifestDPIAware true

!include "MUI2.nsh"
!include "nsDialogs.nsh"

!define MUI_ICON "..\icon.ico"
!define MUI_UNICON "..\icon.ico"
!define MUI_FINISHPAGE_NOAUTOCLOSE # Wait on the INSTFILES page so the user can take a look into the details of the installation steps
!define MUI_ABORTWARNING # This will warn the user if they exit from the installer.
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_TEXT "Launch ${INFO_PRODUCTNAME}"
!define MUI_FINISHPAGE_RUN_FUNCTION LaunchFolio
!define MUI_FINISHPAGE_RUN_NOTCHECKED

!insertmacro MUI_PAGE_WELCOME # Welcome to the installer page.
!insertmacro MUI_PAGE_DIRECTORY # In which folder install page.
Page custom ShortcutOptions ReadShortcutOptions
!insertmacro MUI_PAGE_INSTFILES # Installing page.
!insertmacro MUI_PAGE_FINISH # Finished installation page.

!insertmacro MUI_UNPAGE_INSTFILES # Uinstalling page

!insertmacro MUI_LANGUAGE "English" # Set the Language of the installer

Name "${INFO_PRODUCTNAME}"
OutFile "${INSTALLER_OUTPUT}"
!ifdef WAILS_INSTALL_SCOPE
  !if "${WAILS_INSTALL_SCOPE}" == "user"
    InstallDir "$LOCALAPPDATA\Programs\${INFO_PRODUCTNAME}"
  !else
    InstallDir "$PROGRAMFILES64\${INFO_COMPANYNAME}\${INFO_PRODUCTNAME}"
  !endif
!else
  InstallDir "$PROGRAMFILES64\${INFO_COMPANYNAME}\${INFO_PRODUCTNAME}"
!endif # Default installing folder ($PROGRAMFILES is Program Files folder).
ShowInstDetails show # This will always show the installation details.

Var UpdatePID
Var StartMenuShortcut
Var DesktopShortcut
Var StartMenuCheckbox
Var DesktopCheckbox

Function .onInit
   !insertmacro wails.checkArchitecture
   !insertmacro wails.setShellContext
   StrCpy $StartMenuShortcut ${BST_CHECKED}
   StrCpy $DesktopShortcut ${BST_UNCHECKED}
   ${GetParameters} $0
   ${GetOptions} $0 "/UPDATEPID=" $UpdatePID
   StrCmp $UpdatePID "" updateReady

   # Folio quits after Windows accepts the installer launch. Wait for its executable to unlock.
   System::Call 'kernel32::OpenProcess(i 0x00100000, i 0, i $UpdatePID) p .r0 ?e'
   Pop $1
   StrCmp $0 0 0 waitForFolio
   StrCmp $1 87 updateReady updateFailed # ERROR_INVALID_PARAMETER: process already exited

   waitForFolio:
   System::Call 'kernel32::WaitForSingleObject(p r0, i 60000) i .r1'
   System::Call 'kernel32::CloseHandle(p r0)'
   StrCmp $1 0 updateReady

   updateFailed:
   SetErrorLevel 1
   Abort

   updateReady:
   ClearErrors
FunctionEnd

Function ShortcutOptions
    !insertmacro MUI_HEADER_TEXT "Shortcuts" "Choose where to add shortcuts for ${INFO_PRODUCTNAME}."
    nsDialogs::Create 1018
    Pop $0
    StrCmp $0 error 0 +2
    Abort

    ${NSD_CreateCheckbox} 0 0 100% 12u "Create a Start Menu shortcut"
    Pop $StartMenuCheckbox
    ${NSD_SetState} $StartMenuCheckbox $StartMenuShortcut
    ${NSD_CreateCheckbox} 0 18u 100% 12u "Create a Desktop shortcut"
    Pop $DesktopCheckbox
    ${NSD_SetState} $DesktopCheckbox $DesktopShortcut
    nsDialogs::Show
FunctionEnd

Function ReadShortcutOptions
    ${NSD_GetState} $StartMenuCheckbox $StartMenuShortcut
    ${NSD_GetState} $DesktopCheckbox $DesktopShortcut
FunctionEnd

Function LaunchFolio
    SetOutPath "$INSTDIR"
    !if "${REQUEST_EXECUTION_LEVEL}" == "admin"
        # Hand off to the logged-in desktop shell after machine-wide setup.
        ExecShell "open" "$WINDIR\explorer.exe" '"$INSTDIR\${PRODUCT_EXECUTABLE}"'
    !else
        ExecShell "open" "$INSTDIR\${PRODUCT_EXECUTABLE}"
    !endif
FunctionEnd

Function .onInstSuccess
    ${If} $UpdatePID != ""
        Call LaunchFolio
    ${EndIf}
FunctionEnd

Section
    !insertmacro wails.setShellContext

    !insertmacro wails.webview2runtime

    SetOutPath $INSTDIR

    ClearErrors
    !insertmacro wails.files
    ${If} ${Errors}
        SetErrorLevel 1
        Abort
    ${EndIf}

    ${IfNot} ${Silent}
        ${If} $StartMenuShortcut == ${BST_CHECKED}
            CreateShortcut "$SMPROGRAMS\${INFO_PRODUCTNAME}.lnk" "$INSTDIR\${PRODUCT_EXECUTABLE}"
        ${Else}
            Delete "$SMPROGRAMS\${INFO_PRODUCTNAME}.lnk"
        ${EndIf}
        ${If} $DesktopShortcut == ${BST_CHECKED}
            CreateShortcut "$DESKTOP\${INFO_PRODUCTNAME}.lnk" "$INSTDIR\${PRODUCT_EXECUTABLE}"
        ${Else}
            Delete "$DESKTOP\${INFO_PRODUCTNAME}.lnk"
        ${EndIf}
    ${EndIf}

    !insertmacro wails.writeUninstaller
SectionEnd

Section "uninstall"
    !insertmacro wails.setShellContext

    RMDir /r "$AppData\${PRODUCT_EXECUTABLE}" # Remove the WebView2 DataPath

    Delete "$INSTDIR\${PRODUCT_EXECUTABLE}"

    Delete "$SMPROGRAMS\${INFO_PRODUCTNAME}.lnk"
    Delete "$DESKTOP\${INFO_PRODUCTNAME}.lnk"


    !insertmacro wails.deleteUninstaller
    RMDir "$INSTDIR"
SectionEnd
