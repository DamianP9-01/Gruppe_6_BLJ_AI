import csv, re, sys
from pathlib import Path
from reportlab.graphics.barcode.qr import QrCodeWidget
from reportlab.graphics.shapes import Drawing
from reportlab.graphics import renderSVG
base = sys.argv[1].rstrip('/') if len(sys.argv)>1 else ''
if base and not re.fullmatch(r'https://[A-Za-z0-9.-]+',base):
    raise SystemExit('HTTPS-Domain ohne Pfad angeben')
dest=Path('links' if base else 'test-ids')
dest.mkdir(exist_ok=True)
seen=set()
for row in csv.DictReader(open('inventar.csv',encoding='utf-8-sig')):
    key=row['id']
    if not re.fullmatch('[A-Z]+-[0-9]{3}',key) or key in seen:
        raise ValueError(key)
    seen.add(key)
    value=base+'/device/'+key if base else key
    drawing=Drawing(240,240)
    drawing.add(QrCodeWidget(value,barWidth=240,barHeight=240,barLevel='M'))
    renderSVG.drawToFile(drawing,str(dest/(key+'.svg')))
    print(value)
