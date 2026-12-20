import sys, re, itertools, json
sys.path.insert(0, "/tmp/work/scripts")
import cadquery as cq, model as M
from OCP.TDocStd import TDocStd_Document
from OCP.TCollection import TCollection_ExtendedString as XS
from OCP.XCAFDoc import XCAFDoc_DocumentTool, XCAFDoc_ColorGen
from OCP.TDataStd import TDataStd_Name
from OCP.Quantity import Quantity_Color, Quantity_TOC_sRGB
from OCP.STEPCAFControl import STEPCAFControl_Writer, STEPCAFControl_Reader
from OCP.STEPControl import STEPControl_AsIs
from OCP.Interface import Interface_Static
from OCP.TopLoc import TopLoc_Location
from OCP.TDF import TDF_LabelSequence
from OCP.TopAbs import TopAbs_SOLID
from OCP.TopExp import TopExp_Explorer
out = sys.argv[1]

def rgb(h): return [int(h[i:i+2], 16) / 255 for i in (1, 3, 5)]
def write_step(parts, top_name, path, subs=()):
    doc = TDocStd_Document(XS("XmlOcaf"))
    st = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main()); ct = XCAFDoc_DocumentTool.ColorTool_s(doc.Main())
    def asm(name):
        l = st.NewShape(); TDataStd_Name.Set_s(l, XS(name)); return l
    top = asm(top_name); cont = {top_name: top}
    for s in subs:
        cont[s] = asm(s); c = st.AddComponent(top, cont[s], TopLoc_Location()); TDataStd_Name.Set_s(c, XS(s))
    for p in parts:
        pl = st.AddShape(p["shape"].wrapped, False); TDataStd_Name.Set_s(pl, XS(p["no"]))
        ct.SetColor(pl, Quantity_Color(*rgb(p["col"]), Quantity_TOC_sRGB), XCAFDoc_ColorGen)
        for loc in p["locs"]:
            c = st.AddComponent(cont[p["parent"] or top_name], pl, loc.wrapped); TDataStd_Name.Set_s(c, XS(p["no"]))
    st.UpdateAssemblies()
    from OCP.STEPControl import STEPControl_Controller
    STEPControl_Controller.Init_s()
    Interface_Static.SetCVal_s("write.step.unit", "MM"); Interface_Static.SetIVal_s("write.step.schema", 5)
    Interface_Static.SetCVal_s("write.step.product.name", top_name)
    w = STEPCAFControl_Writer(); w.SetNameMode(True); w.SetColorMode(True)
    w.Transfer(doc, STEPControl_AsIs); w.Write(path)
    t = open(path).read()
    t = re.sub(r"FILE_DESCRIPTION\(\('[^']*'\)", "FILE_DESCRIPTION(('%s')" % top_name, t, count=1)
    t = re.sub(r"FILE_NAME\('[^']*',\s*'([^']*)',\s*\(\s*'[^']*'\s*\),\s*\(\s*'[^']*'\s*\)", lambda m: "FILE_NAME('%s.stp','%s',('STARWORK'),('STARWORK')" % (top_name, m.group(1)), t, count=1, flags=re.S)
    open(path, "w").write(t)

main = f"{out}/{M.PRD}.stp"
write_step(M.PARTS, M.PRD, main, subs=(M.S1, M.S2))
for r in M.REFS:
    doc_parts = [dict(r, parent=None)]
    write_step(doc_parts, r["no"].replace("REF-", "REF-") , f"{out}/{r['no']}.stp")

# ---- 출력용 STL (부품 자기 좌표, 바닥 Z=0) ----
for p in M.PARTS:
    if p["prc"] == "3DP-FDM": p["shape"].exportStl(f"{out}/{p['no']}.stl", 0.01, 0.05)

# ---- STEP 재읽기 검증 ----
RX = re.compile(r"^(PRD|ASM|SUB|PRT|BDY|REF)-[MVDCPEBR][A-Z0-9-]{2,12}(_[A-Z0-9-]{5,11})?_[A-Z0-9-]{1,24}_[A-Z]$")
rd = STEPCAFControl_Reader(); rd.SetNameMode(True); rd.ReadFile(main)
d2 = TDocStd_Document(XS("XmlOcaf")); rd.Transfer(d2)
st2 = XCAFDoc_DocumentTool.ShapeTool_s(d2.Main()); free = TDF_LabelSequence(); st2.GetFreeShapes(free)
names = []; nsolid = 0
def name_of(l):
    a = TDataStd_Name()
    return a.Get().ToExtString() if l.FindAttribute(TDataStd_Name.GetID_s(), a) else "?"
def walk(l, depth):
    global nsolid
    ref = l
    from OCP.TDF import TDF_Label
    if st2.IsReference_s(l):
        r = TDF_Label(); st2.GetReferredShape_s(l, r); ref = r
    names.append((depth, name_of(ref)))
    if st2.IsAssembly_s(ref):
        ch = TDF_LabelSequence(); st2.GetComponents_s(ref, ch)
        for i in range(1, ch.Length() + 1): walk(ch.Value(i), depth + 1)
    else:
        ex = TopExp_Explorer(st2.GetShape_s(ref), TopAbs_SOLID)
        while ex.More(): nsolid += 1; ex.Next()
for i in range(1, free.Length() + 1): walk(free.Value(i), 0)
bad = sorted({n for _, n in names if not RX.match(n)})
hdr = open(main).read(6000)
unit_ok = "SI_UNIT(.MILLI.,.METRE.)" in open(main).read()
print("STEP 재읽기: 노드", len(names), "솔리드", nsolid, "이름 위반", bad, "mm 단위", unit_ok)
print("스키마:", re.search(r"FILE_SCHEMA\s*\(\(\s*'([^']*)", hdr).group(1)[:60])
tree = {}
for dpt, n in names: tree[(dpt, n)] = tree.get((dpt, n), 0) + 1
for (dpt, n), c in tree.items(): print("  " * dpt + n, f"x{c}" if c > 1 else "")

# ---- 간섭 검사 ----
items = M.located(True); hits = []
bbs = [s.BoundingBox() for _, _, s in items]
def ov(a, b): return not (a.xmax < b.xmin or b.xmax < a.xmin or a.ymax < b.ymin or b.ymax < a.ymin or a.zmax < b.zmin or b.zmax < a.zmin)
npair = 0
for i, j in itertools.combinations(range(len(items)), 2):
    if not ov(bbs[i], bbs[j]): continue
    npair += 1
    try: v = items[i][2].intersect(items[j][2]).Volume()
    except Exception as e: v = -1
    if abs(v) > 1e-3: hits.append((items[i][0]["no"], items[i][1], items[j][0]["no"], items[j][1], round(v, 3)))
chk = M.REFS[0]["shape"].intersect(M.box(-5,-5,0,10,10,10)).Volume(); print("검사 자체 확인(일부러 겹친 상자) 교차 부피 %.1f" % chk)
print("간섭 검사: 겹침 후보", npair, "쌍, 간섭", len(hits), "건"); [print("  ", h) for h in hits]

# ---- 질량·BOM ----
bom = []; tot = 0
for k, p in enumerate(M.PARTS, 1):
    vol = p["shape"].Volume(); m = vol * p["rho"] * 1e-6; q = len(p["locs"]); tot += m * q
    bb = p["shape"].BoundingBox()
    bom.append(dict(n=k, no=p["no"], kr=p["kr"], mat=p["mat"], prc=p["prc"], kind=p["kind"], col=p["col"], qty=q, mass_g=round(m, 1),
                    size=f"{bb.xlen:.1f}x{bb.ylen:.1f}x{bb.zlen:.1f}"))
    print(f"{k:2d} {p['no']:32s} x{q}  {m:7.1f} g/개  {bom[-1]['size']}")
print("조립 질량(상대품 제외, 속 채움 100 %% 기준) %.0f g" % tot)
allbb = None
for _, _, s in M.located(False):
    b = s.BoundingBox(); allbb = b if allbb is None else allbb.add(b)
print("외형(상대품 제외) X %.1f~%.1f  Y %.1f~%.1f  Z %.1f~%.1f → %.1f x %.1f x %.1f" % (allbb.xmin, allbb.xmax, allbb.ymin, allbb.ymax, allbb.zmin, allbb.zmax, allbb.xlen, allbb.ylen, allbb.zlen))
json.dump(dict(bom=bom, total_g=round(tot), interf=hits, solids=nsolid), open(f"{out}/bom.json", "w"), ensure_ascii=False, indent=1)
