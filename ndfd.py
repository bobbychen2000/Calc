import numpy as np
R=6371200.; r=np.radians; n=np.sin(r(25.)); F=np.cos(r(25.))*np.tan(np.pi/4+r(25.)/2)**n/n; rh=lambda p:R*F/np.tan(np.pi/4+r(p)/2)**n
def xy(lo,la): return rh(la)*np.sin(n*r(lo+95)),-rh(la)*np.cos(n*r(lo+95))
X0,Y0=xy(-126.276552,19.228976); D=2539.703
def ij(lo,la): x,y=xy(np.asarray(lo,float),np.asarray(la,float)); return (x-X0)/D,(y-Y0)/D     # column, row (from the south)
def ll(i,j): x,y=X0+np.asarray(i)*D,Y0+np.asarray(j)*D; p=np.hypot(x,y); return np.degrees(np.arctan2(x,-y)/n)-95,np.degrees(2*np.arctan((R*F/p)**(1/n))-np.pi/2)
