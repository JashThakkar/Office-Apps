# black tiles, the same drawings in each app's accent color
from PIL import Image, ImageDraw, ImageChops
N=1024
def grad(a,b):
    g=Image.new('RGB',(1,N)); [g.putpixel((0,y),tuple(int(p+(q-p)*y/(N-1)) for p,q in zip(a,b))) for y in range(N)]; return g.resize((N,N)).convert('RGBA')
def rr(box,r,**k): m=Image.new('L',(N,N)); ImageDraw.Draw(m).rounded_rectangle(box,r,**k); return m
def make(f,a,b,draw,small):
    for tag,fn in(('',draw),('s',small)):
        o=Image.new('RGBA',(N,N)); o.paste(grad((58,60,66),(26,27,30)),(0,0),rr((40,40,984,984),220,fill=255)); o.paste(grad((22,23,26),(6,6,8)),(0,0),rr((50,50,974,974),211,fill=255))
        m=Image.new('L',(N,N)); fn(ImageDraw.Draw(m)); o.paste(grad(a,b),(0,0),m)
        if tag: sm=o
        else: big=o
    big.resize((512,512),1).save(f'build/{f}.png'); S=(16,20,24,32,40,48,64,128,256)
    im=[(sm if s<40 else big).resize((s,s),1) for s in S]; im[-1].save(f'build/{f}.ico',sizes=[(s,s) for s in S],append_images=im[:-1]); return big,im
def sheet(w,c):
    def f(d):
        d.rounded_rectangle((226,226,798,798),72,outline=255,width=w); d.line((230,420,794,420),fill=255,width=w); d.line((430,420,430,794),fill=255,width=w)
        if c: d.rounded_rectangle((522,512,706,706),30,fill=255)
    return f
def doc(h,full):
    def f(d):
        for y,x in(((256,560),(408,774),(560,774),(712,620)) if full else ((250,600),(470,790),(690,600))): d.rounded_rectangle((240,y,x,y+h),h//2,fill=255)
        if full: d.rounded_rectangle((694,672,734,816),20,fill=255)
    return f
r=[make('sheet',(74,240,160),(22,176,104),sheet(44,1),sheet(76,0)),make('doc',(120,170,255),(52,108,255),doc(54,1),doc(96,0))]
o=Image.new('RGB',(1150,620),'#e9e9e6'); ImageDraw.Draw(o).rectangle((0,310,1150,620),fill='#1c2430')
for j in(0,310):
    x=20
    for big,im in r:
        q=big.resize((240,240),1); o.paste(q,(x,j+30),q); x+=260
        y=j+30
        for s in(64,48,32,24,16): q=im[(16,20,24,32,40,48,64).index(s)]; o.paste(q,(x,y),q); y+=s+10
        x+=110
o.save('test/out/icons.png')
