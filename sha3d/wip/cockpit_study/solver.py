# generic: window edges on the nose surface of a model + cameras of several photographs, least squares. One config (dict) per type, see cfg_*.py
import sys,time; sys.path.insert(0,'/home/user/calc-ck/sha3d/out/film/cockpit/st')
from ba import *; from snap import load,snap,clean; from over import draw; from scipy.interpolate import RectBivariateSpline
B='/home/user/calc-ck/sha3d/out/film/cockpit/st/'; PH='/home/user/calc-ck/sha3d/out/film/cockpit/ref/ph/'
SC=np.array([1,1,1,10,10,.05,.01]); ph=np.linspace(-np.pi,np.pi,121)
def soft(r,f): u=(r/f)**2; return np.sign(r)*f*np.sqrt(2*(np.sqrt(1+u)-1))
class Solver:
    def __init__(s,cfg):
        s.c=cfg; s.S=Nose(cfg['key']); gy=np.linspace(-2.2,2.2,221); gz=np.linspace(0,2.5,126); s.XG=RectBivariateSpline(gy,gz,-s.S.xof(*np.meshgrid(gy,gz,indexing='ij')),kx=2,ky=2,s=0)
        s.C0=cfg['corners']; s.ED=cfg['edges']; s.P=cfg['photos']; s.names=[n for n in s.P if n not in cfg.get('off',())]; s.cams={n:Cam(s.P[n]['cam'],Image_size(s.P[n]['file'])) for n in s.names}; s.im={n:load(f(s.P[n]['file'])) for n in s.names}
        s.Q0=cfg.get('probes',{}); s.X0=cfg.get('free',{}); s.sdx=.002; s.fs=1.; s.anc=cfg.get('anc',.015); s.psg=1.2; s.obs={n:{} for n in s.names}; s.G=None
        for n in s.names:
            m=s.P[n]
            for (p,e),pts in m['e'].items(): s.add(n,p,e,pts,m['inside'][p],m.get('reach',2.5),m.get('mode',{}).get((p,e),'dark_in'))
        from scipy.spatial import cKDTree; s.cad={p:cKDTree(q) for p,q in cfg['cad'].items()} if cfg.get('cad') else None
        s.v0=np.concatenate([c.p/SC for c in s.cams.values()]+[np.concatenate([np.r_[q,0] for q in s.C0[p].values()]+[np.zeros(2*len(s.ED[p]))]) for p in s.C0]+[np.array(cfg['ring'][0],float)]+[np.r_[q,0] for q in s.Q0.values()]+[np.array(x[0])/10 for x in s.X0.values()])
        s.XS=np.concatenate([np.r_[1,1,1,1,1,1,.5]]*len(s.cams)+[np.r_[np.full(3*len(s.C0[p]),.02),np.full(2*len(s.ED[p]),.01)] for p in s.C0]+[np.full(4+3*len(s.Q0)+3*len(s.X0),.02)]); s.nc=7*len(s.cams)
    def add(s,n,p,e,pts,inside,reach,mode='dark_in'):
        q=clean(snap(s.im[n],pts,inside,reach=reach,step=1.5,mode=mode)); 
        if len(q)>=3: s.obs[n][p,e]=q[np.unique(np.linspace(0,len(q)-1,min(len(q),10)).astype(int)),:2]
        else: s.obs[n].pop((p,e),None)
    def unpack(s,v):
        i=0; G={}
        for c in s.cams.values(): c.p=v[i:i+7]*SC; i+=7
        for p in s.C0:
            for k in s.C0[p]: G[p,k]=v[i:i+3]; i+=3
            for e in s.ED[p]: G[p,e]=v[i:i+2]; i+=2
        G['ring']=v[i:i+4]; i+=4
        for a in s.Q0: G['P',a]=v[i:i+3]; i+=3
        for a in s.X0: G['X',a]=v[i:i+3]*10; i+=3
        return G
    def curve(s,G,p,e,n=9,side=1,dx=True):
        a,b=s.ED[p][e]; A,C=G[p,a],G[p,b]; t=np.linspace(0,1,n)[:,None]; q=A+t*(C-A); d=C[:2]-A[:2]; m=np.array([-d[1],d[0]])/np.hypot(*d); b1,b2=G[p,e]; t=t[:,0]
        yz=q[:,:2]+np.outer(b1*4*t*(1-t)+b2*10*t*(1-t)*(2*t-1),m); kf=s.c.get('curv',{}).get(p,1.); x=s.XG(yz[:,0],yz[:,1],grid=False)
        if kf<1 and dx: xa,xb=float(s.XG(A[0],A[1],grid=False)),float(s.XG(C[0],C[1],grid=False)); x=kf*x+(1-kf)*(xa+t*(xb-xa))
        return np.c_[x+(q[:,2] if dx else 0),yz[:,0],yz[:,1]*side]
    def ringpt(s,G): x,y,a,b=G['ring']; return np.stack([0*ph-x,y+b*np.cos(ph),a*np.sin(ph)],-1)
    def res(s,v,full=False):
        G=s.unpack(v); R=[(G['ring']-np.array(s.c['ring'][0]))/np.array(s.c['ring'][1])]; I={}
        for n,c in s.cams.items():
            m=s.P[n]; k=np.exp(c.p[5]); w=m.get('w',.5)
            for (p,e),q in s.obs[n].items(): r=polydist(q,c.proj(s.curve(G,abs(p),e,side=np.sign(p)))); I[n,p,e]=r; R.append(soft(np.sqrt(3/len(r))*r/w,s.fs))
            if m.get('ring'): r=polydist(np.array(m['ring'],float),c.proj(s.ringpt(G))); I[n,0,'ring']=r; R.append(r/w*(6/len(r))**.5)
            if m.get('contour'):
                o,d=c.ray(np.array(m['contour'],float)); z=np.linspace(-6,6,81); X=o[:,None]+d[:,None]*z[None,:,None]; x=-X[...,0]; q=np.sqrt(np.clip(x,0,9)); dy=X[...,1]-s.S.yc(q); g=np.where((x>0)&(x<9),np.hypot(dy,X[...,2])-s.S.R(q,np.arctan2(np.abs(X[...,2]),dy)),9); r=g.min(1)*k; I[n,0,'contour']=r; R.append(r/(s.anc*k)*(6/len(r))**.5)
            e=[]
            for (a,sd),uv in m.get('probes',{}).items(): y,z,dx=G['P',a]; e.append(c.proj(np.array([float(s.XG(y,z,grid=False))+dx,y,z*sd]))-np.array(uv))
            if e: I[n,0,'probe']=np.array(e).ravel(); R.append(soft(np.array(e).ravel()/s.psg,s.fs))
            e=[]
            for a,uv in m.get('ringends',{}).items(): x,y,ra,rb=G['ring']; e.append(c.proj(np.array([{'top':-x+.15,'bottom':-x,'stbd':-x,'port':-x}[a],y+{'top':rb,'bottom':-rb}.get(a,0),{'stbd':ra,'port':-ra}.get(a,0)]))-np.array(uv))
            if e: e=np.array(e); e[:,0]*=.4; I[n,0,'ringends']=e.ravel(); R.append(e.ravel()/s.psg)
            e=[]
            for (a,sg),uv in m.get('fixed',{}).items():
                X=np.array(s.c['points'][a],float) if a in s.c.get('points',{}) else G['X',a.strip('-')]*np.array([1,1,-1 if a.startswith('-') else 1]); e.append((c.proj(X)-np.array(uv))/(sg if a.strip('-') not in ('d1','d4','tail') else np.array([sg,40])))
            if e: I[n,0,'fixed']=np.array(e).ravel(); R.append(np.array(e).ravel())
            if 'elp' in m: R.append([(c.p[1]-m['elp'][0])/m['elp'][1]])
            h=m.get('h',(.05,.05)); R.append([(c.p[6]-h[0])/h[1]])
        for a,x in s.X0.items(): R.append((G['X',a]-np.array(x[0]))/np.array(x[1]))
        if s.Q0: R.append(np.array([G['P',a][2] for a in s.Q0])/s.sdx)
        for p in s.C0:
            R.append(np.array([G[p,k][2] for k in s.C0[p]])/s.sdx)
            for e in s.ED[p]: st=p in s.c.get('straight',()); R.append(np.array([G[p,e][0]/(.0025 if st else .02),G[p,e][1]/(.0008 if st else .02 if (p,e) in s.c.get('wavy',()) else .004)]))
        for (p,k),x in s.c.get('xpri',{}).items(): q=G[p,k]; R.append([(float(s.XG(q[0],q[1],grid=False))+q[2]-x)/s.c.get('xsig',.05)])
        if s.cad:
            for p in s.C0:
                for e in s.ED[p]: q=s.curve(G,p,e,9)[2:7]; R.append(np.sqrt(s.cad[p].query(q)[0]**2+1e-10)/s.c.get('cadsig',.015)/1.5)
        return (G,I) if full else np.concatenate(R)
    def run(s,v,n=40,fs=1.,only=None):
        m=np.ones(len(v),bool) if only is None else only; w=v.copy()
        def f(a): w[m]=a*s.XS[m]; return s.res(w)
        s.fs=fs; x=v[m]/s.XS[m]; r=f(x); c=.5*r@r; lam=1e-2; N=len(x); H=1e-4
        # which rows each unknown moves (full differences once), then columns that share no row are moved together
        J=np.empty((len(r),N))
        for i in range(N): y=x.copy(); y[i]+=H; J[:,i]=(f(y)-r)/H
        S=np.abs(J)>1e-12; grp=[]
        for i in np.argsort(-S.sum(0)):
            for g in grp:
                if not (g[1]&S[:,i]).any(): g[0].append(i); g[1]|=S[:,i]; break
            else: grp.append([[i],S[:,i].copy()])
        for it in range(n):
            A=J.T@J; g=J.T@r; D=np.maximum(np.diag(A),1e-9); ok=False
            for _ in range(8):
                d=np.linalg.solve(A+lam*np.diag(D),-g); y=x+d; q=f(y); e=.5*q@q
                if e<c: ok=True; lam=max(lam*.25,1e-9); break
                lam*=6
            if not ok: break
            dc=(c-e)/c; x,r,c=y,q,e
            if dc<2e-4: break
            J=np.zeros((len(r),N))
            for I,_ in grp:
                y=x.copy(); y[I]+=H; df=(f(y)-r)/H
                for i in I: J[S[:,i],i]=df[S[:,i]]
        w[m]=x*s.XS[m]; print('   cost %.1f after %d (%d unknowns in %d groups)'%(c,it+1,N,len(grp)),flush=True); return w.copy()
    def camsonly(s): m=np.zeros(len(s.v0),bool); m[:s.nc]=1; m[-(4+3*len(s.Q0)+3*len(s.X0)):]=1; return m
    def one(s,v,n,verbose=True):
        """the camera of one photograph alone, from many starting directions, the outlines as they are"""
        G=s.unpack(v); c=s.cams[n]; m=s.P[n]; i=list(s.cams).index(n)*7; C={k:s.curve(G,abs(k[0]),k[1],9,np.sign(k[0])) for k in s.obs[n]}; best=None; b=np.array(m['cam'],float)
        def f(a): c.p=a*np.r_[SC[:3]*3,SC[3:]]; return np.concatenate([polydist(q,c.proj(C[k]))/m.get('w',.5)/np.sqrt(len(q)/3) for k,q in s.obs[n].items()]+[[(c.p[6]-m['h'][0])/m['h'][1]]])
        for da in (-24,-12,0,12):
            for de in (-20,-10,0,12,24):
                for ro in (-20,0,20):
                    a0=(b+[da,de,ro,0,0,0,0])/np.r_[SC[:3]*3,SC[3:]]
                    try: r=least_squares(f,a0,loss='soft_l1',f_scale=10,diff_step=1e-5,max_nfev=25)
                    except Exception: continue
                    if best is None or r.cost<best.cost: best=r
        r=least_squares(f,best.x,loss='soft_l1',f_scale=3,diff_step=1e-5,max_nfev=40); f(r.x); v=v.copy(); v[i:i+7]=c.p/SC; print('  ',n,'alone: cost %.1f'%r.cost,np.round(c.p,2).tolist(),flush=True); return v
    def resnap(s,v,reach=2.5,mirror=()):
        """edges again, starting from the projected outlines"""
        G=s.unpack(v)
        for n,c in s.cams.items():
            m=s.P[n]
            if m.get('hold'): continue
            E=set(m['e'])|{(-p,e) for p,e in m['e'] if n in mirror}
            for p,e in E:
                q=c.proj(s.curve(G,abs(p),e,15,np.sign(p))); L=np.linalg.norm(np.diff(q,axis=0),axis=1).sum(); ctr=c.proj(np.array([s.curve(G,abs(p),x,9,np.sign(p)).mean(0) for x in s.ED[abs(p)]])).mean(0); f0=min(.3,m.get('corner',5)/L); t=np.linspace(0,1,15); u=np.linspace(f0,1-f0,12); q=np.c_[np.interp(u,t,q[:,0]),np.interp(u,t,q[:,1])]
                if (p,e) in m.get('skip',()): continue
                s.add(n,p,e,q,ctr,reach,m.get('mode',{}).get((p,e),'dark_in'))
    def report(s,v):
        G,I=s.res(v,True)
        for n,c in s.cams.items():
            k=np.exp(c.p[5]); W=np.concatenate([r for (m,p,e),r in I.items() if m==n and p]); print(n,'az %.1f el %.1f roll %.1f px/m %.1f dist %.1f f35 %.0f'%(*c.p[:3],k,1/c.p[6],c.f35()),'| windows %.2f cm (95 %% %.2f)'%(np.sqrt(np.mean(W**2))/k*100,np.percentile(np.abs(W),95)/k*100),{f'{p}{e}':round(float(np.sqrt(np.mean(r**2))/k*100),1) for (m,p,e),r in I.items() if m==n})
        print('ring x, y, half width, half height',np.round(G['ring'],3).tolist(),{a:np.round(G['P',a],3).tolist() for a in s.Q0},{a:np.round(G['X',a],2).tolist() for a in s.X0})
        for p in s.C0: print(p,{k:np.round(np.r_[s.XG(*G[p,k][:2],grid=False)+G[p,k][2],G[p,k]],3).tolist() for k in s.C0[p]},{e:np.round(G[p,e],3).tolist() for e in s.ED[p]})
        sys.stdout.flush(); return G,I
    def overlay(s,v,tag,extra=None):
        G=s.unpack(v)
        for n,c in s.cams.items():
            m=s.P[n]; L=[]
            for x in (.05,.2,.5,1.0,1.5,2,2.5,3,3.5,4,5):
                X=s.S.pt(x+0*ph,ph); q=c.proj(X); X2=s.S.pt(x+.01+0*ph,ph); X3=s.S.pt(x+0*ph,ph+.01); nn=np.cross(X3-X,X2-X); nn*=np.sign(nn[60,1]); o,d=c.ray(q); vis=(nn*d).sum(1)<0
                L+=[(q[a:a+2],(255,255,255),1,0) for a in range(120) if vis[a]]
            if m.get('ring'): L+=[(c.proj(s.ringpt(G)),(255,160,0),1,0),(m['ring'],(255,160,0),3,1)]
            if m.get('contour'): L.append((m['contour'],(255,0,255),3,1))
            for (a,sd),uv in m.get('probes',{}).items(): y,z,dx=G['P',a]; L+=[([uv],(0,255,255),4,1),([c.proj(np.array([float(s.XG(y,z,grid=False))+dx,y,z*sd]))],(255,255,0),3,1)]
            for p,e in {(p,e) for p,e in s.obs[n]}: L.append((c.proj(s.curve(G,abs(p),e,25,np.sign(p))),(0,255,0),2,0))
            for q in s.obs[n].values(): L.append((q[::2],(255,0,0),1,1))
            b,z=m["box"][:4],m.get('zoom',2.4); draw(f(m['file']),b,z,B+f'o_{tag}_{n}.jpg',L)
def Image_size(n):
    from PIL import Image; return Image.open(f(n)).size
def f(n): return n if n.startswith('/') else PH+n
