@echo off
title Inicializador NexaPDV - Bar do Naldo
echo ===================================================
echo   Iniciando o Motor Comercial do NexaPDV Local...
echo ===================================================
cd /d "%~dp0"
start /min cmd /c "npm run dev -- --port 8181"
echo Aguardando o servidor carregar os componentes de tela...
timeout /t 10
echo ===================================================
echo   Abrindo o Aplicativo Desktop Integrado na Nuvem...
echo ===================================================
start dist-app/NexaPDV-win32-x64/NexaPDV.exe
exit