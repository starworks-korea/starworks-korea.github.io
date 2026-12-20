"""로봇 끝단 드라이버 브래킷 (EPSON T6-B602S) — 모델 정의. 단위 mm, Z 위, X 드라이버 쪽, +Y D컷 쪽."""
import math, cadquery as cq
V = cq.Vector
L = 218.0          # 축–드라이버 중심거리 (끝 구멍 여유 12 가정)
E_END = 12.0       # 판 끝 ~ 첫 구멍 중심 (가정)
GAP = 2.0          # 블록 사이 틈
BW, BT, BH = 74.0, 28.0, 30.0
PITCH = 58.0
R_BORE = 10.15

def box(x0, y0, z0, dx, dy, dz): return cq.Solid.makeBox(dx, dy, dz, V(x0, y0, z0))
def cyl(r, h, p, d): return cq.Solid.makeCylinder(r, h, V(*p), V(*d))

def block_blank():
    b = box(-BW/2, 0, 0, BW, BT, BH)
    for x in (-PITCH/2, PITCH/2):
        b = b.cut(cyl(4.3, BT + 2, (x, -1, BH/2), (0, 1, 0)))
    return b

def shaft_block(nut=False):
    b = block_blank()
    b = b.cut(cyl(R_BORE, BH + 2, (0, -GAP/2, -1), (0, 0, 1)))
    b = b.cut(cq.Solid.makeCone(R_BORE + 0.8, R_BORE, 0.8, V(0, -GAP/2, BH), V(0, 0, -1)))
    if nut:
        b = b.cut(cyl(4.3, BT + 2, (0, 0, BH/2), (0, 1, 0)))
        b = b.cut(box(-7.3, BT - 6.3, BH/2 - 7.3, 14.6, 6.3 + 1, 14.6))
    return b.clean()

def v_block():
    b = block_blank()
    prof = cq.Workplane("XY").polyline([(-21, -0.01), (-4.5, 10), (4.5, 10), (21, -0.01)]).close().extrude(BH + 2).translate((0, 0, -1)).val()
    return b.cut(prof).clean()

def plate(center_hole=False):
    p = box(0, 0, 0, 300, 6, 30)
    xs = [E_END, E_END + PITCH, E_END + L, E_END + L + PITCH]
    for x in xs: p = p.cut(cyl(4.25, 8, (x, -1, 15), (0, 1, 0)))
    if center_hole: p = p.cut(cyl(4.5, 8, (E_END + PITCH/2, -1, 15), (0, 1, 0)))
    return p.clean()

def bolt(length):   # 머리 z −8..0, 몸통 z 0..length
    return cyl(6.5, 8, (0, 0, -8), (0, 0, 1)).fuse(cyl(4.0, length, (0, 0, 0), (0, 0, 1))).clean()
def hex_nut():
    h = cq.Workplane("XY").polygon(6, 13 / math.cos(math.radians(30))).extrude(6.5).val()
    return h.cut(cyl(4.0, 8, (0, 0, -1), (0, 0, 1)))
def washer(): return cyl(8.0, 1.6, (0, 0, 0), (0, 0, 1)).cut(cyl(4.2, 3, (0, 0, -1), (0, 0, 1)))
def sq_nut(): return box(-7, -7, 0, 14, 14, 6).cut(cyl(4.0, 8, (0, 0, -1), (0, 0, 1)))

def ref_shaft():
    s = cyl(10, 30, (0, 0, 0), (0, 0, 1)).cut(box(-10, 9, 10, 20, 2, 10))      # D컷 1 mm, 끝에서 10~20
    s = s.fuse(cyl(20, 15, (0, 0, 30), (0, 0, 1))).fuse(cyl(10, 47, (0, 0, 45), (0, 0, 1)))
    return s.cut(cyl(7, 100, (0, 0, -1), (0, 0, 1))).clean()
def ref_driver():
    segs = [(3, -108, -90), (7, -90, -75), (13, -75, -50), (15, -50, -8), (16.5, -8, -2), (11, -2, 32),
            (17, 32, 110), (19, 110, 170), (7, 170, 185)]
    s = None
    for r, z0, z1 in segs:
        c = cyl(r, z1 - z0, (L, 0, z0), (0, 0, 1)); s = c if s is None else s.fuse(c)
    return s.clean()

def T(x, y, z): return cq.Location(V(x, y, z))
def R(ax, ang): return cq.Location(V(0, 0, 0), V(*ax), ang)
TO_PY = R((1, 0, 0), -90)   # 부품 +Z → 조립 +Y
TO_NY = R((1, 0, 0), 90)    # 부품 +Z → 조립 −Y
FLIP = R((0, 0, 1), 180)

# (품번, 한글 품명, 재질, 공정, 구분, 색, 밀도 kg/m3, 형상, [위치...], 상위)
PRD = "PRD-M0001_DRIVER-BRKT-T6B_A"
S1, S2 = "SUB-MFX01_SHAFT-CLAMP_A", "SUB-MFX02_DRIVER-CLAMP_A"
ybolt = -35 - 1.6
bolt_x = [-29, 29, L - 29, L + 29]
PARTS = [
 dict(no="PRT-PHD01_SHAFT-BLOCK-NUT_A", kr="축 블록 (너트 포켓)", mat="PLA", prc="3DP-FDM", kind="MAKE", col="#e07b39", rho=1240, shape=shaft_block(True), locs=[T(0, 1, 0)], parent=S1),
 dict(no="PRT-PHD02_SHAFT-BLOCK_A", kr="축 블록", mat="PLA", prc="3DP-FDM", kind="MAKE", col="#f2b134", rho=1240, shape=shaft_block(False), locs=[T(0, -1, 0) * FLIP], parent=S1),
 dict(no="PRT-BNT02_SQ-NUT-M8_A", kr="사각 너트 M8", mat="SUS304", prc="-", kind="BUY", col="#c0392b", rho=7930, shape=sq_nut(), locs=[T(0, 22.85, 15) * TO_PY], parent=S1),
 dict(no="PRT-BBT02_ISO4762-M8X30_A", kr="고정 볼트 M8×30", mat="SUS304", prc="-", kind="BUY", col="#7d4fa3", rho=7930, shape=bolt(30), locs=[T(0, 39, 15) * TO_NY], parent=S1),
 dict(no="PRT-PHD03_V-BLOCK_A", kr="V블록 (기존)", mat="PLA", prc="3DP-FDM", kind="MAKE", col="#2a9d8f", rho=1240, shape=v_block(), locs=[T(L, 1, 0), T(L, -1, 0) * FLIP], parent=S2),
 dict(no="PRT-CLM01_ARM-PLT-5H_A", kr="탄소판 (구멍 5)", mat="CFRP-T700-EP", prc="CFRP-LAYUP", kind="MAKE", col="#3a3f45", rho=1550, shape=plate(True), locs=[T(-29 - E_END, 29, 0)], parent=PRD),
 dict(no="PRT-CLM02_ARM-PLT-4H_A", kr="탄소판 (구멍 4)", mat="CFRP-T700-EP", prc="CFRP-LAYUP", kind="MAKE", col="#5a6068", rho=1550, shape=plate(False), locs=[T(-29 - E_END, -35, 0)], parent=PRD),
 dict(no="PRT-BBT01_ISO4762-M8X85_A", kr="렌치볼트 M8×85", mat="SUS304", prc="-", kind="BUY", col="#3b6fb6", rho=7930, shape=bolt(85), locs=[T(x, ybolt, 15) * TO_PY for x in bolt_x], parent=PRD),
 dict(no="PRT-BNT01_HEX-NUT-M8_A", kr="육각 너트 M8", mat="SUS304", prc="-", kind="BUY", col="#7fb2e5", rho=7930, shape=hex_nut(), locs=[T(x, 36.6, 15) * TO_PY for x in bolt_x], parent=PRD),
 dict(no="PRT-BWS01_WASHER-M8_A", kr="평와셔 M8", mat="SUS304", prc="-", kind="BUY", col="#b9c6d8", rho=7930, shape=washer(), locs=[T(x, y, 15) * TO_PY for x in bolt_x for y in (ybolt, 35)], parent=PRD),
]
REFS = [
 dict(no="REF-RSH01_T6B-SHAFT_A", kr="로봇 축 (상대품)", mat="-", prc="-", kind="REF", col="#d9dde2", rho=7850, shape=ref_shaft(), locs=[T(0, 0, 0)], parent=None),
 dict(no="REF-RMT01_E-DRIVER_A", kr="전동 드라이버 (상대품)", mat="-", prc="-", kind="REF", col="#a9c4de", rho=0, shape=ref_driver(), locs=[T(0, 0, 0)], parent=None),
]
def located(include_ref=True):
    out = []
    for p in PARTS + (REFS if include_ref else []):
        for i, loc in enumerate(p["locs"]): out.append((p, i, p["shape"].moved(loc)))
    return out
