# python test/sheetpng.py in.pdf out.png first last [cols]: small contact sheet
import sys; sys.path.insert(0,'test/out/py'); import pypdfium2 as p
from PIL import Image
d=p.PdfDocument(sys.argv[1]); a,b=int(sys.argv[3]),min(int(sys.argv[4]),len(d)); c=int(sys.argv[5]) if len(sys.argv)>5 else 6
im=[d[i].render(scale=.55 if c>4 else .9).to_pil().convert('RGB') for i in range(a,b)]; w,h=im[0].width+8,im[0].height+8
o=Image.new('RGB',(w*c,h*(-(-len(im)//c))),'#777')
for i,x in enumerate(im): o.paste(x,(i%c*w,i//c*h))
o.save(sys.argv[2])
