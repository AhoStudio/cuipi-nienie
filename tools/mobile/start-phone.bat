@echo off
setlocal
chcp 65001 >nul
set "runner=py -3"
py -3 -c "import http.server, ssl" >nul 2>&1 && goto serve
set "runner=python"
python -c "import http.server, ssl" >nul 2>&1 && goto serve
echo 手机局域网调试需要 Python 3。请先安装 Python 或使用项目的 HTTPS 网页。
pause
exit /b 1

:serve
%runner% "%~dp0phone_server.py"
if not errorlevel 1 exit /b 0
pause
exit /b 1
