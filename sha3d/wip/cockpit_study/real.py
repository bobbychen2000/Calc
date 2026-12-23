# solved real noses and our files' noses as r(x aft, angle) on one grid of nodes, metres
import sys,json,pickle,importlib; sys.path.insert(0,'.')
from merge import *
X=np.array([.05,.08,.12,.17,.23,.3,.38,.47,.56,.65,.75,.85,.96,1.06,1.17,1.27,1.38,1.49,1.59,1.7,1.8,1.91,2.01,2.12,2.22,2.33,2.43,2.54,2.64,2.75,2.85,2.96,3.06,3.17,3.27,3.38,3.48,3.59,3.69,3.8,3.9,4.01,4.11,4.32,4.53,4.74,4.95,5.16,5.37,5.58,5.79,6,6.3,6.6]); TH=np.arange(0,181,3.75)
G=np.meshgrid(-X,np.radians(TH),indexing='ij'); o={}
C=dict(a320=('run_a320','job_a320_a320.pkl'),a333=('run_a333','job3_a333.pkl'),a359=('run_a359','job2_a359.pkl')); T=sys.argv[1]
J=importlib.import_module(C[T][0]).J; J.setup(pickle.load(open(C[T][1],'rb'))); S=J.S; o=dict(x=X.tolist(),th=TH.tolist(),tip=float(S.tip),real=S.rad(*G).tolist())
g=S.g; S.g=None; o['file']=S.rad(*G).tolist(); S.g=g
for k in dict(a320=['a319','a321'],a333=[],a359=[])[T]:
    s=Skin(k); print(k,'tip',s.tip,'of',T,S.tip); s.tip=S.tip; o['file_'+k]=None
    P=[]  # its section about the same axis
    for x in X:
        P.append([0]*len(TH))
    s2=Skin.__new__(Skin); s2.__dict__.update(s.__dict__); o['file_'+k]=None
json.dump(o,open(f'../types/real_{T}.json','w')); R=np.array(o['real'])
sil={}
for k in J.obs:
    q=J.obs[k].get('sil'); 
    if q is not None: sil[k]=np.asarray(q).tolist()
json.dump(sil,open(f'../types/sil_{T}.json','w')); print({k:len(v) for k,v in sil.items()})
y0=S.y0(-X); F=np.array(o['file'])
print('crown real',[(round(x,2),round(y+r,3)) for x,y,r in zip(X,y0,R[:,0])][10:44:2]); print('crown file',[(round(x,2),round(y+r,3)) for x,y,r in zip(X,y0,F[:,0])][10:44:2])
