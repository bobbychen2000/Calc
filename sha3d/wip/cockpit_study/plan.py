import json,numpy as np
def basis(n): n=np.array(n)/np.linalg.norm(n); U=np.cross([0,1,0],n); U/=np.linalg.norm(U); return n,U,np.cross(n,U)
for t in ['a320','738','a333','a359','789','77w']:
    D=json.load(open(f'../cockpit/panes_{t}.json'))
    for p in D['panes']:
        O=np.array(p['outline']); c=O.mean(0); u,s,vt=np.linalg.svd(O-c); n=vt[2]; n*=np.sign(n[0]); e=(O-c)@n
        n,U,V=basis(n); u=(O-c)@U; v=(O-c)@V; A=np.c_[u*u,u*v,v*v,u,v,np.ones(len(u))]; b,*_=np.linalg.lstsq(A,e,rcond=None); r=e-A@b
        print(t,p['name'],len(O),'c',c.round(3),'n',n.round(4),'off plane rms %.2f max %.2f cm; quad rms %.2f max %.2f'%(100*e.std(),100*abs(e).max(),100*r.std(),100*abs(r).max()), 'b',b.round(3))
