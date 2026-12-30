# python test/pdf2png.py in.pdf out.png [max pages]: pages side by side
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), 'out', 'py'))
import pypdfium2 as p
from PIL import Image
d = p.PdfDocument(sys.argv[1]); n = min(len(d), int(sys.argv[3]) if len(sys.argv) > 3 else 4)
im = [d[i].render(scale=1.3).to_pil().convert('RGB') for i in range(n)]
o = Image.new('RGB', (sum(x.width + 10 for x in im), max(x.height for x in im)), '#888'); x = 0
for i in im: o.paste(i, (x, 0)); x += i.width + 10
o.save(sys.argv[2]); print(len(d), 'pages', d[0].get_size())
print(d[0].get_textpage().get_text_range()[:300].replace('\r\n', ' / '))
