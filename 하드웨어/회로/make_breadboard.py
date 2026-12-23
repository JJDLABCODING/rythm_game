import math
P=32
def cx(c): return 90+(c-1)*P
Y={'r+':260,'r-':292,'a':356,'b':388,'c':420,'d':452,'e':484,'f':548,'g':580,'h':612,'i':644,'j':676,'R+':740,'R-':772}
o=[]
A=o.append
F='Noto Sans CJK KR, Noto Sans CJK TC, sans-serif'
A(f'<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="1290" viewBox="0 0 1400 1290" font-family="{F}">')
A('<rect width="1400" height="1290" fill="#fff"/>')
A('<text x="30" y="46" font-size="30" font-weight="700" fill="#222">브레드보드 배치 — 코인형 피에조 4개 → 우노 R3 <tspan font-size="20" fill="#c0392b">(제안 · 실물 시험 전)</tspan></text>')
# board
A('<rect x="50" y="230" width="1010" height="570" rx="12" fill="#f3f1ea" stroke="#cfcab8" stroke-width="2"/>')
A('<rect x="50" y="508" width="1010" height="14" fill="#e2ddcd"/>')
for k,col in (('r+','#d62728'),('r-','#1f5fbf'),('R+','#d62728'),('R-','#1f5fbf')):
    yl=Y[k]+(-14 if k in('r+','R+') else 14)
    A(f'<line x1="70" y1="{yl}" x2="1040" y2="{yl}" stroke="{col}" stroke-width="2"/>')
    A(f'<text x="58" y="{Y[k]+6}" font-size="16" font-weight="700" fill="{col}">{"+" if "+" in k else "−"}</text>')
# strips highlight (signal columns)
chans=[(4,3),(3,9),(2,15),(1,21)]  # lane, m
for lane,m in chans:
    for c in (m,m+4):
        A(f'<rect x="{cx(c)-12}" y="{Y["a"]-14}" width="24" height="{Y["e"]-Y["a"]+28}" rx="6" fill="#ffe08a" opacity="0.55"/>')
A(f'<rect x="{cx(1)-12}" y="{Y["r-"]-12}" width="{cx(30)-cx(1)+24}" height="24" rx="6" fill="#9cc3ff" opacity="0.45"/>')
# holes
for c in range(1,31):
    for k in Y:
        A(f'<rect x="{cx(c)-4}" y="{Y[k]-4}" width="8" height="8" rx="1.5" fill="#6d6a60"/>')
for k in 'abcdefghij':
    A(f'<text x="70" y="{Y[k]+5}" font-size="13" text-anchor="middle" fill="#888">{k}</text>')
    A(f'<text x="1042" y="{Y[k]+5}" font-size="13" text-anchor="middle" fill="#888">{k}</text>')

def res(x1,y1,x2,y2,bands,label):
    A(f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="#9a9a9a" stroke-width="3"/>')
    mx,my=(x1+x2)/2,(y1+y2)/2; ang=math.degrees(math.atan2(y2-y1,x2-x1))
    g=[f'<g transform="translate({mx},{my}) rotate({ang})">','<rect x="-22" y="-8" width="44" height="16" rx="7" fill="#e7cf9f" stroke="#a88a52" stroke-width="1.5"/>']
    for i,bc in enumerate(bands):
        bx=[-14,-7,0,12][i]
        g.append(f'<rect x="{bx-2}" y="-8" width="4" height="16" fill="{bc}"/>')
    g.append('</g>'); A(''.join(g))
    for x,y in ((x1,y1),(x2,y2)): A(f'<circle cx="{x}" cy="{y}" r="4" fill="#9a9a9a"/>')
def zener(xs,ys,xg,yg):  # xs,ys = signal(band) end
    A(f'<line x1="{xs}" y1="{ys}" x2="{xg}" y2="{yg}" stroke="#9a9a9a" stroke-width="3"/>')
    mx,my=(xs+xg)/2,(ys+yg)/2; ang=math.degrees(math.atan2(ys-yg,xs-xg))
    A(f'<g transform="translate({mx},{my}) rotate({ang})"><rect x="-17" y="-7" width="34" height="14" rx="6" fill="#e8873a" stroke="#a5561c" stroke-width="1.5"/><rect x="9" y="-7" width="5" height="14" fill="#222"/></g>')
    for x,y in ((xs,ys),(xg,yg)): A(f'<circle cx="{x}" cy="{y}" r="4" fill="#9a9a9a"/>')
BR,BK,GR,RD,GD='#7b4a1e','#111','#2e9b3a','#d62728','#c9a227'
for lane,m in chans:
    xm=cx(m); xo=cx(m+4)
    # piezo
    px=cx(m-1)+6; py=150
    A(f'<text x="{px}" y="92" font-size="17" font-weight="700" text-anchor="middle" fill="#222">레인 {lane} <tspan font-size="14" font-weight="400" fill="#666">(키 {"DFJK"[lane-1]})</tspan></text>')
    A(f'<circle cx="{px}" cy="{py}" r="36" fill="#d9a640" stroke="#9a7020" stroke-width="2"/><circle cx="{px}" cy="{py}" r="23" fill="#f1efe6" stroke="#b9b39c"/>')
    A(f'<path d="M{px-14},{py+30} C{px-20},{py+80} {cx(m-2)},{Y["r-"]-60} {cx(m-2)},{Y["r-"]}" fill="none" stroke="#222" stroke-width="4"/>')
    A(f'<path d="M{px-4},{py+8} C{px+2},{py+70} {xm-30},{Y["a"]-40} {xm},{Y["a"]}" fill="none" stroke="#d62728" stroke-width="4"/>')
    A(f'<circle cx="{px-4}" cy="{py+8}" r="4" fill="#d62728"/><circle cx="{px-14}" cy="{py+30}" r="4" fill="#222"/>')
    A(f'<circle cx="{cx(m-2)}" cy="{Y["r-"]}" r="5" fill="#222"/><circle cx="{xm}" cy="{Y["a"]}" r="5" fill="#d62728"/>')
    res(xm,Y['b'],cx(m+1),Y['r-'],[BR,BK,GR,GD],'R1')
    zener(xm,Y['c'],cx(m+3),Y['r-'])
    res(xm,Y['d'],xo,Y['d'],[BR,BK,RD,GD],'R2')
# labels for lane1 parts
m=21; xm=cx(m)
def tag(x,y,t,tx,ty):
    A(f'<line x1="{x}" y1="{y}" x2="{tx}" y2="{ty}" stroke="#555" stroke-width="1.2"/>')
# jumpers to uno
pins={'A5':330,'A4':362,'A3':394,'A2':426,'A1':458,'A0':490,'Vin':600,'GND':632,'GND2':664,'5V':696,'3.3V':728}
UY=944
jcol={4:'#f2b705',3:'#2e9b3a',2:'#1f8fd6',1:'#8e44ad'}
hy={4:820,3:840,2:860,1:880}
for lane,m in chans:
    xo=cx(m+4); pin=pins['A%d'%(lane-1)]; c=jcol[lane]
    A(f'<path d="M{xo},{Y["e"]} L{xo},{hy[lane]-10} Q{xo},{hy[lane]} {xo+(10 if pin>xo else -10)},{hy[lane]} L{pin+(-10 if pin>xo else 10)},{hy[lane]} Q{pin},{hy[lane]} {pin},{hy[lane]+10} L{pin},{UY}" fill="none" stroke="{c}" stroke-width="5" stroke-linejoin="round" opacity="0.95"/>')
    A(f'<circle cx="{xo}" cy="{Y["e"]}" r="5" fill="{c}"/>')
# GND jumper
gx=cx(29)
A(f'<path d="M{gx},{Y["r-"]} L{gx},{Y["r-"]-28} L1085,{Y["r-"]-28} L1085,900 L{pins["GND"]},900 L{pins["GND"]},{UY}" fill="none" stroke="#111" stroke-width="5" stroke-linejoin="round"/>')
A(f'<circle cx="{gx}" cy="{Y["r-"]}" r="5" fill="#111"/>')
for c in [1,5,10,15,20,25,30]:
    A(f'<text x="{cx(c)+(12 if c in (25,) else 0)}" y="{Y["j"]+32}" font-size="12" text-anchor="middle" fill="#888" stroke="#f3f1ea" stroke-width="4" paint-order="stroke">{c}</text>')
# Uno
A('<rect x="200" y="930" width="800" height="230" rx="14" fill="#1b6ca8" stroke="#0f4a78" stroke-width="3"/>')
A('<rect x="310" y="934" width="200" height="22" rx="3" fill="#222"/><rect x="580" y="934" width="232" height="22" rx="3" fill="#222"/>')
names=[('A5','A5'),('A4','A4'),('A3','A3'),('A2','A2'),('A1','A1'),('A0','A0'),('Vin','Vin'),('GND','GND'),('GND2','GND'),('5V','5V'),('3.3V','3.3V')]
for k,n in names:
    x=pins[k]; used=k in('A0','A1','A2','A3','GND')
    A(f'<rect x="{x-5}" y="{UY-5}" width="10" height="10" fill="{"#fff" if used else "#666"}"/>')
    A(f'<text x="{x}" y="978" font-size="{14 if used else 12}" font-weight="{700 if used else 400}" text-anchor="middle" fill="{"#fff" if used else "#9fc0dd"}">{n}</text>')
A('<text x="410" y="1000" font-size="13" text-anchor="middle" fill="#cfe2f3">ANALOG IN</text><text x="696" y="1000" font-size="13" text-anchor="middle" fill="#cfe2f3">POWER</text>')
A('<text x="600" y="1075" font-size="26" font-weight="700" text-anchor="middle" fill="#fff">Arduino UNO R3</text>')
A('<text x="600" y="1105" font-size="14" text-anchor="middle" fill="#cfe2f3">핀 줄이 브레드보드 쪽을 보게 거꾸로 놓은 모습 (USB가 오른쪽)</text>')
A('<rect x="1000" y="1010" width="62" height="58" rx="4" fill="#c7cdd4" stroke="#7a828b" stroke-width="2"/>')
A('<path d="M1062,1039 C1100,1039 1100,1000 1140,1000" fill="none" stroke="#555" stroke-width="6"/><text x="1150" y="1006" font-size="16" fill="#333">USB 선 → PC</text>')
# legend panel
L=[]
A('<rect x="1110" y="230" width="270" height="640" rx="12" fill="#f7f9fc" stroke="#c9d3e0"/>')
def T(y,t,s=15,w=400,c='#333'): A(f'<text x="1126" y="{y}" font-size="{s}" font-weight="{w}" fill="{c}">{t}</text>')
T(262,'꽂는 자리 (레인 1 기준)',18,700,'#1b4f8a')
T(290,'신호 열 21, 출력 열 25')
T(318,'① 피에조 빨강 → a21',15,700,'#d62728')
T(342,'② 피에조 검정 → − 레일 19',15,700,'#222')
T(366,'③ R1 1MΩ: b21 ↔ − 레일 22')
T(390,'④ 제너: c21 ↔ − 레일 24',15,700)
T(410,'     검은 띠가 c21 쪽!',14,700,'#c0392b')
T(434,'⑤ R2 1kΩ: d21 ↔ d25')
T(458,'⑥ 점퍼 e25 → 우노 A0')
T(486,'다른 레인은 6칸씩 왼쪽:',14,700,'#1b4f8a')
T(508,'레인2 열 15·19 → A1',14)
T(528,'레인3 열 9·13 → A2',14)
T(548,'레인4 열 3·7 → A3',14)
T(576,'⑦ − 레일 29 → 우노 GND',15,700)
T(610,'브레드보드 원리',17,700,'#1b4f8a')
T(634,'• 노란 칸: 세로 a~e 다섯 구멍',14)
T(654,'  은 안에서 이어져 있다',14)
T(678,'• 파란 줄: − 레일은 가로로',14)
T(698,'  전부 이어져 있다',14)
T(722,'• 가운데 홈 위아래는 안 이어짐',14)
T(756,'저항 색띠',17,700,'#1b4f8a')
T(780,'1MΩ = 갈·검·초·금',14)
T(800,'1kΩ = 갈·검·빨·금',14)
T(824,'제너 1N4733A = 주황 유리,',14)
T(844,'  검은 띠 = 캐소드(+ 쪽)',14)
# notes
A('<rect x="20" y="1180" width="1360" height="98" rx="12" fill="#fff4f2" stroke="#e8b4ab"/>')
A('<text x="40" y="1210" font-size="18" font-weight="700" fill="#a93226">주의</text>')
A('<text x="40" y="1236" font-size="15" fill="#333">• 처음엔 레인 1(열 21·25)만 꽂고 시리얼 모니터로 A0 값을 본 뒤 나머지를 꽂는다. 우노 USB를 뺀 상태에서 꽂고 뺀다. 5V·+ 레일은 쓰지 않는다.</text>')
A('<text x="40" y="1262" font-size="15" fill="#333">• 줄 글자(a~j)·숫자는 보드마다 다를 수 있다 — 같은 "세로 다섯 구멍 묶음"에 꽂는 것이 중요. 긴 보드는 레일이 가운데서 끊긴 것이 있으니 이어졌는지 확인.</text>')
A('</svg>')
import os; open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'브레드보드-배치.svg'),'w').write('\n'.join(o))
