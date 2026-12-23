import sys,json,pickle,importlib; sys.path.insert(0,'.')
from merge import *
C=dict(a320=('run_a320','job_a320_a320.pkl'),a333=('run_a333','job3_a333.pkl'),a359=('run_a359','job2_a359.pkl')); T=sys.argv[1]
J=importlib.import_module(C[T][0]).J; J.setup(pickle.load(open(C[T][1],'rb'))); o={}
for k in J.cam:
    c,p=J.cam[k],J.p[k]; o[k]=dict(size=[float(v)*2 for v in c.c],R=np.asarray(c.R(p)).tolist(),C=[float(v) for v in p[3:6]],f=float(np.exp(p[6])),panes=[[a,int(b)] for a,b in J.O.get(k,[])] if hasattr(J,'O') else None)
    f=np.array(o[k]['R'])[2]; print(k,o[k]['size'],'C',np.round(p[3:6],1),'f',round(o[k]['f']),'dir',f.round(2),o[k]['panes'])
json.dump(o,open(f'../types/cams_{T}.json','w'))
