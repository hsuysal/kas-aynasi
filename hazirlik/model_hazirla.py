# BodyParts3D STL -> sadeleştirilmiş, iskelete bağlanmış ikili model (el + vücut)
import sys, json, numpy as np, trimesh, fast_simplification
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix, diags
from concurrent.futures import ProcessPoolExecutor
R='./'  # BodyParts3D klonunun (bp/) ve app/data/ klasörünün bulunduğu dizin
D=R+'bp/BodyParts3D/assets/BodyParts3D_data/stl/'
def load(k):
    m=trimesh.load(D+k+'.stl'); m.merge_vertices()
    v=np.asarray(m.vertices); v=np.c_[v[:,0],v[:,2],-v[:,1]]   # x sağ(-)/sol(+), y yukarı, z ön
    return v,np.asarray(m.faces)
def dec(v,f,n):
    if len(f)>n:
        v,f=fast_simplification.simplify(v.astype(np.float32),f.astype(np.int32),target_count=int(n),agg=8)
    m=trimesh.Trimesh(v,f,process=True); m.update_faces(m.nondegenerate_faces()); m.remove_unreferenced_vertices()
    if m.volume<0: m.invert()
    return m
def lap(m,x,n):
    e=m.edges_unique; N=len(m.vertices)
    A=coo_matrix((np.ones(2*len(e)),(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),shape=(N,N)).tocsr()
    d=np.maximum(np.asarray(A.sum(1)).ravel(),1); P=diags(1/d)@A
    for _ in range(n): x=.4*x+.6*(P@x)
    return x
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def trunkW(y,nb):
    w=np.zeros((len(y),nb)); a=ss(950,1150,y); h=ss(1375,1465,y)
    w[:,0]=1-a; w[:,1]=a*(1-h); w[:,2]=h; return w
def process(job):
    kind,name,fmas,cand,tris,belly,mode,trees_pts,nb,smooth=job
    ms=[dec(*load(k),tris/len(fmas)) for k in fmas]
    m=trimesh.util.concatenate(ms) if len(ms)>1 else ms[0]
    v=np.asarray(m.vertices); N=len(v); y=v[:,1]
    if kind=='bone':
        if isinstance(cand,str) and cand!='trunk': w=np.zeros((N,nb)); w[:,dict(pel=0,gog=1,bas=2)[cand]]=1
        elif cand=='trunk':
            w=np.zeros((N,nb))
            for c in trimesh.graph.connected_components(m.edges,nodes=np.arange(N)): w[c]=trunkW(np.array([y[c].mean()]),nb) if y[c].mean()<1150 or y[c].mean()>1370 else trunkW(np.array([1200.]),nb)
        else: w=np.zeros((N,nb)); w[:,cand]=1
        b=np.zeros(N)
    else:
        W=[]
        for c in cand:
            d=cKDTree(trees_pts[c]).query(v)[0]; W.append(1/(d+3)**4)
        W=np.array(W).T; W/=W.sum(1,keepdims=True); W=lap(m,W,smooth); W/=W.sum(1,keepdims=True)
        w=np.zeros((N,nb))
        for i,c in enumerate(cand):
            if c=='trunk': w+=W[:,[i]]*trunkW(y,nb)
            else: w[:,c]+=W[:,i]
        n=m.vertex_normals; o=v-n*.05
        loc,ri,_=m.ray.intersects_location(o,-n,multiple_hits=False)
        t=np.zeros(N); t[ri]=np.linalg.norm(loc-o[ri],axis=1); t=lap(m,np.minimum(t,30),6)
        b=ss(belly[0],belly[1],t)
        # el/ayak bileğinden sonrası ve Aşil tendonu kas değil tendondur
        if nb==11 and 10 in cand: b*=ss(75,115,y)
        if nb==11 and 7 in cand: b*=ss(835,870,y)
        if nb==17 and 0 in cand: b*=ss(835,870,y)
        if name=='gastro': b*=ss(205,235,y)
    idx=np.argsort(-w,1)[:,:4]; ww=np.take_along_axis(w,idx,1); ww/=ww.sum(1,keepdims=True)
    q=np.floor(ww*255).astype(int); q[:,0]+=255-q.sum(1)
    return dict(kind=kind,id=name,v=v,f=np.asarray(m.faces),n=m.vertex_normals,b=b,si=idx,sw=q)
def sphere(p):
    A=np.c_[2*p,np.ones(len(p))]; s=np.linalg.lstsq(A,(p**2).sum(1),rcond=None)[0]; return s[:3],np.sqrt(max(0,s[3]+s[:3]@s[:3]))
def joint(a,b,tol=5):
    d=cKDTree(b).query(a)[0]; p=a[d<d.min()+tol]; c,r=sphere(p); g=p.mean(0)
    return c,r,g
FI={'2':('FMA24466','FMA24451','FMA24455','FMA24460'),'3':('FMA24468','FMA24452','FMA24456','FMA24461'),'4':('FMA24470','FMA24453','FMA24457','FMA24462'),'5':('FMA24472','FMA24454','FMA24458','FMA24463')}
CARP=['FMA24435','FMA24437','FMA24439','FMA24441','FMA24443','FMA23725','FMA24446','FMA24448']
have=dict(l.rstrip('\n').split('\t')[:2] for l in open(R+'bp/avail.txt'))
byname={v:k for k,v in have.items()}
CARP=[byname[x] for x in have.values() if x in('right scaphoid','right lunate','right triquetral','right pisiform','right trapezium','right trapezoid','right capitate','right hamate')]
THUMB=['FMA24464','FMA24450','FMA24459']; RAD,ULN,HUM='FMA23464','FMA23467','FMA23130'
def pts(ks): return np.concatenate([load(k)[0] for k in ks])
# orta hatta tek olan (sola aynalanmayan) kemikler
MID={'atlas','aksis','servikal','torakal','lomber','sakrum','disk','manubrium','sternum','ksifoid','frontal','oksipital','sfenoid','etmoid','vomer','mandibula','hiyoid'}
def write(out,parts,joints,nb,extra):
    V=np.concatenate([p['v'] for p in parts]); lo,hi=V.min(0),V.max(0)
    q=np.round((V-lo)/(hi-lo)*65535).astype('<u2')
    N=np.concatenate([np.c_[p['n']*127,p['b']*127] for p in parts]).round().astype('i1')
    si=np.concatenate([p['si'] for p in parts]).astype('u1'); sw=np.concatenate([p['sw'] for p in parts]).astype('u1')
    F=np.concatenate([p['f'] for p in parts]).astype('<u2'); meta=[];a=b=0
    for p in parts:
        assert len(p['v'])<65536
        meta.append(dict(id=p['id'],kind=p['kind'],**({'mid':1} if p['id'] in MID else {}),v=[a,len(p['v'])],f=[b,len(p['f'])]));a+=len(p['v']);b+=len(p['f'])
    blob=q.tobytes()
    if len(blob)%4: blob+=b'\0\0'
    blob+=N.tobytes()+si.tobytes()+sw.tobytes()+F.tobytes()
    open(R+f'app/data/{out}.bin','wb').write(blob)
    json.dump(dict(nv=len(V),nf=len(F),lo=lo.tolist(),hi=hi.tolist(),bones=nb,joints={k:np.round(v,2).tolist() for k,v in joints.items()},parts=meta,**extra),open(R+f'app/data/{out}.json','w'))
    print(out,'v',len(V),'f',len(F),'MB',len(blob)/1e6)
HB={'right radius':'radius','right ulna':'ulna','right scaphoid':'skafoid','right lunate':'lunat','right triquetral':'trikuetrum','right pisiform':'pisiform','right trapezium':'trapezium','right trapezoid':'trapezoid','right capitate':'kapitat','right hamate':'hamat'}
for i,(o,p) in enumerate([('first','thumb'),('second','index finger'),('third','middle finger'),('fourth','ring finger'),('fifth','little finger')],1):
    HB[f'right {o} metacarpal bone']=f'mk{i}'
    for a,b in(('proximal','p'),('middle','o'),('distal','d')): HB[f'{a} phalanx of right {p}']=f'{b}f{i}'
def hand():
    groups={0:[RAD,ULN],1:CARP+[FI[i][0] for i in '2345'],2:[THUMB[0]],3:[THUMB[1]],4:[THUMB[2]]}; J={}
    k=5
    for i in '2345':
        for j in(1,2,3): groups[k]=[FI[i][j]];k+=1
    P={g:pts(ks) for g,ks in groups.items()}
    def jn(n,a,b,**kw):
        c,r,g=joint(a,b,**kw); ok=r<14; J[n]=c if ok else g; print(n,J[n].round(),'r',round(r,1),ok)
    jn('0',pts([byname['right lunate'],byname['right scaphoid']]),pts([RAD]))
    J['0']=pts([byname['right capitate']]).mean(0)*.5+J['0']*.5
    jn('1',P[1],P[2]); jn('2',P[2],P[3]); jn('3',P[3],P[4])
    def tip(p,j): d=p-j; q=p[np.argsort(-np.linalg.norm(d,axis=1))[:15]]; return q.mean(0)
    J['4']=tip(P[4],J['3'])
    k=5;l=5
    for i in '2345':
        jn(str(l),pts([FI[i][0]]),P[k]); jn(str(l+1),P[k],P[k+1]); jn(str(l+2),P[k+1],P[k+2]); J[str(l+3)]=tip(P[k+2],J[str(l+2)]);k+=3;l+=4
    jobs=[('bone',HB[have[f]],[f],g,900 if g else 2600,None,'',None,17,0) for g,ks in groups.items() for f in ks]
    A=list(range(5,17)); F2=[5,6,7];F5=[14,15,16]
    # humerus başlangıçlı kaslar: önkol kemiği (0) tek ata
    M=[('apb',['FMA37386'],[1,2,3],1800),('op',['FMA37390'],[1,2],1600),('fpb',['FMA65198','FMA46110'],[1,2,3],1600),('adp',['FMA46121','FMA46123'],[1,2,3],2000),
     ('adm',['FMA37396'],[1,14],1200),('fdm',['FMA37398'],[1,14],1000),('odm',['FMA37400'],[1],1000),
     ('lum',['FMA42398'],[1,5,8,11,14],3500),('pi',['FMA42402'],[1,5,8,11,14],2600),('di',['FMA42404'],[1,5,8,11,14],3600),
     ('fdp',['FMA38479'],[0,1]+A,7000),('fds',['FMA38638','FMA38640'],[0,1,5,6,8,9,11,12,14,15],7000),('fpl',[byname['right flexor pollicis longus']],[0,1,2,3,4],3000),
     ('ed',['FMA38501'],[0,1]+A,7000),('ei',['FMA38525'],[0,1]+F2,2200),('edm',['FMA38504'],[0,1]+F5,2200),
     ('epl',['FMA38522'],[0,1,2,3,4],2600),('epb',['FMA38519'],[0,1,2,3],2200),('apl',['FMA38516'],[0,1,2],2200)]
    intr={'apb','op','fpb','adp','adm','fdm','odm','lum','pi','di'}
    for i,f,c,t in M: print(i,[have.get(x) for x in f])
    jobs+=[('muscle',i,f,c,t,(1.,2.6) if i in intr else (3.2,6),'',{x:P[x] for x in c},17,3) for i,f,c,t in M]
    with ProcessPoolExecutor(2) as ex: parts=list(ex.map(process,jobs))
    write('hand',parts,J,17,{})

def body():
    R_=lambda *a:[byname['right '+x] for x in a]
    ring=['index finger','middle finger','ring finger','little finger']
    c=['third','fourth','fifth','sixth','seventh']; th=['first','second','third','fourth','fifth','sixth','seventh','eighth','ninth','tenth','eleventh','twelfth']
    spine=['atlas','axis']+[x+' cervical vertebra' for x in c]+[x+' thoracic vertebra' for x in th]+[x+' lumbar vertebra' for x in th[:5]]+['sacrum','manubrium','body of sternum','intervertebral disk of axis']+['intervertebral disk of '+x+' cervical vertebra' for x in c]+['intervertebral disk of '+x+' thoracic vertebra' for x in th]+['intervertebral disk of '+x+' lumbar vertebra' for x in th[:5]]
    spine=[byname[x] for x in spine if x in byname]
    skull0=[byname[x] for x in('frontal bone','occipital bone','sphenoid bone','mandible')]
    skullR=R_('temporal bone','parietal bone','zygomatic bone','nasal bone','maxilla')
    ribs=R_(*[x+' rib' for x in th])+['BP28']
    hip=R_('hip bone'); scap=R_('scapula','clavicle')
    ha=CARP+[f for i in FI for f in FI[i]]+THUMB
    toes=[byname[n] for n in byname if 'phalanx of right' in n and 'toe' in n]
    foot=[byname[n] for n in byname if 'metatarsal' in n and 'right' in n]+R_('talus','calcaneus','medial cuneiform bone','intermediate cuneiform bone','lateral cuneiform bone','cuboid bone')+['FMA24500']+toes
    # 0 pelvis 1 göğüs 2 baş 3 skapula 4 humerus 5 ulna 6 radius 7 el 8 femur 9 tibia 10 ayak
    P={'trunk':pts(spine+skull0+skullR+ribs+hip),3:pts(scap),4:pts([HUM]),5:pts([ULN]),6:pts([RAD]),7:pts(ha),8:pts(R_('femur')),9:pts(R_('tibia','fibula')),10:pts(foot)}
    P['pel']=pts(hip+[byname['sacrum']]); J={}
    def jn(n,a,b,tol=5,sph=(0,1e9)):
        c_,r,g=joint(a,b,tol); ok=sph[0]<r<sph[1]; J[n]=c_ if ok else g; print(n,'küre',c_.round(),round(r,1),'temas',g.round())
    jn('shoulder',P[4],P[3],8,(18,32)); jn('hip',P[8],P['pel'],6,(18,30))
    jn('elbow',P[4],P[5],5,(6,16)); jn('knee',P[8],P[9],14,(12,32)); jn('ankle',pts(R_('talus')),P[9],5,(12,30))
    jn('wrist',pts(R_('lunate','scaphoid')),P[6],5,(8,25)); cl=pts(R_('clavicle')); J['sc']=cl[np.argsort(-cl[:,0])[:60]].mean(0)
    h=P[7]; J['mid']=pts([FI['3'][0]])[np.argmin(pts([FI['3'][0]])[:,1])]; J['idx']=pts([FI['2'][1]]).mean(0); J['pin']=pts([FI['5'][1]]).mean(0)
    J['heel']=pts(R_('calcaneus'))[np.argmin(pts(R_('calcaneus'))[:,2])]; f=P[10]; J['toe']=pts(R_('first metatarsal bone','second metatarsal bone','third metatarsal bone')); J['toe']=J['toe'][np.argsort(-J['toe'][:,2])[:40]].mean(0)
    J['neck']=pts([byname['seventh cervical vertebra']]).mean(0); J['L3']=pts([byname['third lumbar vertebra']]).mean(0)
    J['radhead']=P[6][np.argsort(-P[6][:,1])[:40]].mean(0); J['ulnhead']=P[5][np.argsort(P[5][:,1])[:40]].mean(0)
    for k_,v_ in J.items(): print(k_,v_.round())
    N=lambda *a:[byname[x] for x in a]; kik=[byname[f'right {x} costal cartilage'] for x in th[:7]]; ph=lambda f:'phalanx' in have[f]
    B=[('frontal',N('frontal bone'),'bas',2200),('pariyetal',R_('parietal bone'),'bas',1300),('temporal',R_('temporal bone'),'bas',1800),('oksipital',N('occipital bone'),'bas',2200),('sfenoid',N('sphenoid bone'),'bas',2600),('etmoid',N('ethmoid'),'bas',1200),
       ('nazal',R_('nasal bone'),'bas',250),('lakrimal',R_('lacrimal bone'),'bas',250),('zigomatik',R_('zygomatic bone'),'bas',700),('maksilla',R_('maxilla'),'bas',1800),('palatin',R_('palatine bone'),'bas',500),('konka',R_('inferior nasal concha'),'bas',400),('vomer',N('vomer'),'bas',400),('mandibula',N('mandible'),'bas',2400),('hiyoid',N('hyoid bone'),'trunk',700),
       ('atlas',N('atlas'),'trunk',900),('aksis',N('axis'),'trunk',900),('servikal',N(*[x+' cervical vertebra' for x in c]),'trunk',3500),('torakal',N(*[x+' thoracic vertebra' for x in th]),'trunk',8000),('lomber',N(*[x+' lumbar vertebra' for x in th[:5]]),'trunk',4000),('disk',[f for f in spine if 'disk' in have[f]],'trunk',3300),('sakrum',N('sacrum'),'pel',2600),
       ('manubrium',N('manubrium'),'gog',500),('sternum',N('body of sternum'),'gog',700),('ksifoid',N('xiphoid process'),'gog',200),('gercekkab',R_(*[x+' rib' for x in th[:7]]),'gog',4600),('yalancikab',R_(*[x+' rib' for x in th[7:10]]),'gog',2000),('yuzenkab',R_(*[x+' rib' for x in th[10:]]),'gog',900),('kikirdak',kik+['BP28'],'gog',3000),
       ('klavikula',R_('clavicle'),3,900),('skapula',R_('scapula'),3,2600),('humerus',[HUM],4,1600),('ulna',[ULN],5,900),('radius',[RAD],6,900),
       ('karpal',CARP,7,2600),('metakarpal',[FI[x][0] for x in FI]+[THUMB[0]],7,2200),('elfalanks',[f for x in FI for f in FI[x][1:]]+THUMB[1:],7,3600),
       ('kalca',hip,'pel',2800),('femur',R_('femur'),8,2400),('patella',R_('patella'),9,400),('tibia',R_('tibia'),9,1700),('fibula',R_('fibula'),9,900),
       ('talus',R_('talus'),10,800),('kalkaneus',R_('calcaneus'),10,900),('navikular',['FMA24500'],10,400),('kuboid',R_('cuboid bone'),10,400),('kuneiform',R_('medial cuneiform bone','intermediate cuneiform bone','lateral cuneiform bone'),10,900),('metatarsal',[f for f in foot if 'metatarsal' in have[f]],10,2200),('ayakfalanks',toes,10,3000)]
    jobs=[('bone',i,f_,c_,t,None,'',None,11,0) for i,f_,c_,t in B]
    T='trunk'; W=(3,6); L=(4,9)
    M=[('trap',['ascending part of right trapezius','transverse part of right trapezius','descending part of right trapezius'],[T,3],4500,(2,4)),
     ('scm',['right sternocleidomastoid'],[T,3],1500,(2,4)),
     ('delt_a',['clavicular part of right deltoid'],[3,4],1500,W),('delt_m',['acromial part of right deltoid'],[3,4],1800,W),('delt_p',['spinal part of right deltoid'],[3,4],1500,W),
     ('pecmaj',['clavicular part of right pectoralis major','sternocostal part of right pectoralis major','abdominal part of right pectoralis major'],[T,3,4],4200,(2,5)),
     ('pecmin',['right pectoralis minor'],[T,3],1000,W),('serr',['right serratus anterior'],[T,3],4000,(2,4)),
     ('lat',['right latissimus dorsi'],[T,4],5000,(1.5,3.5)),('tmaj',['right teres major'],[3,4],1100,W),('tmin',['right teres minor'],[3,4],900,W),
     ('supra',['right supraspinatus'],[3,4],1100,W),('infra',['right infraspinatus muscle'],[3,4],1800,W),('subsc',['right subscapularis'],[3,4],1800,W),
     ('rhom',['right rhomboid major','right rhomboid minor'],[T,3],1600,(2,4)),('levs',['right levator scapulae'],[T,3],1100,W),
     ('bic',['short head of right biceps brachii','long head of right biceps brachii'],[3,4,6],3200,L),('brach',['right brachialis'],[4,5],1600,W),('corbr',['right coracobrachialis'],[3,4],800,W),
     ('tri',['medial head of right triceps brachii','lateral head of right triceps brachii','long head of right triceps brachii'],[3,4,5],4200,L),
     ('brrad',['right brachioradialis'],[4,6],1600,W),('pront',['humeral head of right pronator teres','ulnar head of right pronator teres'],[4,5,6],1200,W),('supin',['right supinator'],[4,5,6],900,(2,4)),
     ('fcr',['right flexor carpi radialis'],[4,5,6,7],1600,W),('fcu',['humeral head of right flexor carpi ulnaris','ulnar head of right flexor carpi ulnaris'],[4,5,7],1700,W),('pl',['right palmaris longus'],[4,5,6,7],1500,W),
     ('fdsb',['humeroulnar head of right flexor digitorum superficialis','radial head of right flexor digitorum superficialis'],[4,5,6,7],4200,W),
     ('ecr',['right extensor carpi radialis longus','right extensor carpi radialis brevis'],[4,6,7],2200,W),('ecu',['humeral head of right extensor carpi ulnaris','ulnar head of right extensor carpi ulnaris'],[4,5,7],1500,W),('edb',['right extensor digitorum'],[4,5,6,7],4200,W),
     ('rectab',['right rectus abdominis'],[T],2600,(2,4)),('extob',['right external oblique'],[T],6500,(1.5,3.5)),('intob',['right internal oblique'],[T],4500,(1.5,3.5)),
     ('erec',['right iliocostalis lumborum','right iliocostalis thoracis','right longissimus thoracis'],[T],7000,(2,5)),
     ('iliops',['right iliacus','right psoas major'],[T,8],2600,L),('gmax',['right gluteus maximus'],[T,8],3000,L),('gmed',['right gluteus medius'],[T,8],1800,L),('gmin',['right gluteus minimus'],[T,8],1100,L),('tfl',['right tensor fasciae latae'],[T,8],900,W),
     ('sart',['right sartorius'],[T,8,9],2000,W),('recfem',['right rectus femoris'],[T,8,9],2200,L),('vlat',['right vastus lateralis'],[8,9],2600,L),('vmed',['right vastus medialis'],[8,9],2200,L),('vint',['right vastus intermedius'],[8,9],1800,L),
     ('add',['right adductor longus','right adductor brevis','right adductor magnus'],[T,8],3800,L),('grac',['right gracilis'],[T,8,9],1500,W),
     ('bicfem',['long head of right biceps femoris','short head of right biceps femoris'],[T,8,9],2600,L),('semit',['right semitendinosus'],[T,8,9],1900,L),('semim',['right semimembranosus'],[T,8,9],1900,L),
     ('gastro',['medial head of right gastrocnemius','lateral head of right gastrocnemius','right calcaneal tendon'],[8,9,10],3600,L),('sol',['right soleus'],[9,10],2200,L),
     ('tibant',['right tibialis anterior'],[9,10],1700,L),('edl',['right extensor digitorum longus'],[9,10],2400,W),('fib',['right fibularis longus','right fibularis brevis'],[9,10],2400,W),('tibpost',['right tibialis posterior'],[9,10],1700,W)]
    jobs+=[('muscle',i,[byname[x] for x in f_],c_,t,b,'',{x:P[x] for x in c_},11,12 if i in('delt_a','delt_m','delt_p','pecmaj','lat','gmax') else 5) for i,f_,c_,t,b in M]
    with ProcessPoolExecutor(4) as ex: parts=list(ex.map(process,jobs))
    write('body',parts,J,11,dict(midx=.7))
if __name__=='__main__':
    if 'hand' in sys.argv: hand()
    if 'body' in sys.argv: body()

