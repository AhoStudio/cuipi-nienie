@echo off
setlocal
chcp 65001 >nul
if not exist "%~dp0app\index.html" (
    echo 请先将整个压缩包解压到文件夹，再双击其中的 start.bat。
    pause
    exit /b 1
)
echo 正在打开脆皮捏捏……
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\local_server.ps1"
if not errorlevel 1 exit /b 0

echo 尝试使用 Python 3。启动后请打开 http://127.0.0.1:8765/
set "runner=py -3"
py -3 -c "import http.server" >nul 2>&1 && goto serve
set "runner=python"
python -c "import http.server" >nul 2>&1 && goto serve
echo 本地服务未能启动，请查看上方的 PowerShell 提示。
pause
exit /b 1

:serve
%runner% -m http.server 8765 --bind 127.0.0.1 --directory "%~dp0app"
if not errorlevel 1 exit /b 0
echo 如果 8765 端口已被占用，请关闭占用端口的服务后再试。
pause
exit /b 1
