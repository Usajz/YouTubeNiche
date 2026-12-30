@echo off
where pythonw >nul 2>nul
if errorlevel 1 (
    echo Nie znaleziono pythonw. Zainstaluj Python z opcja Add Python to PATH.
    pause
    exit /b 1
)
start "" pythonw "%~dp0transkrypcje.py"
