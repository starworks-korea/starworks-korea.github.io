// 3D 보기: 받은 좌표를 그리기만 한다 (WebGL2)
class View {
  constructor(cv, ov) {
    this.cv = cv; this.ov = ov; this.g2 = ov.getContext('2d');
    const gl = this.gl = cv.getContext('webgl2', { antialias: true });
    if (!gl) throw new Error('이 브라우저는 WebGL2 를 쓰지 못해 화면을 그릴 수 없습니다.');
    this.c = [50, 40, 0]; this.s = 4; this.yaw = 0; this.pitch = 0; // pitch 0 = 위에서
    this.items = {}; this.need = true;
    const P = (v, f) => {
      const p = gl.createProgram();
      for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) {
        const h = gl.createShader(t); gl.shaderSource(h, '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2D;precision highp usampler2D;\n' + s); gl.compileShader(h);
        if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h));
        gl.attachShader(p, h);
      }
      gl.linkProgram(p);
      return new Proxy(p, { get: (o, k) => k === 'p' ? p : gl.getUniformLocation(p, k) });
    };
    // 굵기가 있는 선: 선분마다 네모 하나
    this.pl = P(`uniform mat4 M;uniform vec2 px;uniform float w,dz;layout(location=0)in vec3 a;layout(location=1)in vec3 b;layout(location=2)in vec4 c;out vec4 k;
      void main(){vec4 A=M*vec4(a,1),B=M*vec4(b,1);vec2 d=(B.xy-A.xy)*px;float l=length(d);d=l>1e-6?d/l:vec2(1,0);int i=gl_VertexID;float t=float(i&1),s=float(i>>1)*2.-1.;
      vec4 q=mix(A,B,t);q.xy+=(vec2(-d.y,d.x)*s+d*(t*2.-1.)*.5)*w/px;q.z-=dz;gl_Position=q;k=c;}`, `in vec4 k;out vec4 o;void main(){o=k;}`);
    this.pm = P(`uniform mat4 M;uniform vec3 at;layout(location=0)in vec3 a;out vec3 v;void main(){v=a+at;gl_Position=M*vec4(v,1);}`,
      `in vec3 v;uniform vec4 col;uniform vec3 eye;out vec4 o;void main(){vec3 n=normalize(cross(dFdx(v),dFdy(v)));if(dot(n,eye)<0.)n=-n;float d=.38+.42*max(dot(n,normalize(vec3(-.3,-.4,1))),0.)+.2*abs(dot(n,eye));o=vec4(col.rgb*d*1.12,col.a);}`);
    this.ph = P(`uniform mat4 M;uniform sampler2D H;uniform usampler2D W;uniform vec3 g;uniform float th;out vec3 v;flat out uint k;
      void main(){ivec2 n=textureSize(H,0);int c=gl_VertexID/6,e=gl_VertexID%6;ivec2 q=ivec2(c%(n.x+1),c/(n.x+1))+ivec2(e==1||e==2||e==4?1:0,e==2||e==4||e==5?1:0);
      ivec2 r=clamp(q-1,ivec2(0),n-1);bool b=any(notEqual(r,q-1));float h=b?-th:max(texelFetch(H,r,0).r,-th);ivec2 o=ivec2(c%(n.x+1),c/(n.x+1))-1;k=0u;if(o.x>=0&&o.y>=0&&o.x<n.x-1&&o.y<n.y-1){float m=9.;for(int i=0;i<4;i++){ivec2 z=o+ivec2(i&1,i>>1);float t=texelFetch(H,z,0).r;if(t<m){m=t;k=texelFetch(W,z,0).r;}}}v=vec3(g.xy+vec2(r)*g.z,h);gl_Position=M*vec4(v,1);}`,
      `in vec3 v;flat in uint k;uniform float th;uniform vec3 eye,pal[12];out vec4 o;void main(){vec3 n=normalize(cross(dFdx(v),dFdy(v)));if(dot(n,eye)<0.)n=-n;if(v.z<-th+.004&&n.z>.5)discard;
      vec3 c=k==0u?vec3(.66,.70,.74):pal[(int(k)-1)%12];float d=.36+.44*max(dot(n,normalize(vec3(-.3,-.4,1))),0.)+.2*abs(dot(n,eye));o=vec4(c*d*1.12,1);}`);
    new ResizeObserver(() => { this.need = true; }).observe(cv);
    const loop = () => { if (this.need) { this.need = false; this.draw(); } requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
  basis() {
    const [cy, sy, cp, sp] = [Math.cos(this.yaw), Math.sin(this.yaw), Math.cos(this.pitch), Math.sin(this.pitch)];
    return { r: [cy, sy, 0], u: [-sy * cp, cy * cp, sp], f: [sy * sp, -cy * sp, cp] };
  }
  mat() {
    const { r, u, f } = this.basis(), w = this.cv.clientWidth || 1, h = this.cv.clientHeight || 1, a = 2 * this.s / w, b = 2 * this.s / h, z = -1 / 4000, c = this.c;
    const d = (v) => v[0] * c[0] + v[1] * c[1] + v[2] * c[2];
    return [r[0] * a, u[0] * b, f[0] * z, 0, r[1] * a, u[1] * b, f[1] * z, 0, r[2] * a, u[2] * b, f[2] * z, 0, -d(r) * a, -d(u) * b, -d(f) * z, 1];
  }
  toScreen(p) {
    const { r, u } = this.basis(), q = p.map((v, i) => v - this.c[i]), o = (v) => v[0] * q[0] + v[1] * q[1] + v[2] * q[2];
    return [this.cv.clientWidth / 2 + o(r) * this.s, this.cv.clientHeight / 2 - o(u) * this.s];
  }
  // 화면 점 → Z=0 평면
  toPlane(x, y) {
    const { r, u, f } = this.basis(), a = (x - this.cv.clientWidth / 2) / this.s, b = (this.cv.clientHeight / 2 - y) / this.s;
    const p = [0, 1, 2].map((i) => this.c[i] + r[i] * a + u[i] * b), t = Math.abs(f[2]) < 0.05 ? 0 : -p[2] / f[2];
    return [p[0] + f[0] * t, p[1] + f[1] * t];
  }
  fit(b) {
    const { r, u } = this.basis(), pts = [];
    for (const x of [b[0], b[3]]) for (const y of [b[1], b[4]]) for (const z of [b[2], b[5]]) pts.push([x, y, z]);
    this.c = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2];
    const ex = (v) => { const q = pts.map((p) => p[0] * v[0] + p[1] * v[1] + p[2] * v[2]); return Math.max(...q) - Math.min(...q) || 1; };
    this.s = Math.min(this.cv.clientWidth / ex(r), this.cv.clientHeight / ex(u)) * 0.86; this.need = true;
  }
  zoom(x, y, k) {
    const { r, u } = this.basis(), a = (x - this.cv.clientWidth / 2) / this.s, b = (this.cv.clientHeight / 2 - y) / this.s, s = Math.min(4000, Math.max(0.05, this.s * k)), q = 1 - this.s / s;
    this.c = this.c.map((v, i) => v + (r[i] * a + u[i] * b) * q); this.s = s; this.need = true;
  }
  pan(dx, dy) { const { r, u } = this.basis(); this.c = this.c.map((v, i) => v - r[i] * dx / this.s + u[i] * dy / this.s); this.need = true; }
  buf(d) { const gl = this.gl, b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); return b; }
  drop(k) { const it = this.items[k], gl = this.gl; if (it) { for (const b of it.b || []) gl.deleteBuffer(b); for (const t of it.t || []) gl.deleteTexture(t); if (it.v) gl.deleteVertexArray(it.v); delete this.items[k]; } this.need = true; }
  // pos: 선마다 6개, col: 선마다 4개(0~255)
  lines(k, pos, col, w, o = {}) {
    this.drop(k); if (!pos.length) return;
    const gl = this.gl, v = gl.createVertexArray(); gl.bindVertexArray(v);
    const a = this.buf(pos), c = this.buf(col);
    gl.bindBuffer(gl.ARRAY_BUFFER, a);
    for (const i of [0, 1]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12); gl.vertexAttribDivisor(i, 1); }
    gl.bindBuffer(gl.ARRAY_BUFFER, c); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 4, 0); gl.vertexAttribDivisor(2, 1);
    gl.bindVertexArray(null);
    this.items[k] = { kind: 'l', v, b: [a, c], n: pos.length / 6, w, show: true, ...o }; this.need = true;
  }
  tris(k, pos, col, o = {}) {
    this.drop(k); if (!pos.length) return;
    const gl = this.gl, v = gl.createVertexArray(); gl.bindVertexArray(v);
    const a = this.buf(pos); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    this.items[k] = { kind: 't', v, b: [a], n: pos.length / 3, col, at: [0, 0, 0], show: true, ...o }; this.need = true;
  }
  height(k, m, h, who, th) {
    const gl = this.gl; let it = this.items[k];
    if (!it || it.nx !== m.nx || it.ny !== m.ny) {
      this.drop(k); const t = [gl.createTexture(), gl.createTexture()];
      for (const x of t) { gl.bindTexture(gl.TEXTURE_2D, x); for (const q of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, q, gl.NEAREST); }
      it = this.items[k] = { kind: 'h', t, nx: m.nx, ny: m.ny, v: gl.createVertexArray(), show: true };
    }
    it.g = [m.x0, m.y0, m.c]; it.th = th; it.show = true;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.bindTexture(gl.TEXTURE_2D, it.t[0]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, m.nx, m.ny, 0, gl.RED, gl.FLOAT, h);
    gl.bindTexture(gl.TEXTURE_2D, it.t[1]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8UI, m.nx, m.ny, 0, gl.RED_INTEGER, gl.UNSIGNED_BYTE, who);
    this.need = true;
  }
  show(k, on) { if (this.items[k]) { this.items[k].show = on; this.need = true; } }
  draw() {
    const gl = this.gl, cv = this.cv, dpr = window.devicePixelRatio || 1, W = Math.round(cv.clientWidth * dpr), H = Math.round(cv.clientHeight * dpr);
    if (!W || !H) return;
    for (const c of [cv, this.ov]) if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    gl.viewport(0, 0, W, H); gl.clearColor(0.075, 0.098, 0.125, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    const M = this.mat(), eye = this.basis().f, its = Object.values(this.items).filter((i) => i.show);
    for (const it of its.filter((i) => i.kind === 'h')) {
      const p = this.ph; gl.useProgram(p.p); gl.uniformMatrix4fv(p.M, false, M); gl.uniform3fv(p.g, it.g); gl.uniform1f(p.th, it.th); gl.uniform3fv(p.eye, eye); gl.uniform3fv(p['pal[0]'], View.PAL.flat());
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, it.t[1]); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, it.t[0]); gl.uniform1i(p.H, 0); gl.uniform1i(p.W, 1);
      gl.bindVertexArray(it.v); gl.drawArrays(gl.TRIANGLES, 0, 6 * (it.nx + 1) * (it.ny + 1));
    }
    const tri = (it) => { const p = this.pm; gl.useProgram(p.p); gl.uniformMatrix4fv(p.M, false, M); gl.uniform4fv(p.col, it.col); gl.uniform3fv(p.eye, eye); gl.uniform3fv(p.at, it.at); gl.bindVertexArray(it.v); gl.drawArrays(gl.TRIANGLES, 0, it.n); };
    its.filter((i) => i.kind === 't' && i.col[3] >= 1).forEach(tri);
    gl.enable(gl.BLEND);
    for (const it of its.filter((i) => i.kind === 'l')) {
      const p = this.pl; gl.useProgram(p.p); gl.uniformMatrix4fv(p.M, false, M); gl.uniform2f(p.px, W / 2, H / 2); gl.uniform1f(p.w, it.w * dpr / 1); gl.uniform1f(p.dz, it.top ? 0.02 : 0.00008);
      gl.bindVertexArray(it.v); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, it.count ?? it.n);
    }
    its.filter((i) => i.kind === 't' && i.col[3] < 1).forEach(tri);
    gl.disable(gl.BLEND); gl.bindVertexArray(null);
    this.g2.setTransform(dpr, 0, 0, dpr, 0, 0); this.g2.clearRect(0, 0, W, H);
    if (this.overlay) this.overlay(this.g2);
  }
}
View.PAL = [[.36, .66, .86], [.93, .62, .28], [.45, .74, .46], [.82, .48, .62], [.62, .56, .86], [.86, .78, .36], [.34, .70, .68], [.80, .45, .38], [.55, .62, .70], [.70, .74, .40], [.50, .50, .78], [.76, .62, .50]];
