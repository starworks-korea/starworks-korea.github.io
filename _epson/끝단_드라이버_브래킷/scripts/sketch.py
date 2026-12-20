import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt, koreanize_matplotlib, numpy as np
from matplotlib.patches import Rectangle, Circle, Polygon
import sys
out=sys.argv[1]
L=218; e=12
fig,(a1,a2)=plt.subplots(2,1,figsize=(16.5,13.5),gridspec_kw=dict(height_ratios=[1,1.25]))
C=dict(pl="#3a3a3a",bk="#9aa7b5",bo="#c9a227",sh="#cfd4da",dr="#7fb3d5",nut="#d9534f")
def dim(ax,p1,p2,txt,off=0,va="bottom",ha="center",fs=10,rot=0):
    ax.annotate("",p1,p2,arrowprops=dict(arrowstyle="<->",lw=0.8,color="#0b4f9e"))
    mx,my=(p1[0]+p2[0])/2,(p1[1]+p2[1])/2
    ax.text(mx+(off if rot else 0),my+(0 if rot else off),txt,color="#0b4f9e",fontsize=fs,ha=ha,va=va,rotation=rot)
# ---------- 상면도 (위에서 본 그림) ----------
ax=a1
for s in (1,-1):
    ax.add_patch(Rectangle((-29-e, 29 if s>0 else -35),300,6,fc=C["pl"],ec="k",lw=0.8))
def vblock(cx,s,shape):
    y0=1*s; y1=29*s
    if shape=="V":
        pts=[(cx-37,y0),(cx-21,y0),(cx-4.5,y0+10*s),(cx+4.5,y0+10*s),(cx+21,y0),(cx+37,y0),(cx+37,y1),(cx-37,y1)]
    else:
        t=np.linspace(np.pi,0,40) if s>0 else np.linspace(np.pi,2*np.pi,40)
        arc=[(cx+10.15*np.cos(a),10.15*np.sin(a)) for a in t]
        arc=[(x,y) for x,y in arc if abs(y)>=1]
        pts=[(cx-37,y0),(arc[0][0],y0)]+arc+[(arc[-1][0],y0),(cx+37,y0),(cx+37,y1),(cx-37,y1)]
    ax.add_patch(Polygon(pts,closed=True,fc=C["bk"],ec="k",lw=0.8))
for s in (1,-1):
    vblock(0,s,"R"); vblock(L,s,"V")
for cx in (0,L):
    for dx in (-29,29):
        ax.add_patch(Rectangle((cx+dx-4,-35-8),8,85+8,fc=C["bo"],ec="k",lw=0.6))      # 볼트 몸통(머리 포함 표시)
        ax.add_patch(Rectangle((cx+dx-6.5,-35-8),13,8,fc=C["bo"],ec="k",lw=0.6))       # 머리
        ax.add_patch(Rectangle((cx+dx-6.5,35+1.6),13,6.5,fc="#e2c65a",ec="k",lw=0.6))  # 너트
# 축 (D컷이 +Y 를 향함)
t=np.linspace(0,2*np.pi,200); xs=10*np.cos(t); ys=np.minimum(10*np.sin(t),9)
ax.add_patch(Polygon(np.c_[xs,ys],closed=True,fc=C["sh"],ec="k",lw=1.0))
ax.add_patch(Circle((0,0),7,fc="white",ec="k",lw=0.6))
# 사각 너트 + 고정 볼트
ax.add_patch(Rectangle((-7,23),14,6,fc=C["nut"],ec="k",lw=0.8))
ax.add_patch(Rectangle((-4,9),8,35+14-9,fc=C["bo"],ec="k",lw=0.6,alpha=0.9))
ax.add_patch(Rectangle((-6.5,35+6),13,8,fc=C["bo"],ec="k",lw=0.6))
# 드라이버
ax.add_patch(Circle((L,0),11.7,fc=C["dr"],ec="k",lw=1.0))
ax.plot([-60,L+60],[0,0],"-.",color="gray",lw=0.5); 
for cx in (0,L): ax.plot([cx,cx],[-62,62],"-.",color="gray",lw=0.5)
dim(ax,(-29-e,-66),(300-29-e,-66),"판 길이 300 (두께 6, 폭 30, 2장)",off=-1.5,va="top")
dim(ax,(0,-54),(L,-54),f"축–드라이버 중심거리 약 {L} (끝 구멍 여유 {e} 가정 ①)",off=1)
dim(ax,(-29,58),(29,58),"볼트 피치 58",off=1)
dim(ax,(L-29,58),(L+29,58),"볼트 피치 58",off=1)
dim(ax,(L-37,66),(L+37,66),"블록 74",off=1)
dim(ax,(L+48,-29),(L+48,29),"판 안쪽 간격 58",off=2,rot=90,ha="left",va="center")
dim(ax,(L+62,-35),(L+62,35),"바깥 70",off=2,rot=90,ha="left",va="center")
dim(ax,(-52,1),(-52,29),"블록 28",off=-2,rot=90,ha="right",va="center")
ax.annotate("사각 너트 M8 (14×14×6)\n판과 블록 사이 포켓",(7,26),(48,84),fontsize=10,color="#a12622",arrowprops=dict(arrowstyle="->",color="#a12622"))
ax.annotate("고정 볼트 M8 → 축 평면부(D컷) 누름\n판 가운데 구멍 ø9 추가 필요",(0,46),(-95,84),fontsize=10,color="#7a5c00",arrowprops=dict(arrowstyle="->",color="#7a5c00"))
ax.annotate("로봇 축 ø20 h7\n(평면부 1 mm, 속구멍 ø14)",(-8,-6),(-98,-78),fontsize=10,arrowprops=dict(arrowstyle="->"))
ax.annotate("축 쪽 블록: 반원 홈 ø20 (추천안 ②)",(-30,-15),(-98,-92),fontsize=10,arrowprops=dict(arrowstyle="->"))
ax.annotate("전동 드라이버\n(잡는 지름 ø23 내외 추정 ③)",(L+8,-8),(L-70,-84),fontsize=10,arrowprops=dict(arrowstyle="->"))
ax.annotate("드라이버 쪽 블록: V홈\n(입구 42, 깊이 10, 바닥 9)",(L-25,12),(L-60,84),fontsize=10,arrowprops=dict(arrowstyle="->"))
ax.annotate("렌치볼트 M8×85 + 너트 (4곳)",(29,-40),(50,-84),fontsize=10,arrowprops=dict(arrowstyle="->"))
ax.text(-95,100,"상면도 (위에서 본 그림)",fontsize=13,weight="bold")
ax.set_xlim(-100,L+85); ax.set_ylim(-100,108); ax.set_aspect("equal"); ax.axis("off")
# ---------- 정면도 (옆에서 본 그림) ----------
ax=a2
ax.add_patch(Rectangle((-20,30),40,15,fc="#e9ecef",ec="k",lw=0.8))            # 스토퍼 ø40
ax.add_patch(Rectangle((-10,45),20,25,fc=C["sh"],ec="k",lw=0.8))             # 축 위쪽
ax.add_patch(Rectangle((-10,0),20,30,fc=C["sh"],ec="k",lw=0.8))             # 축 30 구간(가려짐)
ax.add_patch(Rectangle((-45,58),90,22,fc="#3b55a5",ec="k",lw=0.8))           # 로봇 팔 끝
ax.text(0,69,"로봇 2번 팔 끝",color="w",ha="center",va="center",fontsize=10)
ax.add_patch(Rectangle((-29-e,0),300,30,fc=C["pl"],ec="k",lw=0.8,alpha=0.92))
for cx in (0,L):
    for dx in (-29,29):
        ax.add_patch(Circle((cx+dx,15),6.5,fc=C["bo"],ec="k",lw=0.6)); ax.add_patch(Circle((cx+dx,15),2.5,fc="#555",ec="k",lw=0.4))
ax.add_patch(Circle((0,15),6.5,fc=C["bo"],ec="#a12622",lw=1.4))
# 드라이버 외형(추정)
ax.add_patch(Rectangle((L-17,30),34,75,fc="#444",ec="k",lw=0.8))             # 손잡이
ax.add_patch(Rectangle((L-19,105),38,35,fc="#8d949b",ec="k",lw=0.8))
ax.add_patch(Rectangle((L-11.7,0),23.4,30,fc=C["dr"],ec="k",lw=0.8,alpha=0.5))
ax.add_patch(Rectangle((L-15,-45),30,45,fc="#cfd4da",ec="k",lw=0.8))         # 클러치부
ax.add_patch(Rectangle((L-9,-75),18,30,fc="#cfd4da",ec="k",lw=0.8))
ax.add_patch(Rectangle((L-3,-92),6,17,fc="#aaa",ec="k",lw=0.8))
ax.plot([0,0],[-30,85],"-.",color="gray",lw=0.5); ax.plot([L,L],[-98,146],"-.",color="gray",lw=0.5)
dim(ax,(L+50,0),(L+50,30),"판 폭 30 = 축 길이 30 = 블록 높이 30",off=3,rot=90,ha="left",va="center")
dim(ax,(-29-e,-12),(-29,-12),f"{e} ①",off=-1.5,va="top")
dim(ax,(-29,-12),(29,-12),"58",off=-1.5,va="top")
ax.annotate("기계 스토퍼 ø40 (로봇 부품)",(-20,38),(-98,40),fontsize=10,arrowprops=dict(arrowstyle="->"))
ax.annotate("탄소판(CFRP) 6T, 앞뒤 2장",(120,8),(70,-40),fontsize=10,arrowprops=dict(arrowstyle="->"))
ax.annotate("고정 볼트 중심: 축 끝에서 15\n(평면부 구간 10~20의 가운데)",(0,15),(-98,-45),fontsize=10,color="#a12622",arrowprops=dict(arrowstyle="->",color="#a12622"))
ax.annotate("드라이버 외형은 사진 추정 ③",(L-19,120),(L-125,120),fontsize=10,arrowprops=dict(arrowstyle="->"))
ax.text(-95,135,"정면도 (옆에서 본 그림)",fontsize=13,weight="bold")
ax.text(-95,-90,"①②③ 은 확인 질문 번호입니다.  단위 mm.  확인용 약도이며 모델·제작 도면이 아닙니다.",fontsize=10,color="#555")
ax.set_xlim(-100,L+85); ax.set_ylim(-98,150); ax.set_aspect("equal"); ax.axis("off")
fig.suptitle("로봇 끝단 드라이버 브래킷 — 이해한 구조 확인용 약도 (EPSON T6-B602S)",fontsize=15,weight="bold",y=0.985)
fig.tight_layout(rect=(0,0,1,0.97)); fig.savefig(out,dpi=110); print("ok")
