"""The weather right now for the map: now.bin (measured temperature, humidity, wind, gusts, direction, visibility and cloud of the last quarter of an hour on 2.5 km
squares around the Bay, from NOAA's RTMA), and now.json (the towns' next hours from NOAA's National Blend of Models, read from Open-Meteo's archive on AWS, CC BY 4.0,
and the air quality of every AirNow reporting area). Run it in the folder that holds update.py and towns.json:  python3 now.py"""
import sys,os,re,json,gzip,time,datetime as dt,numpy as np,requests
from concurrent.futures import ThreadPoolExecutor
from zoneinfo import ZoneInfo
from omfiles import OmFileReader
from ndfd import ij
HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,HERE)
W,E,B,N=-124.3,-120.7,36.1,39.0; UT=dt.timezone.utc
OM='https://openmeteo.s3.amazonaws.com/data/ncep_nbm_conus/'; RT='https://noaa-rtma-pds.s3.amazonaws.com/'; AN='https://s3-us-west-1.amazonaws.com/files.airnowtech.org/airnow/today/reportingarea.dat'
S=requests.Session(); S.mount('https://',requests.adapters.HTTPAdapter(pool_maxsize=48,max_retries=3))
class Web:
    """the web as a file system: only what the reader of .om files needs"""
    def size(s,path):
        for k in range(4):
            r=S.get(path,headers={'Range':'bytes=0-0','Accept-Encoding':'identity'},timeout=20)
            if r.status_code==206: return int(r.headers['Content-Range'].split('/')[1])
            if r.status_code in(403,404): raise FileNotFoundError(path)
            time.sleep(.5*2**k)
        raise OSError(f'{r.status_code} {path}')
    def cat_file(s,path,start=None,end=None,**k):
        r=S.get(path,headers={'Range':f'bytes={start}-{end-1}','Accept-Encoding':'identity'},timeout=40); r.raise_for_status(); return r.content
VAR=[('t',lambda v:(v+40)*3),('h',lambda v:v),('w',lambda v:v*5),('g',lambda v:v*5),('d',lambda v:np.mod(v,360)/2),('v',lambda v:np.sqrt(np.clip(v,0,16200))),('c',lambda v:v)]
byte=lambda v:np.where(np.isnan(v),255,np.clip(np.rint(np.nan_to_num(v)),0,254)).astype(np.uint8)
def measured(now,js,is_):
    """the newest quarter of an hour of RTMA, in our squares"""
    import update as U
    t=now.replace(minute=now.minute//15*15,second=0,microsecond=0)
    for _ in range(9):
        u=f'{RT}rtma2p5_ru.{t:%Y%m%d}/rtma2p5_ru.t{t:%H%M}z.2dvaranl_ndfd.grb2'; r=S.get(u+'.idx',timeout=20)
        if r.status_code==200: break
        t-=dt.timedelta(minutes=15)
    else: raise RuntimeError('no RTMA in two hours')
    L=[x.split(':') for x in r.text.splitlines()]
    def one(n):
        i=next(i for i,x in enumerate(L) if x[3]==n); b=L[i+1][1] if i+1<len(L) else ''
        q=S.get(u,headers={'Range':f'bytes={L[i][1]}-{int(b)-1 if b else ""}'},timeout=60); q.raise_for_status()
        return U.grib(q.content).reshape(1597,2345)[js[0]:js[1],is_[0]:is_[1]]
    with ThreadPoolExecutor(3) as ex: T,D,WS,WD,G,V,C=ex.map(one,('TMP','DPT','WIND','WDIR','GUST','VIS','TCDC'))
    T,D=T-273.15,D-273.15
    if not(-40<np.nanmin(T) and np.nanmax(T)<55): raise RuntimeError('RTMA temperatures make no sense')
    es=lambda x:np.exp(17.625*x/(243.04+x)); o={'t':T,'h':np.clip(100*es(D)/es(T),0,100),'w':WS,'g':G,'d':WD,'v':V,'c':C}
    # a beach's square often counts as sea, which is much milder at night: within two squares of the shore the nearest land speaks
    try:
        z=OmFileReader.from_fsspec(Web(),OM+'static/HSURF.om')[js[0]:js[1],is_[0]:is_[1]]; land=z>-900; A=np.full(z.shape,9.); I=np.zeros(z.shape,int); idx=np.arange(z.size).reshape(z.shape)
        for a in range(-2,3):
            for b in range(-2,3):
                d=np.hypot(a,b); L_=np.roll(land,(a,b),(0,1)); J=np.roll(idx,(a,b),(0,1)); m=L_&(d<A); A[m]=d; I[m]=J[m]
        f=~land&(A<=2.3)
        for k in o: q=o[k].copy(); q[f]=o[k].ravel()[I[f]]; o[k]=q
    except Exception as e: print('coast skipped',type(e).__name__,e,flush=True)
    return t,o
Z={'PST':-8,'PDT':-7,'MST':-7,'MDT':-6,'CST':-6,'CDT':-5,'EST':-5,'EDT':-4,'AKST':-9,'AKDT':-8,'HST':-10,'AST':-4,'ADT':-3}
def air(now):
    """AirNow's reporting areas: the worst pollutant of the last hour"""
    A={}
    for l in S.get(AN,timeout=40).content.decode('utf-8','replace').splitlines():
        q=l.split('|')
        if len(q)<15 or q[5]!='O' or not q[9] or not q[12].strip().isdigit() or q[3].strip() not in Z: continue
        at=dt.datetime.strptime(q[1]+' '+q[2],'%m/%d/%y %H:%M').replace(tzinfo=dt.timezone(dt.timedelta(hours=Z[q[3].strip()]))); v=int(q[12]); k=(q[7],q[8])
        if not -2*3600<(now-at).total_seconds()<5*3600: continue
        if k not in A or v>A[k][3]: A[k]=[q[7],round(float(q[10]),2),round(float(q[9]),2),v,q[11],int(at.timestamp())]
    return list(A.values())
def towns(now):
    M=S.get(OM+'static/meta.json',timeout=30).json(); n=M['chunk_time_length']; h0=int(now.timestamp())//3600-1; nh=19; Q=json.load(open(os.path.join(HERE,'towns.json')))
    hs=OmFileReader.from_fsspec(Web(),OM+'static/HSURF.om'); R={}
    def reader(v,c):
        try: return OmFileReader.from_fsspec(Web(),f'{OM}{v}/chunk_{c}.om')
        except FileNotFoundError: return None
    K=[(v,c) for v in('temperature_2m','precipitation_probability','precipitation','cloud_cover') for c in range(h0//n,(h0+nh-1)//n+1)]
    def one(q):
        x,y=(float(a) for a in ij(q[1],q[2])); i,j=round(x),round(y); z=hs[j-1:j+2,i-1:i+2]; b=min(((np.hypot(i-1+b-x,j-1+a-y),i-1+b,j-1+a) for a in range(3) for b in range(3) if z[a,b]>-900),default=(0,i,j)); i,j=b[1:]; o=[]
        for v in('temperature_2m','precipitation_probability','precipitation','cloud_cover'):
            a=np.full(nh,np.nan)
            for c in range(h0//n,(h0+nh-1)//n+1):
                s,e=max(h0,c*n),min(h0+nh,(c+1)*n); f=R[v,c]
                if f is not None: a[s-h0:e-h0]=f[j:j+1,i:i+1,s-c*n:e-c*n].ravel()
            o.append([None if np.isnan(x) else round(float(x),1) for x in a])
        return [q[0],*o]
    with ThreadPoolExecutor(16) as ex: R.update(zip(K,ex.map(lambda k:reader(*k),K))); return h0,M['last_run_initialisation_time'],list(ex.map(one,Q))
def main():
    t_=time.time(); now=dt.datetime.now(UT); c,r=ij([W,E,W,E,(W+E)/2,(W+E)/2],[N,N,B,B,N,B]); is_=(int(c.min()),int(c.max())+1); js=(int(r.min()),int(r.max())+1); o={'at':int(now.timestamp())}
    # each part may fail on its own; the page does without it then
    for name in('measured','towns','air'):
        try:
            if name=='measured':
                at,Q=measured(now,js,is_); b=b''.join(byte(f(Q[k])).tobytes() for k,f in VAR); open('now.bin','wb').write(gzip.compress(b,9,mtime=0)); o['m']={'at':int(at.timestamp()),'i':is_[0],'j':js[0],'w':is_[1]-is_[0],'h':js[1]-js[0],'v':''.join(k for k,_ in VAR)}
            if name=='towns': o['h0'],o['run'],o['towns']=towns(now)
            if name=='air': o['air']=air(now)
        except Exception as e: print(name,'FAILED',type(e).__name__,e,flush=True)
    if not('m' in o or 'towns' in o): raise SystemExit('nothing made')
    json.dump(o,open('now.json','w'),separators=(',',':')); print('now',os.path.getsize('now.bin')//1000 if 'm' in o else 0,'kB',os.path.getsize('now.json')//1000,'kB, measured',at if 'm' in o else None,'towns',len(o.get('towns',[])),'air',len(o.get('air',[])),round(time.time()-t_),'s',flush=True)
if __name__=='__main__': main()
