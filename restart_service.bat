@echo off
chcp 65001 >nul
echo ============================================
echo  AIDocuFlux 서비스 재시작
echo ============================================

net session >nul 2>&1
if %errorlevel% neq 0 (
    echo [오류] 관리자 권한이 필요합니다.
    echo 이 파일을 마우스 오른쪽 클릭 후 "관리자로 실행" 을 선택하세요.
    pause & exit /b 1
)

echo 서비스 중지 중...
net stop AIDocuFlux
timeout /t 2 >nul

echo 서비스 시작 중...
net start AIDocuFlux

if %errorlevel% equ 0 (
    echo.
    echo [성공] AIDocuFlux 서비스가 재시작되었습니다!
    echo 주소: http://localhost:5000
    echo 결산·예산 보고서: http://localhost:5000/report
) else (
    echo [실패] 서비스 재시작에 실패했습니다.
)

echo.
pause
