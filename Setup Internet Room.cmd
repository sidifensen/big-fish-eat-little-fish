@echo off
setlocal
title Deep Blue - cpolar setup
set "CPOLAR_EXE=%LOCALAPPDATA%\DeepBlue\cpolar\cpolar.exe"
if not exist "%CPOLAR_EXE%" (
    where cpolar.exe >nul 2>nul || (
        echo Install the Windows client from https://www.cpolar.com/download first.
        pause
        exit /b 1
    )
    set "CPOLAR_EXE=cpolar.exe"
)
start "" "https://dashboard.cpolar.com/get-started"
echo Copy your Authtoken from the cpolar dashboard.
powershell -NoProfile -Command "$secret = Read-Host 'Paste Authtoken and press Enter' -AsSecureString; if (!$secret.Length) { exit 1 }; $credential = New-Object System.Management.Automation.PSCredential('cpolar', $secret); & $env:CPOLAR_EXE authtoken $credential.GetNetworkCredential().Password *> $null; exit $LASTEXITCODE"
if errorlevel 1 (
    echo Setup did not finish. Run this file again to retry.
) else (
    echo Saved. Open the game and choose Internet multiplayer.
)
pause
