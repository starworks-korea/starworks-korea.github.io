' 전동 드라이버 시험 프로그램 (Rev A, 2026-12-19)
' EPSON T6-B + KILEWS KL-SCBSN, 핸드 I/O 사용
'   출력 12 : 정회전 명령 (신호 박스 1-2번을 닫음)
'   입력 18 : 멈춤 신호   (신호 박스 7번 Out Stop)
' 로봇 팔은 움직이지 않고 드라이버만 돌려 보는 프로그램입니다.

#define DRV_START 12
#define DRV_STOP 18
' DRV_TIMEOUT : 멈춤 신호를 기다리는 최대 시간 (초)
#define DRV_TIMEOUT 5

Function main
    Call DriverTest
Fend

Function DriverTest
    Off DRV_START                       ' 시작 전 명령을 꺼 둠
    Wait 0.2

    On DRV_START                        ' 정회전 시작
    Wait Sw(DRV_STOP) = On, DRV_TIMEOUT ' 멈춤 신호 대기

    If TW = True Then
        Print "NG: no stop signal within ", DRV_TIMEOUT, " sec"
    Else
        Print "OK: stop signal received"
    EndIf

    Off DRV_START                       ' 명령 끔 (드라이버 정지)
    Wait 0.3
    Print "stop input now = ", Sw(DRV_STOP)
Fend
