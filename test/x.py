from PIL import Image
import sys
a=[Image.open(f'test/out/{n}.png').convert('RGB') for n in sys.argv[2:]]
w=a[0].width;im=Image.new('RGB',(w*2,sum(max(x.height for x in a[i:i+2]) for i in range(0,len(a),2))))
y=0
for i in range(0,len(a),2):
    for j,x in enumerate(a[i:i+2]): im.paste(x,(j*w,y))
    y+=max(x.height for x in a[i:i+2])
im.save('test/out/'+sys.argv[1]+'.png')
