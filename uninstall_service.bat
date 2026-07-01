@echo off
echo ============================================
echo  AIDocuFlux 서비스 제거
echo ============================================

:: 관리자 권한 확인
net session >nul 2>&1
if %errorlevel% neq 0 (
    echo [오류] 관리자 권한으로 실행해 주세요.
    pause
    exit /b 1
)

echo 서비스 중지 중...
net stop AIDocuFlux 2>nul

echo 서비스 제거 중...
"c:\강유근\7. AIDocuFlux\.venv\Scripts\python.exe" "c:\강유근\7. AIDocuFlux\service.py" remove

echo.
echo ============================================
echo  서비스가 제거되었습니다.
echo ============================================
pause
