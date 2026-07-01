@echo off
chcp 65001 >nul
echo ============================================
echo  AIDocuFlux Servy 서비스 시작
echo ============================================

net session >nul 2>&1
if %errorlevel% neq 0 (
    echo [오류] 관리자 권한으로 실행해 주세요!
    pause & exit /b 1
)

echo 현재 서비스 상태:
sc query AIDocuFlux | findstr "상태\|STATE"

echo.
echo 서비스 시작 중...
net start AIDocuFlux

if %errorlevel% equ 0 (
    echo.
    echo [성공] AIDocuFlux 서비스가 시작됐습니다!
    echo 접속: http://localhost:5000
) else (
    echo.
    echo [실패] 오류 확인:
    type "c:\강유근\7. AIDocuFlux\logs\stderr.log" 2>nul | more
)

echo.
pause
