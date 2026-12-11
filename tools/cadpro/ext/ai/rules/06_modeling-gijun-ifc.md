<!-- 스타웍스 설계 지침 06: modeling-gijun-ifc — CAD 내장본(원본: 대표님 스킬). 언제: ㈜스타웍스 3D 모델링·STEP(STP) 생성·부품 명명·품번·트리 구조·속성(Pset) 기준. 모델링, STP/STEP 출력, FreeCAD/CATIA 트리, 부품명·품번 부여, BOM, 기계부품·치구·자동차 부품(현대·기아 품번)·금형 작업과 도면화·과업지시서·원가·수불부 등 다른 기준서(MD)를 만들 때 반드시 먼저 적용. -->

# ㈜스타웍스 3D 모델링 기준서 — IFC식 계층·속성·명명 (v1.1, 2026-09-22)

적용 범위: 기계부품·치구·장치, 자동차 부품(현대·기아 계열 납품 기준), 자동차 금형(프레스·사출).
도구: FreeCAD 1.x 기준(App::Part / PartDesign::Body / Assembly). CATIA·STEP 교환 시 §9 적용.
상위 문서: 도면화 기준서(domyeon-2d-al-cfrp)와 품번·분류를 공유한다.

## A. 적용 트리거 (이 스킬을 쓰는 상황)
다음 중 하나라도 해당하면 다른 작업보다 **먼저** 이 기준서를 읽고 적용한다.
- 3D 모델을 만들거나 수정할 때(FreeCAD·CATIA·cadquery/OCP 스크립트 포함)
- STEP/STP·IGES 파일을 생성·변환·검사할 때
- 부품·조립·바디·피처의 이름, 품번, 분류코드, Rev를 정하거나 검토할 때
- BOM·부품 리스트·소재 산출표를 만들 때
- 자동차 부품(현대·기아 품번), 프레스·사출 금형, 치구·장치의 구조를 잡을 때
- 다른 기준서(MD)를 새로 만들거나 고칠 때 — §B 참고
- 사용자가 "기준대로", "이름 정해줘", "트리 잡아줘", "STP 만들어줘", "모델링 기준" 이라고 말할 때

## B. 다른 MD·스킬과의 연동 규칙
- 스타웍스 기준서(MD)는 모두 이 기준서를 **상위 공통 기준**으로 참조한다. 새 MD를 만들 때 첫 절에 "품번·부품명·분류·속성은 modeling-gijun-ifc(모델링 기준서) 기준을 따른다"를 명시한다.
- 연동 대상과 넘겨주는 항목:
  | 대상 스킬/MD | 이 기준서에서 가져가는 것 |
  |---|---|
  | domyeon-2d-al-cfrp (도면화) | §3 부품명, §2.3 품번 대응(A01↔M), §4.2 Hole 이름 → 탭/관통 판정, §9.1 STEP 입력 규칙 |
  | gwaeop-jisiseo (과업지시서) | §3 품번·품명, §5 Pset_MAT/PRC(재질·공정·표면처리), §8 계층 예시 |
  | jejo-wonga (제조원가계산서) | §5 Pset_MAT.Stock(소재 크기)·Pset_PRC.Process, §2 분류(제작/구매) |
  | sojae-daejang (소재사용량 대장) | §7 소재 기호 표준, §5 Pset_MAT.Material·Mass |
  | ipjang-bunseok (입장별 분석) | §2 분류코드, §8 계층 예시로 대안 A/B/C 구조 표기 |
  | 새 기준서(사출·판금·3D프린팅 등) | §1 계층, §3 문법, §5 Pset 그대로 상속. 분야 고유 규칙만 추가 |
- 충돌 시 우선순위: 사용자 당일 지시 > 이 기준서 > 분야별 MD > 스킬 기본값.
- 이 기준서를 고치면 §12 이력에 버전을 올리고, 연동 MD의 참조 버전도 같이 올린다.
- 이름·품번은 한 프로젝트 안에서 한 번만 정한다. 도면·BOM·원가·수불부가 서로 다른 이름을 쓰면 안 된다.

## 0. 핵심 원칙 (IFC 4요소 차용)
| IFC 요소 | 이 기준서 대응 | 조항 |
|---|---|---|
| 공간 계층(Project→Storey→Element) | 제품 계층 PRJ→PRD→ASM→SUB→PRT→BDY→FTR | §1 |
| 속성 세트(Pset_*) | 부품 속성 세트 Pset_ID/MAT/PRC/SRC/CMP | §5 |
| 분류체계(Uniclass) | 분류코드 3단(대·중·소) + 현대기아 기능코드 | §2, §6 |
| 교환 규칙(MVD/IDS) | 목적별 내보내기 규칙(발주·해석·도면) | §9 |
- 단위 mm, 척도 1:1, SI — 최우선 상수. 모델 원점=가공 기준(데이텀 A/B/C 교점).
- 이름은 "사람이 읽고, 스크립트가 파싱" 둘 다 가능해야 한다 → 구분자 고정.

## 1. 계층 구조 (7단)
| 단 | 코드 | FreeCAD 객체 | 의미 | IFC 대응 |
|---|---|---|---|---|
| L0 | PRJ | 폴더/문서 묶음 | 프로젝트(과제·수주 건) | IfcProject |
| L1 | PRD | 최상위 App::Part 또는 Assembly | 제품·장치·차량 시스템 | IfcBuilding |
| L2 | ASM | App::Part | 조립체(기능 단위) | IfcBuildingStorey |
| L3 | SUB | App::Part | 서브조립(뭉치, 풍선 블록 단위) | IfcSpace |
| L4 | PRT | 문서(.FCStd) 1개 = 부품 1개 | 부품(도면 1장 단위) | IfcElement |
| L5 | BDY | PartDesign::Body | 바디(단일 솔리드) | IfcElementPart |
| L6 | FTR | Sketch/Pad/Pocket/Hole… | 피처 | IfcFeatureElement |
- 규칙: 하나의 PRT 문서에 BDY는 원칙 1개. 2개 이상이면 각각 별도 PRT로 분리(도면화 기준 §0-3과 동일).
- SUB는 조립도 풍선 블록 단위와 일치시킨다(좌·우 배치 뭉치).
- 계층 깊이는 L1~L4 사이에서 필요한 단만 쓴다. 건너뛴 단은 이름에도 넣지 않는다.
- 상대품(고객 제공 형상)은 REF 접두로 별도 컨테이너에 넣고 BOM 제외.

## 2. 분류 코드 (3단, 대-중-소)
### 2.1 대분류(1자)
| 코드 | 분류 | 예 |
|---|---|---|
| M | 기계부품·치구·장치 | 브래킷, 베이스, 축, 지그 |
| V | 자동차 부품(납품품) | 브래킷 ASSY, 커버, 덕트 |
| D | 금형(Die/Mold) | 프레스 금형, 사출 금형 |
| C | 복합소재·성형품 | CFRP 파이프, GFRP 패널 |
| P | 사출·3D프린팅 플라스틱 | 하우징, 커버 |
| E | 전장 | PCB 홀더, 하네스 브래킷 |
| B | 구매품 | 볼트, 베어링, 표준 몰드베이스 부품 |
| R | 상대품(참조) | 로봇, 차체 패널, 카메라 |
### 2.2 중분류(2자, 대분류별)
- M: BS(베이스·플레이트) BK(브래킷) SH(축·핀) HS(하우징) FX(고정구·클램프) GD(가이드·레일) CV(커버) FR(프레임)
- V: 현대·기아 기능코드 앞 2자리 사용(§6.1). 예 86(범퍼) 84(크래시패드) 64(펜더 에이프런)
- D: PU(프레스 상형) PL(프레스 하형) MC(사출 가동측) MF(사출 고정측) CC(코어·캐비티) SL(슬라이드) EJ(이젝터) CL(냉각) RN(러너·게이트) GP(가이드·위치결정) CM(캠 유닛)
- C: PT(파이프) PN(패널) CP(캡·엔드) LM(적층 판재)
- P: HS(하우징) CV(커버) HD(홀더)
- B: BT(볼트) NT(너트) WS(와셔) PN(핀) BR(베어링) SP(스프링) MB(몰드베이스 표준품) SN(센서) MT(모터)
### 2.3 소분류
- 2자리 일련(01~99). 프로젝트 내에서만 유일.
- 도면화 기준 품번(A01·C01·M01·B01·P01·R01)과의 대응: A→M, C→C, M→C(성형), B→B, P→B(핀), R→R. 도면 표제란에는 기존 1자리 품번을 병기.

## 3. 명명 규칙 (공통 문법)
### 3.1 문법
```
{계층}-{분류코드}_{품명}_{Rev}
계층   : PRD ASM SUB PRT BDY (L1~L5)
분류코드: 대(1)+중(2)+소(2)  예 MBK03
품명   : 영문 대문자+숫자, 단어 구분 하이픈  예 BASE-PLATE
Rev    : A, B, C … (시작 A). 도면 버전과 동기화
구분자 : 계층-분류 사이 "-", 나머지 "_"
```
- 예: `PRT-MBK03_BRACKET-CAM_A`, `SUB-MFX01_CLAMP-UNIT_A`, `PRD-M0001_VISION-JIG_A`
- 금지: 공백, 한글(Label 보조 표기는 허용), `/ \ : * ? " < > |`, 소문자 혼용, 끝 마침표
- 길이: 파일명 ≤ 40자. 넘으면 품명 약어표(§3.4) 사용
### 3.2 자동차 부품(V) — 현대·기아 품번 병기
```
PRT-V{기능코드5}_{접미5}_{품명}_{Rev}
예 PRT-V86511_3X000_BUMPER-COVER-FR_A
```
- 기능코드 5자리 + 접미 5자리(차종 2 + 변형 3)는 고객 도면 그대로. 임의 생성 금지.
- 품번 미확정 단계: 기능코드 앞 2자리 + `XXX` 예 `PRT-V86XXX_TBD00_BUMPER-COVER-FR_A`
- ASSY 품번과 단품 품번이 다르므로 ASM/SUB에도 각각 기재.
- 좌·우 대칭품: 접미 끝자리 또는 품명 `-LH` `-RH`. 미러 모델은 별도 PRT(원본 참조 속성 기재).
### 3.3 금형(D)
```
PRD-D{공정}{금형번호}_{제품품번}_{Rev}
공정: PRESS = OP10 OP20 …(공정순), INJ = M1(1형) M2
예 PRD-DOP20-0715_86511-3X000_A     (프레스 OP20 트림 금형)
예 PRD-DM1-0231_84710-3X000_A       (사출 1형)
```
- 금형 하위: `ASM-DPU01_UPPER-DIE_A` / `ASM-DPL01_LOWER-DIE_A` / `ASM-DMC01_MOVING-HALF_A` / `ASM-DMF01_FIXED-HALF_A`
- 프레스 공정 약어(품명에 사용): BL(블랭킹) DR(드로잉) TR(트림) PI(피어싱) FL(플랜지) RE(리스트라이크) CAM(캠)
- 사출 부품 명칭은 DIN 16750 용어 영문 사용: CORE, CAVITY, SLIDE-CORE, LIFTER, EJECTOR-PIN, SPRUE-BUSH, LOCATING-RING, GUIDE-PIN, RETURN-PIN, SUPPORT-PLATE, EJECTOR-PLATE-UP/LO
- 몰드베이스 표준품(HASCO·Misumi·Futaba)은 B-MB 분류 + 카탈로그 품번을 품명에 그대로: `PRT-BMB01_Z00-196X246_A`
- 금형 번호는 고객(완성차) 부여 번호를 우선, 없으면 스타웍스 일련 4자리
### 3.4 품명 약어표 (≤ 40자 유지용)
| 전체 | 약어 | 전체 | 약어 |
|---|---|---|---|
| BRACKET | BRKT | PLATE | PLT |
| ASSEMBLY | ASSY | SUPPORT | SUPT |
| FRONT/REAR | FR/RR | UPPER/LOWER | UPR/LWR |
| LEFT/RIGHT | LH/RH | INNER/OUTER | INR/OTR |
| HOUSING | HSG | COVER | CVR |
| MOUNTING | MTG | REINFORCEMENT | REINF |
- 현대·기아 도면 품명 약어와 동일하게 맞춘다(FR/RR/LH/RH/UPR/LWR/INR/OTR/REINF/MTG).

## 4. FreeCAD 트리 명명
### 4.1 문서·컨테이너
- 문서 파일명 = PRT 이름 `.FCStd`. 문서 Label도 동일.
- App::Part Label = ASM/SUB 이름. Assembly(1.x) 최상위 Label = PRD 이름.
- 컨테이너 안 순서: 기준 요소(Origin·데이텀) → 부품 → 상대품(REF) → 조인트
### 4.2 Body·피처
```
Body   : BDY-{분류코드}_{품명}      (문서에 1개면 품명 생략 가능)
Sketch : SK{nn}_{면}_{목적}         예 SK01_XY_OUTLINE, SK02_XZ_HOLE-M8
Pad    : PD{nn}_{목적}              예 PD01_BASE
Pocket : PK{nn}_{목적}              예 PK01_SLOT
Hole   : HL{nn}_{규격}              예 HL01_M8-TAP-4X, HL02_D8.5-THRU-4X, HL03_D10-H7-2X
Fillet : FL{nn}_R{값}               예 FL01_R3
Chamfer: CH{nn}_C{값}               예 CH01_C0.5
Pattern: PT{nn}_{유형}{수}          예 PT01_LIN4, PT02_POL6
Datum  : DP-A / DP-B / DP-C (데이텀 평면), DL-AXIS (축)
```
- nn은 생성 순서 2자리. 삭제해도 번호 재사용 금지.
- Hole 이름에 규격을 넣는 이유: 도면화 스킬이 탭/관통/핀홀을 이름으로 1차 판정하기 위함(§4 볼트 규칙 연동).
- 스케치는 항상 DP-A/B/C 또는 Origin 평면에 부착. 피처 면 부착 금지(토폴로지 명명 문제 회피).
### 4.3 파라미터
- Spreadsheet Label `PARAM`, 별칭은 대문자 스네이크: `L_TOTAL`, `T_PLATE`, `D_PIPE_ID`
- 파이프 상대 치수(ID 0/−0.05 등)는 별칭에 명목치만 두고 공차는 속성(§5)에 기록

## 5. 속성 세트 (Pset) — FreeCAD 사용자 속성
- 각 PRT 문서의 Body(또는 App::Part)에 그룹명 = Pset 이름으로 App::PropertyString 추가.
- 스크립트 자동 부여 대상. 값 없으면 `-` (빈칸 금지).
| 그룹 | 속성 | 값 규칙 | 예 |
|---|---|---|---|
| Pset_ID | PartNo | §3 이름 | PRT-MBK03_BRACKET-CAM_A |
| | DrawNo | 도면화 기준 품번 | A03 |
| | CustPartNo | 고객 품번 | 86511-3X000 |
| | Class | 분류코드 | MBK03 |
| | Rev / RevDate | A / 2026-09-22 | |
| | Designer | 이니셜 | SDW |
| Pset_MAT | Material | §7 소재 기호 | AL6061-T6 |
| | Spec | 규격 번호 | KS D 6701 |
| | HeatTreat | - / T6 / QT / HRC58-60 | |
| | Density | kg/m³ | 2700 |
| | Mass | 자동계산 g | |
| Pset_PRC | Process | MCT / LATHE / LASER / PRESS / INJ / CFRP-LAYUP / 3DP-FDM | |
| | PostProc | DRILL-TAP / DEBURR / WELD | |
| | Surface | ANOD-BLK / ZN-PLT / NONE / PAINT | |
| | GenTol | ±0.1 (§도면화 기준) | |
| | Stock | 소재 크기 t×W×L 또는 Ø×L | 15x120x200 |
| Pset_SRC | Kind | MAKE / BUY / REF | |
| | Supplier | 발주처 | |
| | CatalogNo | 구매품 카탈로그 번호 | ISO4762-M8x25 |
| | Qty | 조립 내 수량 | 4 |
| Pset_CMP | Layup | 적층 순서 | [0/45/-45/90]s |
| | Fiber / Resin | T700 / EPOXY | |
| | CureCycle | 온도-시간 | 130C-90min |
| | ID_Tol / OD_Tol | 상대 치수 공차 | 0/-0.05 |
- Pset_CMP는 C 분류에만. 금형은 Pset_PRC에 `Shots`(보증 타수) `Clearance` 추가.
- 속성명은 영문 CamelCase 고정 — BOM 스크립트 컬럼과 1:1.

## 6. 자동차 부품 — 현대·기아 기능코드 참고표
### 6.1 기능코드 앞 2자리(그룹)
| 코드 | 계통 | 코드 | 계통 |
|---|---|---|---|
| 21~28 | 엔진·냉각·흡배기 | 64~71 | 차체 패널(에이프런·플로어·펜더·사이드) |
| 31 | 연료 | 76~79 | 도어·후드·트렁크 |
| 43~45 | 변속기(수동·자동) | 81~83 | 록·도어트림·리어도어 |
| 49 | 드라이브샤프트 | 84~85 | 크래시패드·내장 트림 |
| 51~52 | 프론트·리어 액슬 | 86 | 범퍼·글라스·몰딩 |
| 54~55 | 프론트·리어 서스펜션 | 87~88 | 외장 트림·시트 |
| 56~57 | 스티어링 | 91~95 | 와이어링·램프·스위치·클러스터·모듈 |
| 58~59 | 브레이크·파킹 | 96~98 | 오디오·공조·와이퍼 |
- ※ 공개 부품 카탈로그에서 정리한 참고값. 실제 납품 시 고객 도면·EPC(전자 부품 카탈로그) 번호를 반드시 우선한다.
### 6.2 접미 5자리
- 앞 2자 = 차종/플랫폼 코드(고객 지정), 뒤 3자 = 변형(색상·사양·개정). 임의 부여 금지.
### 6.3 모델 납품 시 추가 규칙(협력사 공통 관행)
- 파일명 = 품번 + 도면 리비전 (예 `86511-3X000_A.stp`). 사내 이름은 속성 CustPartNo로 연결.
- 좌표계 = 차량 좌표(X 후방+, Y 우측+, Z 상방+), 원점 = 차량 기준점. 부품 로컬 원점과 별도 관리.
- 모델 품질: 미세면(<0.01 mm) 금지, 면 간격 ≤0.005 mm, 자유곡면 G1 이상 — SASIG PDQ·VDA 4955 기본 항목.
- IMDS 입력을 위해 Pset_MAT.Material·Mass는 필수.

## 7. 소재 기호 표준 (Pset_MAT.Material 값)
| 분류 | 기호(고정 표기) | 규격 | 주 용도 |
|---|---|---|---|
| 알루미늄 | AL6061-T6 / AL5052-H32 / AL7075-T6 | KS D 6701 | 가공 치구·브래킷 |
| 다이캐스팅 | ADC12 / ALDC12 | KS D 6006 | 사출·다이캐스팅 |
| 일반 강 | SS400 / S45C / SCM440 | KS D 3503 / 3752 / 3867 | 프레임·축 |
| 냉연·열연 | SPCC / SPCD / SPHC / SAPH440 | KS D 3512 / 3501 / 3519 | 자동차 판금 |
| 고장력 | SPFC590 / SPFC980 / SGAFC | KS D 3616 / 3506 | 차체 보강재 |
| 스테인리스 | SUS304 / SUS316 / SUS420J2 | KS D 3705 | 내식·금형 |
| 금형강 | SKD11 / SKD61 / NAK80 / STAVAX / P20(HP4M) | KS D 3753 / 메이커 | 프레스·사출 금형 |
| 복합소재 | CFRP-T700-EP / GFRP-E-EP | 메이커 데이터시트 | 파이프·패널 |
| 플라스틱 | PA66-GF30 / PP-T20 / ABS / PC | 메이커 | 사출품 |
| 3D프린팅 | PLA / PETG / ABS / CF-PA12 | 메이커 | 시작품 |
- 표기는 하이픈 연결 대문자 고정. "AL 6061", "Al6061" 등 변형 금지.
- 자동차 납품품은 VDA 231-106 분류·IMDS 소재명과 대응표를 프로젝트별로 붙인다.

## 8. 분야별 계층 예시
### 8.1 기계 치구(비전 검사 지그)
```
PRD-M0001_VISION-JIG_A
├ ASM-MFR01_FRAME_A
│ ├ PRT-MBS01_BASE-PLT_A          (AL6061-T6, MCT, ANOD-BLK)
│ └ PRT-MFR02_POST_A
├ SUB-MFX01_CLAMP-UNIT_A
│ ├ PRT-MFX02_CLAMP-BODY_A
│ ├ PRT-CPT01_PIPE-D50_A          (CFRP, Pset_CMP)
│ └ PRT-BBT01_ISO4762-M8X25_A     (BUY, Qty 4)
└ REF-RSN01_CAMERA_A              (상대품)
```
### 8.2 자동차 부품(범퍼 브래킷 ASSY)
```
PRD-V86XXX_TBD00_BUMPER-BRKT-ASSY_A
├ SUB-V86XXX_TBD01_BRKT-MTG-LH_A
│ ├ PRT-V86XXX_TBD02_BRKT-MTG-LH_A   (SPFC590 t1.6, PRESS)
│ └ PRT-BNT01_WELD-NUT-M6_A
└ SUB-V86XXX_TBD03_BRKT-MTG-RH_A     (LH 미러, 속성 MirrorOf 기재)
```
### 8.3 프레스 금형(OP20 트림)
```
PRD-DOP20-0715_86511-3X000_A
├ ASM-DPU01_UPPER-DIE_A
│ ├ PRT-DPU02_UPPER-SHOE_A          (SS400 주강 또는 GC300)
│ ├ PRT-DPU03_TRIM-STEEL-01_A       (SKD11, HRC58-60, Shots 300000)
│ └ PRT-BMB01_GUIDE-POST-D50_A      (BUY)
├ ASM-DPL01_LOWER-DIE_A
│ ├ PRT-DPL02_LOWER-SHOE_A
│ └ PRT-DPL03_TRIM-DIE-01_A
└ ASM-DCM01_CAM-UNIT_A
```
### 8.4 사출 금형(1형)
```
PRD-DM1-0231_84710-3X000_A
├ ASM-DMF01_FIXED-HALF_A
│ ├ PRT-DMF02_TOP-CLAMP-PLT_A       (S50C)
│ ├ PRT-DCC01_CAVITY_A              (NAK80)
│ └ PRT-BMB01_SPRUE-BUSH_A
└ ASM-DMC01_MOVING-HALF_A
  ├ PRT-DCC02_CORE_A                (NAK80)
  ├ PRT-DSL01_SLIDE-CORE-LH_A
  ├ PRT-DEJ01_EJECTOR-PLT-UP_A
  └ PRT-DCL01_COOLING-BLOCK_A
```

## 9. 교환 규칙 (IFC MVD 대응)
| 목적 | 포맷 | 포함 | 제외 |
|---|---|---|---|
| 발주·가공 | STEP AP242 + DXF(1:1 mm) + BOM xlsx | PRT 솔리드, Pset_ID/MAT/PRC | REF, 스케치 |
| 고객 납품(자동차) | STEP AP242 또는 JT, 파일명=고객품번 | 차량 좌표, Mass | 사내 파라미터 |
| CAE(ANSYS) | STEP + 물성표 csv(Pset_MAT) | 단순화 솔리드(모따기·나사 제거) | 구매품 |
| 금형 검토 | STEP 조립 + 부품 리스트 | 몰드베이스 포함 | 냉각 배관 세부 |
| 도면화 스킬 입력 | STEP(XCAF, 이름 유지) | 전체 트리·이름 | — |
- STEP 내보내기 시 Label이 제품명으로 나가도록 FreeCAD 설정(Import-Export → STEP → "Use Label")을 켠다.
- Rev 변경 시 STEP·DXF·BOM 파일명 Rev 동시 갱신.

### 9.1 STEP(STP) 파일 생성 규칙 — 모델링·스크립트 공통 기본값
- 이 기준서는 STP 생성 시 **기본 기준**이다. FreeCAD GUI든 Python(OCP/cadquery)이든 동일 적용.
- 단위: mm 고정. 헤더 `SI_UNIT(.MILLI.,.METRE.)` 확인. inch·m 변환 금지.
- 스키마: AP242 우선(OCC `write.step.schema=5`). 상대가 못 읽으면 AP214(=4) 재출력.
- 제품 이름: STEP `PRODUCT` 명 = §3 이름 그대로(`PRT-MBK03_BRACKET-CAM_A`). XCAF 라벨 이름과 일치.
- 조립 트리: PRD→ASM→SUB→PRT를 XCAF 컴포넌트 계층으로 그대로 출력. 평면화(flatten) 금지.
- 1 PRT = 1 솔리드. 멀티 솔리드가 있으면 출력 전에 PRT 분리(§1 규칙).
- 상대품(REF)은 별도 STEP 또는 출력 제외. 발주용 STEP에는 넣지 않는다.
- 파일명: PRD 이름 `.stp` (예 `PRD-M0001_VISION-JIG_A.stp`). 자동차 납품은 §6.3 고객 품번 파일명.
- 원점·방향: 모델 원점=데이텀 A/B/C 교점, Z 상방. 자동차 부품은 차량 좌표(§6.3).
- 헤더: `FILE_NAME` author=STARWORK, organization=STARWORK, description=PRD 이름.
- 색상: 부품 분류별 색 유지(M 회색, C 검정, B 파랑, R 연회색) — 도면화 스킬 레이어 판정 보조.
- 출력 후 검증(필수): STEP 재읽기 → 이름 정규식(§10)·계층 단수·솔리드 수·단위 확인 목록 출력.
- 스크립트 기본 코드(OCP):
```python
from OCP.STEPCAFControl import STEPCAFControl_Writer
from OCP.Interface import Interface_Static
Interface_Static.SetCVal_s("write.step.unit", "MM")
Interface_Static.SetIVal_s("write.step.schema", 5)      # AP242
Interface_Static.SetCVal_s("write.step.product.name", "PRD-M0001_VISION-JIG_A")
w = STEPCAFControl_Writer(); w.SetNameMode(True); w.SetColorMode(True)
w.Transfer(doc, STEPControl_AsIs); w.Write("PRD-M0001_VISION-JIG_A.stp")
```

## 10. 검증 규칙 (스크립트 자동)
- 이름 정규식: `^(PRD|ASM|SUB|PRT|BDY|REF)-[MVDCPEBR][A-Z0-9-]{2,12}(_[A-Z0-9-]{5,11})?_[A-Z0-9-]{1,24}_[A-Z]$`
  (분류코드 뒤 하이픈은 금형 번호·고객 품번 연결에만 허용)
- 문서 1개 = Body 1개 확인. 위반 시 분리 목록 출력.
- Pset 필수값 누락(`-`) 목록 출력.
- 스케치 부착면이 DP/Origin이 아닌 경우 경고.
- Hole 이름 규격과 실제 지름 불일치(탭 드릴 0.78~0.9d 범위) 경고 — 도면화 스킬과 동일 로직.
- 자동차 부품: 좌표계 원점·축 방향 확인, 미세면 검사.

## 11. 작업 순서 (스킬 적용 시)
1. 사용자 요청에서 분야(M/V/D/C/P) 판정 → 해당 §8 예시를 골격으로 계층 초안
2. 분류코드·품명·Rev 부여 → 이름 목록 표로 제시 → 사용자 확인
3. FreeCAD 트리 명명(§4) + Pset 값 초안(§5) 제시
4. 확인 후 FreeCAD 스크립트(Python) 또는 이름·속성 표(xlsx) 생성, STP는 §9.1대로 출력·검증
5. 다른 MD·스킬 산출물(도면·BOM·과업지시서·원가·수불부)에 같은 이름·품번 전달(§B)
6. 변경은 §12 이력에 기록, Rev 동기화

## 12. 변경 이력
| 버전 | 일자 | 내용 |
|---|---|---|
| v1.0 | 2026-09-22 | 최초 작성. IFC 4요소 대응, 7단 계층, 분류코드, 현대·기아 병기, FreeCAD 트리, Pset 5종, 금형·자동차·치구 예시 |
| v1.1 | 2026-09-22 | §9.1 STEP 생성 규칙, §A 적용 트리거, §B 다른 MD·스킬 연동 규칙 추가 |

## 13. 확장 예정
- ECLASS 코드 컬럼 추가(국제 과제·수출 시)
- AAS(IEC 63278) 서브모델로 Pset 내보내기 → 디지털트윈 과제 연계
- CATIA V5 트리 규칙(Geometrical Set·Publication) 별도 절
- 금형 냉각·러너 세부 명명, 3D프린팅 분류 세분화
