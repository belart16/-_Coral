@echo off
cd /d "%~dp0"
python scripts\serve_builder.py --open
if errorlevel 1 pause
