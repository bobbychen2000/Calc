# seams.py PROBE/chunks/2560x1440_24 : at every border between two rendered pieces: change of picture and of brightness against the frames around it; look at what it names (fast zooms are named too)
import sys,glob,re,os,subprocess,numpy as np
D=sys.argv[1]; sh={}
for f in glob.glob(D+'/*.mp4'):
    m=re.match(r'(.*)_(\d{4,})_(\d{4,})\.mp4',os.path.basename(f)); sh.setdefault(m[1],[]).append((int(m[2]),int(m[3]),f))
bad=0; n=0
for s,L in sorted(sh.items()):
    L.sort(); F={}; B=set()
    for a,b,f in L:
        q=subprocess.run(['ffmpeg','-v','error','-threads','2','-i',f,'-vf','scale=320:180','-f','rawvideo','-pix_fmt','rgb24','-'],capture_output=True).stdout; q=np.frombuffer(q,np.uint8).reshape(-1,180,320,3).astype(np.float32)
        if len(q)!=b-a+1: print('LENGTH',f,len(q))
        for i in range(len(q)):
            if a+i not in F: F[a+i]=q[i]
            else:
                d=np.abs(F[a+i]-q[i]).mean()
                if d>0.6: print('OVERLAP',s,a+i,round(float(d),2)); bad+=1
        B.add(a)
    K=sorted(F); d={k:float(np.abs(F[k]-F[k-1]).mean()) for k in K if k-1 in F}; m={k:float(F[k].mean()) for k in K}
    for k in sorted(B):
        if k not in d: continue
        n+=1; near=[d[j] for j in range(k-4,k+5) if j in d and j not in B]; near=np.median(near) if near else 0; jm=abs(m[k]-m[k-1]); jn=np.median([abs(m[j]-m[j-1]) for j in range(k-4,k+5) if j in d and j not in B] or [0])
        if d[k]>1.35*near+0.35 or jm>2*jn+0.35: print('SEAM',s,k,'change %.2f around %.2f, brightness %.2f around %.2f'%(d[k],near,jm,jn)); bad+=1
print(n,'borders between pieces,',bad,'suspicious')
