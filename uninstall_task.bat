@echo off
echo ============================================
echo  AIDocuFlux 작업 스케줄러 등록 제거
echo ============================================

net session >nul 2>&1
if %errorlevel% neq 0 (
    echo [오류] 관리자 권한으로 실행해 주세요.
    pause
    exit /b 1
)

:: 작업 중지 및 제거
schtasks /End /TN "AIDocuFlux" 2>nul
schtasks /Delete /TN "AIDocuFlux" /F

echo.
echo ============================================
echo  AIDocuFlux 자동시작 등록이 제거되었습니다.
echo ============================================
pause
