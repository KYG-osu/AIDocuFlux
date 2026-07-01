@echo off
cd /d "C:\Program Files\Servy"
servy-cli.exe uninstall --name AIDocuFlux
timeout /t 2 /nobreak >nul
servy-cli.exe install --name AIDocuFlux --displayName "AIDocuFlux - ���ΰ��� �ڵ�����" --description "AIDocuFlux Flask �� ���� (��Ʈ 5000)" --path "c:\������\7. AIDocuFlux\.venv\Scripts\python.exe" "--params=c:\������\7. AIDocuFlux\run_server.py" --startupDir "c:\������\7. AIDocuFlux" --startupType Automatic --stdout "c:\������\7. AIDocuFlux\logs\stdout.log" --stderr "c:\������\7. AIDocuFlux\logs\stderr.log" --enableSizeRotation --rotationSize 10 --maxRotations 5
timeout /t 2 /nobreak >nul
net start AIDocuFlux
timeout /t 3 /nobreak >nul
sc query AIDocuFlux
pause