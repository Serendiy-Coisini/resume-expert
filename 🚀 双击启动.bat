@echo off
@chcp 65001 >nul
title Resume Expert AI Agent Launcher
cd /d "%~dp0"

echo ===================================================
echo           Resume Expert AI Agent Starting...
echo ===================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [错误] 未检测到 Node.js 环境，请先安装 Node.js 20 或更新版本：https://nodejs.org/en/download
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo 首次运行正在安装项目依赖，请稍候...
  call npm install
  if errorlevel 1 (
    echo [错误] 依赖安装失败，请检查网络连接后重试。
    pause
    exit /b 1
  )
)

echo 正在启动本地服务，就绪后将自动为您打开浏览器...
echo.

start /b powershell -NoProfile -WindowStyle Hidden -Command "for ($i=0; $i -lt 60; $i++) { try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:3000' -UseBasicParsing -TimeoutSec 1 -ErrorAction Stop; if ($r.StatusCode -ge 200) { Start-Process 'http://localhost:3000'; break } } catch {} Start-Sleep -Milliseconds 800 }"

call npm run dev

pause
