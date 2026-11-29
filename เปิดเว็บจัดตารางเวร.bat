@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo กำลังเปิดระบบจัดตารางเวรพยาบาล หอผู้ป่วยสูตินรีเวชกรรม...
npm run dev -- --open
pause
