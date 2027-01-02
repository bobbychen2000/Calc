"""Makes the picture files of the clouds map: sat.json (real satellite clouds and radar, the last hour), fc.json (the next 12 hours, or until END,
a time such as 2027-01-03T04:00+00:00), wide.json (both, for the map around the close view; clouds and rain only, see-through) and meta.json
(when it ran). Every picture also carries the rain as numbers on two grids, so the page can read it at any spot. Run it in the folder that holds
base.webp:  python3 update.py"""
import sys,io,os,re,json,gzip,zlib,struct,base64,time,datetime as dt
import numpy as np, requests
from PIL import Image
from concurrent.futures import ThreadPoolExecutor
GO,MR,HR=('https://%s.s3.amazonaws.com/'%b for b in('noaa-goes18','noaa-mrms-pds','noaa-hrrr-bdp-pds'))
S=requests.Session(); S.mount('https://',requests.adapters.HTTPAdapter(pool_maxsize=24,max_retries=4))
W,E,B,N=-124.6,-120.6,35.95,39.2; PW,PH=840,860; QW,QH=300,308
XW,XE,XB,XN=-122.56,-121.84,37.20,37.826; XPW,XPH=288,316; HPW,HPH=128,140  # the close view
PLACES=[(-122.42,37.77),(-122.27,37.80),(-122.32,37.56),(-122.18,37.45),(-122.43,37.46),(-121.99,37.55),(-121.89,37.33)]  # seven towns around the Bay, only for pages that don't read the grids
UT=dt.timezone.utc; END=dt.datetime.fromisoformat(os.environ['END']) if os.environ.get('END') else dt.datetime.now(dt.timezone.utc)+dt.timedelta(hours=12,minutes=14)  # 12 hours ahead, in 15-minute steps
D00=dt.datetime(2027,1,1,12,tzinfo=UT)
iso=lambda t:t.strftime('%Y-%m-%dT%H:%MZ')
def grid(w,h,m=0.):
    dx,dy=(E-W)/(w-1),(N-B)/(h-1); a,b=int(m/dx),int(m/dy)
    return [*np.meshgrid(W+dx*np.arange(-a,w+a),N-dy*np.arange(-b,h+b)),a,b]
LO,LA=np.meshgrid(np.linspace(W,E,PW),np.linspace(N,B,PH))
ss=lambda a,lo,hi:(lambda t:t*t*(3-2*t))(np.clip((a-lo)/(hi-lo),0,1))
def get(u,a=None,b=None):
    r=S.get(u,headers={'Range':f'bytes={a}-{b}'} if a is not None else {},timeout=60); r.raise_for_status(); return r.content
def ls(bucket,prefix,after=''):
    out=[];tok=None
    while 1:
        p={'list-type':2,'prefix':prefix}
        if after: p['start-after']=after
        if tok: p['continuation-token']=tok
        t=S.get(bucket,params=p,timeout=60).text; out+=[(k,int(z)) for k,z in re.findall(r'<Key>([^<]*)</Key>.*?<Size>(\d+)</Size>',t,re.S)]
        m=re.search(r'<NextContinuationToken>([^<]*)',t)
        if not m: return out
        tok=m[1]
def cosz(t,lo,la):
    d=t.timetuple().tm_yday; h=t.hour+t.minute/60; g=2*np.pi*(d-1+(h-12)/24)/365
    eq=229.18*(0.000075+0.001868*np.cos(g)-0.032077*np.sin(g)-0.014615*np.cos(2*g)-0.040849*np.sin(2*g))
    dc=0.006918-0.399912*np.cos(g)+0.070257*np.sin(g)-0.006758*np.cos(2*g)+0.000907*np.sin(2*g)
    ha=np.radians((h*60+eq+4*lo)/4-180); p=np.radians(la); return np.sin(p)*np.sin(dc)+np.cos(p)*np.cos(dc)*np.cos(ha)
def bil(v,r,c):
    r=np.clip(r,0,v.shape[0]-1.001); c=np.clip(c,0,v.shape[1]-1.001); i=r.astype(int);j=c.astype(int);a=(r-i).astype(np.float32);b=(c-j).astype(np.float32)
    return (v[i,j]*(1-b)+v[i,j+1]*b)*(1-a)+(v[i+1,j]*(1-b)+v[i+1,j+1]*b)*a
def b64(im,**k): f=io.BytesIO(); im.save(f,'WEBP',**k); return base64.b64encode(f.getvalue()).decode()
HERE=os.path.dirname(os.path.abspath(__file__))  # base.webp lies beside this script; the files are written to the folder it runs in
base=np.asarray(Image.open(os.path.join(HERE,'base.webp')).convert('RGB'),np.float32)/255
baseQ=np.asarray(Image.open(os.path.join(HERE,'base.webp')).convert('RGB').resize((QW,QH),Image.LANCZOS),np.float32)/255
# ---- a small reader for the HDF5 files that GOES uses ----
class H5:
    def __init__(s,key,size,blk=1<<18): s.u,s.n,s.b,s.c=GO+key,size,blk,{}; s.head=s.rd(0,min(size,blk))
    def rd(s,a,n):
        o=b''
        for i in range(a//s.b,(a+n-1)//s.b+1):
            if i not in s.c: s.c[i]=get(s.u,i*s.b,min(s.n,(i+1)*s.b)-1)
            o+=s.c[i]
        return o[a%s.b:a%s.b+n]
    def var(s,name):
        """shape, chunk shape, filters, layout address of a variable, found by the link that names it"""
        nm=bytes([len(name)])+name.encode()
        for m in re.finditer(re.escape(nm),s.head):
            a=int.from_bytes(s.head[m.end():m.end()+8],'little')
            if 0<a<s.n and s.rd(a,4)==b'OHDR': return s.obj(a)
        raise KeyError(name)
    def obj(s,a):
        h=s.rd(a,32); fl=h[5]; q=6+(16 if fl&32 else 0)+(4 if fl&16 else 0); z=1<<(fl&3); n=int.from_bytes(h[q:q+z],'little'); todo=[(a+q+z,n)]; o={}
        while todo:
            p,n=todo.pop(0); d=s.rd(p,n); i=0
            while i+4<=len(d):
                t=d[i]; l=int.from_bytes(d[i+1:i+3],'little'); i+=4+(2 if fl&4 else 0); b=d[i:i+l]; i+=l
                if t==16: x,y=struct.unpack('<QQ',b[:16]); todo.append((x+4,y-8))
                elif t in(1,3,8,11): o[t]=b
        sp=o[1]; nd=sp[1]; k=8 if sp[0]==1 else 4; o['shape']=struct.unpack('<%dQ'%nd,sp[k:k+8*nd]); ly=o[8]; o['cls']=ly[1]
        if ly[1]==2: r=ly[2]; o['bt']=int.from_bytes(ly[3:11],'little'); o['ch']=struct.unpack('<%dI'%r,ly[11:11+4*r])
        return o
    def chunks(s,a,nd):
        h=s.rd(a,24); lv,n=h[5],int.from_bytes(h[6:8],'little'); kz=8+8*(nd+1); d=s.rd(a+24,n*(kz+8)+kz)
        for i in range(n):
            q=i*(kz+8); sz=int.from_bytes(d[q:q+4],'little'); of=struct.unpack('<%dQ'%nd,d[q+8:q+8+8*nd]); ad=int.from_bytes(d[q+kz:q+kz+8],'little')
            if lv: yield from s.chunks(ad,nd)
            else: yield of,ad,sz
    def read(s,name,typ,box=None):
        v=s.var(name); nd=len(v['shape']); w=np.dtype(typ).itemsize; box=box or [(0,x) for x in v['shape']]; ch=v['ch'][:nd]; out=np.zeros([b-a for a,b in box],typ)
        for of,ad,sz in s.chunks(v['bt'],nd):
            if any(o>=b or o+c<=a for o,c,(a,b) in zip(of,ch,box)): continue
            x=zlib.decompress(s.rd(ad,sz)); x=np.frombuffer(x,np.uint8).reshape(w,-1).T.copy().tobytes(); x=np.frombuffer(x,typ).reshape(ch)
            so=tuple(slice(max(o,a)-a,min(o+c,b)-a) for o,c,(a,b) in zip(of,ch,box)); si=tuple(slice(max(o,a)-o,min(o+c,b)-o) for o,c,(a,b) in zip(of,ch,box)); out[so]=x[si]
        return out
def scan():
    rq,rp,H,e2=6378137.,6356752.31414,42164160.,0.00669438002290; p,l,l0=np.radians(LA),np.radians(LO),np.radians(-137.)
    pc=np.arctan((rp/rq)**2*np.tan(p)); rc=rp/np.sqrt(1-e2*np.cos(pc)**2); x=H-rc*np.cos(pc)*np.cos(l-l0); y=-rc*np.cos(pc)*np.sin(l-l0); z=rc*np.sin(pc)
    return np.arcsin(-y/np.sqrt(x*x+y*y+z*z)),np.arctan(z/x)
SX,SY=scan()
# channel: grid step, first x, first y, value scale, value offset
CH={'01':(2.8e-5,-.069986,.128226,.00031746,0),'02':(1.4e-5,-.069993,.128233,.00031746,0),'03':(2.8e-5,-.069986,.128226,.00031746,0),'07':(5.6e-5,-.069972,.128212,.01309618,197.31),'13':(5.6e-5,-.069972,.128212,.06145332,89.62)}
def chan(c,key,size):
    st,x0,y0,sc,of=CH[c]; q=(SX-x0)/st; r=(y0-SY)/st; r0,r1,c0,c1=int(r.min())-1,int(r.max())+3,int(q.min())-1,int(q.max())+3
    v=H5(key,size).read('CMI','<i2',[(r0,r1),(c0,c1)]).astype(np.float32); bad=v<0; v=v*sc+of
    if bad.any(): v[bad]=np.median(v[~bad]) if (~bad).any() else 0
    return bil(v,r-r0,q-c0)
def paint(ch,t):
    mu=cosz(t,LO,LA); day=ss(mu,.06,.22)[...,None]; m=np.clip(mu,.12,1); out=0
    if day.max()>0:
        h=1/np.clip(mu,.2,1); r,n,b=ch['02']/m-.018*h,ch['03']/m-.008*h,ch['01']/m-.052*h; rgb=np.clip(np.stack([r,.45*r+.1*n+.45*b,b],-1),0,None)
        L=rgb.mean(-1,keepdims=True); rgb=np.clip(L+(rgb-L)*1.2,0,None); x=rgb/(1+rgb*.42)/.72; out=day*np.clip(np.clip(x,0,1)**.5*1.05-.03,0,1)
    if day.min()<1:
        hi=ss(-ch['13'],-288,-228); low=ss(ch['13']-ch['07'],1.,4.)*.5*(1-hi); k=np.clip(hi+low,0,1)[...,None]
        out=out+(1-day)*(base*np.array([.42,.47,.6])*(1-k)+np.array([.84,.88,.94])*k)
    kd=0.; bd=1.
    if day.max()>0:
        L1=np.clip(rgb.mean(-1),0,1.2).astype(np.float32); im1=Image.fromarray(L1); soft=np.asarray(im1.resize((PW//14,PH//14),Image.BOX).resize((PW,PH),Image.BICUBIC)); kd=ss(L1+(L1-soft)*.6,.13,.5)*.97; bd=np.clip(.80+.20*ss(soft,.2,.8)+(L1-soft)*1.5,.5,1)
    ir=np.clip(ss(-ch['13'],-288,-232)+ss(ch['13']-ch['07'],1.,4.)*.6,0,.95) if '07' in ch else ss(-ch['13'],-288,-232)*.95
    dd=day[...,0]; k=dd*np.maximum(kd,ss(-ch['13'],-262,-222)*.9)+(1-dd)*ir
    return Image.fromarray((np.clip(out,0,1)*255).astype(np.uint8)),k.astype(np.float32),np.where(dd>.5,bd,.9).astype(np.float32)
XLO,XLA=np.meshgrid(np.linspace(XW,XE,XPW),np.linspace(XN,XB,XPH))
def close(z,lo=XLO,la=XLA): return bil(z.astype(np.float32),(N-la)/(N-B)*(z.shape[0]-1),(lo-W)/(E-W)*(z.shape[1]-1))
RK=np.log(np.array([.08,.4,1.2,2.5,5,12,30,70])); RV=np.array([(196,226,255),(110,180,255),(38,108,245),(60,190,140),(255,214,50),(255,128,26),(224,30,44),(150,8,74)],np.float32)
def tint(z):
    """colour of rain, smooth from pale blue to dark red, and how strongly it colours the cloud"""
    l=np.log(np.clip(z,.02,99)); return np.stack([np.interp(l,RK,RV[:,i]) for i in range(3)],-1),ss(l,np.log(.06),np.log(.6))
def cloudpic(k,b,z=None,Q=(48,60)):
    v=np.clip(b,0,1)[...,None]; c=v*np.array([250,252,255.]); al=np.clip(k,0,1)*.80
    if z is not None and z.max()>.05: t,q=tint(z); q=q*.93; c=c*(1-q[...,None])+t*(.70+.38*np.clip((v-.5)/.5,0,1))*q[...,None]; al=np.maximum(al*(1-q)+q*.90,al)
    return b64(Image.fromarray(np.dstack([c,al*255]).clip(0,255).astype(np.uint8),'RGBA'),quality=Q[0],alpha_quality=Q[1],method=5)
def tallpic(z):
    """0 to 255: how heavy the rain is, for the height of the clouds in 3D"""
    if z is None or z.max()<.08: return ''
    r,c=up(*z.shape,HPH,HPW); return b64(Image.fromarray((np.clip((np.log(np.clip(bil(z.astype(np.float32),r,c),.05,70))-np.log(.08))/np.log(70/.08),0,1)*255).astype(np.uint8),'L'),quality=70,method=5)
MER=lambda p:np.log(np.tan(np.pi/4+np.radians(p)/2))
def rows(a,b,h=560,w=546):
    """where each point of a wide picture lies in a grid of a rows and b columns; rows are spaced as on the web map"""
    la=np.degrees(2*np.arctan(np.exp(np.linspace(MER(N),MER(B),h)))-np.pi/2); return np.repeat(((N-la)/(N-B)*(a-1))[:,None],w,1).astype(np.float32),up(a,b,h,w)[1]
def wide(k,z):
    q=rows(*k.shape); k=bil(k.astype(np.float32),*q); n=bil(NOISE,q[0]*1.9%256,q[1]*1.9%256)
    return cloudpic(np.clip(k+(n-.5)*1.6*k*(1.15-k),0,1),np.clip(.90+(n-.5)*.36,0,1),bil(z.astype(np.float32),*q),Q=(38,45))
def up(a,b,h,w): r,c=np.mgrid[0:h,0:w].astype(np.float32); return r*(a-1)/(h-1),c*(b-1)/(w-1)
def _noise():
    g=np.random.default_rng(7); o=np.zeros((256,256),np.float32); r,c=np.mgrid[0:256,0:256].astype(np.float32)
    for n,a in((8,.42),(16,.28),(32,.18),(64,.12)):
        q=np.pad(g.random((n,n)).astype(np.float32),((0,2),(0,2)),'wrap'); o+=a*bil(q,r*n/256,c*n/256)
    return np.pad((o-o.min())/(o.max()-o.min()),((0,1),(0,1)),'wrap')
NOISE=_noise()
def rough(lo,la,v,m,off=0.): return bil(NOISE,((la-v[1]*m)/.62*256+off)%256,((lo-v[0]*m)/.70*256+off)%256)
def rainpic(z,h=560,w=546):
    if z.max()<.08: return ''
    t,q=tint(bil(z.astype(np.float32),*up(*z.shape,h,w))); return b64(Image.fromarray(np.dstack([t,q*235]).astype(np.uint8),'RGBA'),quality=55,alpha_quality=70,method=5)
def places(f):
    """rain in mm an hour at each place, and the most within about 5 km; f(lon,lat) gives rain"""
    o=[[],[]]; g=np.linspace(-1,1,9); gx,gy=np.meshgrid(g,g); q=gx**2+gy**2<=1
    for lo,la in PLACES:
        o[0].append(round(float(f(lo+gx[q]*.011,la+gy[q]*.009).mean()),1)); o[1].append(round(float(f(lo+gx[q]*.057,la+gy[q]*.045).max()),1))
    return o
GRID={'s':[-122.70,38.00,.01,110,110],'f':[-122.70,38.00,.02,55,55],'w':[-124.60,39.20,.03,134,109]}  # the rain grids, from San Francisco to Santa Cruz for real (s) and forecast (f) pictures, and a rougher one (w) of the whole picture: west and north edge, cell size in degrees, columns, rows
def cells(f,k):
    """rain over the area of a grid as text, so the page can read it at any spot: one letter a cell, row by row
    from the north west; A is dry, the letter with code 65+n is .05*2000**((n-1)/56) mm an hour; a number before a letter repeats it"""
    x,y,d,c,r=GRID[k]; z=np.asarray(f(*np.meshgrid(x+d*(np.arange(c)+.5),y-d*(np.arange(r)+.5))),np.float64).ravel(); n=np.where(z<.05,0,np.clip(1+np.rint(np.log(np.maximum(z,.05)/.05)/np.log(2000)*28)*2,1,57)).astype(int); s=''.join(map(chr,65+n))
    return re.sub(r'(.)\1{2,}',lambda m:str(len(m[0]))+m[1],s,flags=re.S)
def sgn(b): v=int.from_bytes(b,'big'); m=1<<(8*len(b)-1); return -(v&(m-1)) if v&m else v
def bits(b,w,n):
    if w==0: return np.zeros(n,np.int64)
    return np.unpackbits(np.frombuffer(b,np.uint8,count=(n*w+7)//8))[:n*w].reshape(n,w).astype(np.int64)@(1<<np.arange(w-1,-1,-1,dtype=np.int64))
def grib(d):
    """one GRIB2 field as a flat array; PNG, simple and complex packing"""
    p=16;o={}
    while d[p:p+4]!=b'7777': n=struct.unpack('>I',d[p:p+4])[0]; o[d[p+4]]=d[p:p+n]; p+=n
    s=o[5]; tm=struct.unpack('>H',s[9:11])[0]; cnt=struct.unpack('>I',s[5:9])[0]; R=struct.unpack('>f',s[11:15])[0]; X=sgn(s[15:17]); D=sgn(s[17:19]); nb=s[19]; b=o[7][5:]
    if tm==41: v=np.asarray(Image.open(io.BytesIO(b))).astype(np.float32).ravel()
    elif tm==0: v=bits(b,nb,cnt)
    elif tm in(2,3):
        ng=struct.unpack('>I',s[31:35])[0]; rw,nw=s[35],s[36]; rl=struct.unpack('>I',s[37:41])[0]; li=s[41]; ll=struct.unpack('>I',s[42:46])[0]; nl=s[46]; mv=s[22]; q=0; ini=[]
        if tm==3:
            od,ne=s[47],s[48]
            for _ in range(od): ini.append(sgn(b[q:q+ne])); q+=ne
            mn=sgn(b[q:q+ne]); q+=ne
        ref=bits(b[q:],nb,ng); q+=(ng*nb+7)//8; wd=bits(b[q:],nw,ng)+rw; q+=(ng*nw+7)//8; ln=bits(b[q:],nl,ng)*li+rl; q+=(ng*nl+7)//8; ln[-1]=ll
        z=np.unpackbits(np.frombuffer(b,np.uint8,offset=q)); cs=lambda a:np.concatenate([[0],np.cumsum(a)[:-1]]); st,ps=cs(ln*wd),cs(ln); v=np.repeat(ref,ln); miss=np.zeros(len(v),bool)
        for w in np.unique(wd):
            g=np.nonzero(wd==w)[0]; L=ln[g]; k=np.arange(int(L.sum()))-np.repeat(cs(L),L); ix=np.repeat(ps[g],L)+k
            if w==0:
                if mv: miss[ix]=np.repeat(ref[g]==(1<<nb)-1,L)
                continue
            bp=np.repeat(st[g],L)+k*w; x=np.zeros(len(k),np.int64)
            for i in range(w): x=(x<<1)|z[bp+i]
            if mv: miss[ix]=x==(1<<int(w))-1
            v[ix]+=x
        if tm==3:
            ok=~miss; u=v[ok]+mn; u[:od]=ini
            if od==1: u=np.cumsum(u)
            else: e=u.copy(); e[1]=u[1]-u[0]; u=np.concatenate([[u[0]],u[0]+np.cumsum(np.cumsum(e[1:]))])
            v=v.astype(float); v[ok]=u; v[miss]=np.nan
    else: raise ValueError('packing %d'%tm)
    v=(R+v*2.**X)/10.**D
    if o[6][5]==0: m=np.unpackbits(np.frombuffer(o[6][6:],np.uint8))[:struct.unpack('>I',o[3][6:10])[0]].astype(bool); f=np.full(len(m),np.nan); f[m]=v; v=f
    return v

# ---- real pictures ----
def day_keys(t0,t1):
    h=t0.replace(minute=0,second=0,microsecond=0); hs=[]
    while h<=t1: hs.append(h); h+=dt.timedelta(hours=1)
    return hs
def satellite(now):
    t0=now-dt.timedelta(hours=1,minutes=25); hs=day_keys(t0,now); K={}
    def one(a):
        h,c=a; return c,ls(GO,f'ABI-L2-CMIPC/{h:%Y/%j/%H}/OR_ABI-L2-CMIPC-M6C{c}_')
    with ThreadPoolExecutor(12) as ex:
        for c,L in ex.map(one,[(h,c) for h in hs for c in CH]):
            for k,z in L: m=re.search(r'_s(\d{11})',k)[1]; K.setdefault(dt.datetime.strptime(m,'%Y%j%H%M').replace(tzinfo=UT),{})[c]=(k,z)
    T=sorted(t for t,v in K.items() if len(v)==5); new=T[-1]; want={min(T,key=lambda t:abs(t-(new-dt.timedelta(minutes=5*i)))) for i in range(13)}
    want=sorted(want)
    rk={}
    for d in sorted({t.date() for t in want}|{(t+dt.timedelta(minutes=3)).date() for t in want}):
        for k,_ in ls(MR,f'CONUS/PrecipRate_00.00/{d:%Y%m%d}/'): rk[dt.datetime.strptime(k[-24:-9],'%Y%m%d-%H%M%S').replace(tzinfo=UT)]=k
    MLO,MLA=np.meshgrid(np.linspace(W,E,QW),np.linspace(N,B,QH))
    def radar(t):
        z=grib(gzip.decompress(get(MR+rk[t]))).reshape(3500,7000)[R0:R1,C0:C1]; return np.where(z<0,0,z).astype(np.float32)
    def frame(t):
        sun=cosz(t,LO,LA); cs=[c for c in CH if (c in('01','02','03') and sun.max()>.06) or c=='13' or (c=='07' and sun.min()<.22)]
        ch={c:chan(c,*K[t][c]) for c in cs}; im,k,b=paint(ch,t); g=t+dt.timedelta(minutes=1); rec={'t':iso(g),'k':'s','s':sunny(g)}; z=x=None
        r=min(rk,key=lambda x:abs(x-g)) if rk else None
        if r and abs(r-g)<dt.timedelta(minutes=12):
            z=radar(r); f=lambda lo,la:atll(z,lo,la); x=f(XLO,XLA); rec.update(rt=iso(r)); rec['p'],rec['q']=places(f); rec['g'],rec['h']=cells(f,'s'),cells(f,'w')
        rec['nc']=cloudpic(close(k),close(b),x); rec['c']=cloudpic(*(bil(np.asarray(Image.fromarray(y.astype(np.float32)).resize((546,560),Image.BOX)),*rows(560,546)) for y in(k,b,np.zeros_like(k) if z is None else f(LO,LA))),Q=(38,45)); return rec,g,k,b,z,r
    with ThreadPoolExecutor(5) as ex: G=list(ex.map(frame,want))
    F=[x[0] for x in G]; L=G[-1]; ok=[x for x in G if x[4] is not None]
    if ok:
        z1,r1=ok[-1][4],ok[-1][5]; v=motion([(x[4],(r1-x[5]).total_seconds()/60) for x in ok[:-1] if 9<(r1-x[5]).total_seconds()/60<32],z1)
        NOW.update(z=z1,rt=r1,t=L[1],k=L[2],b=L[3],v=v)
        # the newest radar can be a few minutes newer than the newest satellite picture
        if v:
            for x in F: x['v']=[round(v[0]*5,4),round(v[1]*5,4)]
    return F
R0,R1,C0,C1=int((54.995-40.4)/.01),int((54.995-34.8)/.01),int((-125.8+129.995)/.01),int((-119.4+129.995)/.01); NOW={}
def inside(lo,la,w=0,e=0): return ((lo>W-w)&(lo<E+e)&(la>B)&(la<N)).astype(np.float32)
def atll(z,lo,la): return bil(z,54.995/.01-la/.01-R0,(lo+129.995)/.01-C0)
def sunny(t): return round(float(ss(cosz(t,-122.2,37.5),-.09,.2)),2)
def motion(olds,z1):
    # little rain close by: look at a wider area before giving up (the forecast's own wind is used then)
    return drift(olds,z1) or drift(olds,z1,200)
def drift(olds,z1,h=128):
    """how the rain around the Bay moves, degrees a minute east and north, from the radar's own last half hour"""
    i0,j0=int((54.995-37.5)/.01)-R0,int((-122.2+129.995)/.01)-C0; h=min(h,i0,z1.shape[0]-i0,j0,z1.shape[1]-j0); win=np.outer(np.hanning(2*h),np.hanning(2*h)); cut=lambda z:np.log1p(z[i0-h:i0+h,j0-h:j0+h])*win; b=np.fft.rfft2(cut(z1)); out=[]
    for z,m in olds:
        c=np.fft.fftshift(np.fft.irfft2(b*np.conj(np.fft.rfft2(cut(z))))); M=int(m*1.6)+2; w=c[h-M:h+M+1,h-M:h+M+1]; n=np.sqrt((cut(z)**2).sum()*(cut(z1)**2).sum())
        if n<=0: continue
        i,j=np.unravel_index(w.argmax(),w.shape); out.append(((j-M)*.01/m,-(i-M)*.01/m,float(w.max()/n)))
    good=[o for o in out if o[2]>.45]; print('drift',[(round(a*60,2),round(b*60,2),round(c,2)) for a,b,c in out],flush=True)
    return [float(np.median([o[q] for o in good])) for q in(0,1)] if len(good)>1 else None

# ---- forecast ----
def lcc(lo,la):
    R=6371229.;r=np.radians;n=np.sin(r(38.5));F=np.cos(r(38.5))*np.tan(np.pi/4+r(38.5)/2)**n/n; rh=lambda p:R*F/np.tan(np.pi/4+r(p)/2)**n; r0=rh(38.5)
    xy=lambda l,p:(rh(p)*np.sin(n*r(l+97.5)),r0-rh(p)*np.cos(n*r(l+97.5))); x0,y0=xy(-122.719528,21.138123); x,y=xy(lo,la); return (x-x0)/3000,(y-y0)/3000,n*r(lo+97.5)
def forecast(now):
    ok=lambda k:S.head(HR+k+'.idx',timeout=30).status_code==200 and S.head(HR+k,timeout=30).status_code==200
    hk=lambda run,f:f'hrrr.{run:%Y%m%d}/conus/hrrr.t{run:%H}z.wrfsfcf{f:02d}.grib2'; run=now.replace(minute=0,second=0,microsecond=0)
    while 1:
        last=int(np.ceil((max(END,now+dt.timedelta(hours=1))-run).total_seconds()/3600)); bad=run>now-dt.timedelta(minutes=50)
        if not bad and last<=(48 if run.hour%6==0 else 18) and all(ok(hk(run,f)) for f in(last,)) and all(ThreadPoolExecutor(8).map(lambda f:ok(hk(run,f)),range(int((now-run).total_seconds()//3600),last+1))): break
        run-=dt.timedelta(hours=1)
        if now-run>dt.timedelta(hours=30): raise RuntimeError('no forecast run found')
    lo,la,a,b=grid(QW,QH,1.15); c,r,an=lcc(lo,la); V=[('PRATE','surface'),('LCDC','low cloud layer'),('MCDC','middle cloud layer'),('HCDC','high cloud layer'),('SBT124','top of atmosphere')]+[(x,f'{p} mb') for p in(850,700,500,300) for x in('UGRD','VGRD')]
    def hour(f):
        k=hk(run,f); L=[x.split(':') for x in get(HR+k+'.idx').decode().splitlines()]; o={}
        for v in V:
            i=next(i for i,x in enumerate(L) if (x[3],x[4])==v and ('fcst' in x[5] or 'anl' in x[5]) and '-' not in x[5]); z=grib(get(HR+k,L[i][1],int(L[i+1][1])-1)).reshape(1059,1799)
            o[v[0]+(v[1][:3] if 'GRD' in v[0] else '')]=bil(np.nan_to_num(z,nan=290.).astype(np.float32),r,c)
        for p in('850','700','500','300'): u,w=o['UGRD'+p],o['VGRD'+p]; o['U'+p],o['V'+p]=u*np.cos(an)+w*np.sin(an),w*np.cos(an)-u*np.sin(an)
        return o
    def quarter(f):
        """the model's own rain at :15, :30 and :45 after hour f"""
        try:
            k=f'hrrr.{run:%Y%m%d}/conus/hrrr.t{run:%H}z.wrfsubhf{f+1:02d}.grib2'; L=[x.split(':') for x in get(HR+k+'.idx').decode().splitlines()]; o={}
            for q in(1,2,3):
                i=next(i for i,x in enumerate(L) if x[3]=='PRATE' and x[5]==f'{f*60+15*q} min fcst'); o[q]=bil(np.nan_to_num(grib(get(HR+k,L[i][1],int(L[i+1][1])-1)).reshape(1059,1799)).astype(np.float32),r,c)
            return o
        except Exception: return {}
    f0=int((now-run).total_seconds()//3600); hs=list(range(f0,last+1))
    hq=[f for f in hs[:-1] if f<18]
    with ThreadPoolExecutor(6) as ex: a1=[ex.submit(hour,f) for f in hs]; a2=[ex.submit(quarter,f) for f in hq]; Q={f:x.result() for f,x in zip(hs,a1)}; SUB={f:x.result() for f,x in zip(hq,a2)}
    dx,dy=(E-W)/(QW-1),(N-B)/(QH-1); I,J=np.mgrid[0:lo.shape[0],0:lo.shape[1]].astype(np.float32); mx,my=1/(111320*np.cos(np.radians(la))*dx),1/(110990*dy); out=[]
    def mk(a_):
        f,q=a_; A=Q[f]; w=q/4; G=Q[f] if q==0 else Q[f+1]; t=run+dt.timedelta(hours=f,minutes=15*q)
        def mv(n,lv):
            if q==0: return A[n]
            u=sum(A['U'+p]*(1-w)+G['U'+p]*w for p in lv)/len(lv); v=sum(A['V'+p]*(1-w)+G['V'+p]*w for p in lv)/len(lv); X,Y=u*3600*mx,-v*3600*my
            return bil(A[n],I-Y*w,J-X*w)*(1-w)+bil(G[n],I+Y*(1-w),J+X*(1-w))*w
        l,m,h=mv('LCDC',('850',))/100,mv('MCDC',('700','500'))/100,mv('HCDC',('300',))/100; T=mv('SBT124',('500',)); sub=SUB.get(f,{}).get(q); z=(mv('PRATE',('850','700','500')) if sub is None else sub)*3600; cr=(slice(b,b+QH),slice(a,a+QW)); l,m,h,T,z=(x[cr] for x in(l,m,h,T,z))
        tx=np.clip((292-T)/70,0,1); k=1-(1-.72*l)*(1-.62*m*(.35+.65*np.clip(tx*2,0,1)))*(1-.5*h*(.2+.8*tx)); k=np.clip(k,0,.96)[...,None]; co=np.array([.95,.96,.98])*(.8+.2*tx[...,None])
        k=k[...,0]; bb=.84+.16*(1-tx*.3); u,v=(sum(float((A[d+p]*(1-w)+G[d+p]*w)[cr][108:213,127:232].mean()) for p in('850','700','500'))/3 for d in'UV'); wv=[u*60/88320,v*60/110990]; rec={}
        ahead=(t-NOW['rt']).total_seconds()/60 if NOW else 999
        dv=NOW.get('v') or wv; nw=float(np.clip((90-ahead)/45,0,1)) if NOW and ahead>=0 else 0.; zn=lambda lo,la:close(z,lo,la)
        if nw>0:
            m=(t-NOW['t']).total_seconds()/60; z0=z
            def zf(lo,la): x,y=lo-dv[0]*ahead,la-dv[1]*ahead; n=nw*inside(x,y,.9,.9); return atll(NOW['z'],x,y)*n+close(z0,lo,la)*(1-n)
            zn=zf; z=zf(LOQ,LAQ).astype(np.float32); x,y=LOQ-dv[0]*m,LAQ-dv[1]*m; n=nw*inside(x,y); k=close(NOW['k'],x,y)*n+k*(1-n); rec['w']=round(nw,2)
        T0=(t-D00).total_seconds()/60; n1,n2=rough(XLO,XLA,dv,T0),rough(XLO,XLA,dv,T0,97.); kn=close(k)
        kk=k[...,None]; co=np.array([.95,.96,.98])*(.8+.2*tx[...,None])
        rec.update({'t':iso(t),'k':'f','c':wide(k,z),'nc':cloudpic(np.clip(kn+(n1-.5)*2.6*kn*(1.15-kn),0,1),np.clip(.90+(n1-.5)*.42,0,1),zn(XLO+(n2-.5)*.030,XLA+(n1-.5)*.026)),'s':sunny(t)}); rec['zn']=zn
        rec['v']=[round((dv[i]*nw+wv[i]*(1-nw))*15,4) for i in(0,1)]
        return rec
    LOQ,LAQ=lo[b:b+QH,a:a+QW],la[b:b+QH,a:a+QW]; new=NOW.get('t',now); todo=[(f,q) for f in hs for q in range(4) if (f<last or q==0) and new+dt.timedelta(minutes=2)<run+dt.timedelta(hours=f,minutes=15*q)<=max(END,new+dt.timedelta(minutes=30))]
    with ThreadPoolExecutor(5) as ex: out=list(ex.map(mk,todo))
    for i,x in enumerate(out):
        # rain at each place now, 5 and 10 minutes later: showers move with the wind between two pictures
        y=out[min(i+1,len(out)-1)]; v=x['v']; x['p'],x['q']=[],[]
        for f in(0,1/3,2/3):
            at=lambda lo,la:x['zn'](lo-v[0]*f,la-v[1]*f)*(1-f)+(y['zn'](lo+v[0]*(1-f),la+v[1]*(1-f))*f if f else 0); p,q=places(at); x['p'].append(p); x['q'].append(q)
    for x in out: zn=x.pop('zn'); x['g'],x['h']=cells(zn,'f'),cells(zn,'w')
    out[0]['run']=iso(run); return out
WIDE={}
def dump(name,F):
    for x in F: WIDE[x['t']]={'t':x['t'],'c':x.pop('c')}
    with open(name,'w') as f: f.write('[\n'+',\n'.join(json.dumps(x,separators=(',',':')) for x in F)+'\n]\n')
    print(name,len(F),'pictures',F[0]['t'],'to',F[-1]['t'],round(os.path.getsize(name)/1e6,2),'MB',flush=True)
if __name__=='__main__':
    now=dt.datetime.now(UT); t=time.time(); bad=0
    for name in('sat.json','fc.json','wide.json','meta.json'):
        if os.path.exists(name): os.remove(name)  # a run that fails leaves no meta.json
    for name,f in(('sat.json',satellite),('fc.json',forecast)):
        for go in(1,2):
            try: dump(name,f(now)); break
            except Exception as e: print(name,'FAILED' if go==2 else 'again',type(e).__name__,e,flush=True); bad+=go==2; time.sleep(3*(go==1))
    try: json.dump([WIDE[k] for k in sorted(WIDE)],open('wide.json','w'),separators=(',',':')); print('wide.json',len(WIDE),'pictures',round(os.path.getsize('wide.json')/1e6,2),'MB')
    except Exception as e: bad+=1; print('wide.json FAILED',e)
    if not bad:
        with open('meta.json','w') as f: json.dump({'at':iso(now),'grid':GRID},f)
    print('seconds',round(time.time()-t),'OK' if not bad else 'WITH FAILURES'); sys.exit(1 if bad else 0)
