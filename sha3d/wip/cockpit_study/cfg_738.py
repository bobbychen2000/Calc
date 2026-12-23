import numpy as np, fit738 as F
O=np.load(F.__file__.replace('fit738.py','cad738c.npy'),allow_pickle=True).item()
E4={'low':('A','B'),'aft':('B','C'),'up':('C','D'),'fwd':('D','A')}; E1={'low':('A','B'),'aft':('B','C'),'up':('C','D'),'post':('D','A')}
cam=dict(tui=[14.8,8,1,540,200,np.log(222),1/26],fr=[0,-1,.6,526,275,np.log(89),1/90],ua=[-14.7,2.8,-.2,1215,420,np.log(452),1/29]); PH={}
for n,m in F.P.items(): PH[n]=dict(m,hold=n=='fr',cam=cam[n],h={'tui':(.04,.02),'fr':(.011,.006),'ua':(.035,.02)}[n],corner={'tui':9,'fr':5,'ua':18}[n])
for n in ('tui','ua'): PH[n]['mode']={(p,'fwd'):'dark_in' for p in (2,-2)}
CFG=dict(key='b738',edges={1:E1,2:E4,3:E4},wavy=[],sdx=.10,start='738_start',cad={k:np.array(O[str(k)])[:,:3] for k in (1,2,3)},cadsig=.015,
 corners={1:dict(A=(.49,.045),B=(.46,.80),C=(.80,.715),D=(.825,.045)),2:dict(A=(.445,.86),B=(.33,1.05),C=(.82,.87),D=(.82,.78)),3:dict(A=(.365,1.08),B=(.56,1.205),C=(.845,1.06),D=(.82,.91))},
 ring=([1.0,-.6,.8,.9],[.01,.01,.01,.01]),photos=PH)
