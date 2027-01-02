"""The next ten days for every town on the map, in one small file: days.json. From NOAA's National Blend of Models, read from Open-Meteo's archive on AWS (CC BY 4.0).
Each day has a picture, the highest and lowest temperature and the chance of rain, by the same rules as the page. Run it in the folder that holds now.py and spots.json:  python3 days.py"""
import os,json,time,math,datetime as dt,numpy as np
from concurrent.futures import ThreadPoolExecutor
from zoneinfo import ZoneInfo
from omfiles import OmFileReader
from now import Web,S,OM,HERE
from ndfd import ij
IC=['sun','pday','cloudy','fog','drizzle','rain','heavy','thunder','snow','moon','pnight']; PT=ZoneInfo('America/Los_Angeles'); V=dict(t='temperature_2m',p='precipitation_probability',r='precipitation',c='cloud_cover',v='visibility',f='snowfall',s='thunderstorm_probability')
def sun(h,lon,lat):
    """how high the sun stands, in degrees; h in hours since 1970"""
    R=math.pi/180; d=h/24+2440587.5-2451545; M=(357.5291+.98560028*d)*R; L=M+(1.9148*np.sin(M)+.02*np.sin(2*M)+.0003*np.sin(3*M)+282.9372)*R; e=23.4397*R; dec=np.arcsin(np.sin(e)*np.sin(L)); ra=np.arctan2(np.sin(L)*np.cos(e),np.cos(L)); H=(280.16+360.9856235*d+lon)*R-ra
    return np.arcsin(np.sin(lat*R)*np.sin(dec)+np.cos(lat*R)*np.cos(dec)*np.cos(H))/R
def main():
    t_=time.time(); now=t_/3600; Q=json.load(open(os.path.join(HERE,'spots.json'))); M=S.get(OM+'static/meta.json',timeout=30).json(); n=M['chunk_time_length']
    today=dt.datetime.now(PT).replace(hour=0,minute=0,second=0,microsecond=0); D=[(today.date()+dt.timedelta(days=i)) for i in range(11)]; E=[int(dt.datetime(d.year,d.month,d.day,tzinfo=PT).timestamp())//3600 for d in D]; h0=E[0]; nh=E[-1]-h0+1
    X,Y=ij([q[1] for q in Q],[q[2] for q in Q]); i0,i1,j0,j1=int(X.min())-2,int(X.max())+3,int(Y.min())-2,int(Y.max())+3
    z=OmFileReader.from_fsspec(Web(),OM+'static/HSURF.om')[j0:j1,i0:i1]
    F={k:np.full((j1-j0,i1-i0,nh),np.nan,np.float32) for k in V}; bad=set()
    # every file in strips of a few rows, side by side: each strip is a handful of short requests
    def strip(k,c,j):
        s,e=max(h0,c*n),min(h0+nh,(c+1)*n); J=min(j1,j+8)
        for a in range(3):
            try: F[k][j-j0:J-j0,:,s-h0:e-h0]=OmFileReader.from_fsspec(Web(),f'{OM}{V[k]}/chunk_{c}.om')[j:J,i0:i1,s-c*n:e-c*n]; return
            except FileNotFoundError: return
            except Exception as x: err=x; time.sleep(1+a)
        print('days:',k,c,'not read',type(err).__name__,err,flush=True); bad.add(k)
    with ThreadPoolExecutor(40) as ex: list(ex.map(lambda q:strip(*q),[(k,c,j) for k in V for c in range(h0//n,(h0+nh-1)//n+1) for j in range(j0,j1,8)]))
    if bad&set('tprc'): raise SystemExit('the forecast was not read')
    O=[]
    for q,x,y in zip(Q,X,Y):
        i,j=round(x)-i0,round(y)-j0; b=min(((math.hypot(i+a+i0-x,j+c+j0-y),i+a,j+c) for a in(-1,0,1) for c in(-1,0,1) if z[j+c,i+a]>-900),default=(0,i,j)); i,j=b[1:]; t,p,r,c,v,f,s=(F[k][j,i] for k in'tprcvfs'); h=h0+np.arange(nh-1)
        ok=~np.isnan(t[:-1])&~np.isnan(r[1:]); P=p[1:]; R=np.nan_to_num(r[1:]); f=np.nan_to_num(f[1:]); s=np.nan_to_num(s[1:]); cc=np.nan_to_num((c[:-1]+np.where(np.isnan(c[1:]),c[:-1],c[1:]))/2); day=sun(h+.5,q[1],q[2])>-.833; T=t[:-1]; P0=np.nan_to_num(P); noP=np.isnan(P)
        u=(P0>=50)&(R<.1); w=u|((noP|(P0>=40))&(R>=.1)); sn=(f>0)&(T<2)|u&(T<1); dd=[]
        for k in range(10):
            A=ok&(h>=E[k])&(h<E[k+1]); L=A&(h+1>now)
            if not L.any() or k and A.sum()<20: break
            Yd=L&day; dy=Yd.sum()>=2; Sd=Yd if dy else L; N_=L&(h>=E[k]+6)&(h<E[k]+22); N_=N_ if N_.sum()>2 else L; K=N_&w; mm=float(R[K].sum()); avg=float(cc[Sd].mean()); fog=int((Sd&~w&(np.nan_to_num(v[:-1],nan=9e9)<1200)).sum()); snow=float(f[K&sn].sum()); dy=dy or k>0
            ic='snow' if (snow>=.5 or mm>=.3 or (K&(P0>=50)).any()) and (K&sn).sum()*2>=K.sum() else 'thunder' if (K&(s>=25)).any() else 'heavy' if mm>=20 else 'rain' if mm>=2 else 'drizzle' if mm>=.3 or (K&(P0>=50)).any() else 'fog' if fog>=4 else ('sun' if dy else 'moon') if avg<25 else ('pday' if dy else 'pnight') if avg<68 else 'cloudy'
            dd.append([IC.index(ic),round(float(T[A].max()),1),round(float(T[A].min()),1),round(float(P0[N_].max()))])
        O.append([q[0],q[1],q[2],dd])
    if sum(len(o[3])>=5 for o in O)<len(O)*.8 or not all(-40<d[2]<=d[1]<55 for o in O for d in o[3]): raise SystemExit('the days make no sense')
    json.dump({'at':int(t_),'run':M['last_run_initialisation_time'],'d':[str(d) for d in D[:10]],'ic':IC,'p':O},open('days.json','w'),ensure_ascii=False,separators=(',',':')); print('days',len(O),os.path.getsize('days.json')//1000,'kB',round(time.time()-t_),'s',flush=True)
if __name__=='__main__': main()
