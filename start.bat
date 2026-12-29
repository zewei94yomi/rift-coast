@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
node -e "process.exit(Number(process.versions.node.split('.')[0]) < 22 ? 1 : 0)" 2>nul
if errorlevel 1 (
  echo 请安装 Node.js 22 或更高版本，再重新启动游戏。
  echo https://nodejs.org/
  pause
  exit /b 1
)
node server.js --open
if errorlevel 1 pause
