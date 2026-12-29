# 스타웍스 홈페이지

주소: https://starworks-korea.github.io/ko/ (한국어) · https://starworks-korea.github.io/ (영어)

이 저장소에는 홈페이지 화면과, 홈페이지에서 바로 쓰는 프로그램의 **완성본**이 있습니다.
원본이 따로 있는 프로그램은 여기서 고치지 않습니다. 원본에서 고친 뒤 폴더째 바꿉니다. 여기서만 고치면 다음 판을 올릴 때 사라집니다.

## 프로그램 (`tools/`)

| 폴더·파일 | 프로그램 | 원본 위치 |
|---|---|---|
| `tools/cadpro/` | 3D CAD (Star CAD Craft) | 개발 저장소 (비공개) |
| `tools/hwp/` | 한글 편집기 | 개발 저장소 (비공개), [rhwp](https://github.com/edwardkim/rhwp) 기반 |
| 이 저장소에 없음 (주소 `/starworks-2dcad/`) | 2D CAD | [starworks-2dcad](https://github.com/starworks-korea/starworks-2dcad) (공개), [Open CAD Studio](https://github.com/HakanSeven12/OpenCADStudio) 기반. 그 저장소가 매주 원본을 합쳐 직접 게시 |
| `tools/cam/` | 2D CAD CAM | 개발 저장소 (비공개) `wasm-tools/cam`. 여기서 직접 고치지 않고 `node build.mjs --web`으로 다시 냄 |
| `tools/office-editor/` | 워드 · 엑셀 · 파워포인트 편집기 | ibisOffice 배포판 그대로. 갱신은 `_tools/make_office_editor.py` |
| `tools/sw_viewer.html` | CAD 뷰어 (보기 전용) | 개발 저장소 (비공개) `tools/sw_viewer` |
| `tools/office/` | 오피스 뷰어 (보기 전용) | 개발 저장소 (비공개) `tools/doc_viewer` |
| `tools/convert/` | 워드 → 한글 변환 | 개발 저장소 (비공개) `tools/docx_hwpx_converter` |
| `tools/epson-link/` | 엡손 로봇 연결 도우미 | 이 폴더의 `source/` |
| `tools/dwg/`, `tools/pdfjs/` | 뷰어가 쓰는 공개 라이브러리 | 외부 공개본 그대로 |

## 홈페이지 화면

| 고칠 것 | 위치 |
|---|---|
| 회사소개 · 프로젝트 · 연락처 | `ko/index.html` · `ko/projects.html` · `ko/contact.html` |
| 플레이리스트(영상) | `_tools/lectures.json` · `_tools/videos.json` |
| 툴 메뉴 | `tools.html` · `ko/tools.html` |
| 그림 | `images/` |

자세한 제작 규칙은 [`_tools/README.md`](_tools/README.md)에 있습니다.

## 고치는 순서

1. `main` 에서 새 가지를 만들고, 한 가지에는 한 프로그램만 고칩니다.
2. Pull Request 로 합칩니다. 합치면 잠시 뒤 홈페이지에 반영됩니다.
3. 합친 가지는 지웁니다.
