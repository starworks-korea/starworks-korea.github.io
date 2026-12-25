import re
# 홈페이지 두 언어 공통 — 영어(루트, 기본) / 한국어(ko/)
# 2026-11-15 대표 지시: 홈페이지도 영어 기본
SITE = "https://starworks-korea.github.io/"

# 2026-11-27 대표 지시: 영상 4개 → 「플레이리스트」 1개(강의·기술·이야기·홍보 탭), 툴 → 「툴」 1개(CAD·CAM)
NAV = [
    ("index.html", "회사소개", "About"),
    ("projects.html", "프로젝트", "Projects"),
    ("playlist.html", "플레이리스트", "Playlist"),
    ("tools.html", "CAD &amp; 오피스", "CAD &amp; Office"),
    ("contact.html", "연락처", "Contact"),
]
CTA = {"ko": "제작 문의", "en": "Request a Quote"}

def t(lang, ko, en):
    return en if lang == "en" else ko

def asset(lang):
    """이미지 등 루트 자원 앞에 붙일 경로"""
    return "" if lang == "en" else "../"

THEME = "#1E3252"

def icon_links(lang):
    """아이콘·매니페스트·테마 색 — 바탕화면 바로가기·탭·휴대폰 홈 화면에 스타웍스 로고 (그림은 make_icons.py)"""
    A = asset(lang)
    return "\n".join([
        f'<link rel="icon" href="{A}favicon.ico" sizes="48x48">',
        f'<link rel="icon" href="{A}images/icons/icon.svg" type="image/svg+xml">',
        f'<link rel="apple-touch-icon" href="{A}images/icons/apple-touch-icon.png">',
        '<link rel="manifest" href="manifest.webmanifest">',   # 영어 = /manifest.webmanifest, 한국어 = /ko/manifest.webmanifest
        f'<meta name="theme-color" content="{THEME}">',
    ])

ICON_TAGS = re.compile(r'\n?<(?:link rel="(?:icon|shortcut icon|apple-touch-icon|manifest)"|meta name="theme-color")[^>]*>')

def set_icons(s, lang):
    """손으로 고치는 페이지의 아이콘 줄을 공통 줄로 바꿈 (몇 번 돌려도 같은 결과)"""
    m = ICON_TAGS.search(s)
    if not m:
        return s.replace("</head>", icon_links(lang) + "\n</head>", 1)
    at = m.start()
    s = ICON_TAGS.sub("", s)
    return s[:at] + "\n" + icon_links(lang) + s[at:]

def page_url(lang, file):
    f = "" if file == "index.html" else file
    return SITE + ("ko/" if lang == "ko" else "") + f

def hreflang(file):
    return (f'<link rel="alternate" hreflang="en" href="{page_url("en", file)}">\n'
            f'<link rel="alternate" hreflang="ko" href="{page_url("ko", file)}">\n'
            f'<link rel="alternate" hreflang="x-default" href="{page_url("ko", file)}">')

def switch_link(lang, file):
    """언어 고르기: 🌐 Language [한국어][English] — 지금 언어는 흰 칸, 다른 언어는 링크(?lang= 으로 고른 언어를 기억).
    대표 2026-12-05: 처음 들어오면 한국어, 단추는 크게. 영어 페이지 head 의 LANG_JS_EN 이 한국어로 넘김"""
    box = ('margin-left: 6px; display: inline-flex; align-items: center; gap: 6px; padding: 5px 6px 5px 14px; font-size: 17px; '
           'font-weight: 800; color: #FFFFFF; border: 2px solid #FFFFFF; border-radius: 999px; background: rgba(255,255,255,0.10); white-space: nowrap')
    on = 'padding: 8px 14px; border-radius: 999px; background: #FFFFFF; color: #0B2545'
    off = 'padding: 8px 14px; border-radius: 999px; color: #FFFFFF; text-decoration: underline'
    if lang == "en":
        ko = f'<a href="ko/{file}?lang=ko" hreflang="ko" lang="ko" title="Korean version" style="{off}">한국어</a>'
        en = f'<span aria-current="true" style="{on}">English</span>'
    else:
        ko = f'<span aria-current="true" style="{on}">한국어</span>'
        en = f'<a href="../{file}?lang=en" hreflang="en" lang="en" title="영어 페이지" style="{off}">English</a>'
    return (f'<span class="swlang" style="{box}"><span aria-hidden="true" style="font-size: 22px">🌐</span>'
            f'<span>Language</span>{ko}{en}</span>')

# 페이지 head 의 <meta charset> 바로 다음 줄에 넣는 스크립트 (영어 페이지 / 한국어 페이지). 지금은 HTML 에 직접 들어가 있음 — 페이지를 다시 만들면 꼭 넣을 것
LANG_JS_EN = """<script>/* first visit opens the Korean page; a chosen language is remembered (sw.lang) */(function(){try{var p=new URLSearchParams(location.search),q=p.get('lang'),s=localStorage;if(q==='en'||q==='ko')s.setItem('sw.lang',q);if(/bot|crawl|spider|slurp|yeti|preview|facebookexternalhit|scrap/i.test(navigator.userAgent))return;if((q==='en'||q==='ko'?q:s.getItem('sw.lang'))!=='en'){p.delete('lang');var f=location.pathname.split('/').pop()||'index.html',r=p.toString();location.replace('ko/'+f+(r?'?'+r:'')+location.hash)}}catch(e){}})();</script>"""
LANG_JS_KO = """<script>(function(){try{var q=new URLSearchParams(location.search).get('lang');if(q==='en'||q==='ko')localStorage.setItem('sw.lang',q)}catch(e){}})();</script>"""

def nav(lang, active, file=None):
    """active: 메뉴에서 굵게 보일 항목, file: 이 페이지 파일(언어 버튼용 — 없으면 active)"""
    s = []
    for href, ko, en in NAV:
        label = t(lang, ko, en)
        if href == active:
            s.append(f'<a href="{href}" aria-current="page" style="padding: 12px 14px; font-size: 15px; font-weight: 700; color: #FFFFFF; border-bottom: 2px solid #FFFFFF">{label}</a>')
        else:
            s.append(f'<a href="{href}" style="padding: 12px 14px; font-size: 15px; color: #C9D3E0">{label}</a>')
    s.append(f'<a href="contact.html" style="margin-left: 8px; padding: 12px 18px; font-size: 14px; font-weight: 700; color: #FFFFFF; background: #0070C0; border-radius: 4px">{CTA[lang]}</a>')
    s.append(switch_link(lang, file or active))
    return "\n".join(s)

def footer_lines(lang):
    if lang == "en":
        return ["STAR Works · CEO Dong-Woo Shin",
                "1F, 10 Nammaegongwon-ro 2-gil, Gyeongsan-si, Gyeongsangbuk-do, Korea",
                "Tel +82-10-4401-7115 · shindongwoo@gmail.com"]
    return ["스타웍스 · 대표 신동우",
            "경북 경산시 남매공원로2길 10, 1층",
            "Tel 010-4401-7115 · shindongwoo@gmail.com"]

# 영상 페이지 공통 표기
VISLABEL = {"ko": {"공개": "공개", "일부 공개": "회원 공개"},
            "en": {"공개": "Public", "일부 공개": "Unlisted"}}
LANG_NAMES = {"ko": [("ko", "한국어"), ("en", "영어"), ("ja", "일본어"), ("es", "스페인어")],
              "en": [("ko", "Korean"), ("en", "English"), ("ja", "Japanese"), ("es", "Spanish")]}
LSTATE = {"ko": {"원본": "원본 음성", "더빙": "직접 만든 더빙·자막", "자동": "유튜브 자동 더빙", "": "준비 중"},
          "en": {"원본": "original audio", "더빙": "our own dub & subtitles", "자동": "YouTube auto-dub", "": "coming soon"}}
LSHORT = {"ko": {"원본": "원본", "더빙": "직접 더빙", "자동": "자동 더빙", "": "준비 중"},
          "en": {"원본": "Original", "더빙": "Our dub", "자동": "Auto dub", "": "Coming soon"}}
LANG_EN = {"한국어": "Korean", "영어": "English", "일본어": "Japanese", "스페인어": "Spanish",
           "인도네시아어": "Indonesian", "아랍어": "Arabic", "벵골어": "Bengali", "독일어": "German",
           "프랑스어": "French", "힌디어": "Hindi", "이탈리아어": "Italian", "히브리어": "Hebrew",
           "말라얄람어": "Malayalam", "네덜란드어": "Dutch", "펀자브어": "Punjabi", "폴란드어": "Polish",
           "포르투갈어": "Portuguese", "러시아어": "Russian", "타밀어": "Tamil", "텔루구어": "Telugu",
           "우크라이나어": "Ukrainian", "중국어": "Chinese", "베트남어": "Vietnamese", "태국어": "Thai",
           "터키어": "Turkish"}

def lang_name(lang, ko_name):
    return LANG_EN.get(ko_name, ko_name) if lang == "en" else ko_name

def tr(obj, key, lang):
    """json 항목에서 언어별 값 (영어가 없으면 한국어)"""
    if lang == "en" and obj.get(key + "_en"):
        return obj[key + "_en"]
    return obj.get(key, "")

def date_fmt(lang, d):
    if lang == "en":
        y, m, dd = d.split("-")
        mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][int(m) - 1]
        return f"{mon} {int(dd)}, {y}"
    return d.replace("-", ". ") + "."
