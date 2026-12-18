@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if errorlevel 1 (
  echo 未找到 Node.js。请先阅读 BUYER_GUIDE.md，并从 https://nodejs.org/en/download 安装 Node.js LTS。
  pause
  exit /b 1
)
node "%~dp0launcher.cjs"
if errorlevel 1 pause
