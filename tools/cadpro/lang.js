/* lang.js — 메뉴 한글·영어 전환 (Star CAD Craft 웹 화면)
   PC 프로그램(crates/cad-ui/src/catia_menu.rs)과 같은 방식:
     · Help 옆 큰 단추 "🌐 Language 한국어 English" 로 바꿈 (처음은 한국어)
     · 한국어일 때 메뉴 제목은 시작(S) 파일(F) 편집(E) 보기(V) 삽입(I) 도구(T) 분석(A) 창(W) 도움말(H)
     · 설정 값 이름도 PC 와 같음: "English" / "Korean" (CatiaSettings.customize.ui_language)
   PC 에서 "남은 일"이던 메뉴 안 명령 이름 번역은 아래 KO 표로 더했다.
   이 파일은 화면 글자만 바꾼다. 명령 이름(엔진으로 가는 이름, dialogs.json 의 label)은 영어 그대로 둔다.

   붙이는 법: index.html 의 <script src="bridge.js"></script> 다음 줄에 <script src="lang.js"></script>
   쓰는 법  : SWLang.set('ko'|'en'), SWLang.toggle(), SWLang.t('Pad...') → '패드...', SWLang.title('File') → '파일(F)'
              바뀌면 window 에 'sw-lang' 이벤트(detail.lang)가 나감
   범위     : SWLang.scope = 'all'(제목 + 메뉴 항목 + 대화상자·풍선말, 기본. 대표 결정 11/30)
              | 'menus'(제목 + 메뉴 항목) | 'titles'(PC 와 똑같이 제목만)
   대화상자 : index.html·dialogs.json 은 그대로 두고, 화면에 그려진 뒤 글자만 바꿔 입힌다(DK 표). 영어로 돌리면 원래 글자로 돌아간다 */
(function () {
  'use strict';
  const STORE = 'swcad.lang', STORE_SCOPE = 'swcad.lang.scope';

  // ── 메뉴 제목 (catia_menu.rs ALT_TITLES 와 같은 낱말·글자)
  const TITLES = {
    Start: ['시작', 'S'], File: ['파일', 'F'], Edit: ['편집', 'E'], View: ['보기', 'V'], Insert: ['삽입', 'I'],
    Tools: ['도구', 'T'], Analyze: ['분석', 'A'], Window: ['창', 'W'], Help: ['도움말', 'H'],
  };

  // ── 메뉴 항목. 열쇠는 영어 이름에서 끝의 "..." 와 " ✓" 를 뺀 것.
  //    한글판 CATIA V5 처럼 Part Design·Sketcher 같은 작업대 이름은 영어 그대로 둔다 (36번 자료 12번 1.4절).
  const KO = {
    'Icon Columns: Auto': '아이콘 줄 수: 자동', 'Icon Columns: 1': '아이콘 줄 수: 1', 'Icon Columns: 2': '아이콘 줄 수: 2', 'Icon Columns: 3': '아이콘 줄 수: 3',   // View > Toolbars (V208)
    'New Project in New Window': '새 창에서 새 프로젝트',   // newwin.js (V233.24)
    'Text...': '글자 넣기...',   // 스케치 오른쪽 메뉴 (V169)
    // 도면 맞춤 묶음 (공통 12/05 V166)
    'Align': '맞춤', 'Align Left': '왼쪽 맞춤', 'Align Center': '가로 가운데 맞춤', 'Align Right': '오른쪽 맞춤', 'Align Top': '위 맞춤', 'Align Middle': '세로 가운데 맞춤', 'Align Bottom': '아래 맞춤', 'Distribute Horizontally': '가로 간격 같게', 'Distribute Vertically': '세로 간격 같게', 'Frame': '프레임 (틀·표제란)',
    // 소재 적용·질량 측정 (측정 스레드 12/05, 대표님: "재질" 아니라 "소재")
    'Apply Material': '소재 적용',
    'Auto Colors': '색상 자동 배치',
    'Cartesian': '직교 좌표', 'Cylindrical (R, θ, Z)': '원통 좌표 (R, θ, Z)', 'Cylindrical': '원통 좌표', 'Point coordinates': '점 좌표',
    'Measure Mass': '질량 측정',
    'Analysis and Measure': '분석과 측정',
    'Zebra Stripes': '얼룩말 줄무늬',
    'Apply to': '적용할 곳',
    'Material now': '지금 소재',
    'Materials in this document': '이 문서의 소재',
    'Total mass': '전체 질량',
    'New material': '새 소재',
    'Keep picks and add up': '이어 찍어 합계 내기',
    'Total of picked items': '고른 것 합계',
    'Total area': '넓이 합계',
    'Total length': '길이 합계',
    // V161 그래픽 속성 막대·도구 막대 보이기 (공통 12/05)
    'Text Height': '글 높이', 'Visualization': '표시', 'Show All Toolbars': '모든 도구 막대 보이기', 'Restore Positions': '기본 자리로', 'Other Size': '다른 크기', 'Nothing selected': '고른 것 없음',
    'Hide this toolbar': '이 도구 막대 숨기기', 'Color': '색', 'Title Block': '표제란', 'Standard': '표준', 'View Mode': '뷰 모드', 'Measure': '측정',
    'STEP (.stp) — for CATIA and other CAD': 'STEP (.stp) — CATIA 등 다른 CAD용', 'STEP compressed (.stpZ) — smaller file': '압축 STEP (.stpZ) — 용량이 작음', '3MF (.3mf) — for 3D printing (colour, mm, parts)': '3MF (.3mf) — 3D 프린팅용 (색·mm·부품별)', 'CATIA Macro (.catvbs) — Test': 'CATIA 매크로 (.catvbs) — 시험',
    'Star CAD Craft (.Part_SW / .Product_SW)': '스타 CAD 크래프트 (.Part_SW / .Product_SW)',
    // V115 Graphic Properties 막대·Properties 메뉴 (12/03)
    'Sheet Title': '시트 제목', 'Numbering': '번호 매기기', 'Columns': '열', 'Notes': '주기', 'Rows': '행',
    'Tabs (Single Window)': '탭 (한 창으로)',
    'CATIA Holes': 'CATIA 구멍 목록',
    'Claude Chat (without Chrome extension)': 'Claude 대화 창 (크롬 확장 없이)',
    'Isolate': '링크 끊기',
    'Fill Color': '채우기 색', 'Line Weight': '선 굵기', 'Reset Properties': '속성 초기화', 'Auto (No Color)': '자동 (색 없음)', 'More Colors': '다른 색',
    'Red': '빨강', 'Orange': '주황', 'Yellow': '노랑', 'Green': '초록', 'Cyan': '청록', 'Blue': '파랑', 'Purple': '보라', 'Brown': '갈색', 'White': '흰색', 'Gray': '회색', 'Black': '검정',
    'Move Up in Tree': '트리에서 위로', 'Move Down in Tree': '트리에서 아래로',
    '7: Long Dashed': '7: 긴 파선', '8: Long Dot-Dashed': '8: 긴 일점쇄선', 'Long Dashed': '긴 파선', 'Long Dot-Dashed': '긴 일점쇄선',
    '1: Solid': '1: 실선', '2: Dotted': '2: 점선', '3: Dashed': '3: 파선', '4: Dot-Dashed': '4: 일점쇄선', '5: Phantom': '5: 이점쇄선', '6: Small Dotted': '6: 잔점선',
    'Dotted': '점선', 'Dashed': '파선', 'Dot-Dashed': '일점쇄선', 'Phantom': '이점쇄선', 'Small Dotted': '잔점선',
    // Start
    'Infrastructure': '기본 구조', 'Mechanical Design': '기계 디자인', 'Shape': '형상',
    'Analysis & Simulation': '분석 및 시뮬레이션', 'AEC Plant': 'AEC 플랜트', 'Machining': '가공',
    'Digital Mockup': '디지털 목업', 'Equipment & Systems': '장비 및 시스템',
    'Ergonomics Design & Analysis': '인간공학 디자인 및 분석', 'Knowledgeware': '지식웨어',
    'Product Structure': '프로덕트 구조', 'Material Library': '소재 라이브러리', 'Catalog Editor': '카탈로그 편집기',
    'Real Time Rendering': '실시간 렌더링', 'Photo Studio': '포토 스튜디오',
    'Assembly Design': '어셈블리 디자인', 'Drafting': '도면', 
    'Product Functional Tolerancing & Annotation': '제품 기능 공차 및 주석', '2D Layout for 3D Design': '3D 설계용 2D 레이아웃',
    'Weld Design': '용접 디자인', 'Mold Tool Design': '금형 툴 디자인', 'Structure Design': '구조 디자인',
    'Core & Cavity Design': '코어 및 캐비티 디자인', 'Sheet Metal Design': '판금 디자인', 'Generative Sheetmetal Design': '제너레이티브 판금 디자인',
    'Wireframe and Surface Design': '와이어프레임 및 서피스 디자인',
    'FreeStyle': '프리스타일', 'Digitized Shape Editor': '디지타이즈 형상 편집기',
    'Quick Surface Reconstruction': '빠른 서피스 재구성', 'Imagine & Shape': '이매진 앤 쉐이프',
    // File
    'New': '새로 만들기', 'New from': '다음에서 새로 만들기', 'Open': '열기', 'Close': '닫기', 'Save': '저장',
    'Save As': '다른 이름으로 저장', 'Save All': '모두 저장', 'Save Management': '저장 관리',
    'Print': '인쇄', 'Printer Setup': '프린터 설정', 'Desk': '데스크', 'Send To': '보내기',
    'Mail': '메일', 'Directory': '디렉토리', 'Document Properties': '문서 속성', 'Exit': '끝내기',
    // Edit
    'Undo': '실행 취소', 'Redo': '다시 실행', 'Update': '갱신', 'Cut': '잘라내기', 'Copy': '복사', 'Paste': '붙여넣기',
    'Paste Special': '선택하여 붙여넣기', 'Delete': '삭제', 'Search': '검색', 'Selection Sets': '선택 세트',
    'Selection Sets Edition': '선택 세트 편집', 'Find Owning Selection Sets': '소속 선택 세트 찾기',
    'Links': '링크', 'Properties': '속성', 'Other Selection': '다른 선택',
    'Scan or Define In Work Object': '스캔 또는 작업 오브젝트 정의', 'Edit': '편집', 'Definition': '정의',
    'No Selection': '선택 없음',
    // View
    'Toolbars': '도구 모음', 'Sketch-Based Features': '스케치 기반 피처', 'Dress-Up Features': '드레스업 피처',
    'Surface-Based Features': '서피스 기반 피처', 'Transformation Features': '변환 피처',
    'Customize': '사용자 정의', 'Command List': '명령 목록', 'Geometry': '지오메트리', 'Specifications': '스펙 트리',
    'Compass': '나침반', 'Reset Compass': '나침반 재설정', 'Tree Expansion': '트리 펼치기',
    'Expand First Level': '첫째 단계 펼치기', 'Expand Second Level': '둘째 단계 펼치기', 'Expand All': '모두 펼치기',
    'Collapse All': '모두 접기', 'Expand Selection': '선택 펼치기',
    'Specifications Overview': '스펙 트리 개요', 'Geometry Overview': '지오메트리 개요',
    'Fit All In': '전체 맞춤', 'Zoom Area': '영역 확대', 'Zoom In Out': '확대/축소', 'Pan': '이동(팬)', 'Rotate': '회전',
    'Modify': '수정', 'Fly Through': '비행 통과', 'Walk Through': '보행 통과', 'Accelerate': '가속', 'Decelerate': '감속',
    'Previous View': '이전 뷰', 'Next View': '다음 뷰', 'Look At': '바라보기', 'Turn Head': '고개 돌리기',
    'Zoom In': '확대', 'Zoom Out': '축소', 'Normal View': '수직 뷰', 'Named Views': '이름 있는 뷰',
    'Render Style': '렌더 스타일', 'Shading': '음영', 'Shading with Edges': '모서리 있는 음영', 'Single View': '한 화면 보기', 'Four Views (Top · Iso · Front · Right)': '4화면 보기 (상면 · 등각 · 정면 · 우측면)', 'Mesh View': '메쉬 보기', 'Mesh View: On': '메쉬 보기: 켬', 'Mesh View: Off': '메쉬 보기: 끔', 'Mesh Faces + Edges': '메쉬 면+선', 'Mesh Faces Only (Contour)': '메쉬 면만 (컨투어)', 'Mesh Quality Colour': '메쉬 품질 색', 'Mesh Edges Only': '메쉬 선만', 'Element Shape View (Q)': '요소 모양 보기 (Q) — 솔버 요소(사각형·육면체) ↔ 삼각형 분할', 'Mesh Hidden': '메쉬 숨김',
    'Shading with Edges without Smooth Edges': '부드러운 모서리 없는 음영',
    'Shading with Edges and Hidden Edges': '모서리와 숨은 모서리 있는 음영', 'Shading with Material': '소재 있는 음영',
    'Wireframe (NHR)': '와이어프레임 (NHR)', 'Customize View': '뷰 사용자 정의',
    'Perspective': '원근', 'Parallel': '평행', 'Navigation Mode': '탐색 모드', 'Examine': '검사', 'Walk': '보행', 'Fly': '비행',
    'Viewpoint Snapping': '시점 스냅', 'Lighting': '조명', 'Depth Effect': '깊이 효과', 'Ground': '바닥', 'Magnifier': '돋보기',
    'Hide/Show': '숨기기/표시', 'Swap visible space': '보이는 공간 바꾸기',
    'Reference Planes (xy / yz / zx)': '기준 평면 (xy / yz / zx)', 'Full Screen': '전체 화면',
    'Isometric View': '등각 뷰', 'Front View': '정면 뷰', 'Back View': '배면 뷰', 'Left View': '좌측 뷰',
    'Right View': '우측 뷰', 'Top View': '평면 뷰', 'Bottom View': '저면 뷰',
    // Insert — Part Design
    'Object': '오브젝트', 'Body': '바디', 'Body in a Set': '세트 안의 바디', 'Geometrical Set': '지오메트리 세트',
    'Ordered Geometrical Set': '순서 있는 지오메트리 세트', 'Insert in new body': '새 바디에 삽입',
    'Annotations': '주석', 'Text With Leader': '지시선 있는 텍스트', 'Flag Note With Leader': '지시선 있는 플래그 노트',
    'Constraints': '구속', 'Constraints Defined in Dialog Box': '대화상자에서 정의하는 구속', 'Constraint': '구속',
    'Sketch': '스케치', 'Positioned Sketch': '위치 지정 스케치', 'Axis System': '좌표계',
    'Pad': '패드', 'Drafted Filleted Pad': '구배 필렛 패드', 'Multi-Pad': '멀티 패드',
    'Pocket': '포켓', 'Drafted Filleted Pocket': '구배 필렛 포켓', 'Multi-Pocket': '멀티 포켓',
    'Shaft': '샤프트', 'Groove': '그루브', 'Hole': '홀', 'Rib': '리브', 'Slot': '슬롯', 'Stiffener': '보강재',
    'Solid Combine': '솔리드 결합', 'Multi-sections Solid': '멀티 섹션 솔리드',
    'Removed Multi-sections Solid': '멀티 섹션 솔리드 제거',
    'Edge Fillet': '모서리 필렛', 'Variable Radius Fillet': '가변 반지름 필렛', 'Chordal Fillet': '현 길이 필렛',
    'Face-Face Fillet': '면-면 필렛', 'Tritangent Fillet': '삼접 필렛', 'Chamfer': '모따기',
    'Draft Angle': '구배 각도', 'Draft Reflect Line': '반사선 구배', 'Variable Angle Draft': '가변 각도 구배',
    'Shell': '쉘', 'Thickness': '두께', 'Thread/Tap': '나사산/탭', 'Remove Face': '면 제거', 'Replace Face': '면 바꾸기',
    'Split': '분할', 'Thick Surface': '두꺼운 서피스', 'Close Surface': '서피스 닫기', 'Sew Surface': '서피스 꿰매기',
    'Translation': '평행 이동', 'Rotation': '회전', 'Symmetry': '대칭', 'Axis To Axis': '좌표계에서 좌표계로',
    'Mirror': '미러', 'Rectangular Pattern': '직사각형 패턴', 'Circular Pattern': '원형 패턴', 'User Pattern': '사용자 패턴',
    'Scaling': '스케일링', 'Affinity': '어피니티',
    'Boolean Operations': '불리언 연산', 'Assemble': '어셈블', 'Add': '더하기', 'Remove': '빼기', 'Intersect': '교차',
    'Union Trim': '유니온 트림', 'Remove Lump': '덩어리 제거',
    'Wireframe': '와이어프레임', 'Point': '점', 'Line': '선', 'Plane': '평면', 'Helix': '헬릭스', 'Spiral': '스파이럴',
    'Advanced Replication Tools': '고급 복제 도구', 'PowerCopy Creation': '파워카피 작성', 'Save In Catalog': '카탈로그에 저장',
    'User Feature': '사용자 피처', 'UserFeature Creation': '사용자 피처 작성',
    'Document Template Creation': '문서 템플릿 작성', 'Instantiation': '인스턴스화',
    'Instantiate From Document': '문서에서 인스턴스화', 'Instantiate From Selection': '선택에서 인스턴스화',
    'Knowledge Templates': '지식 템플릿',
    // Insert — GSD
    'Points and Planes Repetition': '점과 평면 반복', 'Extremum': '극값', 'Polar Extremum': '극좌표 극값',
    'Axis': '축', 'Polyline': '폴리라인', 'Planes Between': '사이 평면', 'Projection': '투영', 'Combine': '결합',
    'Reflect Line': '반사선', 'Intersection': '교차', 'Parallel Curve': '평행 커브', '3D Curve Offset': '3D 커브 오프셋',
    'Circle': '원', 'Corner': '코너', 'Connect Curve': '연결 커브', 'Conic': '원뿔 곡선', 'Spline': '스플라인',
    'Spine': '스파인', 'Isoparametric Curve': '등매개변수 커브',
    'Surfaces': '서피스', 'Extrude': '돌출', 'Revolve': '회전', 'Sphere': '구', 'Cylinder': '원통', 'Offset': '오프셋',
    'Variable Offset': '가변 오프셋', 'Rough Offset': '러프 오프셋', 'Sweep': '스윕', 'Adaptive Sweep': '어댑티브 스윕',
    'Fill': '채우기', 'Multi-sections Surface': '멀티 섹션 서피스', 'Blend': '블렌드',
    'Operations': '오퍼레이션', 'Join': '결합(조인)', 'Healing': '힐링', 'Curve Smooth': '커브 다듬기', 'Untrim': '트림 해제',
    'Disassemble': '분해', 'Trim': '트림', 'Boundary': '경계', 'Extract': '추출', 'Multiple Extract': '다중 추출',
    'Shape Fillet': '형상 필렛', 'Variable Fillet': '가변 필렛', 'Translate': '평행 이동', 'Extrapolate': '연장',
    'Invert Orientation': '방향 뒤집기', 'Near': '가까운 요소',
    'Volumes': '볼륨', 'Advanced Surfaces': '고급 서피스', 'Developed Shapes': '전개 형상', 'BiW Templates': 'BiW 템플릿',
    'Analysis': '분석', 'Connect Checker': '연결 검사', 'Feature Draft Analysis': '구배 분석',
    'Surfacic Curvature Analysis': '서피스 곡률 분석', 'Reflection Lines': '반사선',
    // Insert — Sketcher
    'Constraint Creation': '구속 작성', 'Contact Constraint': '접촉 구속', 'Fix Together': '함께 고정',
    'Auto Constraint': '자동 구속', 'Animate Constraint': '구속 애니메이션', 'Edit Multi-Constraint': '여러 구속 편집',
    'Profile': '프로파일', 'Predefined Profile': '미리 정의된 프로파일', 'Rectangle': '직사각형',
    'Oriented Rectangle': '기울어진 직사각형', 'Parallelogram': '평행사변형', 'Elongated Hole': '장공',
    'Cylindrical Elongated Hole': '원호형 장공', 'Keyhole Profile': '열쇠 구멍 프로파일', 'Hexagon': '육각형',
    'Centered Rectangle': '중심 직사각형', 'Centered Parallelogram': '중심 평행사변형',
    'Three Point Circle': '세 점 원', 'Circle Using Coordinates': '좌표로 그리는 원', 'Tri-Tangent Circle': '삼접원',
    'Three Point Arc': '세 점 호', 'Three Point Arc Starting With Limits': '끝점부터 그리는 세 점 호', 'Arc': '호',
    'Connect': '연결', 'Ellipse': '타원', 'Parabola by Focus': '초점으로 그리는 포물선',
    'Hyperbola by Focus': '초점으로 그리는 쌍곡선', 'Infinite Line': '무한선', 'Bi-Tangent Line': '이중 접선',
    'Bisecting Line': '이등분선', 'Line Normal To Curve': '커브에 수직인 선',
    'Point by Clicking': '클릭으로 점', 'Point by Using Coordinates': '좌표로 점', 'Equidistant Points': '등간격 점',
    'Intersection Point': '교차점', 'Projection Point': '투영점',
    'Operation': '오퍼레이션', 'Relimitations': '다시 자르기', 'Break': '끊기', 'Quick Trim': '빠른 트림',
    'Close Arc': '원호 닫기', 'Complement': '보충', 'Transformation': '변환', 'Scale': '스케일', '3D Geometry': '3D 지오메트리',
    'Project 3D Elements': '3D 요소 투영', 'Intersect 3D Elements': '3D 요소 교차',
    'Project 3D Silhouette Edges': '3D 실루엣 모서리 투영', 'Workbench': '작업대', 'Exit workbench': '작업대 나가기',
    'Construction/Standard Element': '보조/표준 요소',
    // Insert — Assembly
    'Coincidence': '일치', 'Contact': '접촉', 'Angle': '각도', 'Fix': '고정', 'Quick Constraint': '빠른 구속',
    'Reuse Pattern': '패턴 재사용', 'New Component': '새 컴포넌트', 'New Product': '새 프로덕트', 'New Part': '새 파트',
    'Existing Component': '기존 컴포넌트', 'Existing Component With Positioning': '위치 지정하여 기존 컴포넌트',
    'Replace Component': '컴포넌트 바꾸기', 'Graph tree reordering': '트리 순서 바꾸기',
    'Fast Multi-Instantiation': '빠른 다중 인스턴스화', 'Define Multi-Instantiation': '다중 인스턴스화 정의',
    'Move': '이동', 'Manipulation': '조작', 'Snap': '스냅', 'Smart Move': '스마트 이동', 'Explode': '분해도',
    'Assembly Features': '어셈블리 피처',
    // Insert — Drafting
    'Drawing': '도면', 'New Sheet': '새 시트', 'New Detail Sheet': '새 디테일 시트', 'New View': '새 뷰',
    'Instantiate 2D Component': '2D 컴포넌트 인스턴스화', 'Frame and Title Block': '도면 틀과 표제란',
    'Views': '뷰', 'Projections': '투영', 'Unfolded View': '전개 뷰', 'View from 3D': '3D 에서 가져온 뷰',
    'Projection View': '투영 뷰', 'Auxiliary View': '보조 뷰', 'Advanced Front View': '고급 정면 뷰',
    'Sections': '단면', 'Offset Section View': '오프셋 단면 뷰', 'Offset Section Cut': '오프셋 단면 절단',
    'Aligned Section View': '정렬 단면 뷰', 'Aligned Section Cut': '정렬 단면 절단',
    'Details': '상세', 'Detail View': '상세 뷰', 'Detail View Profile': '프로파일 상세 뷰',
    'Quick Detail View': '빠른 상세 뷰', 'Quick Detail View Profile': '빠른 프로파일 상세 뷰',
    'Clippings': '클리핑', 'Clipping View': '클리핑 뷰', 'Clipping View Profile': '프로파일 클리핑 뷰',
    'Break view': '파단 뷰', 'Broken View': '파단 뷰', 'Breakout View': '부분 단면 뷰',
    'Wizard': '마법사', 'View Creation Wizard': '뷰 작성 마법사', 'Front, Top and Left': '정면, 평면, 좌측',
    'Dimensioning': '치수 기입', 'Dimensions': '치수', 'Chained Dimensions': '직렬 치수', 'Cumulated Dimensions': '누적 치수',
    'Stacked Dimensions': '병렬 치수', 'Length/Distance Dimensions': '길이/거리 치수', 'Angle Dimensions': '각도 치수',
    'Radius Dimensions': '반지름 치수', 'Diameter Dimensions': '지름 치수', 'Chamfer Dimensions': '모따기 치수',
    'Thread Dimensions': '나사 치수', 'Coordinate Dimensions': '좌표 치수',
    'Generation': '생성', 'Generate Dimensions': '치수 생성', 'Generate Dimensions Step by Step': '단계별 치수 생성',
    'Generate Balloons': '풍선 생성', 'Bill of Material': '부품표(BOM)',
    'Text': '텍스트', 'Balloon': '풍선', 'Geometrical Tolerance': '기하 공차', 'Roughness Symbol': '표면 거칠기 기호',
    'Welding Symbol': '용접 기호', 'Table': '표', 'Dress-up': '드레스업', 'Center Line': '중심선', 'Thread': '나사',
    'Axis Line': '축선', 'Area Fill': '영역 채우기(해치)', 'Arrow': '화살표',
    'Geometry Creation': '지오메트리 작성', 'Geometry Modification': '지오메트리 수정',
    // Analyze
    'Degrees of freedom': '자유도', 'Dependences': '종속 관계', 'Mechanical Structure': '기계 구조',
    'Compute Clash': '간섭 계산', 'Measure Item': '항목 측정', 'Measure Between': '사이 측정', 'Measure Inertia': '부피·질량 측정',
    'Clash': '간섭', 'Sectioning': '단면 보기', 'Distance and Band Analysis': '거리 및 밴드 분석',
    // Tools
    'Formula': '수식', 'Image': '이미지', 'Capture': '캡처', 'Album': '앨범', 'Video': '비디오', 'Macro': '매크로',
    'Macros': '매크로', 'Start Recording': '기록 시작', 'Stop Recording': '기록 중지',
    'Visual Basic Editor': 'Visual Basic 편집기', 'Utility': '유틸리티', 'Show': '표시', 'Hide': '숨기기',
    'All Points': '모든 점', 'All Lines': '모든 선', 'All Curves': '모든 커브', 'All Sketches': '모든 스케치',
    'All Surfaces': '모든 서피스', 'All Planes': '모든 평면', 'All Geometrical Sets': '모든 지오메트리 세트',
    'All Bodies': '모든 바디', 'All Axis Systems': '모든 좌표계', 'All Elements': '모든 요소',
    'Selected Elements': '선택한 요소', 'All Except Selected Elements': '선택한 요소를 뺀 모두',
    'In Work Object': '작업 오브젝트', 'Parameterization Analysis': '매개변수화 분석', 'Parent/Children': '부모/자식',
    'Delete Useless Elements': '쓸모없는 요소 삭제', 'Visualization Filters': '표시 필터', 'Options': '옵션',
    'Standards': '표준', 'Conferencing': '회의', 'Publication': '공개', 'External View': '외부 뷰',
    // Window · Help
    'New Window': '새 창', 'Tile Horizontally': '가로 바둑판식 배열', 'Tile Vertically': '세로 바둑판식 배열',
    'Cascade': '계단식 배열', 'Workbench Help': '작업대 도움말', 'Contents, Index and Search': '목차, 색인 및 검색',
    'User Companion': '사용자 길잡이', "What's This?": '이것은 무엇입니까?', 'Starworks 교재 예제': 'Starworks 교재 예제',
    'About Star CAD Craft': '스타 CAD 크래프트 정보', 'Star CAD Craft': '스타 CAD 크래프트',
    // 트리 오른쪽 단추 메뉴 (bridge.js)
    'Reframe On': '화면에 맞추기', 'Center graph': '트리 가운데로', 'Define In Work Object': '작업 오브젝트로 정의',
    'Open in New Window': '새 창에서 열기',
  };

  // ── 대화상자 글자 (창 제목·탭·묶음·칸 이름·고르는 값·단추·표 머리). 열쇠는 dialogs.json 의 영어 글자 그대로.
  //    "X Definition" 꼴 제목은 KO 표의 X + " 정의" 로 자동 처리하므로 여기에는 그 밖의 것만 둔다.
  //    형상 이름(Pad.1, Sketch.1), 파일 이름, 숫자, 규격 이름(ISO, M6)은 바꾸지 않는다.
  const DK = {
    'Icon Columns: Auto': '아이콘 줄 수: 자동', 'Icon Columns: 1': '아이콘 줄 수: 1', 'Icon Columns: 2': '아이콘 줄 수: 2', 'Icon Columns: 3': '아이콘 줄 수: 3',   // View > Toolbars (V208)
    'Text...': '글자 넣기...',   // 스케치 오른쪽 메뉴 (V169)
    // 도면 맞춤 묶음 (공통 12/05 V166)
    'Align': '맞춤', 'Align Left': '왼쪽 맞춤', 'Align Center': '가로 가운데 맞춤', 'Align Right': '오른쪽 맞춤', 'Align Top': '위 맞춤', 'Align Middle': '세로 가운데 맞춤', 'Align Bottom': '아래 맞춤', 'Distribute Horizontally': '가로 간격 같게', 'Distribute Vertically': '세로 간격 같게', 'Frame': '프레임 (틀·표제란)',
    'Cartesian': '직교 좌표', 'Cylindrical (R, θ, Z)': '원통 좌표 (R, θ, Z)', 'Cylindrical': '원통 좌표', 'Point coordinates': '점 좌표',
    'Pick a point, edge or face in 3D. An edge gives its length (a circle or arc also its diameter and radius), a face gives its area. Pick several faces or edges one after another to get the total. Pick one again to take it out.': '3D 에서 점·모서리·면을 찍으세요. 모서리는 길이(원·호는 지름과 반지름도), 면은 넓이가 나옵니다. 면이나 선을 이어서 찍으면 합계가 나옵니다. 다시 찍으면 빠집니다.',
    // 소재 적용·질량 측정 (측정 스레드 12/05, 대표님: "재질" 아니라 "소재")
    'A body uses its own material first, then the material of its part, then the material of the product. Click a body or a part in 3D to choose the target. The material is saved in the file.': '바디는 자기 소재를 먼저 쓰고, 없으면 파트의 소재, 그다음 프로덕트의 소재를 씁니다. 3D 에서 바디나 파트를 찍어 대상을 고르세요. 소재는 파일에 함께 저장됩니다.',
    'Pick several faces or edges one after another to get the total. Pick one again to take it out.': '면이나 선을 이어서 찍으면 합계가 나옵니다. 다시 찍으면 빠집니다.',
    'The mass uses the material applied to the body, part or product. Click a body or a part in 3D to measure only that one.': '질량은 바디·파트·프로덕트에 넣은 소재로 계산합니다. 3D 에서 바디나 파트를 찍으면 그것만 잽니다.',
    'Hide this toolbar (View > Toolbars 에서 다시 켬)': '이 도구 막대 숨기기 (보기 > 도구 모음 에서 다시 켬)',
    // 3D 측정 창 measure.js (측정 스레드 12/05)
    'Normal vector': '법선',
    'Selection 1 mode': '선택 1 방식',
    'Selection 2 mode': '선택 2 방식',
    'Components (ΔX, ΔY, ΔZ)': '성분 (ΔX, ΔY, ΔZ)',
    'Distance (extended)': '늘인 선·면 사이 거리',
    'Center / axis distance': '중심·축 사이 거리',
    'Arc angle': '호 각도',
    'Area': '넓이',
    'Coordinates (X, Y, Z)': '좌표 (X, Y, Z)',
    'Density': '밀도',
    'Mass': '질량',
    'Center of gravity': '무게중심',
    'Bounding box': '외곽 크기',
    'Inertia (Ixx, Iyy, Izz)': '관성 (Ixx, Iyy, Izz)',
    'Any geometry': '찍은 요소 그대로',
    'Center / axis (circle, arc, cylinder)': '중심·축 (원, 호, 원통)',
    'Picking point': '찍은 자리의 점',
    'Pick a point, edge or face in 3D, then a second one. A third pick starts a new measure. Click a selection box to pick only that one again.': '3D 에서 점·모서리·면을 찍고, 이어서 둘째를 찍으세요. 세 번째로 찍으면 새 측정이 시작됩니다. 선택 칸을 누르면 그 칸만 다시 고릅니다.',
    'Pick a point, edge or face in 3D. An edge gives its length (a circle or arc also its diameter and radius), a face gives its area.': '3D 에서 점·모서리·면을 찍으세요. 모서리는 길이(원·호는 지름과 반지름도), 면은 넓이가 나옵니다.',
    'Click a body or a part in 3D to measure only that one. The density can be edited and is remembered for each material.': '3D 에서 바디나 부품을 누르면 그것만 잽니다. 밀도는 고칠 수 있고 소재마다 기억합니다.',
    // Paste Special 창 (파트 웹 V144)
    'As Specified In Part Document': '파트 문서에 지정된 대로', 'As Specified in Part Document': '파트 문서에 지정된 대로', 'As Specified': '지정된 대로',
    'As Result With Link': '링크된 결과로', 'As Result': '결과로',
    'As Specified in Part Document (히스토리 유지)': '파트 문서에 지정된 대로 (히스토리 유지)', 'As Result (링크 끊고 형상만 복사)': '결과로 (링크 끊고 형상만 복사)',
    'As Result With Link (원본 변경 시 자동 추종)': '링크된 결과로 (원본 변경 시 자동 추종)',
    // Properties 창 Graphic 탭 (파트 웹 12/03)
    'Edges · Lines': '모서리 · 선', 'Auto': '자동', 'Apply to children': '하위 요소에도 적용',
    'Apply to children (아래 단계에 준 색도 지움)': '하위 요소에도 적용 (아래 단계에 준 색도 지움)',
    'Fill (파트 색)': '채우기 (파트 색)', 'Fill (바디 색)': '채우기 (바디 색)', 'Fill (피처 색)': '채우기 (피처 색)', 'Fill (면 색)': '채우기 (면 색)', 'Fill (대상 색)': '채우기 (대상 색)',
    // GSD 창 칸 이름 (GSD 웹 12/02 gsd_한영_짝.json) · 선택 칸 기본값
    "No selection": "선택 없음", "No selection (Dimension mode)": "선택 없음 (치수 모드)", "All cells": "모든 면 · 조각",
    "All solutions": "모든 해 (만나는 가닥 모두)", "Angles": "각도 지정 (부분 구)", "Auto (circle / cylinder axis, slot major axis)": "자동 (원·원통 중심축 / 장공 장축)",
    "Axis (when no line is selected)": "축 (선을 안 고를 때)", "Direction (when none selected)": "방향 (고르지 않을 때)", "Direction (when no line or plane is selected)": "방향 (선·평면을 안 고를 때)",
    "Domains only": "떨어진 덩어리만", "Draft direction (when no line or plane is selected)": "구배 방향 (선·평면을 안 고를 때)", "End Scale": "끝 배율",
    "End Tangent (line)": "끝 접선 (직선)", "Far": "가장 먼 요소", "Same as First Curve": "First Curve 와 같음",
    "Gap tolerance": "틈 허용값", "Instances": "개수 (사이 평면 수)", "Major axis": "장축",
    "Max": "최댓값 점", "Min": "최솟값 점", "Minor axis": "단축",
    "Normal to circle / curve": "원·곡선에 수직 (회전축)", "Origin X": "원점 X", "Origin Y": "원점 Y",
    "Parameter (0 to 1)": "매개변수 (0 ~ 1 비율)", "Parameter (0.5 parabola, <0.5 ellipse, >0.5 hyperbola)": "매개변수 (0.5=포물선, <0.5=타원, >0.5=쌍곡선)", "Part Arc (Point 1 → 2 → 3)": "부분 원호 (Point 1 → 2 → 3)",
    "Point (passes through it if selected)": "점 (고르면 그 점을 지남)", "Position profile": "프로파일 위치 지정", "Normal of profile plane": "Profile 평면의 법선",
    "Pulling direction (when none selected)": "당김 방향 (고르지 않을 때)", "Pulling direction (when no line or plane is selected)": "당김 방향 (선·평면을 안 고를 때)", "Second Support (between two surfaces)": "두 번째 받침 (두 서피스 사이일 때)",
    "Section point": "단면 기준점", "Start Scale": "시작 배율", "Start Tangent (line)": "시작 접선 (직선)",
    "Support 2 (optional)": "받침 2 (선택)", "Swap U / V Direction": "U / V 방향 바꾸기", "Twist Angle": "비틀림 각도",
    "Upper limit": "상한", "Whole Sphere": "구 전체", "Direction Y": "방향 Y",
    "Direction Z": "방향 Z", "Create as separate Point / Plane features": "개별 Point · Plane 피처들로 풀어서 생성", "Force": "억지 맞춤",
    // 단추
    'OK': '확인', 'Cancel': '취소', 'Preview': '미리보기', 'Close': '닫기', 'Apply': '적용', 'Reset': '재설정', 'Open': '열기',
    'Save': '저장', 'Propagate directory': '디렉토리 전파', 'Page Setup...': '페이지 설정...', 'Find...': '찾기...',
    'Search and Select': '검색하여 선택', 'Select': '선택', 'Create Set': '세트 만들기', 'Delete': '삭제',
    'Synchronize': '동기화', 'Isolate': '링크 끊기', 'Replace': '바꾸기', '|< First': '|< 처음', '< Prev': '< 이전',
    'Next >': '다음 >', 'Last >|': '마지막 >|', 'Update': '갱신', 'Exit': '끝내기', 'Run': '실행', 'Add': '추가',
    'Modify': '수정', 'Positioning Sketch': '스케치 위치 지정', 'More >>': '더 보기 >>', 'Add Point After': '뒤에 점 추가',
    'Remove Point': '점 제거', 'Other side': '반대쪽', 'Play ▶': '재생 ▶', 'Pause ||': '일시 정지 ||',
    'Restore Initial': '처음 값으로', 'Add Formula': '수식 추가', 'New Parameter': '새 매개변수', 'Edit...': '편집...',
    'Create...': '만들기...', 'Hide Selected Types': '고른 종류 숨기기', 'Show Selected Types': '고른 종류 표시',
    'Show All Parents': '부모 모두 표시', 'Show All Children': '자식 모두 표시', 'OK (Delete Selected)': '확인 (고른 것 삭제)',
    'Rename': '이름 바꾸기', 'Remove': '제거', 'New...': '새로 만들기...', 'Reset...': '재설정...', 'Save As New...': '새 이름으로 저장...',
    // 창 제목 (규칙으로 안 되는 것)
    'New': '새로 만들기', 'New from': '다음에서 새로 만들기', 'File Selection (Open)': '파일 선택 (열기)', 'Save As': '다른 이름으로 저장',
    'Save Management': '저장 관리', 'Print': '인쇄', 'Printer Setup': '프린터 설정', 'Desk (Document Links Graph)': '데스크 (문서 링크 그래프)',
    'Send To Directory': '디렉토리로 보내기', 'Paste Special': '선택하여 붙여넣기', 'Search': '검색', 'Selection Sets': '선택 세트',
    'Links of Document': '문서의 링크', 'Properties': '속성', 'Other Selection': '다른 선택', 'Scan': '스캔', 'Command List': '명령 목록',
    'Named Views': '이름 있는 뷰', 'Custom View Modes': '사용자 정의 뷰 모드', 'Light Sources': '광원', 'Depth Effect': '깊이 효과',
    'Magnifier': '돋보기', 'Insert Geometrical Set': '지오메트리 세트 삽입', 'Sketch Positioning': '스케치 위치 지정',
    'Draft Definition': '구배 정의', 'ThickSurface Definition': '두꺼운 서피스 정의', 'CloseSurface Definition': '서피스 닫기 정의',
    'Boolean Operation (Assemble / Add / Remove / Intersect)': '불리언 연산 (어셈블 / 더하기 / 빼기 / 교차)',
    'Translation / Rotation / Scaling Definition': '평행 이동 / 회전 / 스케일링 정의',
    'Extruded Surface Definition': '돌출 서피스 정의', 'Revolution Surface Definition': '회전 서피스 정의',
    'Offset Surface Definition': '오프셋 서피스 정의', 'Swept Surface Definition': '스윕 서피스 정의',
    'Fill Surface Definition': '채우기 서피스 정의', 'Multi-Sections Surface Definition': '멀티 섹션 서피스 정의',
    'Split / Trim Definition (GSD)': '분할 / 트림 정의 (GSD)', 'Auto Constraint': '자동 구속', 'Animate Constraint': '구속 애니메이션',
    'Edit Multi-Constraint': '여러 구속 편집', 'Point Definition (Sketcher)': '점 정의 (Sketcher)',
    'Equidistant Point Definition': '등간격 점 정의', 'Translation / Rotation / Scale / Offset (Sketcher)': '평행 이동 / 회전 / 스케일 / 오프셋 (Sketcher)',
    'Define Multi-Instantiation': '다중 인스턴스화 정의',
    'Constraint Properties (Coincidence / Contact / Offset / Angle)': '구속 속성 (일치 / 접촉 / 오프셋 / 각도)',
    'Manipulation Parameters': '조작 매개변수', 'Explode': '분해도', 'Check Clash': '간섭 검사',
    'Measure Between / Measure Item / Inertia': '사이 측정 / 항목 측정 / 관성', 'New Drawing / Sheet Properties': '새 도면 / 시트 속성',
    'View Generation (Front / Projection / Section / Detail)': '뷰 생성 (정면 / 투영 / 단면 / 상세)', 'Formulas': '수식',
    'Capture (Image / Album / Video)': '캡처 (이미지 / 앨범 / 비디오)', 'Macros': '매크로', 'Batch Monitor (Utility)': '배치 모니터 (유틸리티)',
    'Show / Hide by Element Type': '요소 종류별 표시 / 숨기기', 'Parents and Children': '부모와 자식',
    'Delete Useless Elements': '쓸모없는 요소 삭제', 'Publication': '공개', 'Customize': '사용자 정의',
    'Visualization Filters': '표시 필터', 'Standard Definition': '표준 정의', 'About Star CAD Craft': '스타 CAD 크래프트 정보', 'Star CAD Craft': '스타 CAD 크래프트',
    // 탭
    'List of Types': '유형 목록', 'Select Template': '템플릿 선택', 'Open File': '파일 열기', 'Documents': '문서',
    'Print Settings': '인쇄 설정', 'Page Setup': '페이지 설정', 'Document Graph': '문서 그래프', 'Send To': '보내기',
    'Paste Mode': '붙여넣기 방식', 'General': '일반', 'Advanced': '고급', 'Favorites': '즐겨찾기', 'Pointed documents': '가리키는 문서',
    'Feature Properties': '피처 속성', 'Graphic': '그래픽', 'Mechanical': '기계', 'Overlapping Elements': '겹친 요소',
    'Scan Controls': '스캔 조작', 'Commands': '명령', 'View Mode': '뷰 모드', 'Lighting': '조명', 'Clipping & Fog': '클리핑과 안개',
    'First / Second Limit': '첫째 / 둘째 한계', 'More >> (Second Limit / Direction)': '더 보기 >> (둘째 한계 / 방향)',
    'Domains': '도메인', 'Extension': '연장', 'Thread Definition': '나사산 정의', 'Sections / Guides': '단면 / 가이드',
    'Spine / Coupling': '스파인 / 커플링', 'Variable Fillet': '가변 필렛', 'Draft': '구배', 'ThickSurface': '두꺼운 서피스',
    'CloseSurface': '서피스 닫기', 'First Direction': '첫째 방향', 'Second Direction': '둘째 방향', 'Axial Reference': '축 기준',
    'Boolean': '불리언', 'Transform': '변환', 'Sections & Guides': '단면과 가이드', 'Split / Trim': '분할 / 트림',
    'Animation': '애니메이션', 'Multi-Instantiation': '다중 인스턴스화', 'Clash Analysis': '간섭 분석', 'Measure': '측정',
    'Sheet': '시트', 'View Properties': '뷰 속성', 'Parameters & Relations': '매개변수와 관계', 'Available Macros': '쓸 수 있는 매크로',
    'Batch Utilities': '배치 유틸리티', 'Dependency Graph': '종속 관계 그래프', 'Useless Elements': '쓸모없는 요소',
    'Published Elements': '공개한 요소', 'Start Menu': '시작 메뉴', 'Layer Filters': '레이어 필터', 'About': '정보',
    // 묶음·칸 이름
    'List of Types:': '유형 목록:', 'Document Type': '문서 유형', 'Part / Product Name': '파트 / 프로덕트 이름',
    'Enable hybrid design': '하이브리드 디자인 사용', 'Create a geometrical set': '지오메트리 세트 만들기', 'Source File': '원본 파일',
    'Look in': '찾는 위치', 'Files': '파일', 'Files of type': '파일 형식', 'File Selection': '파일 선택', 'File name': '파일 이름',
    'Open as Read-Only': '읽기 전용으로 열기', 'Use Fast Display Cache': 'Fast Display Cache 사용', 'Destination': '저장할 곳',
    'Save as type': '저장 형식', 'Save as new document': '새 문서로 저장', 'Loaded Documents': '열린 문서',
    'Enable independent saves': '따로 저장 허용', 'Printer': '프린터', 'Orientation': '방향', 'Position and Size': '위치와 크기',
    'Fit Mode': '맞춤 방식', 'Copies': '매수', 'Paper': '용지', 'Size': '크기', 'Margin Left / Top': '여백 왼쪽 / 위',
    'Loaded Document Hierarchy': '열린 문서 계층', 'Target': '대상', 'Target Directory': '대상 디렉토리',
    'Keep directory structure': '디렉토리 구조 유지', 'Rename files automatically on conflict': '이름이 겹치면 자동으로 바꾸기',
    'As:': '붙여넣는 방식:', 'Search Criteria': '검색 조건', 'Type': '유형', 'Look': '찾는 범위', 'Composed Query': '조합 질의',
    'Query String': '질의 글', 'Case sensitive': '대소문자 구분', 'Saved Queries': '저장한 질의', 'Favorite Queries': '즐겨 쓰는 질의',
    'Sets in Document': '문서의 세트', 'External Links': '외부 링크', 'Identity': '식별', 'Feature Name': '피처 이름',
    'Creation Date': '만든 날짜', 'Description': '설명', 'Color': '색', 'Transparency': '투명도', 'Edges / Lines': '모서리 / 선',
    'Edge Color': '모서리 색', 'Linetype': '선 종류', 'Display': '표시', 'Pickable': '선택 가능',
    'Mass & Volume (Read-only)': '질량과 부피 (읽기 전용)', 'Volume': '부피', 'Bounding Box': '경계 상자',
    'Candidates under cursor': '커서 아래 후보', 'Depth Order': '깊이 순서', 'History Sequence': '히스토리 순서',
    'Display graph in 3D during scan': '스캔하는 동안 3D 에 그래프 표시', 'Quick Launcher': '빠른 실행', 'Filter': '필터',
    'All Commands': '모든 명령', 'View List': '뷰 목록', 'New View Name': '새 뷰 이름', 'Mesh': '메쉬',
    'Shading (Gouraud / PBR)': '음영 (Gouraud / PBR)', 'Materials': '소재', 'Edges & Points': '모서리와 점',
    'Outlines (B-Rep Sharp Edges)': '윤곽선 (B-Rep 날카로운 모서리)', 'Half-visible smooth edges': '반쯤 보이는 부드러운 모서리',
    'Hidden edges and points (Dashed)': '숨은 모서리와 점 (파선)', 'Dynamic hidden line removal': '동적 숨은선 제거',
    'Light Mode': '조명 방식', 'Preset': '사전 설정', 'Intensity': '세기', 'Ambient': '주변광', 'Diffuse': '확산광', 'Specular': '반사광',
    'Enable Foggy Depth': '안개 깊이 사용', 'Enable Near/Far Clipping': '앞/뒤 클리핑 사용', 'Near Clipping Plane': '앞 클리핑 평면',
    'Far Clipping Plane': '뒤 클리핑 평면', 'Zoom Window': '확대 창', 'Zoom Factor': '확대 배율', 'Follow mouse cursor': '마우스 커서 따라가기',
    'Father': '상위', 'Features': '피처', 'Axis System Type': '좌표계 유형', 'Current': '현재', 'Origin': '원점',
    'X Axis': 'X 축', 'Y Axis': 'Y 축', 'Z Axis': 'Z 축', 'Sketch Support': '스케치 지지면', 'Reference': '기준',
    'Origin & Orientation': '원점과 방향', 'Origin Type': '원점 유형', 'Orientation Type': '방향 유형', 'Reverse H': 'H 뒤집기',
    'Reverse V': 'V 뒤집기', 'Swap H/V': 'H/V 바꾸기', 'First Limit': '첫째 한계', 'Length': '길이', 'Limit': '한계',
    'Selection': '선택', 'Mirrored extent': '대칭 범위', 'Reverse Direction': '방향 뒤집기', 'Thick (Thin Pad)': '두께 (얇은 패드)',
    'Second Limit': '둘째 한계', 'Length 2': '길이 2', 'Direction': '방향', 'Normal to profile': '프로파일에 수직',
    'Thin Pad': '얇은 패드', 'Thickness 1': '두께 1', 'Thickness 2': '두께 2', 'Neutral fiber': '중립선',
    'First Limit & Profile': '첫째 한계와 프로파일', 'Draft & Fillets': '구배와 필렛', 'Lateral radius': '옆면 반지름',
    'First limit radius': '첫째 한계 반지름', 'Second limit radius': '둘째 한계 반지름', 'Extrusion Domains': '돌출 도메인',
    'Selected Domain Length': '고른 도메인 길이', 'Depth': '깊이', 'Reverse Side (Keep inside)': '쪽 뒤집기 (안쪽 유지)',
    'Limits': '한계', 'First angle': '첫째 각도', 'Second angle': '둘째 각도', 'Profile & Axis': '프로파일과 축',
    'Profile Selection': '프로파일 선택', 'Axis Selection': '축 선택', 'Thick Profile': '두꺼운 프로파일', 'Limit Type': '한계 유형',
    'Diameter': '지름', 'Bottom & Direction': '바닥과 방향', 'Bottom': '바닥', 'Normal to surface': '서피스에 수직',
    'Hole Type': '홀 유형', 'Counterbore Diameter': '카운터보어 지름', 'Counterbore Depth': '카운터보어 깊이',
    'Threaded': '나사산 있음', 'Thread Description': '나사산 규격', 'Thread Depth': '나사산 깊이', 'Center curve': '중심 커브',
    'Profile control': '프로파일 제어', 'Thick Profile (Hollow Pipe)': '두꺼운 프로파일 (속 빈 파이프)',
    "Merge rib's ends": '리브 끝 합치기', 'Mode': '방식', 'Section List': '단면 목록', 'Guides': '가이드',
    'Guide Curves': '가이드 커브', 'Coupling Mode': '커플링 방식', 'Sections Coupling': '단면 커플링',
    'Smooth parameters': '다듬기 매개변수', 'Radius': '반지름', 'Object(s) to fillet': '필렛할 오브젝트', 'Propagation': '전파',
    'Trim ribbons': '리본 트림', 'Edges to fillet': '필렛할 모서리', 'Points': '점', 'Variation': '변화',
    'Object(s) to chamfer': '모따기할 오브젝트', 'Reverse': '뒤집기', 'Draft Type': '구배 유형', 'Face(s) to draft': '구배할 면',
    'Neutral Element': '중립 요소', 'Pulling Direction': '뽑는 방향', 'Default inside thickness': '기본 안쪽 두께',
    'Default outside thickness': '기본 바깥쪽 두께', 'Faces to remove': '제거할 면', 'Other thickness faces': '다른 두께 면',
    'Default thickness': '기본 두께', 'Default thickness faces': '기본 두께 면', 'Geometrical Selection': '지오메트리 선택',
    'Lateral Face': '옆면', 'Limit Face': '한계 면', 'Numerical Definition': '수치 정의', 'Pitch': '피치',
    'Splitting element': '분할 요소', 'Reverse keep direction': '남길 쪽 뒤집기',
    'Auto-hide splitting surface (No-Show)': '분할 서피스 자동 숨김 (No-Show)', 'First Offset': '첫째 오프셋',
    'Second Offset': '둘째 오프셋', 'Object to offset': '오프셋할 오브젝트', 'Object to close': '닫을 오브젝트',
    'Mirroring element': '미러 기준 요소', 'Object to mirror': '미러할 오브젝트', 'Direction 1': '방향 1', 'Parameters': '매개변수',
    'Instance(s)': '인스턴스', 'Spacing': '간격', 'Reference element': '기준 요소', 'Object to Pattern': '패턴할 오브젝트',
    'Direction 2': '방향 2', 'Angular spacing': '각도 간격', 'Operation Type': '연산 유형', 'Operand Body': '연산할 바디',
    'To / After (Target)': '대상 (To / After)', 'Vector Definition': '벡터 정의', 'Distance / Angle': '거리 / 각도',
    'Direction / Axis': '방향 / 축', 'Point Type': '점 유형', 'Point type': '점 유형', 'Reference Point': '기준점',
    'Line Type': '선 유형', 'Line type': '선 유형', 'Point 1': '점 1', 'Point 2 / Direction': '점 2 / 방향', 'Start': '시작',
    'End': '끝', 'Plane Type': '평면 유형', 'Plane type': '평면 유형', 'Projection type': '투영 유형', 'Projected': '투영할 요소',
    'Support': '지지면', 'Nearest solution': '가장 가까운 해', 'First Element': '첫째 요소', 'Second Element': '둘째 요소',
    'Common area': '공통 영역', 'Point List': '점 목록', 'Close Spline': '스플라인 닫기', 'Geometry on support': '지지면 위 지오메트리',
    'Limit 1': '한계 1', 'Limit 2': '한계 2', 'Revolution axis': '회전축', 'Angle 1': '각도 1', 'Angle 2': '각도 2',
    'Both sides': '양쪽', 'Smoothing Type': '다듬기 유형', 'Profile Type & Subtype': '프로파일 유형과 하위 유형',
    'Profile Type': '프로파일 유형', 'Subtype': '하위 유형', 'Guide curve': '가이드 커브', 'Boundary & Continuity': '경계와 연속성',
    'Boundaries': '경계', 'Continuity': '연속성', 'Passing point': '지나는 점', 'Coupling': '커플링',
    'Elements To Join': '결합할 요소', 'Elements': '요소', 'Merging distance': '병합 거리', 'Check tangency': '접선 검사',
    'Check connexity': '연결 검사', 'Check manifold': '매니폴드 검사', 'Element to cut / Element 1': '자를 요소 / 요소 1',
    'Cutting element / Element 2': '자르는 요소 / 요소 2', 'Keep both sides': '양쪽 모두 유지',
    'Automatic extrapolation': '자동 연장', 'Propagation type': '전파 유형', 'Surface edge': '서피스 모서리',
    'Extrapolated': '연장할 요소', 'Assemble result': '결과 어셈블', 'Available Constraints (CATIA Order)': '쓸 수 있는 구속 (CATIA 순서)',
    'Distance': '거리', 'Radius / Diameter': '반지름 / 지름', 'Concentricity': '동심', 'Parallelism': '평행',
    'Perpendicularity': '수직', 'Horizontal': '수평', 'Vertical': '수직(세로)', 'Midpoint': '중점',
    'Elements to be constrained': '구속할 요소', 'Reference elements': '기준 요소', 'Symmetry lines': '대칭선',
    'Constraint mode': '구속 방식', 'First value': '첫 값', 'Last value': '끝 값', 'Number of steps': '단계 수',
    'All Dimensional Constraints': '모든 치수 구속', 'New Points': '새 점', 'Reverse direction': '방향 뒤집기',
    'Duplicate mode': '복제 방식', 'Value (Length / Angle / Scale)': '값 (길이 / 각도 / 스케일)',
    'Keep internal constraints': '내부 구속 유지', 'Component to instantiate': '인스턴스화할 컴포넌트', 'New Instances': '새 인스턴스',
    'Component 1': '컴포넌트 1', 'Component 2': '컴포넌트 2', 'Offset / Angle Value': '오프셋 / 각도 값', 'Drag Mode': '끌기 방식',
    'Translation / Rotation': '평행 이동 / 회전', 'With respect to constraints': '구속을 지키며', 'Fixed Product': '고정 프로덕트',
    'Explode Factor': '분해 정도', 'Clearance': '틈새', 'Results': '결과', 'Measurement Type': '측정 유형',
    'Selection 1': '선택 1', 'Selection 2': '선택 2', 'Keep measure in tree': '측정을 트리에 남기기', 'Sheet Definition': '시트 정의',
    'Format': '용지 규격', 'Projection Method': '투영법', 'View Type': '뷰 유형', 'Hidden lines': '숨은선',
    'Axis lines & Center lines': '축선과 중심선', 'Thread representation': '나사 표시', 'Fillets (Symbolic)': '필렛 (기호)',
    'Filter Type': '필터 유형', 'Edit Formula': '수식 편집', 'Capture Mode': '캡처 방식',
    'White background (for reports)': '흰 배경 (보고서용)', 'Hide specification tree & compass': '스펙 트리와 나침반 숨기기',
    'Macro List': '매크로 목록', 'Available Utilities': '쓸 수 있는 유틸리티',
    'Hide / Show All Elements of Type': '종류별 모든 요소 숨기기 / 표시', 'All Points & Lines': '모든 점과 선',
    'All Surfaces (Geometrical Sets)': '모든 서피스 (지오메트리 세트)', 'Unused Elements Found': '찾은 미사용 요소',
    'Publications': '공개 항목', 'Accelerators': '단축키', 'Selected Command Accelerator': '고른 명령의 단축키',
    'UI Options': '화면 옵션', 'Large Icons (36px)': '큰 아이콘 (36px)', 'Tooltips': '풍선말', 'Lock Toolbar Position': '도구 모음 위치 잠금',
    'Filters': '필터', 'Available Filters': '쓸 수 있는 필터', 'User Interface & Units': '화면과 단위', 'UI Style': '화면 스타일',
    'Length Unit': '길이 단위', '3D Accuracy & Performance': '3D 정확도와 성능', '3D Accuracy (Fixed)': '3D 정확도 (고정)',
    'Anti-aliasing (MSAA 4x)': '계단 현상 줄이기 (MSAA 4x)', 'Display specification tree': '스펙 트리 표시',
    'Grid & Constraint': '격자와 구속', 'Primary spacing': '기본 간격', 'Graduations': '눈금', 'Snap to point': '점에 스냅',
    'Create geometrical constraints': '지오메트리 구속 만들기', 'Category & Standard File': '분류와 표준 파일', 'Category': '분류',
    'File': '파일', 'Engine': '엔진', 'UI Standard': '화면 기준', 'Mouse': '마우스', 'Surface': '서피스',
    // 고르는 값
    'Landscape': '가로', 'Portrait': '세로', 'Fit in page': '용지에 맞춤', 'Fit to (1:1 Scale)': '실제 크기 (1:1)',
    'Custom scale': '사용자 축척', 'All': '모두', 'All Types': '모든 유형', 'In current document': '지금 문서에서',
    'From current selection': '지금 선택에서', 'Visible on screen': '화면에 보이는 것', '1 - Solid': '1 - 실선', '2 - Dotted': '2 - 점선',
    '3 - Dashed': '3 - 파선', '4 - Dot-Dashed': '4 - 일점쇄선', 'No Light': '조명 없음', 'Single Light': '조명 하나',
    'Two Lights (CATIA Default)': '조명 둘 (CATIA 기본)', 'Neon Light': '네온 조명', 'Standard': '표준', 'Axis rotation': '축 회전',
    'Euler angles': '오일러 각', 'Positioned': '위치 지정', 'Sliding': '슬라이딩', 'Isolated': '분리됨', 'Implicit': '암시적',
    'Part origin': '파트 원점', 'Projection point': '투영점', 'Parallel to line': '선에 평행', 'Dimension': '치수',
    'Up to next': '다음까지', 'Up to last': '마지막까지', 'Up to plane': '평면까지', 'Up to surface': '서피스까지',
    'Blind': '막힘', 'Up To Next': '다음까지', 'Up To Last': '마지막까지', 'Up To Plane': '평면까지', 'Up To Surface': '서피스까지',
    'Flat': '평평', 'V-Bottom (118°)': 'V 바닥 (118°)', 'Trimmed': '트림됨', 'Simple': '단순', 'Tapered': '테이퍼',
    'Counterbored': '카운터보어', 'Countersunk': '카운터싱크', 'Counterdrilled': '카운터드릴', 'Metric Thin Pitch': '미터 가는 나사',
    'Metric Thick Pitch (ISO)': '미터 보통 나사 (ISO)', 'Metric Thick Pitch': '미터 보통 나사', 'No Standard': '표준 없음',
    'Right-Threaded': '오른나사', 'Left-Threaded': '왼나사', 'Keep angle': '각도 유지', 'Pulling direction': '뽑는 방향',
    'Reference surface': '기준 서피스', 'From side': '옆에서', 'From top': '위에서', 'Ratio': '비율', 'Tangency': '접선',
    'Tangency then curvature': '접선 다음 곡률', 'Vertices': '꼭짓점', 'Minimal': '최소',
    'Intersecting with selected features': '고른 피처와 교차', 'Cubic': '3차', 'Linear': '선형', 'Length1/Angle': '길이1/각도',
    'Length1/Length2': '길이1/길이2', 'Constant': '일정', 'Variable': '가변', 'Instance(s) & Spacing': '인스턴스와 간격',
    'Instance(s) & Length': '인스턴스와 길이', 'Spacing & Length': '간격과 길이', 'Complete crown (360°)': '완전한 원 (360°)',
    'Instance(s) & Angular spacing': '인스턴스와 각도 간격', 'Instance(s) & Total angle': '인스턴스와 전체 각도',
    'Add (Union)': '더하기 (합)', 'Remove (Subtract)': '빼기 (차)', 'Direction, distance': '방향, 거리', 'Point to point': '점에서 점',
    'Coordinates (dx, dy, dz)': '좌표 (dx, dy, dz)', 'Coordinates': '좌표', 'On curve': '커브 위', 'On plane': '평면 위',
    'On surface': '서피스 위', 'Circle / Sphere center': '원 / 구 중심', 'Tangent on curve': '커브의 접점', 'Between': '사이',
    'Point-Point': '점-점', 'Point-Direction': '점-방향', 'Angle/Normal to curve': '커브에 각도/수직', 'Tangent to curve': '커브에 접함',
    'Bisecting': '이등분', 'Offset from plane': '평면에서 오프셋', 'Parallel through point': '점을 지나 평행',
    'Angle/Normal to plane': '평면에 각도/수직', 'Through three points': '세 점을 지남', 'Through two lines': '두 선을 지남',
    'Normal to curve': '커브에 수직', 'Tangent to surface': '서피스에 접함', 'Equation': '방정식', 'Normal': '수직',
    'Along a direction': '방향을 따라', 'Curve': '커브', 'Contour': '윤곽', 'None': '없음', 'Automatic': '자동', 'Manual': '수동',
    'Explicit': '명시적', 'With reference surface': '기준 서피스 사용', 'With two guide curves': '가이드 커브 둘 사용',
    'With pulling direction': '뽑는 방향 사용', 'Tangent': '접선', 'Curvature': '곡률',
    'Split (Cut Element 1 by Element 2)': '분할 (요소 1 을 요소 2 로 자름)', 'Trim (Mutual cut & join)': '트림 (서로 자르고 결합)',
    'Complete boundary': '전체 경계', 'Point continuity': '점 연속', 'Tangent continuity': '접선 연속', 'No propagation': '전파 없음',
    'Up to element': '요소까지', 'Chained': '직렬', 'Stacked': '병렬', 'Cartesian (H, V)': '직교 좌표 (H, V)',
    'Polar (Radius, Angle)': '극좌표 (반지름, 각도)', 'Instances & Spacing': '인스턴스와 간격', 'Instances & Length': '인스턴스와 길이',
    'Same': '같은 방향', 'Opposite': '반대 방향', 'Undefined': '정하지 않음', 'Drag along X': 'X 방향으로 끌기',
    'Drag along Y': 'Y 방향으로 끌기', 'Drag along Z': 'Z 방향으로 끌기', 'Drag along XY Plane': 'XY 평면에서 끌기',
    'Drag around X': 'X 둘레로 돌리기', 'Drag around Y': 'Y 둘레로 돌리기', 'Drag around Z': 'Z 둘레로 돌리기',
    'All levels': '모든 단계', 'First level': '첫째 단계', 'Constrained': '구속됨', 'Contact + Clash': '접촉 + 간섭',
    'Clearance + Contact + Clash': '틈새 + 접촉 + 간섭', 'Authorized Penetration': '허용 침투', 'Between (Exact)': '사이 (정확)',
    'Minimum distance': '최소 거리', 'Item (Radius/Area)': '항목 (반지름/면적)', 'Inertia (Volume/Mass/COG)': '관성 (부피/질량/무게중심)',
    'Third angle (3각법 - KS/ANSI)': '3각법 (KS/ANSI)', 'First angle (1각법 - ISO)': '1각법 (ISO)', 'Real': '실수', 'Integer': '정수',
    'Pixel Mode (PNG/JPG)': '픽셀 방식 (PNG/JPG)', 'Vector Mode (SVG/PDF)': '벡터 방식 (SVG/PDF)',
    'Video Recording (MP4)': '비디오 녹화 (MP4)', 'Millimeter (mm)': '밀리미터 (mm)', 'Meter (m)': '미터 (m)', 'Inch (in)': '인치 (in)',
    'Break Link': '링크 끊기', 'All Sketches in Part': '파트의 모든 스케치', 'All Hidden Elements': '숨긴 모든 요소',
    'All visible': '모두 보임', 'Part': '파트', 'Product': '프로덕트', 'Material': '소재', 'Process': '프로세스',
    // 표 머리·값
    'State': '상태', 'Name': '이름', 'Location': '위치', 'Action': '동작', 'Element': '요소', 'Link Type': '링크 유형',
    'Pointed Doc': '가리키는 문서', 'Status': '상태', 'Domain': '도메인', 'Length 1': '길이 1', 'Initial': '처음', 'Product 1': '프로덕트 1',
    'Product 2': '프로덕트 2', 'Value': '값', 'Parameter': '매개변수', 'Parent': '부모', 'Modified': '수정됨',
    '(Not saved)': '(저장 안 됨)', 'Synchronized': '동기화됨', 'Not synchronized': '동기화 안 됨', 'Import': '가져오기',
    'Context': '컨텍스트', 'Unused (Safe to delete)': '미사용 (지워도 됨)',
  };
  // 작업대 모듈이 더한 메뉴 항목
  Object.assign(KO, {
    'Import into this drawing': '이 도면으로 가져오기', 'Print (PDF)': '인쇄 (PDF)', 'Frame and Title Block': '도면 틀과 표제란',
    'Open 2D file (DXF·DWG·SVG)': '2D 파일 열기 (DXF·DWG·SVG)', 'Layers': '레이어',
    'Cylindrical Elongated Hole': '원호형 장공', 'Circle Using Coordinates': '좌표로 원 정의', 'Tri-Tangent Circle': '삼접원',
    'Three Point Arc Starting With Limits': '끝점 기준 3점 호', 'Connect': '연결 커브',
    'Parabola by Focus': '초점 포물선', 'Hyperbola by Focus': '초점 쌍곡선',
    'Infinite Line': '무한선', 'Bi-Tangent Line': '양접선', 'Bisecting Line': '이등분선', 'Line Normal To Curve': '곡선 법선',
    'Point Using Coordinates': '좌표로 점 정의', 'Point by Using Coordinates': '좌표로 점 정의', 'Equidistant Points': '등간격 점',
    'Intersection Point': '교차점', 'Projection Point': '투영점',
    'Contact Constraint': '접촉 구속', 'Fix Together': '함께 고정', 'Animate Constraint': '구속 애니메이션', 'Edit Multi-Constraint': '다중 치수 편집',
    'Existing Component With Positioning': '배치와 함께 부품 삽입', 'Replace Component': '부품 교체',
    'Graph Tree Reordering': '트리 순서 변경', 'Graph tree reordering': '트리 순서 변경',
    'Reuse Pattern': '패턴 재사용', 'Smart Move': '스마트 무브', 'Explode': '분해(Explode)',
    'Measure Between': '두 요소 간 거리 측정', 'Measure Inertia': '부피·질량 측정', 'Compute Clash': '간섭 검사',
    'Generate Dimensions': '자동 치수 생성', 'Generate Dimensions Step by Step': '단계별 자동 치수 생성',
    'Generate Balloons': '풍선 자동 생성', 'Bill of Material': '부품표(BOM)',
    'Welding Symbol': '용접 기호', 'Coordinate Dimensions': '좌표 치수', 'Thread Dimensions': '나사 치수', 'Chamfer Dimensions': '모따기 치수',
    'Radius Dimensions': '반지름 치수', 'Diameter Dimensions': '지름 치수', 'Instantiate 2D Component': '2D 컴포넌트 배치',
  });
  // 작업대 모듈(part.js·gsd.js·draft.js)이 창에 더한 줄 이름. 줄 이름 끝의 ':' 는 d() 가 떼고 찾는다.
  Object.assign(DK, {
    'Wall Offset': '벽 오프셋', 'Position X': '위치 X', 'Position Y': '위치 Y', 'Offset X': '오프셋 X', 'Height Z': '높이 Z',
    'Inner Radius': '안쪽 반지름', 'Outer Radius': '바깥쪽 반지름', 'Radial Offset': '반지름 방향 오프셋', 'Current Solid': '현재 솔리드',
    'Assemble': '어셈블', 'Add': '더하기', 'Remove': '빼기', 'Intersect': '교차', 'Union Trim': '유니온 트림', 'Remove Lump': '덩어리 제거',
    'From': '대상', 'To': '대상', 'After': '다음 위치', 'Operand Body': '연산 바디', 'To / After (Target)': '대상 / 다음 위치',
    'Angular Limits': '각도 한계', 'Center': '중심', 'Clockwise': '시계 방향', 'Counterclockwise': '반시계 방향',
    'Cutting elements': '자르는 요소', 'Element to cut': '잘릴 요소', 'Default (None)': '기본값 (없음)', 'Default (Origin)': '기본값 (원점)',
    'End radius': '끝 반지름', 'Start radius': '시작 반지름', 'Starting radius': '시작 반지름', 'Sphere radius': '구 반지름',
    'Extrusion Limits': '돌출 한계', 'Limit 1 Dimension': '한계 1 치수', 'Limit 2 Dimension': '한계 2 치수', 'Mirrored Extent': '대칭 범위',
    'Height': '높이', 'Revolutions': '회전 수', 'Taper Angle': '테이퍼 각도', 'Profile Wave': '프로파일 파형', 'Point 2': '점 2',
    'Through point and line': '점과 선 통과',
    'Rotation axis': '회전축', 'Through planar curve': '평면 곡선 통과', 'Mean through points': '점들의 평균 평면',
    'Add Point Before': '앞에 점 추가', 'Replace Point': '점 바꾸기', 'Move Up': '위로 이동', 'Move Down': '아래로 이동',
    'Ratio of curve length': '곡선 길이 비율', 'Circle / Sphere': '원 / 구', 'Surface': '서피스',
    'Cylinder Surface Definition': '원통 서피스 정의', 'Sphere Surface Definition': '구 서피스 정의',
    'Helix Curve Definition': '나선 곡선 정의', 'Spiral Curve Definition': '스파이럴 곡선 정의',
    'Spine Curve Definition': '스파인 커브 정의', 'Untrim Surface Definition': '트림 해제 정의',
    'Connect Checker Analysis': '연결 검사 분석', 'Near / Far Definition': '가까운 / 먼 요소 정의',
    'Sphere Limitations': '구 각도 한계', 'Parallel Start Angle': '위도 시작 각도', 'Parallel End Angle': '위도 끝 각도',
    'Meridian Start Angle': '경도 시작 각도', 'Meridian End Angle': '경도 끝 각도', 'Sphere axis': '구 중심축',
    'With end points': '양 끝점 포함', 'Also create normal planes': '수직 평면도 함께 만들기',
    'Close Polyline': '폴리라인 닫기', 'Reference Direction': '기준 방향', 'Extremum type': '극값 유형',
    'Min Radius': '최소 반지름', 'Max Radius': '최대 반지름', 'Min Angle': '최소 각도', 'Max Angle': '최대 각도',
    'Curve 1': '커브 1', 'Curve 2': '커브 2', 'Base Surface': '기준 서피스', 'Variation Direction': '변화 방향',
    'Start Offset': '시작 오프셋', 'End Offset': '끝 오프셋', 'Deviation': '허용 편차', 'Deviation Compare': '편차 비교',
    'Curve to smooth': '다듬을 커브', 'Maximum deviation': '최대 허용 편차', 'Smoothing passes': '다듬기 횟수',
    'Surface to untrim': '트림 해제할 서피스', 'Disassemble mode': '분해 방식',
    'Element to extract': '추출할 요소', 'Elements to extract': '추출할 요소 목록',
    'Complementary mode': '반대 영역(보수) 추출', 'Support 1': '지지 서피스 1', 'Support 2': '지지 서피스 2',
    'Support to remove': '제거할 지지 서피스', 'Start Radius': '시작 반지름', 'End Radius': '끝 반지름',
    'Start point': '시작점', 'End point': '끝점', 'Start Point': '시작점', 'End Point': '끝점',
    'Reference Axis': '기준 좌표계', 'Target Axis': '목표 좌표계', 'Multiple element': '복합 요소',
    'X Ratio': 'X 배율', 'Y Ratio': 'Y 배율', 'Z Ratio': 'Z 배율',
    'View Creation': '뷰 만들기', 'Frame and Title Block': '도면 틀과 표제란', 'Title Block': '표제란', 'Layout': '배치', 'Result': '결과',
    'Reference': '기준', 'Sheet': '시트', 'Views': '뷰', 'Text': '글자', 'Print': '인쇄', 'Save As': '다른 이름으로 저장',
    'Pages': '쪽 수', 'File': '파일', 'File name': '파일 이름', 'Save as type': '파일 형식', 'Format': '용지', 'Scale': '척도',
    'Orientation': '방향', 'Color': '색', 'Target': '대상', 'Projection': '투상법', '3D document': '3D 문서',
    'Dimensions and center lines': '치수와 중심선', 'Hidden lines': '숨은선', 'Isometric view': '등각 뷰',
    'Angle (deg)': '각도 (deg)', 'Height (mm)': '높이 (mm)', 'Layers': '레이어',
  });
  // 작업대 모듈이 메뉴와 창 양쪽에 쓰는 이름 (메뉴 사전과 창 사전에 함께 넣는다)
  (function (m) { for (const k in m) { if (!Object.prototype.hasOwnProperty.call(KO, k)) KO[k] = m[k]; if (!Object.prototype.hasOwnProperty.call(DK, k)) DK[k] = m[k]; } })({
    'Grid': '그리드', 'Snap to Point': '점에 스냅', 'Auto Constraint': '자동 구속', 'Exit workbench': '작업대 나가기', 'Reference Point': '기준점',
    'On surface': '서피스 위', 'Point-Point': '점-점', 'Tension': '장력', 'Guide': '가이드',
    'Activate Node': '노드 활성화', 'Deactivate Node': '노드 비활성화', 'Deactivate': '비활성화', 'Load Components': '컴포넌트 로드',
    'Unload Components': '컴포넌트 언로드', 'Unload/Load Components': '컴포넌트 언로드/로드', 'Manage Representations': '표현 관리',
    'Fast Multi Instantiation': '빠른 다중 인스턴스화', 'Generate Numbering': '번호 매기기', 'Product Data Filtering': '프로덕트 데이터 필터링',
    'Product Init': '프로덕트 초기화', 'Representations': '표현', 'Selective Load': '선택 로드', 'Open Sub-Tree': '하위 트리 열기',
    'Graph Tree Reordering': '트리 순서 바꾸기',
    'Direction X': '방향 X', 'Invert': '반전', 'Invert Definition': '반전 정의', 'To Invert': '반전할 요소', 'Loft': '로프트',
    'Other side / next element': '반대쪽 / 다음 요소', 'Other side / previous element': '반대쪽 / 이전 요소',
    'Center and radius': '중심과 반지름', 'Circle (Center and radius)': '원 (중심과 반지름)', 'Circle type': '원 유형',
    'Element 1': '요소 1', 'Element 2': '요소 2', 'Elements To Heal': '힐링할 요소', 'First curve': '첫째 곡선', 'Second curve': '둘째 곡선',
    'First support': '첫째 서포트', 'Second support': '둘째 서포트', 'First tension': '첫째 장력', 'Second tension': '둘째 장력',
    'Profile type': '프로파일 유형', 'Closing': '닫기 점', 'Align view': '뷰 정렬', 'Do not align view': '뷰 정렬 안 함',
    'Insert': '삽입',
    'Not verified': '확인 안 됨', 'Verified': '확인됨', 'Quick': '빠른', 'Angle Constraint': '각도 구속',
    'Contents': '내용', 'Hatching': '해칭', 'Section': '단면', 'View direction': '보는 방향', 'Datum Feature': '데이텀 피처',
    'Line Color': '선 색', 'Line Thickness': '선 굵기', 'View Scale': '뷰 척도', 'Aligned Dimension': '정렬 치수', 'Angle Dimension': '각도 치수',
    'Center (Chain) Line': '중심선 (일점쇄선)', 'Hidden (Dashed) Line': '숨은선 (파선)', 'Hidden / Visible Line': '숨은선 / 보이는 선',
    'Phantom (Two-dot Chain) Line': '가상선 (이점쇄선)', 'Reference Line (not printed)': '참조선 (인쇄 안 함)',
    'Thick Solid Line': '굵은 실선', 'Thin Solid Line': '가는 실선', 'Graphic Properties': '그래픽 속성', 'PDF Korean Font': 'PDF 한글 글꼴',
    'Inward': '안쪽으로', 'Outward': '바깥쪽으로', 'Radius variation': '반지름 변화', 'Starting Angle': '시작 각도', 'Way': '방향',
    'Angle & Pitch': '각도와 피치', 'Center and point': '중심과 점', 'Center point': '중심점', 'Circle Limitations': '원 범위',
    'Corner On Support': '서포트 위 코너', 'Corner Type': '코너 유형', 'Draft direction': '구배 방향', 'Limitation': '범위',
    'Line (With draft direction)': '선 (구배 방향 포함)', 'Reference direction': '기준 방향', 'Starting Point': '시작점',
    'Three points': '세 점', 'Whole Circle': '전체 원', 'Part Arc': '부분 호', 'Trim element 1': '요소 1 트림', 'Trim element 2': '요소 2 트림',
    'Trim elements': '요소 트림', 'Support face': '서포트 면', 'Point Using Coordinates': '좌표로 점',
    'Product Structure Tools': '프로덕트 구조 도구', 'MESH Integrated Control': 'MESH 통합 제어', 'Analysis Conditions': '해석 조건', 'Analysis File': '해석 파일', 'Mesh File': '메쉬 파일', 'Analysis Type': '해석 종류', 'Solve & Results': '풀기·결과', 'Analysis Workbench': '해석 작업대', 'Sketch tools': '스케치 도구', 'Undo/Redo': '실행 취소/다시 실행', 'View': '뷰',
    'Reframe On (Fit All)': '화면에 맞추기 (전체 보기)', 'Power Input': '파워 입력',
    'Offset section': '오프셋 단면',
    'Positioning': '위치 지정', 'Position': '위치', 'First component': '첫째 컴포넌트', 'Second component': '둘째 컴포넌트', 'First': '첫째', 'Second': '둘째',
    'Reference Elements': '참조 요소',
    'Edge': '모서리',
    'Cycle Closing': '순환 닫기',
    'Auto Closing': '자동 닫기',
    'Up': '위로',
    'Down': '아래로',
    'Clear': '모두 지우기',
    "Merge slot's ends": '슬롯 끝 합치기',
    'Object to sew': '꿰맬 요소',
    'Chordal Length': '현 길이',
    'Faces to fillet': '필렛할 면',
    'Face to remove': '지울 면',
    'Target face': '목표 면',
    'Replacing surface': '바꿀 서피스',
    'Positions Sketch': '스케치 위치 지정',
    'Lump face': '덩어리 면',
    'Keep only selected lump': '고른 덩어리만 남기기',
    'Thin Pocket Definition': '얇은 포켓 정의',
    'Pad (Thin)': '얇은 패드',
    'Pocket (Thin)': '얇은 포켓',
    'Default (Z Axis)': '기본 (Z 축)',
    'Axis type': '축 유형',
    'Plane 1': '평면 1',
    'Plane 2': '평면 2',
    'Corner radius': '코너 반지름',
    'CurveOffset3D': '3D 커브 오프셋',
    'Boundary & Tangents': '경계와 접선',
    'Passing / Tangent Intersection Point': '통과 / 접선 교차점',
    'Planes / Sections': '평면 / 단면',
    'Reverse Support 1 orientation': '지지면 1 방향 반전',
    'Reverse Support 2 orientation': '지지면 2 방향 반전',
    'Object to fillet': '필렛할 요소',
    'Support 1 / Surface': '지지면 1 / 서피스',
    'Face / Surface 1': '면 / 서피스 1',
    'Face / Surface 2': '면 / 서피스 2',
    'Reverse Face 1 normal': '면 1 법선 반전',
    'Reverse Face 2 normal': '면 2 법선 반전',
    'Reverse Support 1 normal': '지지면 1 법선 반전',
    'Reverse Support 2 normal': '지지면 2 법선 반전',
    'Distance X': 'X 거리',
    'Distance Y': 'Y 거리',
    'Distance Z': 'Z 거리',
    'Element & Axis System': '요소와 좌표계',
    'Ratios': '배율',
    'Selection mode': '선택 방식',
    'Reverse X': 'X 반전',
    'Reverse Y': 'Y 반전',
    'Reverse Z': 'Z 반전',
    'Assembly Symmetry': '어셈블리 대칭',
    'Assembly Add': '어셈블리 더하기',
    'Assembly Remove': '어셈블리 빼기',
    'Assembly Split': '어셈블리 분할',
    'Assembly Hole': '어셈블리 홀',
    'Assembly Pocket': '어셈블리 포켓',
    'Boolean Operation': '불리언 연산', 'Boolean': '불리언', 'Line 1': '선 1', 'Line 2': '선 2', 'Point 3': '점 3', 'Default (Middle)': '기본값 (가운데)',
    'Define Multi Instantiation': '다중 인스턴스화 정의', 'Multi Instantiation': '다중 인스턴스화', 'Coincidence Constraint': '일치 구속',
    'Offset Constraint': '오프셋 구속', 'Fix Component': '컴포넌트 고정', 'Update All': '모두 업데이트', 'Show All Components': '모든 컴포넌트 보이기',
    'Components': '컴포넌트', 'Drag along axis': '축을 따라 끌기', 'Constraint Properties': '구속 속성',
    'Project 3D Elements (All On Plane)': '3D 요소 투영 (평면 위 전부)', 'Visu 3D: Usual': '3D 보기: 보통', 'Visu 3D: Low Light': '3D 보기: 어둡게',
    'Visu 3D: No 3D Background': '3D 보기: 3D 배경 없음', 'Equal': '같음',
  });

  // 아이콘 풍선말에만 나오는 이름
  Object.assign(KO, {
    'Tangent Arc': '접호', 'Grid / Snap to Point': '격자 / 점에 스냅', 'Zebra': '얼룩말 줄무늬', 'Draft Analysis': '구배 분석',
    'Section View': '단면 뷰', 'Front': '정면 뷰', 'Top': '평면 뷰', 'Right': '우측 뷰', 'Dimension': '치수', 'Select': '선택', 'Component': '컴포넌트', 'Wireframe': '와이어프레임',
    'Centered Rect': '중심 직사각형', 'Part Design': 'Part Design',
    'Generative Shape Design': 'Generative Shape Design', 'Assembly Design': '어셈블리 디자인',
  });
  const KO_CI = {}; Object.keys(KO).forEach(k => { KO_CI[k.toLowerCase()] = KO[k]; });   // 대소문자만 다른 이름용

  const read = (k, d) => { try { return localStorage.getItem(k) || d; } catch (e) { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* 저장 못 해도 화면은 바뀜 */ } };
  const norm = v => (/^ko/i.test(String(v)) ? 'ko' : 'en');           // 'Korean'·'ko' → ko, 'English'·'Default' → en

  const L = {
    lang: norm(read(STORE, 'ko')),                                  // 처음 열면 한국어 (대표님 12/05). 고른 언어는 기억한다
    scope: ['titles', 'menus', 'all'].includes(read(STORE_SCOPE, 'all')) ? read(STORE_SCOPE, 'all') : 'all',
    TITLES, KO, DK,
    get ko() { return L.lang === 'ko'; },
    /** PC 설정 값 이름 ("English" / "Korean") */
    get settingName() { return L.ko ? 'Korean' : 'English'; },

    /** 메뉴 제목: 'File' → '파일(F)' (PC 와 같은 표기). 영어면 그대로 */
    title(name) { const t = TITLES[name]; return L.ko && t ? `${t[0]}(${t[1]})` : name; },

    /** 메뉴 항목: 'Pad...' → '패드...', 'Pad.1 object' → 'Pad.1 오브젝트'. 표에 없으면 영어 그대로 */
    t(label) {
      if (!L.ko || L.scope === 'titles' || typeof label !== 'string') return label;
      const m = /^([\s\S]*?)(\.\.\.)?( ✓)?$/.exec(label), base = m[1], dots = m[2] || '', chk = m[3] || '';
      { const ns = /^(\d+) selected$/.exec(base); if (ns) return ns[1] + '개 고름' + dots + chk; }   // '3 selected'
      if (dots && Object.prototype.hasOwnProperty.call(KO, base + dots)) return KO[base + dots] + chk;   // 'Text...' 처럼 점 붙은 꼴이 따로 있으면 그것 먼저
      if (Object.prototype.hasOwnProperty.call(KO, base)) return KO[base] + dots + chk;
      const o = /^(.+) object$/.exec(base);
      if (o) return o[1] + ' 오브젝트' + dots + chk;
      const s = /^(.+?)(\s{2,}\(.+\))$/.exec(base);                  // "Hide/Show  (숨기기)" 같은 덧붙임
      if (s && Object.prototype.hasOwnProperty.call(KO, s[1])) return KO[s[1]] + s[2] + dots + chk;
      const pre = /^([●✓　] ?)(.+)$/.exec(label);                      // '● Visu 3D: Usual' 처럼 앞에 표시가 붙은 항목
      if (pre) { const x = L.t(pre[2]); if (x !== pre[2]) return pre[1] + x; }
      const sw = /^(.+?)( (?:끄기|켜기))$/.exec(base);                 // 'Grid 끄기'
      if (sw) { const x = L.t(sw[1]); if (x !== sw[1]) return x + sw[2] + dots + chk; }
      const bi = /^([A-Za-z][^()가-힣]*?) \(([^()A-Za-z0-9]*[가-힣][^()A-Za-z0-9]*)\)$/.exec(base);   // 'Point (점)' 처럼 한글 풀이가 붙은 메뉴 항목 → 한글만
      if (bi) return bi[2] + dots + chk;
      const par = /^(.+?)( \(.+\))$/.exec(base);                    // 'Boolean (Part2 에)' 처럼 괄호 안에 이름이 든 항목 → 앞 낱말만 바꾼다
      if (par && Object.prototype.hasOwnProperty.call(KO, par[1])) return KO[par[1]] + par[2] + dots + chk;
      return label;
    },

    /** 한글 문장에 섞인 영어 이름을 바꾼다: 'Trim: 선 두 개를…' → '트림: 선 두 개를…' (상태줄, 창 아래 설명 글) */
    /** 메뉴 접근 글자 (PC 프로그램 assign_mnemonics 와 같은 규칙): 영어 이름의 첫 글자, 이미 쓰였으면 이름 안의 다음 글자, 없으면 숫자.
     *  영어 화면은 그 글자에 밑줄, 한국어 화면은 '패드(P)...' 처럼 뒤에 붙인다. 메뉴가 열린 동안 그 글자를 누르면 고른다 (keys.js) */
    letters(labels) {
      const used = [], out = [];
      labels.forEach(l => {
        const want = typeof l === 'object' && l ? l.key : null, name = typeof l === 'object' && l ? l.en : l;
        let pick = want && !used.includes(String(want).toUpperCase()) ? String(want).toUpperCase() : null;
        if (!pick && /^\d/.test(String(name || '')) && !used.includes(String(name)[0])) pick = String(name)[0];   // '2: Dotted'·'25 %' 처럼 숫자로 시작하면 그 숫자
        if (!pick) pick = [...String(name || '').replace(/\.\.\.$/, '').replace(/ ✓$/, '')].filter(c => /[A-Za-z]/.test(c)).map(c => c.toUpperCase()).find(c => !used.includes(c));
        if (!pick) pick = '123456789'.split('').find(c => !used.includes(c)) || '';
        used.push(pick); out.push(pick);
      });
      return out;
    },
    mnemonics(menu, src) {
      const rows = [...menu.querySelectorAll(':scope>.mi')];
      const ks = L.letters(rows.map((r, i) => ({ en: r.dataset.en || '', key: src[i] && src[i].key })));
      rows.forEach((r, i) => {
        const k = ks[i], lb = r.querySelector(':scope>.lb'); if (!k || !lb) return;
        r.dataset.key = k;
        r.querySelectorAll(':scope>.sc>u').forEach(u => u.parentNode.remove());      // index.html 의 key 표시는 글자 옆 표기로 대신한다
        const txt = lb.textContent, en = r.dataset.en || txt;
        if (L.ko) {
          const m = /^([\s\S]*?)(\.\.\.)?( ✓)?$/.exec(txt);
          lb.textContent = m[1] + '(' + k + ')' + (m[2] || '') + (m[3] || '');
        } else {
          const at = [...txt].findIndex(c => c.toUpperCase() === k && /[A-Za-z]/.test(c));
          const ch = [...txt];
          if (at >= 0) { lb.textContent = ''; lb.append(ch.slice(0, at).join('')); const u = document.createElement('u'); u.textContent = ch[at]; lb.append(u, ch.slice(at + 1).join('')); }
          else if (/^[0-9]$/.test(k) || !txt.includes(k)) lb.textContent = txt + ' (' + k + ')';
        }
        L.brand(lb);
      });
    },

    /** 아이콘 줄 수 단추 글: 아이콘 + '아이콘 줄 수 자동(3)' / 'Icon Columns Auto (3)'. 휴대폰 폭에서는 아이콘 + 'A1'·'2' 만 */
    tbcPaint() {
      const tc = document.getElementById('tbcsw'); if (!tc || !window.SWTbCols) return;
      const p = SWTbCols.get(), n = SWTbCols.cols(), narrow = innerWidth < 700, auto = p === 'auto';
      const val = auto ? (L.ko ? `자동(${n})` : `Auto (${n})`) : String(n);
      tc.textContent = '';
      const im = document.createElement('img'); im.src = 'icons/view_icon_cols.svg'; im.alt = ''; im.style.cssText = 'width:24px;height:24px;display:block';
      const sp = (t, css) => { const x = document.createElement('span'); x.textContent = t; if (css) x.style.cssText = css; return x; };
      const box = 'background:#2563eb;color:#fff;border-radius:4px;padding:1px 7px;min-width:12px;text-align:center';
      tc.append(im, ...(narrow ? [] : [sp(L.ko ? '아이콘 줄 수' : 'Icon Columns')]), sp(narrow ? (auto ? (L.ko ? '자동' : 'A') + n : val) : val, box));
      tc.title = L.ko ? `도구 막대 아이콘 줄 수: ${val} — 누를 때마다 자동 → 1 → 2 → 3 → 4 (보기 메뉴 아래쪽에서도 고를 수 있음)`
                      : `Toolbar icon columns: ${val} — click to cycle Auto → 1 → 2 → 3 → 4 (also at the bottom of the View menu)`;
      tc.setAttribute('aria-label', tc.title);
    },

    /** 영어 화면일 때 상태줄의 정해진 한글 안내를 영어로 (연속 탄젠시 선택 안내, 공통 디자인 V66) */
    msgEn(text) {
      if (L.ko || typeof text !== 'string') return text;
      let m = /^연속 탄젠시 선택: (.+?) 이어진 선 (\d+)개 \(직선 (\d+)·호 (\d+), ([\d.]+) mm(, 닫힘)?\) — 토막 하나만 고르려면 Alt\+클릭$/.exec(text);
      if (m) return `Tangent chain selected: ${m[1]} — ${m[2]} connected curves (${m[3]} lines, ${m[4]} arcs, ${m[5]} mm${m[6] ? ', closed' : ''}). Alt+click to pick a single segment`;
      m = /^연속 탄젠시 선택: (.+?) 연속선\.(\d+) \(모서리 토막 (\d+)개\) — 토막 하나만 고르려면 3D 에서 Alt\+클릭$/.exec(text);
      if (m) return `Tangent chain selected: ${m[1]} Chain.${m[2]} (${m[3]} edge segments). Alt+click in 3D to pick a single segment`;
      m = /^토막 하나 선택: (.+?) — 이어진 선 전체\(연속 탄젠시\)는 Alt 없이 클릭$/.exec(text);
      if (m) return `Single segment selected: ${m[1]}. Click without Alt to pick the whole tangent chain`;
      if (/^도구 막대 아이콘 줄 수: 자동/.test(text)) return 'Toolbar icon columns: Auto (phone 1, touch screen 2, PC · laptop 4)';   // V233.55
      m = /^도구 막대 아이콘 줄 수: (\d)줄로 고정$/.exec(text);
      if (m) return `Toolbar icon columns: fixed at ${m[1]}`;
      if (/^Mesh View: 켬/.test(text)) return 'Mesh View: on — display triangle edges shown';   // V233.98
      if (text === 'Mesh View: 끔') return 'Mesh View: off';
      return text;
    },

    mix(text) {
      if (!L.ko || L.scope !== 'all' || typeof text !== 'string' || !/[가-힣]/.test(text)) return text;
      const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
      const look = k => (has(DK, k) ? DK[k] : has(KO, k) ? KO[k] : null);
      if (/^[^가-힣]*\([^()]*[가-힣][^()]*\)(\.\.\.)?\s*$/.test(text)) return text;        // 'Flatness (평면도)' 처럼 이미 한글 풀이가 붙은 글은 그대로
      if (/^[가-힣][가-힣 ]*\([A-Za-z][A-Za-z ]*\)\s*$/.test(text)) return text;               // '글자 넣기 (Text)' 처럼 한글 뒤에 영어 이름을 붙인 제목도 그대로
      return text.replace(/(?<!Chrome\W?)\b[A-Z][A-Za-z]*(?:[ \-][A-Za-z]+)*\b(?!\.\w)/g, run => {   // 'Chrome·Edge' 같은 브라우저 이름은 그대로
        const w = run.split(' '); let out = [], i = 0;
        while (i < w.length) { let n = w.length, hit = null;
          for (; n > i; n--) { hit = look(w.slice(i, n).join(' ')); if (hit != null) break; }
          if (hit != null) { out.push('\u0001' + hit + '\u0002'); i = n; } else { out.push(w[i]); i++; } }
        return out.join(' ');
      }).replace(/\u0001([^\u0002]*)\u0002 (으로|로|은|는|을|를|이|가|과|와)(?=[\s,.)·]|$)/g, (m, word, j) => word + L.josa(word, j))   // 'Point 는' → '점은', 'Constraint 로' → '구속으로'
        .replace(/[\u0001\u0002]/g, '');
    },
    /** 한글 낱말 뒤 조사를 받침에 맞춘다: josa('점','는') → '은', josa('구속','로') → '으로' */
    josa(word, j) {
      const c = word.charCodeAt(word.length - 1), hang = c >= 0xAC00 && c <= 0xD7A3, jong = hang ? (c - 0xAC00) % 28 : -1;
      if (jong < 0) return ' ' + j;                                   // 한글로 끝나지 않으면 그대로 띄운다
      const has = jong > 0, rieul = jong === 8, pair = { '은': '는', '는': '는', '을': '를', '를': '를', '이': '가', '가': '가', '과': '와', '와': '와' };
      if (j === '로' || j === '으로') return has && !rieul ? '으로' : '로';
      const plain = pair[j]; if (!plain) return j;
      return has ? { '는': '은', '를': '을', '가': '이', '와': '과' }[plain] : plain;
    },

    /** 대화상자·풍선말 글자: 'Pad Definition' → '패드 정의', 'Pad  (Ctrl+Alt+P)' → '패드  (Ctrl+Alt+P)' */
    d(text) {
      if (!L.ko || L.scope !== 'all' || typeof text !== 'string') return text;
      const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
      const one = t => {
        if (has(DK, t)) return DK[t];
        { const ns = /^(\d+) selected$/.exec(t); if (ns) return ns[1] + '개 고름'; }
        const m = /^([\s\S]*?)(\.\.\.)?$/.exec(t), b = m[1], dots = m[2] || '';
        if (has(KO, b)) return KO[b] + dots;
        if (has(KO_CI, b.toLowerCase())) return KO_CI[b.toLowerCase()] + dots;
        const def = /^(.+) Definition$/.exec(t);
        if (def) { const x = one(def[1]); if (x !== def[1]) return x + ' 정의'; }
        const col = /^(.+?)(\s*:)$/.exec(t);                         // 'From:' 처럼 ':' 로 끝나는 줄 이름
        if (col) { const x = one(col[1]); if (x !== col[1]) return x + col[2]; }
        return t;
      };
      if (/^[A-Z][^>가-힣]* > [^가-힣]+$/.test(text)) {                // 메뉴 경로 안내: 'Insert > Dress-Up Features > Remove Face...'
        const parts = text.split(' > '), tr = parts.map(x => L.t(x));
        if (tr.some((x, i) => x !== parts[i])) return tr.map(x => x.replace(/\(([A-Z])\)$/, '')).join(' > ');
      }
      const tip = /^(.+?)(\s{2,}\(.+\))$/.exec(text);                 // 아이콘 풍선말: 이름 + 두 칸 + (단축키)
      if (tip) return one(tip[1]) + tip[2];
      const nm = /^(.+?)( — .+)$/.exec(text);                         // 엔진이 연 창 제목: 'Pad Definition — Pad.1' → 앞쪽만 바꾼다
      const r = nm && one(text) === text ? one(nm[1]) + nm[2] : one(text);
      if (r === text && /Star CAD Craft/.test(text)) return L.mix(text.replace(/Star CAD Craft/g, '스타 CAD 크래프트'));   // 프로그램 이름 (대표님 12/02)
      return r === text ? L.mix(text) : r;
    },
    /** 영어 이름 'Star CAD Craft' 의 works 를 조금 투명하게 (대표님 12/02). 메뉴 줄처럼 매번 새로 그리는 곳에만 쓴다 */
    brand(el) {
      if (!el || L.ko) return;
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), hits = [];
      while (w.nextNode()) if (/Starworks/.test(w.currentNode.nodeValue) && !(w.currentNode.parentNode.classList || { contains() {} }).contains('swworks')) hits.push(w.currentNode);
      hits.forEach(t => { const parts = t.nodeValue.split('Starworks'), f = document.createDocumentFragment();
        parts.forEach((x, i) => { if (i) { f.append('Star'); const sp = document.createElement('span'); sp.className = 'swworks'; sp.style.opacity = '.65'; sp.textContent = 'works'; f.append(sp); } if (x) f.append(x); });
        t.parentNode.replaceChild(f, t); });
    },

    set(lang, opt) {
      const v = norm(lang);
      if (v === L.lang && !(opt && opt.force)) return;
      L.lang = v; write(STORE, v);
      document.documentElement.lang = v;
      redraw();
      dispatchEvent(new CustomEvent('sw-lang', { detail: { lang: v, setting: L.settingName } }));
      if (!(opt && opt.silent)) { if (typeof say === 'function') say(v === 'ko' ? '메뉴 언어: 한국어' : 'Menu language: English'); }
    },
    toggle() { L.set(L.ko ? 'en' : 'ko'); },
    setScope(s) { L.scope = ['titles', 'menus', 'all'].includes(s) ? s : 'all'; write(STORE_SCOPE, L.scope); redraw(); },

    /** 표에 없는 이름 찾기 (점검용): SWLang.missing(CAT.menus) */
    missing(menus) {
      const out = new Set(), walk = a => (a || []).forEach(it => {
        if (it.sep) return;
        const b = it.label.replace(/ ✓$/, '').replace(/\.\.\.$/, '');
        if (!Object.prototype.hasOwnProperty.call(KO, b) && !/ object$/.test(b)) out.add(b);
        walk(it.children);
      });
      Object.values(menus || {}).forEach(v => Array.isArray(v) ? walk(v) : Object.values(v).forEach(walk));
      return [...out];
    },
  };
  window.SWLang = L;

  // ── 화면에 붙이기. index.html 을 고치지 않고 전역 함수 bars·popMenu 를 감싼다 (bridge.js 와 같은 방식).
  //    index.html 이 SWLang.t / SWLang.title 을 직접 부르게 바뀌면 아래 두 감싸기는 지워도 된다.
  function relabel() {
    const mb = document.getElementById('menubar'); if (!mb) return;
    let last = null;
    mb.querySelectorAll('.mbtn[data-m]').forEach(b => {
      const t = TITLES[b.dataset.m], name = L.title(b.dataset.m); b.dataset.key = t ? t[1] : '';
      if (!L.ko && t && name.indexOf(t[1]) >= 0) { const i = name.indexOf(t[1]); b.textContent = ''; const u = document.createElement('u'); u.textContent = t[1]; b.append(name.slice(0, i), u, name.slice(i + 1)); }
      else b.textContent = name;
      last = b; });
    let sw = document.getElementById('langsw');
    if (!sw) {
      sw = document.createElement('button'); sw.id = 'langsw'; sw.className = 'mbtn tool';
      sw.onclick = e => { e.stopPropagation(); L.toggle(); };
    }
    // 언어 단추: 크게, 지구본 + 'Language 한국어 | English' (대표님 12/05 "아이콘을 최대한 키워, 다른 사람도 잘 보게"). 지금 언어를 진하게
    sw.textContent = '';
    sw.style.cssText = 'display:inline-flex;align-items:center;gap:6px;font-size:15px;font-weight:600;padding:5px 12px;margin-left:10px;border:2px solid #2563eb;border-radius:6px;background:#eff6ff;color:#1e3a8a;line-height:1.2';
    const mk = (t, css) => { const x = document.createElement('span'); x.textContent = t; if (css) x.style.cssText = css; return x; };
    const on = 'background:#2563eb;color:#fff;border-radius:4px;padding:1px 7px', off = 'opacity:.6;padding:1px 3px';
    const narrow = innerWidth < 700;                                // 휴대폰: 메뉴 막대가 옆으로 밀리므로 맨 앞에 둔다
    sw.append(mk('\uD83C\uDF10', 'font-size:20px;line-height:1'), ...(narrow ? [] : [mk('Language')]), mk('한국어', L.ko ? on : off), mk('English', L.ko ? off : on));
    if (narrow) { sw.style.marginLeft = '0'; sw.style.marginRight = '6px'; sw.style.flex = 'none'; }
    sw.title = 'Language / 언어: 한국어 ↔ English';
    sw.setAttribute('aria-label', sw.title);
    if (narrow) { if (mb.firstElementChild !== sw) mb.prepend(sw); }
    else if (last && sw.previousElementSibling !== last) last.after(sw);   // Help 바로 옆 (PC 와 같은 자리)
    // V233.55 대표님 12/16 "한글-영어 옆에도 아이콘 줄 수 바꾸는 아이콘": 누를 때마다 자동 → 1 → 2 → 3 → 자동. 지금 값을 글로 보임
    let tc = document.getElementById('tbcsw');
    if (!tc) {
      tc = document.createElement('button'); tc.id = 'tbcsw'; tc.className = 'mbtn tool';
      tc.onclick = e => { e.stopPropagation(); if (window.SWTbCols) { SWTbCols.cycle(); L.tbcPaint(); } };
      window.addEventListener('swtbcols', () => L.tbcPaint());
      window.addEventListener('resize', () => L.tbcPaint());
    }
    tc.style.cssText = 'display:inline-flex;align-items:center;gap:5px;font-size:14px;font-weight:600;padding:3px 9px 3px 5px;margin-left:6px;border:2px solid #2563eb;border-radius:6px;background:#eff6ff;color:#1e3a8a;line-height:1.2;flex:none';
    if (narrow) tc.style.marginLeft = '0', tc.style.marginRight = '6px';
    if (sw.nextElementSibling !== tc) sw.after(tc);
    L.tbcPaint();
    // 도구 묶음 손잡이: 풍선말 '이름 — 끌어서 옮기기…' 와 떼어 놓았을 때의 제목. 영어 원문은 data-en 에 둔다(index.html 이 달아 주면 그것을 쓴다)
    document.querySelectorAll('.tg > .tgx').forEach(x => { if (!x.dataset.en) x.dataset.en = x.title; x.title = L.ko ? L.d(x.dataset.en) : x.dataset.en; });   // 도구 묶음 닫기 × 풍선말
    document.querySelectorAll('.tg > .grip').forEach(gp => {
      const cut = gp.title.indexOf(' — '), en = gp.dataset.en || (cut > 0 ? gp.title.slice(0, cut) : gp.textContent.trim()); if (!en) return;
      gp.dataset.en = en; const tr = L.d(en) !== en ? L.d(en) : L.t(en), rest = cut > 0 ? gp.title.slice(cut) : '';
      if (rest) gp.title = tr + rest;
      if (gp.textContent.trim()) gp.textContent = tr;
    });
  }
  function redraw() {
    if (typeof window.closeMenus === 'function') window.closeMenus();
    if (typeof window.bars === 'function') window.bars(); else relabel();
    paintAll();
  }
  // 다른 파일이 한글 섞어 적은 고정 메뉴 글 → 영어 원문 (영어 화면에서도 영어로 나오게). 한국어 짝은 KO 에 있다
  const SRC_EN = {
    'STEP (.stp) — CATIA 등 다른 CAD용': 'STEP (.stp) — for CATIA and other CAD',
    '3MF (.3mf) — 3D 프린팅용 (색·mm·부품별)': '3MF (.3mf) — for 3D printing (colour, mm, parts)',
    'CATIA 매크로 (.catvbs) — 시험': 'CATIA Macro (.catvbs) — Test',
  };
  const srcEn = l => (Object.prototype.hasOwnProperty.call(SRC_EN, l) ? SRC_EN[l] : l);
  const trItems = items => (items || []).map(it => { if (!(it && !it.sep && typeof it.label === 'string')) return it; const en = it.en || srcEn(it.label); return Object.assign({}, it, { en, label: L.t(en) }); });

  function install() {
    if (typeof window.bars === 'function' && !window.bars._lang) {
      const bars0 = window.bars;
      window.bars = function () { const r = bars0.apply(this, arguments); relabel(); return r; };
      window.bars._lang = true;
    }
    if (typeof window.popMenu === 'function' && !window.popMenu._lang) {
      const pop0 = window.popMenu;
      window.popMenu = function (items, x, y, parent) {
        const out = pop0.call(this, trItems(items), x, y, parent);
        // 영어 원문을 data-en 으로 남긴다 (part.js 등이 누른 항목을 영어 이름으로 알아보게). 줄(.mi)과 글자(.lb) 양쪽에 둔다.
        try {
          const m = parent ? parent.querySelector(':scope>.menu') : [...document.querySelectorAll('#layer>.menu.root')].pop();
          const src = (items || []).filter(it => it && !it.sep);
          if (m) m.querySelectorAll(':scope>.mi').forEach((r, i) => {
            const en = src[i] && src[i].label; if (typeof en !== 'string') return;
            r.dataset.en = en; const lb = r.querySelector(':scope>.lb'); if (lb) lb.dataset.en = en;
          });
          if (m) L.mnemonics(m, src);
        } catch (e) {}
        return out;
      };
      window.popMenu._lang = true;
    }
    document.documentElement.lang = L.lang;
    relabel();
    watch();
  }

  // ── 대화상자와 풍선말: 그려진 글자 마디를 찾아 바꿔 입힌다. 원래 글자를 기억해 두어 영어로 되돌린다.
  const ORIG = new WeakMap(), LAST = new WeakMap();
  const SKIP = '.rv, .cat, pre, code, script, style';                 // 검토 정보·목록·코드는 그대로
  function paint(root) {
    if (!root) return;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const p = n.parentElement; if (!p || p.closest(SKIP)) continue;
      if (!ORIG.has(n) || LAST.get(n) !== n.nodeValue) ORIG.set(n, n.nodeValue);   // 화면 쪽이 새로 쓴 글자면 그것이 원본
      const o = ORIG.get(n), core = o.trim(); if (!core) continue;
      const tr = L.d(core), want = tr === core ? o : o.replace(core, tr);
      if (p.tagName === 'OPTION' && !p.hasAttribute('value')) p.value = core;        // 고른 값은 영어 그대로 전달
      if (p.dataset.en !== core && p.childElementCount <= 1 && p.textContent.trim() === n.nodeValue.trim()) p.dataset.en = core;   // 영어 원문을 남긴다 (다른 모듈은 dataset.en 을 먼저 읽는다)
      if (n.nodeValue !== want) n.nodeValue = want;
      LAST.set(n, want);
    }
  }
  // 선택 칸(읽기 전용 input.selection)의 글자: 'No selection' → '선택 없음'. 영어 원문은 data-en 에 둔다
  function paintInputs(root) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll('input.selection').forEach(i => {
      const v = i.value; if (!v) return;
      if (i.dataset.ko !== v) i.dataset.en = v;                       // 화면 쪽이 새로 쓴 값이면 그것이 원본
      const want = L.ko ? L.d(i.dataset.en) : i.dataset.en;
      if (v !== want) i.value = want;
      if (L.ko) i.dataset.ko = want; else delete i.dataset.ko;
    });
  }
  function paintAll() { document.querySelectorAll('.dlg').forEach(paintInputs); document.querySelectorAll('.dlg').forEach(paint); paint(document.getElementById('tip')); paint(document.getElementById('msg')); }
  let queued = false;
  const queue = () => { if (queued) return; queued = true; Promise.resolve().then(() => { queued = false; paintAll(); }); };
  function watch() {
    new MutationObserver(ms => {
      for (const m of ms) {
        const t = m.target.nodeType === 1 ? m.target : m.target.parentElement;
        if (t && (t.id === 'tip' || t.id === 'msg' || t.id === 'layer' || t.closest('.dlg'))) return queue();
        for (const a of m.addedNodes) if (a.nodeType === 1 && (a.matches('.dlg') || a.querySelector('.dlg'))) return queue();
      }
    }).observe(document.body, { childList: true, subtree: true });
    paintAll();
  }

  // ── Alt+글자로 메뉴 열기 (PC 의 Alt 글자 메뉴와 같은 글자). Alt+S 는 index.html 이 이미 처리한다
  addEventListener('keydown', e => {
    if (!e.altKey || e.ctrlKey || e.shiftKey || e.metaKey || e.defaultPrevented) return;
    if (e.target && e.target.matches && e.target.matches('input,select,textarea')) return;
    const ch = (e.code || '').replace(/^Key/, '');
    if (ch === 'S' || ch.length !== 1) return;
    const name = Object.keys(TITLES).find(n => TITLES[n][1] === ch); if (!name) return;
    const b = document.querySelector('#menubar .mbtn[data-m="' + name + '"]'); if (!b) return;
    e.preventDefault(); b.click();
  });

  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', install); else install();
})();
