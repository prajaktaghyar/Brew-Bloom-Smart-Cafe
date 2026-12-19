@echo off
cd /d "%~dp0"
echo Starting Brew ^& Bloom Waiter Dashboard (Backend + SQLite + Vite)...
start "" http://localhost:5173
call npm run dev
pause
