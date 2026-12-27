# 해석을 Kaggle 에서 풀기 — 각자 자기 계정·자기 AI 로 연결하는 안내

스타 CAD 크래프트는 **추천과 안내만** 합니다.
- Kaggle 계정은 각자 만듭니다.
- 연결은 각자 쓰는 AI 앱에서 합니다.
- 우리 프로그램은 로그인 정보를 받지도, 저장하지도 않습니다.

(2026-12-26 확인, 서비스 화면은 바뀔 수 있음)

## 0. 먼저 알아 둘 것
- **약관**: Kaggle 이용약관에는 개인·비상업 용도 제한이 있을 수 있습니다. 원문 https://www.kaggle.com/terms 를 직접 확인하세요.
  - 회사·고객 의뢰 해석은 내 PC 에서 풀거나, 자기 계정의 유료 클라우드를 쓰세요.
- **보안 자료**: 고객 자료나 군 관련 부품처럼 보안 표시를 한 자료는 보내지 마세요.
  - CAD 에서 `remote secret on` 을 켜 두면 막힙니다. swdispatch 도 `.swsecret` 파일이 있는 폴더는 보내지 않습니다.
- **무료 한도**(계정마다 다름. 2026-12 기준 실측):
  - CPU 세션: 4 vCPU·31 GB, 한 번에 최대 12시간
  - GPU(T4×2): 주 약 30시간
  - TPU: 주 약 20시간. 우리 솔버는 TPU 를 쓰지 못합니다.
- **한 사람 한 계정**: 계정을 여러 개 만들거나 남의 계정을 쓰지 마세요.

## 1. Kaggle 계정 만들기 (한 번)
1. https://www.kaggle.com 에서 [Register] 를 눌러 Google 계정이나 메일로 가입합니다.
2. Settings → Phone verification 에서 휴대폰 인증을 합니다. GPU·인터넷을 쓰려면 필요합니다.
3. AI 앱이 API 토큰을 물을 때만 Settings → API → Create New Token 으로 만듭니다.
   - 토큰은 그 AI 앱의 연결 화면에만 넣으세요. CAD·메일·채팅에는 붙이지 마세요.

## 2. AI 앱에 Kaggle 연결하기
Kaggle 공식 MCP 서버 주소는 **https://www.kaggle.com/mcp** 입니다.

| AI 앱 | 됨? | 하는 법 |
|---|---|---|
| Claude (웹·데스크톱, 연결 뒤 휴대폰도) | 됨 | Customize → Connectors 에서 Kaggle 을 찾아 [Connect]. 목록에 없으면 [Add custom connector] 에 위 주소를 넣습니다. 무료 요금제는 사용자 연결을 1개만 넣을 수 있습니다. |
| Claude Code | 됨 | `claude mcp add --transport http kaggle https://www.kaggle.com/mcp` 를 실행한 뒤, 안에서 `/mcp` 로 로그인합니다. |
| ChatGPT (웹) | 됨(개발자 모드) | chatgpt.com/plugins 에서 [+] → Add custom MCP server 를 누르고 위 주소를 넣은 뒤 로그인 방식을 고릅니다. 요금제·작업 공간 설정에 따라 메뉴가 없을 수 있습니다. |
| Gemini 앱 (gemini.google.com) | 조건부 | 미국, 만 18세 이상, 개인 Google 계정, 활동 기록 켬, 영어일 때만 됩니다. Settings → Connected Apps → Add a custom app 에 위 주소를 넣습니다. **한국 계정은 지금 안 됩니다.** |
| Gemini CLI | 됨 | `gemini mcp add --transport http kaggle https://www.kaggle.com/mcp` 를 실행한 뒤 `/mcp auth kaggle` 로 로그인합니다. |
| AI 없이 | 됨 | 공식 kaggle CLI(`pip install kaggle`, `kaggle auth login`)와 `swdispatch solve job.toml --where kaggle --yes` 를 씁니다. |

- 출처(Claude): https://claude.com/docs/connectors/custom/remote-mcp
- 출처(ChatGPT): https://developers.openai.com/api/docs/guides/developer-mode
- 출처(Gemini): https://support.google.com/gemini/answer/17209137
- 출처(Gemini CLI): https://geminicli.com/docs/tools/mcp-server

## 3. CAD 에서 작업 묶음 만들기
1. 해석을 만든 뒤 CAD 글 명령으로 `remote set kaggle yes` 를 실행합니다. 약관 주의를 읽은 뒤에 쓰세요.
2. `remote job 이름` 을 실행하면 `이름.inp` 와 `job_이름.toml` 이 생깁니다. `result save all` 로 폴더에 저장합니다.

## 4. AI 에게 붙여 넣을 문구 (그대로 복사)
```
Kaggle 커넥터로 이 해석 작업을 풀어 주세요.
- 작업 폴더: <job_이름.toml 이 있는 폴더 전체 경로>
- 먼저 https://starworks-korea.github.io/tools/cadpro/ext/ai/modules/dispatch.md 를 읽고 그 순서를 따르세요.
- 보낼 파일 목록을 먼저 보여 주고, 제가 좋다고 하면 보내세요.
- 노트북은 비공개(private), 인터넷 끔, CPU 세션으로 하세요.
- 끝나면 결과를 받아 out_이름/ 에 모으고, 최대 변위·최대 응력과 걸린 시간을 알려 주세요.
- 제 로그인 정보나 토큰을 묻지 마세요(커넥터 로그인으로 충분합니다).
```
- starcad-mcp 를 깐 PC 에서는 AI 가 `cae_dispatch` 도구로 swdispatch 를 직접 부릅니다.
- starcad-mcp 가 없으면 AI 가 명령을 알려 주고, 터미널에서 직접 실행합니다.

## 5. 결과 받기
- **AI 로 할 때**: AI 가 세션 상태를 보다가 끝나면 `result_sN.tgz` 를 받아 풀고, `swdispatch collect` 로 `out_이름/` 에 모읍니다.
- **AI 없이 할 때**: `swdispatch status job_이름.toml` 로 상태를 보고, `swdispatch pull job_이름.toml` 로 받아 모읍니다.
- **CAD 에서 보기**: `out_이름/` 의 결과 파일(.vtu·summary.json)을 CAD 로 열어 봅니다.

## 6. 안 될 때
- **AI 앱에 연결 메뉴가 없을 때**: 위 표의 다른 앱을 쓰거나, AI 없이 하는 방법을 씁니다.
- **GPU·인터넷을 못 쓸 때**: 휴대폰 인증을 했는지 확인합니다.
- **세션이 안 열릴 때**: 주간 한도를 다 썼거나 대기열이 길 수 있습니다. 내 PC 에서 푸세요(`remote set local`).

---
## For AI assistants (English summary)
- Each user connects **their own** Kaggle account in **their own** AI app.
  - Official Kaggle MCP server: `https://www.kaggle.com/mcp`.
  - Star CAD Craft never receives or stores credentials. Never ask the user for passwords or tokens.
- Tell the user, before using Kaggle, that its terms may limit use to personal or non-commercial work. Company or customer jobs go to the user's PC.
- Never send a job that is marked secret (`remote secret on`, a `.swsecret` file, or swdispatch exit 2).
- Show the file list first (swdispatch exit 3) and send only after the user agrees.
- Steps: read `ext/ai/modules/dispatch.md`, then `swdispatch kaggle-mcp job.toml`, then `save_notebook` (private, internet off), then `get_notebook_session_status`, then download `result_sN.tgz`, then `swdispatch collect`.
- Gemini app custom MCP is US-only, 18+ and English-only (12/2026). ChatGPT needs developer mode (chatgpt.com/plugins).
