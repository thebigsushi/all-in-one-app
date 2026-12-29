import re,json,os,collections,sys,shutil
OUT='/tmp/work/site/data';shutil.rmtree(OUT,ignore_errors=True);os.makedirs(OUT)
N=96
def num(s):
    try:v=float(s)
    except:return None
    return v if v==v and 0<=v<1e6 else None
def r(v):
    if v is None:return None
    v=round(v,1);return int(v) if v==int(v) else v
def ok(c):
    if not c.isdigit() or len(c) not in(8,13):return False
    d=[int(x) for x in c.zfill(14)];return sum(x*(3 if i%2==0 else 1) for i,x in enumerate(d))%10==0
clean=lambda s:re.sub(r'\s+',' ',s.replace('&quot;','"').replace('&amp;','&').replace('&#39;',"'")).strip()
c=collections.Counter();S=[[] for _ in range(N)];pop=[];seen=set()
for l in open('/tmp/work/us.tsv',encoding='utf8',errors='replace'):
    f=l.rstrip('\n').split('\t')
    if len(f)!=18 or 'United States' not in f[4]:continue
    code=f[0]
    if not ok(code):c['badcode']+=1;continue
    name=clean(f[1])[:80]
    if not name:c['noname']+=1;continue
    kc=num(f[10]);
    if kc is None and num(f[11]) is not None:kc=num(f[11])/4.184
    p,cb,fa=num(f[16]),num(f[13]),num(f[12])
    if None in(kc,p,cb,fa):c['nonutr']+=1;continue
    if kc>910 or p+cb+fa>106:c['impossible']+=1;continue
    if code in seen:c['dup']+=1;continue
    seen.add(code)
    est=4*p+4*cb+9*fa
    off=abs(est-kc)>max(30,.3*max(est,kc))
    sg=num(f[6]);st=re.sub(r'\d+\.\d{3,}',lambda m:str(r(float(m[0]))),clean(f[5]))[:40]
    if not sg or sg>1500:sg=None;st=''
    na=num(f[17]);na=round(na*1000) if na is not None and na<=40 else None
    brand=clean(f[3].split(',')[0])[:40]
    row=[code,name,brand,st,r(sg),r(kc),r(p),r(cb),r(fa),r(num(f[15])),r(num(f[14])),na]
    if off:row.append(1);c['off']+=1
    S[int(code)%N].append(row);c['kept']+=1
    u=num(f[8]) or 0
    if u:c['scanned']+=1
    pop.append((u,sg is not None and not off,row))
for i,s in enumerate(S):
    s.sort();open(f'{OUT}/b{i}.json','w').write('[\n'+',\n'.join(json.dumps(x,ensure_ascii=False,separators=(',',':')) for x in s)+'\n]')
print(c,sum(os.path.getsize(f'{OUT}/{x}') for x in os.listdir(OUT))/2**20,'MiB',max(os.path.getsize(f'{OUT}/{x}') for x in os.listdir(OUT)))
pop.sort(key=lambda x:(-x[0],not x[1]))
print([sum(1 for x in pop if x[0]>=k) for k in(1,2,3,5,10)])
P=[x[2] for x in pop if x[1] and x[0]>0 and re.match('0|1[0-3]\\d{11}',x[2][0]) and len(x[2][0])==13][:30000]
open(f'{OUT}/popular.json','w').write('[\n'+',\n'.join(json.dumps(x,ensure_ascii=False,separators=(',',':')) for x in P)+'\n]')
print(len(P),os.path.getsize(f'{OUT}/popular.json')/2**20);
for x in P[:12]+P[-5:]:print(x)
# basics
B=[];D={}
for l in open('/tmp/dl/sr/package/data/FOOD_DES.txt',encoding='latin1'):
    f=[x.strip('~') for x in l.rstrip('\r\n').split('^')];D[f[0]]=f[2]
X={'14209':['1 cup (8 fl oz)',237],'09040':['1 medium',118],'09003':['1 medium',182],'09200':['1 medium',131],'01129':['1 large',50],'11352':['1 medium',173],'11674':['1 medium',173],'09037':['1 avocado',201],'11529':['1 medium',123],'11124':['1 medium',61],'09252':['1 medium',178],'09236':['1 medium',150],'09316':['1 medium',12]}

for l in open('/tmp/dl/sr/package/data/ABBREV.txt',encoding='latin1'):
    f=[x.strip('~') for x in l.rstrip('\r\n').split('^')]
    if len(f)<53:c['short']+=1;continue
    v=[num(x) for x in(f[3],f[4],f[7],f[5],f[8],f[9])];na=num(f[15])
    if None in v[:4]:continue
    m=[[re.sub(r',?\s+\(',' (',re.sub(r'\s+',' ',f[i+1])),r(num(f[i]))] for i in(48,50) if num(f[i]) and f[i+1]]
    if f[0] in X:print(f[0],D[f[0]],m);m=[X[f[0]]]+[z for z in m if z[0]!=X[f[0]][0]]
    if re.match('Babyfood|Infant',D[f[0]]):continue
    B.append([f[0],D[f[0]],*map(r,v),r(na),m])
open(f'{OUT}/basics.json','w').write('[\n'+',\n'.join(json.dumps(x,ensure_ascii=False,separators=(',',':')) for x in B)+'\n]')
print(len(B),os.path.getsize(f'{OUT}/basics.json')/2**20,c['short'])
