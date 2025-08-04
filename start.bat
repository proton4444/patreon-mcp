@echo off
cd /d C:\knosso\patreon-mcp
set NODE_ENV=production
node dist/index.js >nul 2>&1