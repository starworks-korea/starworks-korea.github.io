# 오프라인 설치판

홈페이지의 프로그램 전체를 인터넷 없이 쓰는 설치 파일을 만듭니다. 이 폴더는 홈페이지에 게시되지 않습니다.

- `components.json` 설치할 때 고르는 구성과 첫 화면 목록. 홈페이지에 프로그램을 새로 넣으면 여기에도 넣을 것
- `bundle.mjs` 게시된 화면 파일을 모으고, 외부에서 받던 것(three.js, 글꼴, 변환 엔진)을 함께 넣음
- `launcher/` 실행 파일(Rust). 127.0.0.1 에서만 화면 파일을 내주고 크롬을 엶
- `win/`, `mac/`, `linux/` 설치 파일, `check.mjs` 외부 연결을 끊은 크롬으로 하는 시험
- 리눅스는 `.run` 한 파일(x86_64). `sh 파일.run` 로 ~/.local/share/StarWorksOffline 에 관리자 암호 없이 깔고, 프로그램 메뉴·바탕화면에 .desktop 을 둡니다. 지우기는 `sh 파일.run --uninstall` 또는 `sh ~/.local/share/StarWorksOffline/uninstall.sh <key>`
- 실행기는 리눅스에서 musl 정적 링크라 배포판·glibc 판을 가리지 않습니다

새 판 내기: Actions → 「오프라인 설치 파일」 → Run workflow → publish 켜기. 윈도우·맥·리눅스에서 설치 시험을 통과해야 올라갑니다.
