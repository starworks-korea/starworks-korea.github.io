//! STEP (ISO 10303-21, AP242) 쓰기: 조립 구조(제품·하위 조립·부품 배치), 품번 이름, 색, 정확한 B-rep.
//! 구조는 기존 파일(Open CASCADE 가 쓴 것)과 같은 꼴을 따른다: 부품마다 ADVANCED_BREP_SHAPE_REPRESENTATION,
//! 배치는 NEXT_ASSEMBLY_USAGE_OCCURRENCE + ITEM_DEFINED_TRANSFORMATION, 색은 STYLED_ITEM.
use crate::brep::{Curve, Solid, Surf};
use crate::model::Mat;
use crate::raster::{cross, norm, sub, unit, V3};

pub struct W { n: usize, out: String }

fn real(x: f64) -> String {
    let x = if x.abs() < 1e-13 { 0.0 } else { x };
    let mut s = format!("{:.12}", x);
    while s.ends_with('0') { s.pop(); }
    s
}
fn tri(v: V3) -> String { format!("({},{},{})", real(v[0]), real(v[1]), real(v[2])) }
fn refs(v: &[usize]) -> String { format!("({})", v.iter().map(|i| format!("#{i}")).collect::<Vec<_>>().join(",")) }

impl W {
    fn add(&mut self, body: &str) -> usize {
        self.n += 1;
        let line = format!("#{} = {};", self.n, body);
        // 긴 줄은 쉼표에서 접는다 (옛 프로그램의 80자 제한 대비)
        let mut col = 0;
        for part in line.split_inclusive(',') {
            if col + part.len() > 76 && col > 0 { self.out.push_str("\n  "); col = 2; }
            self.out.push_str(part);
            col += part.len();
        }
        self.out.push('\n');
        self.n
    }
    fn point(&mut self, p: V3) -> usize { self.add(&format!("CARTESIAN_POINT('',{})", tri(p))) }
    fn dir(&mut self, d: V3) -> usize { self.add(&format!("DIRECTION('',{})", tri(unit(d)))) }
    fn axis2(&mut self, o: V3, z: V3, x: V3) -> usize {
        let (a, b, c) = (self.point(o), self.dir(z), self.dir(x));
        self.add(&format!("AXIS2_PLACEMENT_3D('',#{a},#{b},#{c})"))
    }
    fn placement(&mut self, m: &Mat) -> usize { self.axis2(m.t, m.col(2), m.col(0)) }
    /// 단위·정밀도 문맥
    fn context(&mut self) -> usize {
        let id = self.n + 1;
        self.add(&format!("( GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((#{})) GLOBAL_UNIT_ASSIGNED_CONTEXT((#{},#{},#{})) REPRESENTATION_CONTEXT('Context #1','3D Context with UNIT and UNCERTAINTY') )", id + 4, id + 1, id + 2, id + 3));
        self.add("( LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.) )");
        self.add("( NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.) )");
        self.add("( NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT() )");
        self.add(&format!("UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-07),#{},'distance_accuracy_value','confusion accuracy')", id + 1));
        id
    }
    /// 제품 하나의 머리 부분. (PRODUCT_DEFINITION, PRODUCT_DEFINITION_SHAPE) 번호를 돌려준다.
    fn product(&mut self, name: &str, app: usize) -> (usize, usize) {
        let pc = self.add(&format!("PRODUCT_CONTEXT('',#{app},'mechanical')"));
        let p = self.add(&format!("PRODUCT('{name}','{name}','',(#{pc}))"));
        let pdf = self.add(&format!("PRODUCT_DEFINITION_FORMATION('','',#{p})"));
        let pdc = self.add(&format!("PRODUCT_DEFINITION_CONTEXT('part definition',#{app},'design')"));
        let pd = self.add(&format!("PRODUCT_DEFINITION('design','',#{pdf},#{pdc})"));
        let pds = self.add(&format!("PRODUCT_DEFINITION_SHAPE('','',#{pd})"));
        self.add(&format!("PRODUCT_RELATED_PRODUCT_CATEGORY('part',$,(#{p}))"));
        (pd, pds)
    }
    /// 솔리드의 정확한 B-rep. MANIFOLD_SOLID_BREP 번호를 돌려준다.
    fn solid(&mut self, s: &Solid, name: &str) -> usize {
        let vp: Vec<usize> = s.verts.iter().map(|p| { let c = self.point(*p); self.add(&format!("VERTEX_POINT('',#{c})")) }).collect();
        let mut ec = vec![];
        for e in &s.edges {
            let (p, q) = (s.verts[e.v0], s.verts[e.v1]);
            let cv = match &e.curve {
                Curve::Line => {
                    let (a, d) = (self.point(p), self.dir(sub(q, p)));
                    let v = self.add(&format!("VECTOR('',#{d},1.)"));
                    self.add(&format!("LINE('',#{a},#{v})"))
                }
                Curve::Arc { c, axis } => {
                    let ax = self.axis2(*c, *axis, sub(p, *c));
                    self.add(&format!("CIRCLE('',#{ax},{})", real(norm(sub(p, *c)))))
                }
                Curve::Hyperbola { c, xd, yd, a, b } => {
                    let ax = self.axis2(*c, cross(*xd, *yd), *xd);
                    self.add(&format!("HYPERBOLA('',#{ax},{},{})", real(*a), real(*b)))
                }
                Curve::Bezier { segs } => {
                    let mut cps = vec![self.point(segs[0][0])];
                    for sg in segs { for k in 1..4 { cps.push(self.point(sg[k])); } }
                    let m = segs.len();
                    let mut mults = vec!["4".to_string()];
                    for _ in 1..m { mults.push("3".into()); }
                    mults.push("4".into());
                    let knots: Vec<String> = (0..=m).map(|i| real(i as f64)).collect();
                    self.add(&format!("B_SPLINE_CURVE_WITH_KNOTS('',3,{},.UNSPECIFIED.,.F.,.F.,({}),({}),.UNSPECIFIED.)", refs(&cps), mults.join(","), knots.join(",")))
                }
            };
            ec.push(self.add(&format!("EDGE_CURVE('',#{},#{},#{cv},.T.)", vp[e.v0], vp[e.v1])));
        }
        let mut faces = vec![];
        for f in &s.faces {
            let (sf, same) = match &f.surf {
                Surf::Plane { o, n, ex } => { let ax = self.axis2(*o, *n, *ex); (self.add(&format!("PLANE('',#{ax})")), true) }
                Surf::Cyl { o, axis, ex, r, out } => { let ax = self.axis2(*o, *axis, *ex); (self.add(&format!("CYLINDRICAL_SURFACE('',#{ax},{})", real(*r))), *out) }
                Surf::Cone { o, axis, ex, r, half, out } => { let ax = self.axis2(*o, *axis, *ex); (self.add(&format!("CONICAL_SURFACE('',#{ax},{},{})", real(*r), real(*half))), *out) }
            };
            let mut bounds = vec![];
            for (li, lp) in f.loops.iter().enumerate() {
                let oes: Vec<usize> = lp.iter().map(|&(e, fwd)| self.add(&format!("ORIENTED_EDGE('',*,*,#{},{})", ec[e], if fwd { ".T." } else { ".F." }))).collect();
                let el = self.add(&format!("EDGE_LOOP('',{})", refs(&oes)));
                bounds.push(self.add(&format!("{}('',#{el},.T.)", if li == 0 { "FACE_OUTER_BOUND" } else { "FACE_BOUND" })));
            }
            faces.push(self.add(&format!("ADVANCED_FACE('',{},#{sf},{})", refs(&bounds), if same { ".T." } else { ".F." })));
        }
        let sh = self.add(&format!("CLOSED_SHELL('',{})", refs(&faces)));
        self.add(&format!("MANIFOLD_SOLID_BREP('{name}',#{sh})"))
    }
}

pub struct StepPart<'a> { pub name: &'a str, pub solid: &'a Solid, pub rgb: [f64; 3], pub locs: &'a [Mat], pub parent: Option<&'a str> }

/// 조립 STEP 을 쓴다. subs = 하위 조립 이름들 (맨 위 조립 바로 아래, 제자리). 부품의 parent 가 None 이면 맨 위 조립에 단다.
pub fn write(path: &str, top: &str, subs: &[&str], parts: &[StepPart], stamp: &str) -> Result<usize, String> {
    let mut w = W { n: 0, out: String::new() };
    let app = w.n + 2;
    w.add(&format!("APPLICATION_PROTOCOL_DEFINITION('international standard','ap242_managed_model_based_3d_engineering',2013,#{app})"));
    w.add("APPLICATION_CONTEXT('Managed model based 3d engineering')");
    let origin = w.placement(&Mat::ID);
    let mut occ = 0;
    // 조립 하나: 자리 목록을 먼저 만들고 SHAPE_REPRESENTATION 을 쓴다. (pd, sr, 자식 자리들)
    struct Asm { pd: usize, sr: usize }
    let children_of = |name: Option<&str>| -> Vec<(usize, usize)> { // (부품 번호, 위치 번호)
        let mut v = vec![];
        for (pi, p) in parts.iter().enumerate() { if p.parent == name { for li in 0..p.locs.len() { v.push((pi, li)); } } }
        v
    };
    let top_children = children_of(None);
    let sub_children: Vec<Vec<(usize, usize)>> = subs.iter().map(|s| children_of(Some(s))).collect();
    let make_asm = |w: &mut W, name: &str, places: &[Mat]| -> (Asm, Vec<usize>) {
        let (pd, pds) = w.product(name, app);
        let pl: Vec<usize> = places.iter().map(|m| w.placement(m)).collect();
        let ctx = w.n + 2;
        let mut items = vec![origin];
        items.extend(pl.iter());
        let sr = w.add(&format!("SHAPE_REPRESENTATION('',{},#{ctx})", refs(&items)));
        w.context();
        w.add(&format!("SHAPE_DEFINITION_REPRESENTATION(#{pds},#{sr})"));
        (Asm { pd, sr }, pl)
    };
    // 맨 위 조립: 하위 조립(제자리) + 직속 부품
    let mut top_places: Vec<Mat> = subs.iter().map(|_| Mat::ID).collect();
    top_places.extend(top_children.iter().map(|&(pi, li)| parts[pi].locs[li]));
    let (top_asm, top_pl) = make_asm(&mut w, top, &top_places);
    let mut link = |w: &mut W, parent: &Asm, child_pd: usize, child_sr: usize, place: usize, name: &str| {
        occ += 1;
        let idt = w.add(&format!("ITEM_DEFINED_TRANSFORMATION('','',#{origin},#{place})"));
        let rr = w.add(&format!("( REPRESENTATION_RELATIONSHIP('','',#{child_sr},#{}) REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(#{idt}) SHAPE_REPRESENTATION_RELATIONSHIP() )", parent.sr));
        let nauo = w.add(&format!("NEXT_ASSEMBLY_USAGE_OCCURRENCE('{occ}','{name}','',#{},#{child_pd},$)", parent.pd));
        let pds = w.add(&format!("PRODUCT_DEFINITION_SHAPE('Placement','Placement of an item',#{nauo})"));
        w.add(&format!("CONTEXT_DEPENDENT_SHAPE_REPRESENTATION(#{rr},#{pds})"));
    };
    let mut sub_asms = vec![];
    for (si, sname) in subs.iter().enumerate() {
        let places: Vec<Mat> = sub_children[si].iter().map(|&(pi, li)| parts[pi].locs[li]).collect();
        let (a, pl) = make_asm(&mut w, sname, &places);
        link(&mut w, &top_asm, a.pd, a.sr, top_pl[si], sname);
        sub_asms.push((a, pl));
    }
    // 부품: 형상은 한 번만 쓰고 자리마다 연결한다
    let mut nsolid = 0;
    for (pi, p) in parts.iter().enumerate() {
        let (pd, pds) = w.product(p.name, app);
        let msb = w.solid(p.solid, p.name);
        let ctx = w.n + 2;
        let sr = w.add(&format!("ADVANCED_BREP_SHAPE_REPRESENTATION('',(#{origin},#{msb}),#{ctx})"));
        w.context();
        w.add(&format!("SHAPE_DEFINITION_REPRESENTATION(#{pds},#{sr})"));
        // 색
        let col = w.add(&format!("COLOUR_RGB('',{},{},{})", real(p.rgb[0]), real(p.rgb[1]), real(p.rgb[2])));
        let fasc = w.add(&format!("FILL_AREA_STYLE_COLOUR('',#{col})"));
        let fas = w.add(&format!("FILL_AREA_STYLE('',(#{fasc}))"));
        let ssfa = w.add(&format!("SURFACE_STYLE_FILL_AREA(#{fas})"));
        let sss = w.add(&format!("SURFACE_SIDE_STYLE('',(#{ssfa}))"));
        let ssu = w.add(&format!("SURFACE_STYLE_USAGE(.BOTH.,#{sss})"));
        let font = w.add("DRAUGHTING_PRE_DEFINED_CURVE_FONT('continuous')");
        let cs = w.add(&format!("CURVE_STYLE('',#{font},POSITIVE_LENGTH_MEASURE(0.1),#{col})"));
        let psa = w.add(&format!("PRESENTATION_STYLE_ASSIGNMENT((#{ssu},#{cs}))"));
        let si = w.add(&format!("STYLED_ITEM('color',(#{psa}),#{msb})"));
        w.add(&format!("MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION('',(#{si}),#{ctx})"));
        for li in 0..p.locs.len() {
            nsolid += 1;
            match p.parent {
                None => {
                    let k = top_children.iter().position(|&c| c == (pi, li)).ok_or("자리 없음")?;
                    link(&mut w, &top_asm, pd, sr, top_pl[subs.len() + k], p.name);
                }
                Some(par) => {
                    let si2 = subs.iter().position(|s| *s == par).ok_or_else(|| format!("하위 조립 {par} 없음"))?;
                    let k = sub_children[si2].iter().position(|&c| c == (pi, li)).ok_or("자리 없음")?;
                    link(&mut w, &sub_asms[si2].0, pd, sr, sub_asms[si2].1[k], p.name);
                }
            }
        }
    }
    let text = format!("ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('{top}'),'2;1');\nFILE_NAME('{top}.stp','{stamp}',('STARWORK'),('STARWORK'),\n  'bracket {ver} (Rust)','bracket {ver} (Rust)','Unknown');\nFILE_SCHEMA(('AP242_MANAGED_MODEL_BASED_3D_ENGINEERING_MIM_LF {{1 0 10303 442 1 1 4 }}'));\nENDSEC;\nDATA;\n{}ENDSEC;\nEND-ISO-10303-21;\n", w.out, ver = env!("CARGO_PKG_VERSION"));
    std::fs::write(path, text).map_err(|e| format!("{path}: {e}"))?;
    Ok(nsolid)
}

// ───────────── 쓴 파일 다시 읽어 확인 ─────────────

pub struct ReadBack { pub nodes: Vec<(usize, String)>, pub solids: usize, pub mm: bool, pub schema: String }

/// 쓴 STEP 을 글로 다시 읽어 조립 나무(깊이, 이름), 솔리드 수, 단위, 스키마를 뽑는다.
pub fn read_back(path: &str) -> Result<ReadBack, String> {
    use std::collections::HashMap;
    let t = std::fs::read_to_string(path).map_err(|e| format!("{path}: {e}"))?;
    let flat: String = t.replace("\n  ", "").replace('\n', "");
    let mut ent: HashMap<usize, (String, String)> = HashMap::new();
    for st in flat.split(';') {
        let st = st.trim_start_matches("DATA").trim();
        if let Some(rest) = st.strip_prefix('#') {
            if let Some((id, body)) = rest.split_once(" = ") {
                if let (Ok(id), Some(k)) = (id.trim().parse::<usize>(), body.find('(')) {
                    ent.insert(id, (body[..k].trim().to_string(), body[k..].to_string()));
                }
            }
        }
    }
    let ids = |s: &str| -> Vec<usize> {
        let mut v = vec![];
        let b = s.as_bytes();
        let mut i = 0;
        while i < b.len() {
            if b[i] == b'#' { let mut j = i + 1; while j < b.len() && b[j].is_ascii_digit() { j += 1; } if let Ok(n) = s[i + 1..j].parse() { v.push(n); } i = j; } else { i += 1; }
        }
        v
    };
    let first_str = |s: &str| -> String { s.split('\'').nth(1).unwrap_or("").to_string() };
    // PRODUCT_DEFINITION → 이름, 솔리드 수
    let mut pd_name: HashMap<usize, String> = HashMap::new();
    for (id, (k, a)) in &ent {
        if k == "PRODUCT_DEFINITION" {
            let pdf = ids(a)[0];
            let prod = ids(&ent[&pdf].1)[0];
            pd_name.insert(*id, first_str(&ent[&prod].1));
        }
    }
    let mut pd_solids: HashMap<usize, usize> = HashMap::new();
    for (k, a) in ent.values() {
        if k == "SHAPE_DEFINITION_REPRESENTATION" {
            let v = ids(a);
            let pd = ids(&ent[&v[0]].1)[0];
            if ent[&v[1]].0 == "ADVANCED_BREP_SHAPE_REPRESENTATION" {
                let n = ids(&ent[&v[1]].1).iter().filter(|i| ent.get(i).map(|e| e.0 == "MANIFOLD_SOLID_BREP").unwrap_or(false)).count();
                pd_solids.insert(pd, n);
            }
        }
    }
    let mut kids: HashMap<usize, Vec<(usize, usize)>> = HashMap::new(); // 부모 pd → (쓴 순서, 자식 pd)
    let mut is_child: HashMap<usize, bool> = HashMap::new();
    for (id, (k, a)) in &ent {
        if k == "NEXT_ASSEMBLY_USAGE_OCCURRENCE" {
            let v = ids(a);
            kids.entry(v[0]).or_default().push((*id, v[1]));
            is_child.insert(v[1], true);
        }
    }
    let mut roots: Vec<usize> = pd_name.keys().filter(|k| !is_child.contains_key(k)).cloned().collect();
    roots.sort();
    let mut out = ReadBack { nodes: vec![], solids: 0, mm: flat.contains("SI_UNIT(.MILLI.,.METRE.)"), schema: flat.split("FILE_SCHEMA").nth(1).map(first_str).unwrap_or_default() };
    fn walk(pd: usize, d: usize, pd_name: &std::collections::HashMap<usize, String>, kids: &std::collections::HashMap<usize, Vec<(usize, usize)>>, pd_solids: &std::collections::HashMap<usize, usize>, out: &mut ReadBack) {
        out.nodes.push((d, pd_name[&pd].clone()));
        out.solids += pd_solids.get(&pd).cloned().unwrap_or(0);
        if let Some(k) = kids.get(&pd) {
            let mut k = k.clone();
            k.sort();
            for (_, c) in k { walk(c, d + 1, pd_name, kids, pd_solids, out); }
        }
    }
    for r in roots { walk(r, 0, &pd_name, &kids, &pd_solids, &mut out); }
    Ok(out)
}

/// 품번 규칙: ^(PRD|ASM|SUB|PRT|BDY|REF)-[MVDCPEBR][A-Z0-9-]{2,12}(_[A-Z0-9-]{5,11})?_[A-Z0-9-]{1,24}_[A-Z]$
pub fn name_ok(n: &str) -> bool {
    let ok = |s: &str, lo: usize, hi: usize| s.len() >= lo && s.len() <= hi && s.bytes().all(|b| b.is_ascii_uppercase() || b.is_ascii_digit() || b == b'-');
    let parts: Vec<&str> = n.split('_').collect();
    if parts.len() < 3 || parts.len() > 4 { return false; }
    let head = parts[0];
    let Some((kind, code)) = head.split_once('-') else { return false };
    if !["PRD", "ASM", "SUB", "PRT", "BDY", "REF"].contains(&kind) { return false; }
    let cb = code.as_bytes();
    if cb.is_empty() || !b"MVDCPEBR".contains(&cb[0]) || !ok(&code[1..], 2, 12) { return false; }
    let rev = parts[parts.len() - 1];
    if rev.len() != 1 || !rev.as_bytes()[0].is_ascii_uppercase() { return false; }
    if parts.len() == 4 && !ok(parts[1], 5, 11) { return false; }
    ok(parts[parts.len() - 2], 1, 24)
}
