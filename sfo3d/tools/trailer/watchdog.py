#!/usr/bin/env python3
"""python3 tools/trailer/watchdog.py DIR (the folder of render.lock). Ends a frozen render: if the holder of render.lock and all its children use < 12 CPU seconds in 4 minutes, TERM (then KILL) its processes. Log: watchdog.log"""
import os, time, signal, subprocess
import sys
SP=sys.argv[1]; open(SP+'/render.lock','a').close(); INO=os.stat(SP+'/render.lock').st_ino
def log(*a): open(SP+'/watchdog.log','a').write(time.strftime('%H:%M:%S ',time.gmtime())+' '.join(map(str,a))+'\n')
def holder():
    for l in open('/proc/locks'):
        f=l.split()
        if '->' not in l and f[1]=='FLOCK' and f[5].endswith(':%d'%INO): return int(f[4])
def tree(root):
    kids={}; cpu={}
    for l in subprocess.run(['ps','-eo','pid,ppid,cputimes'],capture_output=True,text=True).stdout.split('\n')[1:]:
        if l.strip(): p,q,c=map(int,l.split()); kids.setdefault(q,[]).append(p); cpu[p]=c
    out=[]; st=list(kids.get(root,[]))
    while st: p=st.pop(); out.append(p); st+=kids.get(p,[])
    return out, sum(cpu[p] for p in out)
hist=[]
log('start, inode',INO)
while True:
    try:
        h=holder(); now=time.time()
        if not h: hist=[]
        else:
            ps,c=tree(h)
            if hist and (hist[0][1]!=h or c<hist[-1][2]-50): hist=[]
            hist.append((now,h,c)); hist=[x for x in hist if now-x[0]<=270]
            if now-hist[0][0]>=235 and c-hist[0][2]<12 and ps:
                log('frozen holder',h,'cpu',c,'delta',c-hist[0][2],'ending',ps)
                for s in (signal.SIGTERM,signal.SIGKILL):
                    for p in ps:
                        try: os.kill(p,s)
                        except ProcessLookupError: pass
                    time.sleep(8)
                hist=[]
    except Exception as e: log('error',repr(e))
    time.sleep(20)
