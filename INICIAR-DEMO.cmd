@echo off
powershell.exe -NoProfile -File "%~dp0INICIAR-DEMO.ps1" %*
if errorlevel 1 pause
