@echo off
rem Star CAD Craft <-> EPSON robot: PC helper for the CAD window [Real robot link] (http://127.0.0.1:8770).
rem Motion works only after the controller's Control Device is set to Remote Ethernet. Asks yes at start.
rem In the CAD: Robot workbench > Real robot link > target = Real robot (PC helper), IP = controller IP, port 5000.
"%~dp0epson_link_windows_x64.exe" helper --live
pause
