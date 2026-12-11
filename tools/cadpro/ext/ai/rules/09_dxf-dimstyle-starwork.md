<!-- 스타웍스 설계 지침 09: dxf-dimstyle-starwork — CAD 내장본(원본: 대표님 스킬). 언제: 스타웍스 DXF 도면 출력 시 치수·문자 스타일 설정 — 다른 CAD(CADian 등)에서 새로 찍는 치수·문자가 도면 글씨 크기와 같게 들어가도록 할 때, DXF 생성·수정 시 항상 사용(R12 전달본 포함). -->

# DXF 치수·문자 스타일 기준 (스타웍스, v0.2 2026-11-25)

모든 DXF 출력(부품도·조립도·레이저 도면)에 적용한다. 도면화 기준(domyeon-2d-al-cfrp 등)과 함께 쓴다.
상세 근거 문서: AMTC 프로젝트 `claude/DXF_치수스타일_기준.md`.

## 1. 문제 (사용자 지적)
- 우리 DXF를 다른 CAD에서 열고 치수를 찍으면 글씨가 매우 작게 나옴
  - 원인: 헤더 $DIMSTYLE이 ezdxf 기본 `EZDXF`(DIMTXT 0.25)로 남아 있음
- 도면마다 배율 K가 달라 글씨가 커졌다 작아졌다 보임
- 목표: 다른 CAD에서 **새로 찍는 치수·문자도 그 도면의 글씨 크기와 같게** 들어갈 것
- 2026-11-25 재발 (대표: "치수가 너무 작다")
  - 원인: R12 전달본을 `ezdxf.new('R12', setup=False)`로 새로 만들 때 치수 스타일·헤더가 기본값으로 돌아감
  - 시험(K4 도면): $DIMSTYLE = `ISO-25`(표에 없는 이름), DIMTXT 2.5 × DIMSCALE 1 = **2.5 mm** ↔ 도면 글씨 **14 mm** (5.6배 작음)
  - 대책: **전달 파일(R12)에도 apply_dimstyle()을 저장 직전에 호출**, 전달 파일을 다시 읽어 check_new_dim() 통과 확인
  - 수정 후: SW-K4, 새 치수 14 mm = 도면 14 mm (R12·R2000 모두 통과)

## 2. 원칙
- 모델은 항상 **1:1, mm** (최우선 상수)
- 도면 배율 K = 도곽 크기 / A3 기준, 글씨 = 3.5 mm × K (A3 출력 시 3.5 mm)
- 크기는 **DIMSCALE = K**로만 키운다
- **DIMLFAC = 1 고정** (측정값 보호)

## 3. 치수 스타일
| 스타일 | 값 |
|---|---|
| `SW-BASE` | DIMTXT 3.5, DIMASZ 3.5, DIMEXO 0.8, DIMEXE 1.5, DIMGAP 0.8, DIMTXSTY MALGUN, DIMSCALE 1, DIMLFAC 1, DIMDEC 1, DIMZIN 8, DIMDSEP '.', DIMTAD 1, DIMTIH 0, DIMTOH 0 |
| `SW-K{K}` (예 `SW-K2_5`, `SW-K10`) | SW-BASE 와 같고 **DIMSCALE = K**. 이름에 점(.) 금지 → 소수점은 `_` (R12 표 이름은 A-Z 0-9 $ _ - 만 허용, 점이 있으면 CADian 등에서 "부적절한 테이블"로 안 열림, 2026-11-20) |
| `Standard` | SW-BASE 값으로 덮어씀 (다른 CAD가 Standard로 돌아가도 크기 유지) |

- ezdxf 기본 스타일(EZDXF, EZ_M_…, EZ_RADIUS…, EZ_CURVED) **삭제**
- 기존 치수 엔티티는 모두 해당 도면의 `SW-K{K}` 사용

## 4. 헤더 ($ 변수)
| 변수 | 값 |
|---|---|
| $DIMSTYLE | 해당 도면 `SW-K{K}` |
| $DIMSCALE | K |
| $DIMTXT / $DIMASZ | 3.5 / 3.5 |
| $DIMLFAC | 1.0 |
| $DIMDSEP | 46 ('.') |
| $DIMDEC | 1 |
| $DIMTXSTY / $TEXTSTYLE | MALGUN (malgun.ttf, 높이 0) |
| $TEXTSIZE | 3.5 × K |
| $LTSCALE | K |
| $INSUNITS / $MEASUREMENT / $LUNITS | 4 / 1 / 2 |
| R12 전달본 | DIMDEC·DIMTXSTY·INSUNITS 없음 → $LUPREC 1, $TEXTSTYLE MALGUN, 표 이름 대문자(STANDARD·SW-BASE·SW-K…) |
| 버전·인코딩 | 전달 파일은 R12(AC1009) 1개, $DWGCODEPAGE ANSI_949, CP949 (2026-11-18: R2000 파일이 다른 CAD에서 안 열림 → 작성은 R2000, 전달은 R12 분해본만. laser-jeolgok-dxf 참고) |

## 5. 파일 구성 (대표 선호: 여러 장을 한 파일·단일 모형공간에 바둑판 배치)
- 묶음 파일은 '현재 치수 스타일'이 1개뿐
  - 현재 = 시트 수가 가장 많은 K (보통 부품도)
  - 다른 K 스타일도 표에 모두 넣음: `apply_dimstyle(doc, K현재, Ks=전체 K)`
  - 표제란에 "치수스타일 SW-K{K}" 표기 → K가 다른 시트는 그 스타일을 고른 뒤 치수
- K 종류는 최소로: 부품도는 가능하면 같은 K로 통일
- K 표준 단계: 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 15, 20
- 시트 1장 파일은 그 시트 K가 현재

## 6. 구현 — swdim.py (ezdxf 1.4.5, 2026-11-25 시험 완료)
- R2000 작성본·R12 전달본 **둘 다** 저장 직전에 `apply_dimstyle()` 호출
  - 순수 R12 정리(새 문서 setup=False)를 한 뒤에도 반드시 다시 호출
- dxf-seon-jeongri(선 정리)의 write_dxf가 이 파일을 씀
```python
"""스타웍스 DXF 치수 스타일 — R2000 작성본·R12 전달본 공통"""
import ezdxf, statistics
TXT = 3.5
BASE = dict(dimtxt=TXT, dimasz=TXT, dimexo=0.8, dimexe=1.5, dimgap=0.8,
            dimlfac=1.0, dimzin=8, dimtad=1, dimtih=0, dimtoh=0,
            dimclrd=0, dimclre=0, dimclrt=0, dimtix=0, dimtofl=1, dimcen=2.5)
R2000_ONLY = dict(dimdec=1, dimdsep=46, dimtxsty='MALGUN')
KSTEP = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 15, 20]
def kstep(k):
    return next((s for s in KSTEP if s >= k - 1e-9), KSTEP[-1])
kname = lambda K: 'SW-K' + f'{K:g}'.replace('.', '_')   # R12 표 이름에 점 금지

def apply_dimstyle(doc, K, Ks=()):
    """작성본(R2000)·전달본(R12) 둘 다 마지막에 반드시 호출"""
    r12 = doc.dxfversion == 'AC1009'
    if 'MALGUN' not in doc.styles:
        doc.styles.new('MALGUN', dxfattribs={'font': 'malgun.ttf'})
    for n in [s.dxf.name for s in doc.dimstyles]:
        if n.upper().startswith('EZ') or n.upper() == 'ISO-25':
            doc.dimstyles.remove(n)
    vals = dict(BASE) if r12 else {**BASE, **R2000_ONLY}
    for name, sc in [('STANDARD', 1.0), ('SW-BASE', 1.0)] + [(kname(k), k) for k in sorted(set(Ks) | {K})]:
        ds = doc.dimstyles.get(name) if name in doc.dimstyles else doc.dimstyles.new(name)
        if r12: ds.dxf.name = name.upper()
        for a, v in {**vals, 'dimscale': float(sc)}.items():
            ds.dxf.set(a, v)
    h = doc.header
    h['$DIMSTYLE'] = kname(K)           # 표에 실제로 있는 이름
    h['$DIMSCALE'] = float(K)
    for a, v in BASE.items():           # 헤더 현재값도 같은 값으로
        h['$' + a.upper()] = v
    h['$TEXTSTYLE'] = 'MALGUN'; h['$TEXTSIZE'] = TXT * K
    h['$LTSCALE'] = float(K); h['$LUNITS'] = 2
    if r12:
        h['$LUPREC'] = 1                # R12는 DIMDEC 없음 → 소수 1자리
    else:
        h['$DIMDEC'] = 1; h['$DIMDSEP'] = 46; h['$DIMTXSTY'] = 'MALGUN'
        h['$INSUNITS'] = 4; h['$MEASUREMENT'] = 1

def check_new_dim(path, K=None, dim_layers=('DIM', '4-DIM')):
    """새로 찍는 치수 글씨 = 도면 치수 글씨(가장 많은 높이, ±2%)인지 — 전달 파일로 검사"""
    doc = ezdxf.readfile(path); h = doc.header
    cur = h.get('$DIMSTYLE', '')
    names = {s.dxf.name.upper(): s for s in doc.dimstyles}
    ok_style = cur.upper() in names
    new_h = h.get('$DIMTXT', 0) * h.get('$DIMSCALE', 1)
    ds = names.get(cur.upper())
    new_s = (ds.dxf.get('dimtxt', 0) * ds.dxf.get('dimscale', 1)) if ds else 0
    hts = [e.dxf.height for e in doc.modelspace().query('TEXT')
           if e.dxf.layer.upper() in dim_layers]
    for d in doc.modelspace().query('DIMENSION'):
        st = names.get(d.dxf.dimstyle.upper())
        if st: hts.append(st.dxf.get('dimtxt', 0) * st.dxf.get('dimscale', 1))
    drawn = statistics.mode([round(x, 2) for x in hts]) if hts else (TXT * K if K else None)
    good = ok_style and drawn and abs(new_h - drawn) <= 0.02 * drawn and abs(new_s - drawn) <= 0.02 * drawn
    return dict(file=path, ver=doc.dxfversion, cur=cur, style_in_table=ok_style,
                new_header=round(new_h, 3), new_style=round(new_s, 3),
                drawn=drawn, pass_=bool(good))
```
- 치수 생성 시 `dimstyle=kname(K)` 를 넘기고, override로 dimtxt를 따로 키우지 않는다
- 문자(TEXT) 높이는 3.5 × K (주기 0.8배, 제목 1.2배)

## 7. 출력 후 자동 검사 (기존 검사에 추가)
| 검사 | 기준 |
|---|---|
| $DIMSTYLE | 파일 안에 있는 SW 스타일 |
| 새 치수 글씨 | DIMTXT × DIMSCALE = 3.5 × K (±0.01) |
| 기존 치수 | 전부 SW 스타일 |
| DIMLFAC | 전 스타일 1.0 |
| DIMDSEP | '.' |
| 잔여 스타일 | EZ… 0개 |
| 표 이름 | 모든 표(LTYPE·LAYER·STYLE·DIMSTYLE·APPID) 이름이 `[A-Z0-9$_-]` 만 사용 |
| 문자 스타일 | MALGUN |
| 검사 파일 | **전달 파일(R12)** 을 다시 읽어 검사 — 작성본(R2000)만 검사 금지 |
| 새 치수 = 도면 치수 | `check_new_dim(path, K)` pass — 헤더($DIMTXT×$DIMSCALE)·현재 스타일 둘 다 3.5×K |
| $DIMSTYLE 이름 | 표에 실제로 있는 이름 (ISO-25 등 없는 이름 금지) |
| 기존 | INSUNITS 4, 중복선·프레임이탈·치수교차·문자겹침 0, 레이어 색상 |

- 이전 규칙 "DIMSCALE = 1" 은 **"DIMSCALE = K, DIMLFAC = 1"** 로 대체
- domyeon-2d-al-cfrp §1 "DIMSCALE=1"·§7 "R2000 출력"도 이 기준(DIMSCALE=K, R12 전달본 1개)으로 대체

## 8. 전달 시 안내 (사용자 확인 방법, CADian)
1. 도면 DXF 열기
2. 치수 스타일 관리자: 현재 = SW-K…, 전체 축척 = K
3. 선형 치수 1개 → 기존 치수와 글씨·화살표 크기 같은지
4. 측정값이 실제 mm 인지 (DIMLFAC 1)
5. 문자 기본 높이 3.5 × K, 한글 정상
