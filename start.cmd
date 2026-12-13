@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
    echo Node.js не найден. Установите его с https://nodejs.org/ и запустите файл снова.
    pause
    exit /b 1
)

if not exist "node_modules\" (
    echo Первый запуск: устанавливаю зависимости, это займёт минуту.
    call npm install
    if errorlevel 1 (
        echo Установка зависимостей не удалась.
        pause
        exit /b 1
    )
)

echo.
echo   GaborNeuroFit — сервер разработки
echo   Этот компьютер:  http://localhost:5199/
echo   Телефон:         строка "Network:" с адресом 192.168.1.x, тот же порт
echo   Остановка:       Ctrl+C или закрыть это окно
echo.

call npm run dev -- --host --port 5199 --strictPort

echo.
echo Сервер остановлен.
pause
