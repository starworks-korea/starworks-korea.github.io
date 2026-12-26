# 오프라인 설치판

홈페이지의 프로그램 전체를 인터넷 없이 쓰는 설치 파일을 만듭니다. 이 폴더는 홈페이지에 게시되지 않습니다.

- `components.json` 설치할 때 고르는 구성과 첫 화면 목록. 홈페이지에 프로그램을 새로 넣으면 여기에도 넣을 것
- `bundle.mjs` 게시된 화면 파일을 모으고, 외부에서 받던 것(three.js, 글꼴, 변환 엔진)을 함께 넣음
- `launcher/` 실행 파일(Rust). 127.0.0.1 에서만 화면 파일을 내주고 크롬을 엶
- `win/`, `mac/`, `linux/` 설치 파일, `check.mjs` 외부 연결을 끊은 크롬으로 하는 시험
- 리눅스는 `.run` 한 파일(x86_64). `sh 파일.run` 로 ~/.local/share/StarWorksOffline 에 관리자 암호 없이 깔고, 프로그램 메뉴·바탕화면에 .desktop 을 둡니다. 지우기는 `sh 파일.run --uninstall` 또는 `sh ~/.local/share/StarWorksOffline/uninstall.sh <key>`
- 실행기는 리눅스에서 musl 정적 링크라 배포판·glibc 판을 가리지 않습니다

새 판 내기: Actions → 「오프라인 설치 파일」 → Run workflow → publish 켜기. 윈도우·맥·리눅스에서 설치 시험을 통과해야 올라갑니다.

## 자동 업데이트

프로그램을 열 때(3시간에 한 번까지) 실행기가 뒤에서 최신 Release 의 `update.txt` 를 보고, 깔린 것 가운데 내용이 바뀐 묶음만 받습니다. 다음에 아이콘을 누를 때 새 판으로 열립니다.

- `units.mjs` 가 `programs.json` 의 경로마다 묶음을 만들고, 설치 파일에는 표시 파일(`www/__units/<이름>` = 빌드 번호와 내용 해시)을 넣음
- 새 묶음은 설치된 `www` 를 고치지 않고 `update/` 에 따로 둠(맥은 `~/Library/Application Support/StarWorksOffline/update`). 그래서 관리자 암호가 필요 없음
- 실행 파일도 같은 방법으로 바뀜(켜지는지 본 뒤에 씀). 더 새 설치 파일을 직접 깔면 그쪽이 이김
- apt 로 깐 것(`/opt/starworks`)은 apt 가 업데이트하므로 하지 않음
- 받은 파일은 HTTPS 로 받은 목록의 SHA-256 과 맞을 때만 씀. 따로 서명은 하지 않으므로, 이 저장소에 쓸 수 있는 사람은 설치된 프로그램도 바꿀 수 있음
- 시험: `update-test.mjs`

## 맥 서명·공증

비밀값 `APPLE_SIGNING` 이 있으면 main 에서 만드는 `.pkg` 를 애플 인증서로 서명하고 공증받습니다(`mac/signing.sh`). 없으면 지금처럼 서명 없이 만듭니다.
비밀값은 애플 개발자 프로그램에 가입한 뒤 맥에서 `mac/apple-signing-setup.sh` 를 실행해 만듭니다.
