@echo off
python -m pip install --upgrade --target "%~dp0.dependencies" "yt-dlp[default]"
pause
