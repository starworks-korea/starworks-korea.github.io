# ext/usage — 모델링 사용 기록 (한 폴더에 모두)

## 핵심 요약
- 이 폴더 하나가 사용 기록 기능 전부입니다: 세기·Tools > 사용 기록 창·커맨드 터미널 `usage` 명령·주 1회 자동 전송·AI 안내 조각.
- **한 번에 빼기**: `tools/cadpro/index.html` 에서 `<script src="ext/usage/usage.js…"></script>` 한 줄을 지우면 메뉴·창·명령·전송·안내서 문장이 모두 사라지고 나머지 CAD 는 그대로 돕니다. (폴더째 지워도 됨. 지운 뒤 `node _tools/make_swver.mjs`)
- **받는 주소만 바꾸기**(다른 사람에게 줄 때): usage.js 맨 위 `const ENDPOINT = '';` 를 그 사람의 주소로 바꾸거나 빈칸으로 두면 기록만 하고 보내지 않음.

## 1. 원칙 (대표님 12/16)
- 기본 꺼짐, 켠 사람만 셈. 일주일에 한 번 자동 전송(카드 선택). 받는 곳 Google Apps Script + 시트(카드 선택).
- 명령 이름·횟수·부른 길·작업대 분·3개 순서·막힌 곳만. 치수·형상·파일/부품/사람 이름·명령 인자 없음.
- 큰 갈래 셋: cad(모델링·도면·조립·스캔) / robot(로봇·카메라·CAM) / analysis(FEM·유동·진동·전자기·소재) — 절 이름 앞 갈래.
- 형식 usage_record.toml, schema "swx-record/1" = starworks-cae-library feedback/README.md(공통 머리 + 갈래 절 [cad.commands]·[robot.commands]·[analysis.commands] …)·USAGE_RECORD.md.
- 쓰는 분은 Tools > 사용 기록… 에서 보낼 내용 그대로 보기·지우기·파일 저장·지금 보내기.

## 2. 받는 곳 만들기 (대표님 Google 계정, 한 번)
1. Google 시트 새로 만들기(이름 예: StarCAD 사용 기록) → 확장 프로그램 > Apps Script.
2. 이 폴더의 `receiver_apps_script.gs` 내용을 붙여 넣고 저장.
3. 배포 > 새 배포 > 유형 "웹 앱", 실행 계정 "나", 액세스 "모든 사용자" → 배포 → 권한 허락.
4. 나온 웹 앱 주소(…/exec)를 Claude 에게 주면 usage.js 의 ENDPOINT 에 넣어 새 판으로 올림. (주소는 비밀이 아님)

## 3. 다른 파일에 닿은 곳 (빼도 남아도 무해한 공용 창구)
| 파일 | 무엇 | 빼면 |
|---|---|---|
| aicmd.js | `SW.defCommand`(확장이 명령 추가), 실패한 줄을 `SW.onRecord` 에 {kind:'error'} 로 알림 | 그대로 둬도 됨(다른 확장도 씀) |
| ext/code/swcode.js | `SWCode.busy()`, 안내서가 `window.SWGuideParts` 조각을 모음 | 그대로 둬도 됨 |
