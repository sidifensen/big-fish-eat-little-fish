@echo off
title Deep Blue LAN
pushd "%~dp0" || exit /b 1
where node.exe >nul 2>nul
if errorlevel 1 (
    echo Node.js 18 or later is required to host a LAN room.
    echo Install Node.js, then try Create room again.
    pause
    exit /b 1
)
node server.js %*
if errorlevel 1 pause
popd
