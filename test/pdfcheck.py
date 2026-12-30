import sys,json; sys.path.insert(0,'test/out/py'); import pypdfium2 as P
def pages(f): d=P.PdfDocument(f); return [d[i].get_textpage().get_text_range() for i in range(len(d))]
i=json.load(open('test/out/doc-info.json')); t=pages(sys.argv[1]); bad=0; import re
sq=[re.sub(r'(?<=\d-)\s+(?=\d)','',re.sub(r'\s+',' ',x)) for x in t]
for m,p in i['o']:
    w=[k for k,x in enumerate(sq) if re.search(re.escape(m)+r'(?!\d)',x) and not (m.startswith('Section') and 'Contents' in x and k!=p)]
    if p not in w: bad+=1; bad<8 and print(m,'app page',p,'pdf',w)
print('pages app',i['n'],'pdf',len(t),'markers',len(i['o']),'wrong',bad)
