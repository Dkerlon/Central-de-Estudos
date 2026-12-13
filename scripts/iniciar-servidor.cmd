@echo off
rem Inicia a Central de Estudos (build de producao) na porta 6767.
set PATH=D:\Programas\node;%PATH%
cd /d D:\Desenvolvimento\WQ
if not exist ".next\BUILD_ID" call npm run build >> data\servidor.log 2>&1
call npx prisma migrate deploy >> data\servidor.log 2>&1
call node node_modules\next\dist\bin\next start -H 127.0.0.1 -p 6767 >> data\servidor.log 2>&1
