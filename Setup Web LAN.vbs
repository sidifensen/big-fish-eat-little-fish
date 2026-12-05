Option Explicit

Const scheme = "deepbluecoop"
Const registration = "HKCU\Software\Classes\deepbluecoop\"
Dim shell, files, project, arguments, action, matches, settings, launcher, browser
Set shell = CreateObject("WScript.Shell")
Set files = CreateObject("Scripting.FileSystemObject")
Set arguments = WScript.Arguments
project = files.GetParentFolderName(WScript.ScriptFullName)

If arguments.Count = 0 Then
    If MsgBox("Enable the game page to start Deep Blue LAN rooms on this Windows account?", vbOKCancel + vbQuestion, "Deep Blue LAN") <> vbOK Then WScript.Quit 0
    InstallLauncher
    Set browser = CreateObject("Shell.Application")
    browser.ShellExecute project & "\index.html", "", project, "open", 1
    WScript.Quit 0
End If

If arguments.Count <> 1 Then WScript.Quit 1
action = arguments(0)
If action = "/install" Then
    InstallLauncher
    WScript.Quit 0
End If

Set settings = New RegExp
settings.Pattern = "^" & scheme & "://launch/\?mode=(classic|timed|roguelike|random|salvage|famine)&relation=(coop|versus)&fish=([0-9])(&gear=(bare|jet|shell|lure))?(&network=(internet))?$"
Set matches = settings.Execute(action)
If matches.Count <> 1 Then WScript.Quit 1

Set launcher = CreateObject("Shell.Application")
Dim equipment
equipment = matches(0).SubMatches(4)
If Len(equipment) = 0 Then equipment = "bare"
launcher.ShellExecute project & "\Start LAN.cmd", "--web " & matches(0).SubMatches(0) & " " & matches(0).SubMatches(1) & " " & matches(0).SubMatches(2) & " " & equipment & " " & matches(0).SubMatches(6), project, "open", 1

Sub InstallLauncher
    If Not files.FileExists(project & "\Start LAN.cmd") Or Not files.FileExists(project & "\index.html") Then
        MsgBox "Extract all game files before running this setup.", vbExclamation, "Deep Blue LAN"
        WScript.Quit 1
    End If
    shell.RegWrite registration, "URL:Deep Blue LAN", "REG_SZ"
    shell.RegWrite registration & "URL Protocol", "", "REG_SZ"
    shell.RegWrite registration & "shell\open\command\", Quote(shell.ExpandEnvironmentStrings("%SystemRoot%\System32\wscript.exe")) & " " & Quote(WScript.ScriptFullName) & " " & Quote("%1"), "REG_SZ"
End Sub

Function Quote(value)
    Quote = Chr(34) & value & Chr(34)
End Function
