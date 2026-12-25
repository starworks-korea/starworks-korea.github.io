# 맥 설치 화면의 선택 목록 (맥에 기본으로 있는 python3 사용)
import json, sys
from xml.sax.saxutils import quoteattr as q
apps, version = json.load(open(sys.argv[1], encoding='utf-8')), sys.argv[2]
parts = [(c['id'], c['name']) for c in apps['components']] + [('starcam', '터미널용 CAM (starcam)')]
print('<?xml version="1.0" encoding="utf-8"?>\n<installer-gui-script minSpecVersion="2">')
print('<title>스타웍스 프로그램</title><options customize="allow" require-scripts="false" hostArchitectures="arm64,x86_64"/>')
print('<domains enable_localSystem="true" enable_anywhere="false" enable_currentUserHome="false"/>')
print('<volume-check><allowed-os-versions><os-version min="11.0"/></allowed-os-versions></volume-check>')
print('<welcome file="welcome.html" mime-type="text/html"/><conclusion file="conclusion.html" mime-type="text/html"/>')
print('<choices-outline><line choice="base"/>' + ''.join(f'<line choice={q(i)}/>' for i, _ in parts) + '</choices-outline>')
print('<choice id="base" title="기본 (첫 화면)" enabled="false" selected="true"><pkg-ref id="kr.starworks.offline.base"/></choice>')
for i, n in parts:
    print(f'<choice id={q(i)} title={q(n)}><pkg-ref id="kr.starworks.offline.{i}"/></choice>')
for i in ['base'] + [i for i, _ in parts]:
    print(f'<pkg-ref id="kr.starworks.offline.{i}" version={q(version)}>{i}.pkg</pkg-ref>')
print('</installer-gui-script>')
