# 툴 페이지 — tools.html(영어, 기본) + ko/tools.html(한국어)
# 2026-11-27 대표 지시: 여러 프로그램을 골라 쓰기 좋게 — 분류 3개 (18:01 시편 주문과 CAM을 따로 구분)
#   CAD: CAD 뷰어 (2D DWG·DXF + 3D STEP·IGES·STL 통합, DWG 엔진은 tools/dwg/ (LibreDWG, GPL-3.0), 대표 PC 원본 sw_viewer.html 을 tools/ 에 복사해 둠)
#        17:59 지시: 도면은 큰 화면에서 → 아래 창에 끼우지 않고 눌러서 새 창(새 탭)으로 엶 (PROGRAMS 의 "launch")
#   시편 주문: 시편 설계·견적(coupon-tool.html, 따로 둔 페이지)
#   CAM: 조각기 CAM(coupon-tool/cam.html)
#   2026-11-28 OFFICE 추가: STAR Works 오피스 뷰어(tools/office/doc_viewer.html, 한글·워드·엑셀·PPT·PDF) — CAD 처럼 새 창으로 엶
#        서비스 워커 범위를 /tools/office/ 로 따로 둠(CAD 뷰어 /tools/ 와 겹치면 서로 덮어씀). 원본: 대표 PC 00-유투브제작\doc_viewer
#   2026-11-28 OFFICE 에 워드→한글 변환기(tools/convert/docx2hwpx.html) — Pyodide 로 docx_to_hwpx.py 를 브라우저에서 실행, 아래 창에 바로 띄움
#        tools/office/ 밖에 둠(오피스 뷰어 서비스 워커가 파일을 붙잡지 않게). 기획서: _tools/홈페이지_워드한글변환기_v1.md
#   시편 주문·CAM 은 위에서 누르면 아래 창에서 바로 실행 — 한 번 연 프로그램은 바꿔도 그대로 남음
#   2026-11-29 대표 지시: 위 줄은 큰 분류만(CAD · OFFICE · 시편 주문), CAD 와 CAM 은 한 분류 — 분류를 누르면 아래에 선택 창(카드),
#        항목이 하나뿐인 분류(시편 주문)는 선택 없이 바로 그 화면. CAD 분류: CAD 뷰어 · Starworks CAD-Pro(개발 중 안내) · CAM · CAE(예정) · Composite CAD(예정)
#        분류 주소는 #g-cad · #g-office · #g-order (프로그램 주소 #office 와 겹치지 않게). 기획서: _tools/홈페이지_툴_분류메뉴·CAD-Pro_v1.md
# 사용: python3 _tools/make_tools.py
#   - tools.html · ko/tools.html 생성
#   - coupon-tool.html · ko/coupon-tool.html 메뉴(툴 굵게)와 embed 모드(툴 페이지 안에서는 사이트 머리글 숨김) 맞춤
# 뷰어 원본이 바뀌면: D:\Dropbox\00-유투브제작\sw_viewer\sw_viewer.html → tools/sw_viewer.html 로 복사 후 push
#   (옛 tools/dxf_viewer.html · tools/cad_viewer.html 은 sw_viewer.html 로 가는 이동 페이지)
import os, re, sys, json, html
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")
sys.path.insert(0, HERE)
import i18n, page_shell as PS
from i18n import t

e = html.escape
F = PS.F
FILE = "tools.html"

GROUPS = [
    {"key": "cad", "name": ("CAD", "CAD"), "sub": ("도면 · 3D · 가공 · 해석", "Drawings · 3D · CAM · CAE")},
    {"key": "office", "name": ("OFFICE", "OFFICE"), "sub": ("문서 보기 · 변환", "Documents")},
    {"key": "order", "name": ("시편 주문", "Specimens"), "sub": ("설계 · 견적 · 주문", "Design · quote · order")},
]
# src: 루트 기준 경로, both: 영어·한국어 폴더에 같은 이름 파일이 있음(한국어 페이지에서 ../ 안 붙임)
# launch: 새 창으로 엶(아래 창에는 여는 화면) · info: 실행 없이 안내 화면만(개발 중) · soon: 예정(누를 수 없음) · icon: 선택 창 카드 그림
PROGRAMS = [
    # 2026-11-27 대표 지시: DXF 뷰어 + 3D CAD 뷰어 → 통합 「CAD 뷰어」 1개 (원본: 대표 PC 00-유투브제작\\sw_viewer)
    {"key": "viewer", "group": "cad", "name": ("CAD 뷰어 (2D·3D)", "CAD Viewer (2D·3D)"),
     "desc": ("DWG · DXF · SVG · AI · PDF · STEP · IGES · STL", "DWG · DXF · SVG · AI · PDF · STEP · IGES · STL"),
     "src": "tools/sw_viewer.html", "launch": True, "icon": "tools/icons/viewer-192.png",
     "video": ("https://youtu.be/N5tZ6Nz3il0", "https://youtu.be/G-vAhCOF7eA"),   # 소개 영상(한국어판, 영어판) 2026-11-27
     "points": (("다운로드 · 카카오톡 폴더에서 바로 열기", "여러 장 도면: 시트별 확대", "끝점 기준 치수 재기"),
                ("Open straight from the Downloads folder", "Multi-sheet drawings: jump sheet to sheet", "Endpoint-snap measuring"))},
    # 2026-11-30 대표 지시: 완벽하지 않아도 지금 판(43판)을 게시 — tools/cadpro/ (웹 화면 + WASM 엔진, 서버 계산 없음). 화면 맨 위와 여는 화면에 "개발 중" 안내
    #   원본: 아티팩트 게시 43판 그대로 + index.html 에 안내 띠·제목만 더함. 새 판은 tools/cadpro/ 를 통째로 바꾸고 안내 띠(#devnote)를 다시 넣음
    {"key": "cadpro", "group": "cad", "name": ("Starworks CAD-Pro", "Starworks CAD-Pro"),
     "desc": ("3D 모델링 CAD · 개발 중", "3D modeling CAD · in development"),
     "fmt": "Part Design · Sketcher · GSD · Assembly · Drafting",
     "src": "tools/cadpro/index.html", "launch": True, "icon": "tools/icons/cadpro-192.png", "badge": ("개발 중", "In development"),
     "note": ("아직 완성되지 않은 버전입니다. 기능 보완을 위해 계속 개발 중인 내용입니다.",
              "This version is not finished yet. It is still under development to fill in missing features."),
     "points": (("설치 없이 브라우저에서 실행 (PC 크롬 · 엣지 권장)", "계산은 모두 내 기기 안에서 — 서버로 보내지 않음", "써 보시고 의견을 보내 주세요"),
                ("Runs in the browser, no install (desktop Chrome · Edge recommended)", "All computation stays on your device — nothing is uploaded", "Try it and send us your feedback"))},
    {"key": "cam", "group": "cad", "name": ("CAM (조각기)", "CAM (Router)"),
     "desc": ("RichAuto 시편 가공 · NC · 시뮬레이션", "RichAuto · NC · simulation"),
     "src": "coupon-tool/cam.html", "icon": "tools/icons/cam-192.png"},
    {"key": "cae", "group": "cad", "name": ("CAE", "CAE"), "desc": ("구조 해석", "Structural analysis"),
     "soon": True, "icon": "tools/icons/cae-192.png"},
    {"key": "composite", "group": "cad", "name": ("Composite CAD", "Composite CAD"), "desc": ("복합재 설계", "Composite design"),
     "soon": True, "icon": "tools/icons/composite-192.png"},
    # 2026-11-28 대표 지시: 문서 뷰어를 OFFICE 로 (이름 「STAR Works 오피스 뷰어」, 아이콘 초록 띠 OFFICE)
    {"key": "office", "group": "office", "name": ("오피스 뷰어 (한글·MS)", "Office Viewer"),
     "desc": ("한글 · 워드 · 엑셀 · PPT · PDF", "HWP · Word · Excel · PPT · PDF"),
     "fmt": "HWP · HWPX · PDF · DOC · DOCX · PPT · PPTX · XLS · XLSX · CSV",
     "src": "tools/office/doc_viewer.html", "launch": True, "icon": "tools/office/web/icons/doc-192.png",
     "points": (("한글 HWP·HWPX 바로 보기", "카카오톡으로 받은 파일 [공유]로 열기", "서버 전송 없이 기기 안에서만 처리"),
                ("Korean HWP · HWPX files", "Open files shared from KakaoTalk", "Processed on your device only — no upload"))},
    # 2026-11-28 대표 지시: 워드→한글 변환기(원본 대표 PC docx_hwpx_converter, 변환 엔진만 공개 — 키 보관함·AI·분석기는 PC 전용)
    {"key": "convert", "group": "office", "name": ("워드→한글 변환", "Word → HWP"),
     "desc": ("DOCX → HWPX · 기기 안 변환", "DOCX → HWPX · on-device"),
     "src": "tools/convert/docx2hwpx.html", "icon": "tools/icons/convert-192.png"},
    {"key": "coupon", "group": "order", "name": ("시편 설계·견적", "Specimen Design"),
     "desc": ("물성 예상 · 재단 배치 · 주문", "Properties · nesting · order"),
     "src": "coupon-tool.html", "embed": "?embed=1", "both": True, "icon": "tools/icons/coupon-192.png"},
]

CSS = """body{margin:0;background:#F4F6F9;word-break:keep-all;overflow-wrap:anywhere}
a{color:inherit;text-decoration:none}
.hub{display:flex;flex-direction:column;height:100vh;height:100dvh}
.tbar{background:#FFFFFF;border-bottom:1px solid #DCE1E8;flex:none}
.tbar-in{max-width:1880px;margin:0 auto;padding:10px 24px;display:flex;align-items:center;gap:10px 12px}
.tcats{display:flex;gap:8px;flex-wrap:wrap}
.tcat{display:inline-flex;flex-direction:column;justify-content:center;min-height:52px;min-width:132px;padding:6px 18px;border:1px solid #C9D3E0;border-radius:10px;background:#FFFFFF;color:#1E3252;cursor:pointer;box-sizing:border-box}
.tcat b{font-size:17px;font-weight:900;letter-spacing:1px;white-space:nowrap}
.tcat small{font-size:12px;color:#5A6478;white-space:nowrap}
.tcat:hover{border-color:#0070C0;color:#0070C0}
.tcat[aria-selected="true"]{background:#1E3252;border-color:#1E3252;color:#FFFFFF}
.tcat[aria-selected="true"] small{color:#C9D3E0}
.tsub{background:#EEF2F7;border-top:1px solid #DCE1E8}
.tsub-in{max-width:1880px;margin:0 auto;padding:8px 24px;display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.tprog{display:inline-flex;flex-direction:column;justify-content:center;min-height:44px;padding:5px 12px;border:1px solid #C9D3E0;border-radius:8px;background:#FFFFFF;color:#1E3252;cursor:pointer;box-sizing:border-box}
.tprog .tpn{font-size:15px;font-weight:700;white-space:nowrap}
.tprog .tpd{font-size:12px;color:#5A6478;white-space:nowrap}
.tprog:hover{border-color:#0070C0;color:#0070C0}
.tprog[aria-selected="true"]{background:#1E3252;border-color:#1E3252;color:#FFFFFF}
.tprog[aria-selected="true"] .tpd{color:#C9D3E0}
.tprog .tpx{font-weight:400;margin-left:4px}
.tprog.soon,.tprog.soon:hover{border-style:dashed;border-color:#C9D3E0;background:transparent;color:#5A6478;cursor:default}
.tbadge{display:inline-block;margin-left:6px;padding:1px 7px;border-radius:9px;background:#E2E8F0;color:#334155;font-size:11px;font-weight:700;vertical-align:1px;white-space:nowrap}
.tbadge.dev{background:#FACC15;color:#1E3252}
.tprog[aria-selected="true"] .tbadge.dev{background:#FACC15;color:#1E3252}
.tprog:focus-visible,.tcat:focus-visible,.tcard:focus-visible,.topen:focus-visible,.tl-go:focus-visible,.tl-here:focus-visible{outline:3px solid #0070C0;outline-offset:2px}
.topen{margin-left:auto;display:inline-flex;align-items:center;min-height:44px;padding:8px 16px;font-size:14px;font-weight:700;color:#0070C0;border:1px solid #0070C0;border-radius:8px;white-space:nowrap}
.topen:hover{background:#0070C0;color:#FFFFFF}
.stage{flex:1;min-height:0;position:relative;background:#0B1120}
.stage .tload{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#94A3B8;font-size:15px}
.tframe{position:absolute;inset:0;width:100%;height:100%;border:0;display:none;background:transparent}
.tframe.on{display:block}
.tlaunch,.tchoose{position:absolute;inset:0;display:none;align-items:center;justify-content:center;padding:24px;overflow:auto;background:#0B1120}
.tlaunch.on,.tchoose.on{display:flex}
.tc-in{width:100%;max-width:1040px;margin:auto}
.tc-in h1{margin:0 0 4px;font-size:26px;line-height:1.25;color:#FFFFFF}
.tc-in>p{margin:0 0 18px;font-size:15px;color:#94A3B8}
.tcards{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px}
.tcard{display:flex;flex-direction:column;align-items:flex-start;gap:4px;min-height:168px;padding:18px;border-radius:14px;background:#FFFFFF;color:#1E3252;border:2px solid transparent;box-sizing:border-box}
a.tcard:hover{border-color:#0EA5E9}
.tcard img,.tcard .tc-ph{width:56px;height:56px;border-radius:12px;margin-bottom:8px;flex:none}
.tcard .tc-ph{display:flex;align-items:center;justify-content:center;background:#1E3252;color:#FFFFFF;font-size:13px;font-weight:900;letter-spacing:.5px}
.tcard b{font-size:17px;line-height:1.3}
.tcard span.tc-d{font-size:13px;line-height:1.5;color:#5A6478}
.tcard .tbadge{margin:4px 0 0}
.tcard.soon{background:#1B2537;color:#CBD5E1;border:2px dashed #475569}
.tcard.soon span.tc-d{color:#94A3B8}
.tcard.soon img,.tcard.soon .tc-ph{opacity:.6}
.tl-in{width:100%;max-width:560px;margin:auto;background:#FFFFFF;border-radius:14px;padding:36px 32px;text-align:center;box-sizing:border-box}
.tl-ico{width:96px;height:96px;border-radius:20px;margin:0 auto 14px;display:block}
.tl-eye{margin:0;font-size:13px;font-weight:900;letter-spacing:2px;color:#0070C0}
.tl-in h1{margin:6px 0 4px;font-size:28px;line-height:1.25;color:#1E3252}
.tl-fmt{margin:0 0 22px;font-size:15px;color:#5A6478}
.tl-note{margin:0;padding:14px 16px;border-radius:10px;background:#FEF9C3;color:#1E3252;font-size:16px;font-weight:700}
.tl-go{display:flex;align-items:center;justify-content:center;min-height:64px;padding:10px 20px;border-radius:10px;background:#1E3252;color:#FFFFFF;font-size:20px;font-weight:700}
.tl-go:hover{background:#0070C0}
.tl-here{margin-top:10px;width:100%;min-height:44px;padding:8px 16px;border:1px solid #C9D3E0;border-radius:10px;background:#FFFFFF;color:#1E3252;font:inherit;font-size:15px;cursor:pointer}
.tl-here:hover{border-color:#0070C0;color:#0070C0}
.tl-vid{display:flex;align-items:center;justify-content:center;margin-top:10px;min-height:44px;padding:8px 16px;border-radius:10px;background:#EAF3FB;color:#0B4F8A;font-size:15px;font-weight:700}
.tl-vid:hover{background:#D5E8F8}
.tl-pts{margin:22px 0 0;padding:16px 0 0;border-top:1px solid #DCE1E8;list-style:none;font-size:14px;line-height:1.9;color:#5A6478}
.nojs{padding:24px;color:#FFFFFF}
.nojs a{color:#9CC3E8;text-decoration:underline}
@media (max-width:1100px){.tprog .tpd{display:none}}
@media (max-width:820px){.hub{height:auto}.stage{flex:none;height:86vh;height:86dvh}.tbar-in{padding:8px 12px;gap:6px;flex-wrap:wrap}.tcats{width:100%;display:grid;grid-template-columns:repeat(3,1fr);gap:6px}.tcat{min-width:0;min-height:46px;padding:5px 6px;align-items:center;text-align:center}.tcat b{font-size:15px;letter-spacing:0}.tcat small{display:none}.tsub-in{padding:6px 12px;gap:6px}.tprog{flex:1 1 40%;align-items:center;text-align:center;padding:5px 6px}.tprog .tpn{font-size:14px;white-space:normal}.topen{margin-left:auto;min-height:34px;padding:4px 12px;font-size:13px}.tlaunch,.tchoose{padding:14px;align-items:flex-start}.tl-in{padding:26px 18px}.tl-in h1{font-size:23px}.tl-go{font-size:18px}.tc-in h1{font-size:22px}.tcards{grid-template-columns:repeat(2,1fr);gap:10px}.tcard{min-height:0;padding:14px}.tcard b{font-size:15px}}
"""

JS = """<script>
(function(){
var PR=@PR@, GR=@GR@, KEYS=Object.keys(PR), GK=Object.keys(GR), cur=null, made={};
var stage=document.getElementById('stage'), open=document.getElementById('topen'), base=document.title;
@KEEP@
function frame(k){var f=document.createElement('iframe');f.className='tframe';f.title=PR[k].name;f.src=PR[k].src;
  f.setAttribute('allow','fullscreen; clipboard-read; clipboard-write');f.setAttribute('allowfullscreen','');stage.appendChild(f);return f}
function paint(id,g){   // id: 프로그램 키 또는 'g-분류' — 아래 창·분류 줄·항목 줄을 맞춤
  var i,x,c,s,b,on;
  for(x in made) made[x].classList.toggle('on',x===id);
  for(i=0;i<GK.length;i++){c=document.getElementById('tg-'+GK[i]);on=GK[i]===g;c.setAttribute('aria-selected',on?'true':'false');c.tabIndex=on?0:-1;
    s=document.getElementById('ts-'+GK[i]);if(s)s.hidden=!on}
  for(i=0;i<KEYS.length;i++){b=document.getElementById('tp-'+KEYS[i]);on=KEYS[i]===id;b.setAttribute('aria-selected',on?'true':'false');b.tabIndex=on?0:-1}
}
function show(k){
  if(cur===k) return; cur=k;
  if(!made[k]) made[k]=PR[k].card?document.getElementById('tl-'+k):frame(k);   // card: 아래 창에 여는 화면·안내 화면
  paint(k,PR[k].group);
  open.href=PR[k].open||'#'; open.style.display=(!PR[k].open||made[k].className.indexOf('tlaunch')>=0)?'none':'';   // 여는 화면에 큰 버튼이 있으면 오른쪽 버튼은 숨김
  document.title=PR[k].name+' · '+base; swHash(k);
  try{localStorage.setItem('swTool',k)}catch(_){}
}
function showGroup(g){   // 분류: 항목이 하나면 바로 그 화면, 여럿이면 선택 창
  var ks=GR[g].keys, id='g-'+g;
  if(ks.length===1) return show(ks[0]);
  if(cur===id) return; cur=id; made[id]=document.getElementById('tc-'+g);
  paint(id,g); open.style.display='none'; document.title=GR[g].name+' · '+base; swHash(id);
}
function route(){
  var OLD={dxf:'viewer',cad3d:'viewer'};   // 옛 주소 #dxf · #cad3d → 통합 뷰어
  var h=decodeURIComponent(location.hash.slice(1)), k=OLD[h]||h;
  if(h.slice(0,2)==='g-'&&GR[h.slice(2)]) return showGroup(h.slice(2));
  if(!PR[k]){try{k=localStorage.getItem('swTool');k=OLD[k]||k}catch(_){k=null}}
  if(PR[k]) show(k); else showGroup(GK[0]);
}
window.addEventListener('hashchange',route);
// 새 창으로 여는 프로그램: 위 버튼은 링크(target=_blank)가 새 창을 열고, 여기서는 아래 여는 화면만 맞춤
document.getElementById('tbar').addEventListener('click',function(ev){
  var a=ev.target.closest?ev.target.closest('.tprog[data-launch]'):null; if(a) location.hash=a.id.slice(3);
});
stage.addEventListener('click',function(ev){
  var b=ev.target.closest?ev.target.closest('[data-embed]'):null; if(!b) return;
  var k=b.getAttribute('data-embed'), f=frame(k); made[k].classList.remove('on'); made[k]=f; if(cur===k) f.classList.add('on'); open.style.display='';
});
document.getElementById('tbar').addEventListener('keydown',function(ev){
  var t=ev.target, d=ev.key==='ArrowRight'?1:ev.key==='ArrowLeft'?-1:0;
  if(!d||!t.matches||!t.matches('a.tcat,a.tprog')) return;
  var L=[].slice.call(t.parentNode.querySelectorAll(t.className.indexOf('tcat')>=0?'a.tcat':'a.tprog')), n=L[(L.indexOf(t)+d+L.length)%L.length];
  ev.preventDefault(); location.hash=n.hasAttribute('data-launch')?n.id.slice(3):n.getAttribute('href').slice(1); n.focus();
});
route();
})();
</script>"""


def src(L, p, embed=True):
    s = p["src"] if p.get("both") else i18n.asset(L) + p["src"]
    return s + (p.get("embed", "") if embed else "")


def build(L):
    ix = 0 if L == "ko" else 1
    A = i18n.asset(L)
    soon = t(L, "예정", "Planned")
    gname = {g["key"]: g["name"][ix] for g in GROUPS}
    multi = {g["key"]: sum(1 for p in PROGRAMS if p["group"] == g["key"]) > 1 for g in GROUPS}

    def badge(p):
        if p.get("soon"):
            return f'<span class="tbadge">{soon}</span>'
        if p.get("badge"):
            return f'<span class="tbadge dev">{e(p["badge"][ix])}</span>'
        return ""

    # 첫째 줄: 큰 분류만
    cats = "\n".join(
        f'<a href="#g-{g["key"]}" id="tg-{g["key"]}" class="tcat" role="tab" aria-selected="false" tabindex="-1" aria-controls="stage">'
        f'<b>{e(g["name"][ix])}</b><small>{e(g["sub"][ix])}</small></a>' for g in GROUPS)
    # 둘째 줄: 고른 분류의 항목 (항목이 하나뿐인 분류는 줄 없음 — 버튼은 숨겨 둠)
    subs, choose = [], []
    for g in GROUPS:
        btns, cards = [], []
        for p in PROGRAMS:
            if p["group"] != g["key"]:
                continue
            name, desc = e(p["name"][ix]), e(p["desc"][ix])
            pic = (f'<img src="{A}{p["icon"]}" width="56" height="56" alt="">' if p.get("icon")
                   else f'<span class="tc-ph" aria-hidden="true">{e(gname[p["group"]][:3])}</span>')
            if p.get("soon"):   # 예정: 누를 수 없음
                btns.append(f'<span class="tprog soon" aria-disabled="true"><span class="tpn">{name}{badge(p)}</span><span class="tpd">{desc}</span></span>')
                cards.append(f'<div class="tcard soon" aria-disabled="true">{pic}<b>{name}</b><span class="tc-d">{desc}</span>{badge(p)}</div>')
                continue
            if p.get("launch"):   # 새 창으로 여는 프로그램: 버튼 자체가 새 창 링크
                btns.append(
                    f'<a href="{src(L, p, False)}" target="_blank" rel="noopener" data-launch id="tp-{p["key"]}" class="tprog" role="tab" aria-selected="false" tabindex="-1" aria-controls="stage" title="{t(L, "새 창으로 열기", "Opens in a new window")}">'
                    f'<span class="tpn">{name}<span class="tpx" aria-hidden="true">↗</span>{badge(p)}</span><span class="tpd">{desc}</span></a>')
            else:
                btns.append(
                    f'<a href="#{p["key"]}" id="tp-{p["key"]}" class="tprog" role="tab" aria-selected="false" tabindex="-1" aria-controls="stage">'
                    f'<span class="tpn">{name}{badge(p)}</span><span class="tpd">{desc}</span></a>')
            cards.append(f'<a class="tcard" href="#{p["key"]}">{pic}<b>{name}</b><span class="tc-d">{desc}</span>{badge(p)}</a>')
        hide = "" if multi[g["key"]] else ' style="display:none"'
        subs.append(f'<div class="tsub" id="ts-{g["key"]}" hidden{hide}><div class="tsub-in" role="tablist" aria-label="{e(g["name"][ix])}">\n' + "\n".join(btns) + '\n</div></div>')
        if multi[g["key"]]:   # 선택 창
            choose.append(
                f'<section class="tchoose" id="tc-{g["key"]}" aria-label="{e(g["name"][ix])}"><div class="tc-in">'
                f'<h1>{e(g["name"][ix])}</h1><p>{t(L, "쓸 프로그램을 고르세요.", "Choose a program.")}</p>'
                f'<div class="tcards">\n' + "\n".join(cards) + '\n</div></div></section>')

    def card(p):   # 아래 창의 여는 화면(launch) · 안내 화면(info)
        ico = f'<img class="tl-ico" src="{A}{p["icon"]}" width="96" height="96" alt="">' if p.get("icon") and (p.get("info") or p.get("badge")) else ""
        eye = e(gname[p["group"]]) + (f' · {e(p["badge"][ix])}' if p.get("badge") else "")
        s = (f'<section class="tlaunch" id="tl-{p["key"]}" aria-label="{e(p["name"][ix])}"><div class="tl-in">{ico}'
             f'<p class="tl-eye">{eye}</p><h1>{e(p["name"][ix])}</h1><p class="tl-fmt">{e(p.get("fmt", p["desc"][ix if p.get("info") else 0]))}</p>')
        if p.get("note") and p.get("launch"):
            s += f'<p class="tl-note" style="margin-bottom:12px">{e(p["note"][ix])}</p>'
        if p.get("launch"):
            s += (f'<a class="tl-go" href="{src(L, p, False)}" target="_blank" rel="noopener">{t(L, "새 창에서 크게 열기", "Open full size in a new window")} ↗</a>'
                  f'<button type="button" class="tl-here" data-embed="{p["key"]}">{t(L, "이 화면에서 열기", "Open here instead")}</button>')
        if p.get("note") and not p.get("launch"):
            s += f'<p class="tl-note">{e(p["note"][ix])}</p>'
        if p.get("video"):
            s += f'<a class="tl-vid" href="{p["video"][ix]}" target="_blank" rel="noopener">▶ {t(L, "무료 · 소개 영상 보기 (3분 반) · 설치 방법", "Free · watch the 3-minute intro video · how to install")}</a>'
        return s + '<ul class="tl-pts">' + "".join(f"<li>{e(x)}</li>" for x in p.get("points", ((), ()))[ix]) + '</ul></div></section>'

    launch = "\n".join(card(p) for p in PROGRAMS if p.get("launch") or p.get("info"))
    live = [p for p in PROGRAMS if not p.get("soon")]
    pr = {p["key"]: {"name": p["name"][ix], "group": p["group"],
                     **({"src": src(L, p), "open": src(L, p, False)} if p.get("src") else {}),
                     **({"card": 1} if p.get("launch") or p.get("info") else {})} for p in live}
    gr = {g["key"]: {"name": g["name"][ix], "keys": [p["key"] for p in live if p["group"] == g["key"]]} for g in GROUPS}
    nojs = " · ".join(f'<a href="{src(L, p, False)}">{e(p["name"][ix])}</a>' for p in live if p.get("src"))
    title = t(L, "스타웍스 툴", "STAR Works — Tools")
    desc = t(L, "CAD: 2D·3D 통합 뷰어(DWG · DXF · SVG · AI · PDF · STEP · IGES · STL) · 조각기 CAM / OFFICE: 한글·워드·엑셀·PPT·PDF 문서 뷰어·워드→한글 변환 / 시편 주문: 설계·견적 — 설치 없이 브라우저에서 바로",
             "CAD: 2D/3D viewer (DWG · DXF · SVG · AI · PDF · STEP · IGES · STL), router CAM / OFFICE: HWP · Word · Excel · PPT · PDF viewer, Word → HWP converter / Specimens: design, quote & order — right in your browser, no install")
    js = (JS.replace("@PR@", json.dumps(pr, ensure_ascii=False)).replace("@GR@", json.dumps(gr, ensure_ascii=False))
          .replace("@KEEP@", PS.KEEP_HASH_JS))
    return PS.head(L, FILE, title, desc, CSS, robots="") + f"""
<body>
<div style="width: 100%; {F}; color: #1E3252; background: #F4F6F9">
<div class="hub">
{PS.header(L, FILE)}
<div class="tbar" id="tbar">
<div class="tbar-in">
<div class="tcats" role="tablist" aria-label="{t(L, "분류 선택", "Choose a category")}">
{cats}
</div>
<a class="topen" id="topen" href="#" target="_blank" rel="noopener" style="display:none">{t(L, "새 창으로 열기", "New window")} ↗</a>
</div>
{chr(10).join(subs)}
</div>
<main class="stage" id="stage" aria-live="polite">
<div class="tload">{t(L, "프로그램을 불러오는 중…", "Loading the program…")}</div>
{chr(10).join(choose)}
{launch}
<noscript><div class="nojs" style="position: relative">{nojs}</div></noscript>
</main>
</div>
{PS.footer(L)}
</div>
{js}
</body>
</html>
"""


EMBED = ('<script>if(/[?&]embed=1/.test(location.search))document.documentElement.classList.add("embed")</script>\n'
         '<style>.embed body>header{display:none}</style>\n')


def fix_coupon(L):
    """시편 설계 페이지: 메뉴는 「툴」 굵게, 툴 페이지 안(embed=1)에서는 사이트 머리글 숨김"""
    p = os.path.join(ROOT, "coupon-tool.html") if L == "en" else os.path.join(ROOT, "ko", "coupon-tool.html")
    s = open(p, encoding="utf-8").read()
    s = re.sub(r'(<nav aria-label=")[^"]*("[^>]*>).*?(</nav>)',
               lambda m: m.group(1) + t(L, "주 메뉴", "Main menu") + m.group(2) + "\n" + i18n.nav(L, FILE, "coupon-tool.html") + "\n" + m.group(3),
               s, count=1, flags=re.S)
    s = i18n.set_icons(s, L)   # 아이콘·매니페스트 줄 (공통)
    if 'classList.add("embed")' not in s:
        s = s.replace("</head>", EMBED + "</head>", 1)
    open(p, "w", encoding="utf-8").write(s)


def main():
    for L, path in (("en", os.path.join(ROOT, FILE)), ("ko", os.path.join(ROOT, "ko", FILE))):
        open(path, "w", encoding="utf-8").write(build(L))
        fix_coupon(L)
        print(L, path.replace(ROOT, "").lstrip("/"), "ok")


if __name__ == "__main__":
    main()
