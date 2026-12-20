import sys, json, math, numpy as np
sys.path.insert(0, "/tmp/work/scripts")
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt, koreanize_matplotlib
from matplotlib.patches import Rectangle
import cadquery as cq, model as M
out = sys.argv[1]; bomj = json.load(open(f"{out}/bom.json"))
def rgb(h): return np.array([int(h[i:i+2], 16) / 255 for i in (1, 3, 5)])
BIG = 2000.0
def cutbox(kind):
    if kind == "x<=0": return cq.Solid.makeBox(BIG, 2*BIG, 2*BIG, cq.Vector(-BIG, -BIG, -BIG))
    if kind == "z<=15": return cq.Solid.makeBox(2*BIG, 2*BIG, BIG, cq.Vector(-BIG, -BIG, 15 - BIG))
def meshes(cut=None, include_ref=True):
    res = []
    for p, i, s in M.located(include_ref):
        if cut is not None:
            s = s.intersect(cutbox(cut))
            if s.Volume() < 1e-6: continue
        v, t = s.tessellate(0.04, 0.15)
        if not t: continue
        res.append((p["no"], rgb(p["col"]), np.array([[a.x, a.y, a.z] for a in v]), np.array(t)))
    return res
def render(ms, r, u, f, ext, ppm, ss=2):
    r, u, f = [np.array(a, float) / np.linalg.norm(a) for a in (r, u, f)]
    umin, umax, vmin, vmax = ext; k = ppm * ss
    W = int(round((umax - umin) * k)); H = int(round((vmax - vmin) * k))
    zb = np.full((H, W), np.inf); idb = -np.ones((H, W), int); nb = np.zeros((H, W, 3)); cb = np.ones((H, W, 3))
    light = -f + 0.45 * u - 0.35 * r; light /= np.linalg.norm(light)
    ids = {}
    for no, col, Vv, Tt in ms:
        pid = ids.setdefault(no, len(ids))
        X = (Vv @ r - umin) * k; Y = (vmax - Vv @ u) * k; Z = Vv @ f
        A, B, C = Vv[Tt[:, 0]], Vv[Tt[:, 1]], Vv[Tt[:, 2]]
        N = np.cross(B - A, C - A); ln = np.linalg.norm(N, axis=1); ok = ln > 1e-12
        N[ok] /= ln[ok][:, None]; N[(N @ f) > 0] *= -1
        for ti in np.nonzero(ok)[0]:
            a, b, c = Tt[ti]
            x0, x1 = max(int(math.floor(min(X[a], X[b], X[c]))), 0), min(int(math.ceil(max(X[a], X[b], X[c]))), W - 1)
            y0, y1 = max(int(math.floor(min(Y[a], Y[b], Y[c]))), 0), min(int(math.ceil(max(Y[a], Y[b], Y[c]))), H - 1)
            if x1 < x0 or y1 < y0: continue
            gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
            den = (Y[b] - Y[c]) * (X[a] - X[c]) + (X[c] - X[b]) * (Y[a] - Y[c])
            if abs(den) < 1e-12: continue
            w0 = ((Y[b] - Y[c]) * (gx - X[c]) + (X[c] - X[b]) * (gy - Y[c])) / den
            w1 = ((Y[c] - Y[a]) * (gx - X[c]) + (X[a] - X[c]) * (gy - Y[c])) / den
            w2 = 1 - w0 - w1
            m = (w0 >= -1e-6) & (w1 >= -1e-6) & (w2 >= -1e-6)
            if not m.any(): continue
            z = w0 * Z[a] + w1 * Z[b] + w2 * Z[c]
            sub = zb[y0:y1 + 1, x0:x1 + 1]; m &= z < sub - 1e-6
            if not m.any(): continue
            sub[m] = z[m]; idb[y0:y1 + 1, x0:x1 + 1][m] = pid; nb[y0:y1 + 1, x0:x1 + 1][m] = N[ti]
            sh = 0.50 + 0.50 * max(0.0, float(N[ti] @ light))
            cb[y0:y1 + 1, x0:x1 + 1][m] = np.clip(col * sh + 0.06, 0, 1)
    e = np.zeros((H, W), bool); zz = np.where(np.isfinite(zb), zb, 1e6)
    for ax in (0, 1):
        d_id = np.diff(idb, axis=ax) != 0; d_z = np.abs(np.diff(zz, axis=ax)) > 1.2
        n1 = nb[1:, :] if ax == 0 else nb[:, 1:]; n0 = nb[:-1, :] if ax == 0 else nb[:, :-1]
        d_n = ((n1 * n0).sum(-1) < 0.72) & (np.diff(idb, axis=ax) == 0) & ((idb[1:, :] if ax == 0 else idb[:, 1:]) >= 0)
        m = d_id | d_z | d_n
        if ax == 0: e[1:, :] |= m; e[:-1, :] |= m
        else: e[:, 1:] |= m; e[:, :-1] |= m
    cb[e] = 0.10
    img = cb.reshape(H // ss, ss, W // ss, ss, 3).mean(axis=(1, 3)) if H % ss == 0 and W % ss == 0 else cb
    return img
t0 = __import__("time").time()
full = meshes(); sec_x = meshes("x<=0"); sec_z = meshes("z<=15")
X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)
EXT_F = (-50, 270, -112, 190); EXT_T = (-50, 270, -50, 54); EXT_S = (-50, 54, -10, 100); EXT_D = (-50, 50, -49, 55)
img_f = render(full, X, Z, (0, 1, 0), EXT_F, 6)
img_t = render(full, X, Y, (0, 0, -1), EXT_T, 6)
img_s = render(sec_x, Y, Z, (-1, 0, 0), EXT_S, 6)
img_d = render(sec_z, X, Y, (0, 0, -1), EXT_D, 12)
fi = np.array([1, 1, -1.0]); ri = np.cross(fi, Z); ui = np.cross(ri, fi)
ri = ri / np.linalg.norm(ri); ui = ui / np.linalg.norm(ui)
allv = np.vstack([m[2] for m in full]); pu, pv = allv @ ri, allv @ ui
EXT_I = (pu.min() - 6, pu.max() + 6, pv.min() - 6, pv.max() + 6)
img_i = render(full, ri, ui, fi, EXT_I, 5)
print("렌더 시간 %.0f s" % (__import__("time").time() - t0), img_f.shape, img_i.shape)
for n, im in (("정면", img_f), ("상면", img_t), ("측면단면", img_s), ("상세단면", img_d), ("등각", img_i)):
    plt.imsave(f"{out}/뷰_{n}.png", np.clip(im, 0, 1))

# ---------------- 시트 합성 (A3 가로) ----------------
SW, SH = 420.0, 297.0
fig = plt.figure(figsize=(SW / 25.4, SH / 25.4))
bg = fig.add_axes([0, 0, 1, 1]); bg.set_xlim(0, SW); bg.set_ylim(0, SH); bg.axis("off")
bg.add_patch(Rectangle((4, 4), SW - 8, SH - 8, fill=False, lw=1.2))
BL = "#0b4f9e"
def place(img, ext, x, y, scale, title):
    w, h = (ext[1] - ext[0]) * scale, (ext[3] - ext[2]) * scale
    ax = fig.add_axes([x / SW, y / SH, w / SW, h / SH]); ax.imshow(img, extent=ext, interpolation="antialiased")
    ax.set_xlim(ext[0], ext[1]); ax.set_ylim(ext[2], ext[3]); ax.axis("off")
    bg.text(x + 1, y + h + 1.2, title, fontsize=9.5, weight="bold", va="bottom")
    return ax
def dim(ax, p1, p2, txt, dx=0, dy=0, rot=0, fs=7.5, ha="center", va="bottom"):
    ax.annotate("", p1, p2, arrowprops=dict(arrowstyle="<->", lw=0.6, color=BL, shrinkA=0, shrinkB=0))
    ax.text((p1[0] + p2[0]) / 2 + dx, (p1[1] + p2[1]) / 2 + dy, txt, color=BL, fontsize=fs, ha=ha, va=va, rotation=rot)
def note(ax, xy, xt, txt, fs=7.5, col="k"):
    ax.annotate(txt, xy, xt, fontsize=fs, color=col, arrowprops=dict(arrowstyle="->", lw=0.6, color=col), va="center", bbox=dict(fc="white", ec="none", alpha=0.88, pad=0.6))
L = M.L
# 상면
a = place(img_t, EXT_T, 8, 230, 0.5, "상면도 (외관, 척도 1:2)")
dim(a, (-41, -48), (259, -48), "300", dy=0.5); 
# 정면
a = place(img_f, EXT_F, 8, 73, 0.5, "정면도 (외관, 척도 1:2)")
dim(a, (0, 60), (L, 60), f"축–드라이버 중심거리 {L:.0f} (가정)", dy=1)
dim(a, (-29, -14), (29, -14), "58", dy=-1, va="top"); dim(a, (-41, -14), (-29, -14), "12", dy=-1, va="top")
dim(a, (-46, 0), (-46, 30), "30", dx=-1.5, rot=90, ha="right", va="center")
note(a, (0, 15), (40, -50), "고정 볼트 M8×30\n(반대쪽 면, 축 끝에서 15)")
note(a, (0, 75), (40, 110), "로봇 축 ø20 (상대품)\n스토퍼 ø40")
note(a, (L - 17, 140), (L - 110, 150), "전동 드라이버 (상대품, 외형 추정)")
note(a, (120, 15), (95, -30), "탄소판 30 × 300 × 6T")
# 측면 단면
a = place(img_s, EXT_S, 172, 73 + (EXT_S[2] - EXT_F[2]) * 0.5, 0.5, "우측면도 (축 중심 단면, 1:2)")
dim(a, (-35, -6), (35, -6), "70", dy=-0.5, va="top"); 
# 등각
si = min(180 / (EXT_I[1] - EXT_I[0]), 118 / (EXT_I[3] - EXT_I[2]))
place(img_i, EXT_I, 232, 150, si, "등각도 (척도 없음)")
# 상세 단면
a = place(img_d, EXT_D, 232, 8, 1.0, "축 클램프 상세 단면 (높이 15에서 자름, 척도 1:1)")
dim(a, (-37, -46), (37, -46), "74", dy=0.3); dim(a, (-29, 51.5), (29, 51.5), "볼트 피치 58", dy=0.3)
dim(a, (-44, 1), (-44, 29), "28", dx=-0.8, rot=90, ha="right", va="center")
dim(a, (44, -29), (44, 29), "판 안쪽 58", dx=0.8, rot=90, ha="left", va="center")
note(a, (7.2, -7.2), (16, -20), "축 홈 ø20.3", fs=7)
note(a, (7, 26), (9, 14), "사각 너트 M8\n포켓 14.6×14.6×6.3", fs=7, col="#a12622")
note(a, (-2, 9), (-24, 14), "D컷 (평면부)", fs=7)
note(a, (-18, 0), (-26, -10), "블록 사이 틈 2", fs=7)
note(a, (0, 41), (9, 47), "고정 볼트 M8×30", fs=7, col="#5b2c83")
# 제목
bg.text(SW / 2, SH - 9, "PRD-M0001_DRIVER-BRKT-T6B_A   로봇 끝단 드라이버 브래킷 조립도   Rev A", fontsize=14, weight="bold", ha="center", va="center")
bg.text(SW - 8, SH - 9, "㈜스타웍스  2026-12-19  단위 mm  제3각법", fontsize=8, ha="right", va="center")
# BOM
cols = [("번호", 8), ("색", 8), ("품번", 60), ("품명", 38), ("재질", 26), ("공정", 22), ("수량", 9), ("질량 g/개", 15), ("구분", 30)]
x0, ytop, rh = 8, 66, 5.0
kindkr = {("MAKE", "3DP-FDM"): "출력", ("BUY", "-"): "구매"}
rows = []
for b in bomj["bom"]:
    kd = "신규 출력" if b["no"].startswith(("PRT-PHD01", "PRT-PHD02")) else ("기존 출력물" if b["prc"] == "3DP-FDM" else ("기존 + ø9 구멍 추가" if "5H" in b["no"] else ("기존" if b["kind"] == "MAKE" else "구매품")))
    rows.append([str(b["n"]), b["col"], b["no"], b["kr"], b["mat"], b["prc"], str(b["qty"]), f'{b["mass_g"]:.1f}', kd])
bg.text(x0 + 1, ytop + 1.2, "BOM (상대품 제외)", fontsize=9.5, weight="bold", va="bottom")
x = x0
for name, w in cols:
    bg.add_patch(Rectangle((x, ytop - rh), w, rh, fc="#d9d9d9", ec="k", lw=0.6)); bg.text(x + w / 2, ytop - rh / 2, name, fontsize=7.5, ha="center", va="center", weight="bold"); x += w
for ri_, row in enumerate(rows):
    y = ytop - rh * (ri_ + 2); x = x0
    for (name, w), val in zip(cols, row):
        if name == "색": bg.add_patch(Rectangle((x, y), w, rh, fc=val, ec="k", lw=0.5))
        else:
            bg.add_patch(Rectangle((x, y), w, rh, fc="white", ec="k", lw=0.5)); bg.text(x + w / 2, y + rh / 2, val, fontsize=7, ha="center", va="center")
        x += w
# 사양 메모
memo = ["주요 사양", "· 로봇: EPSON T6-B602S, 축 ø20 h7 × 길이 30", "· 외형(상대품 제외): 300 × 93 × 30",
        f"· 조립 질량: 약 {bomj['total_g']/1000:.2f} kg (드라이버 제외,", "  출력물 속 채움 100 % 기준)", "· 신규 출력: 축 블록 2종 (PHD01, PHD02)",
        "· 추가 가공: 탄소판 CLM01 가운데 ø9 구멍 1개", f"· 간섭 검사: {len(bomj['interf'])}건 (상대품 포함)",
        "· 가정: 끝 구멍 여유 12, 드라이버 외형과", "  잡는 지름 ø22, 출력 재질 PLA", "· 개념 모델(Rev A)이며 제작 도면이 아님"]
for i, t in enumerate(memo):
    bg.text(338, 104 - i * 5.6, t, fontsize=7.6 if i else 9.5, weight="bold" if i == 0 else "normal", va="center")
bg.add_patch(Rectangle((336, 40), 78, 69, fill=False, lw=0.6))
fig.savefig(f"{out}/{M.PRD}_렌더시트.png", dpi=200); fig.savefig(f"{out}/{M.PRD}_렌더시트.pdf")
print("sheet ok")
