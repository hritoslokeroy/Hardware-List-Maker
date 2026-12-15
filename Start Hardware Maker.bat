@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>&1
if not errorlevel 1 (
    py -3 server.py --open
    if not errorlevel 1 exit /b 0
) else (
    where python >nul 2>&1
    if not errorlevel 1 (
        python server.py --open
        if not errorlevel 1 exit /b 0
    ) else (
        echo Install Python 3.10 or later from python.org and enable "Add Python to PATH".
    )
)
pause
