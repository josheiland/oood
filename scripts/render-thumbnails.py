"""Render OOOD YouTube thumbnails (1280x720) from a base photo.

Rules it enforces (brand-guidelines.md, Final guide 2026-11-30):
- One warm grade on every photo (pulls brightness, contrast and color toward one target).
- Words: Teachers ExtraBold caps, white, navy outline, one blue word.
  One size (100px) on every thumbnail. Bottom left; top left if that would cover a face; a right
  corner only when both would. The photo zooms (up to 20%) and slides to make room, never the text.
- One add per thumbnail at most: a realistic photo card or a flat card (email, SKILL.md, loading bar). No cartoons.
Face boxes come from MediaPipe FaceLandmarker (see FACES json).
"""
import json, numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont, ImageFilter
FD='/home/claude/oood/03_ASSETS/brand-fonts/'
NV=(11,42,69); B=(56,182,255); CR=(251,241,229); WH=(255,255,255); CARD=(255,253,248)
def T(sz,w='ExtraBold'):
    f=ImageFont.truetype(FD+'teachers.ttf',int(sz)); f.set_variation_by_name(w); return f
def M(sz,w='Medium'):
    f=ImageFont.truetype(FD+'jetbrains-mono.ttf',int(sz)); f.set_variation_by_name(w); return f
FACES=json.load(open('/home/claude/bg/ai/faces.json'))

def grade(im,k):
    a0=np.asarray(im).astype(np.float32)
    lo=np.percentile(a0,0.6,axis=(0,1)); hi=np.percentile(a0,99.6,axis=(0,1))
    lo=np.minimum(lo,40); a0=np.clip((a0-lo)/(np.maximum(hi-lo,1))*247+4,0,255)
    lab8=cv2.cvtColor(a0.astype(np.uint8),cv2.COLOR_RGB2LAB)
    cl=cv2.createCLAHE(clipLimit=1.6,tileGridSize=(6,6)).apply(lab8[...,0])
    lab8[...,0]=(lab8[...,0]*0.6+cl*0.4).astype(np.uint8)
    im=Image.fromarray(cv2.cvtColor(lab8,cv2.COLOR_LAB2RGB))
    a=np.asarray(im).astype(np.float32)/255
    lab=cv2.cvtColor(a,cv2.COLOR_RGB2LAB); L=lab[...,0]
    m,s=L.mean(),L.std()
    tm,ts=52.0,24.5   # target mean and spread (0-100 L)
    # gentle: move 70% of the way
    gm=m+(tm-m)*.7; gs=s+(ts-s)*.7
    L2=(L-m)*(gs/s)+gm
    # protect highlights: soft roll-off above 92
    L2=np.where(L2>93,93+(L2-93)*.5,L2)
    lab[...,0]=np.clip(L2,0,100)
    out=cv2.cvtColor(lab,cv2.COLOR_LAB2RGB)
    hsv=cv2.cvtColor(np.clip(out,0,1),cv2.COLOR_RGB2HSV)
    S=hsv[...,1]; ms=S.mean()
    target=.29; boost=np.clip(1+(target-ms)/max(ms,.05)*.8,0.95,1.35)
    hsv[...,1]=np.clip(S*(1+(boost-1)*(1-S)),0,1)   # vibrance: low-sat pixels move more
    out=cv2.cvtColor(hsv,cv2.COLOR_HSV2RGB)
    return Image.fromarray((np.clip(out,0,1)*255).astype(np.uint8))

def text_size(lines,f):
    sw=round(f*.075); fn=T(f)
    w=max(fn.getlength(''.join(t for t,_ in l)) for l in lines)+2*sw
    h=len(lines)*f*.92+sw*2+f*.12
    return w,h
def parse(lines,blue): return [[(w+' ',w.strip(' ')==blue or w.rstrip('?,.!')==blue.rstrip('?,.!') and w.startswith(blue[:3])) for w in l.split(' ')] for l in lines]
def draw_text(base,lines,blue,x,y,f):
    fn=T(f); sw=round(f*.075)
    sh=Image.new('RGBA',base.size,(0,0,0,0)); d=ImageDraw.Draw(sh)
    lay=Image.new('RGBA',base.size,(0,0,0,0)); dl=ImageDraw.Draw(lay)
    for i,l in enumerate(lines):
        cx=x+sw; cy=y+i*f*.92
        for word,isb in l:
            wtxt=word.rstrip(' ')
            d.text((cx,cy+f*.05),wtxt,font=fn,fill=(7,28,48,110),stroke_width=sw,stroke_fill=(7,28,48,110))
            dl.text((cx,cy),wtxt,font=fn,fill=(B if isb else WH),stroke_width=sw,stroke_fill=NV)
            cx+=fn.getlength(word)
    sh=sh.filter(ImageFilter.GaussianBlur(f*.12))
    base.alpha_composite(sh); base.alpha_composite(lay)

def overlap(r,boxes,pad=.10):
    tot=0
    for b in boxes:
        w=b[2]-b[0]; h=b[3]-b[1]
        bx=[b[0]-w*pad,b[1]-h*pad,b[2]+w*pad,b[3]+h*pad]
        ix=max(0,min(r[2],bx[2])-max(r[0],bx[0])); iy=max(0,min(r[3],bx[3])-max(r[1],bx[1])); tot+=ix*iy
    return tot

def card(w,r,draw_fn,h=None):
    S=3; W=int(w*S); H=int((h or w*.62)*S)
    c=Image.new('RGBA',(W+120*S//3*2,H+120*S//3*2),(0,0,0,0))
    off=40*S
    sh=Image.new('RGBA',c.size,(0,0,0,0)); ImageDraw.Draw(sh).rounded_rectangle([off,off+14*S,off+W,off+H+14*S],radius=18*S,fill=(7,28,48,110))
    sh=sh.filter(ImageFilter.GaussianBlur(14*S)); c.alpha_composite(sh)
    d=ImageDraw.Draw(c); d.rounded_rectangle([off,off,off+W,off+H],radius=18*S,fill=CARD)
    draw_fn(d,off,off,W,H,S)
    c=c.rotate(r,resample=Image.BICUBIC,expand=True)
    return c.resize((c.width//S,c.height//S),Image.LANCZOS)

def bars(d,x,y,W,S,spec):
    for i,(fr,col) in enumerate(spec):
        yy=y+i*22*S; d.rounded_rectangle([x,yy,x+W*fr,yy+11*S],radius=6*S,fill=col)
def mail_card(w=300,r=-4):
    def f(d,x,y,W,H,S):
        p=22*S; d.text((x+p,y+p),'NEW MESSAGE',font=M(13*S),fill=(79,96,114))
        fn=T(25*S,'Bold'); t='I hope this email'; t2='finds you well'
        d.text((x+p,y+p+28*S),t,font=fn,fill=NV); d.text((x+p,y+p+58*S),t2,font=fn,fill=NV)
        for yy,tt in [(y+p+28*S,t),(y+p+58*S,t2)]:
            L=fn.getlength(tt); d.line([x+p,yy+15*S,x+p+L,yy+15*S],fill=B,width=5*S)
        bars(d,x+p,y+p+100*S,W-2*p,S,[(0.9,(11,42,69,56)),(0.62,(11,42,69,56))])
    return card(w,r,f,h=w*.6)
def skill_card(w=270,r=-4):
    def f(d,x,y,W,H,S):
        p=24*S; d.text((x+p,y+p),'A SKILL FILE',font=M(13*S),fill=(79,96,114))
        fn=T(40*S,'ExtraBold'); d.text((x+p,y+p+24*S),'SKILL.md',font=fn,fill=NV)
        bars(d,x+p,y+p+82*S,W-2*p,S,[(0.86,(11,42,69,56)),(0.64,(11,42,69,56)),(0.78,B)])
    return card(w,r,f,h=w*.66)
def progress_card(w=300,r=4):
    def f(d,x,y,W,H,S):
        p=22*S; d.text((x+p,y+p),'UPDATING YOUR AI SKILLS',font=M(13*S),fill=(79,96,114))
        d.text((x+p,y+p+30*S),'LOADING',font=T(46*S),fill=NV)
        yy=y+p+100*S; d.rounded_rectangle([x+p,yy,x+W-p,yy+16*S],radius=8*S,fill=(11,42,69,40))
        d.rounded_rectangle([x+p,yy,x+p+(W-2*p)*.12,yy+16*S],radius=8*S,fill=B)
        d.text((x+p,yy+26*S),'Do not turn off your brain',font=T(17*S,'SemiBold'),fill=(79,96,114))
    return card(w,r,f,h=w*.64)
def globe(w=165):
    g=Image.open('/home/claude/bg/out/img/pp_globe.png').convert('RGBA'); g=g.resize((w,int(g.height*w/g.width)),Image.LANCZOS); return g

import os
def kids_card(w=300,r=-5):
    p='/home/claude/bg/thumbs/kids.jpg'
    ph=Image.open(p).convert('RGB'); ph=ph.resize((w,int(ph.height*w/ph.width)),Image.LANCZOS)
    S=1; pad=12; c=Image.new('RGBA',(w+2*pad+80,ph.height+2*pad+80),(0,0,0,0))
    sh=Image.new('RGBA',c.size,(0,0,0,0)); ImageDraw.Draw(sh).rounded_rectangle([40,52,40+w+2*pad,52+ph.height+2*pad],radius=16,fill=(7,28,48,110)); sh=sh.filter(ImageFilter.GaussianBlur(14)); c.alpha_composite(sh)
    ImageDraw.Draw(c).rounded_rectangle([40,40,40+w+2*pad,40+ph.height+2*pad],radius=16,fill=CARD)
    m=Image.new('L',ph.size,0); ImageDraw.Draw(m).rounded_rectangle([0,0,ph.width,ph.height],radius=8,fill=255); c.paste(ph,(40+pad,40+pad),m)
    return c.rotate(r,resample=Image.BICUBIC,expand=True)
KIDS=kids_card if os.path.exists('/home/claude/bg/thumbs/kids.jpg') else None
GZ=[('kids',['Our AI','kids?'],'kids?',KIDS),('claude',['Put Claude','to work'],'Claude',None),('sense',['Making sense','of AI'],'AI',None),
 ('eggs',['Eggs explain','AI agents'],'agents',None),('coach',['100K with an','AI coach?'],'coach?',None),('email',['Your emails','sound like AI'],'AI','mail'),
 ('ido',['AI,','I do'],'I do',None),('behind',['Already behind','on AI?'],'behind','progress'),('jobs',['Will AI take','our jobs?'],'jobs?',None),
 ('say',['I wouldn’t','say that'],'that','skill'),('dc',['Data center','next door?'],'door?',None),('handle',['Hey AI,','handle this'],'AI,',None)]

def blue_flags(lines,blue):
    out=[];bw=blue.split(' ')
    for l in lines:
        ws=l.split(' '); row=[]
        for w in ws: row.append((w+' ', w in bw))
        out.append(row)
    return out

FONT=100
def render(k,lines,blue,prop):
    src=grade(Image.open(f'/home/claude/bg/out/img/bw_{k}.jpg').convert('RGB'),k)
    W,H=1280,720
    faces0=FACES[k]['faces']; lines=[l.upper() for l in lines]; blue=blue.upper(); L=blue_flags(lines,blue)
    f=FONT; w,h=text_size(L,f); M_=44
    spots={'BL':(M_,H-30-h),'TL':(M_,30),'BR':(W-M_-w,H-30-h),'TR':(W-M_-w,30)}
    best=None
    PEN={'BL':0,'TL':1,'BR':1.5,'TR':2}
    for z in [1.0,1.05,1.1,1.15,1.2]:
        sw,sh=W*z,H*z
        xs=sorted(set([0,(sw-W)/2,sw-W])); ys=sorted(set([0,(sh-H)/2,sh-H]))
        for name in ['BL','TL','BR','TR']:
            x,y=spots[name]
            for cx in xs:
                for cy in ys:
                    fb=[[b[0]*z-cx,b[1]*z-cy,b[2]*z-cx,b[3]*z-cy] for b in faces0]
                    if any(b[0]<60 or b[2]>W-60 or b[1]<20 for b in fb): continue
                    if overlap([x,y,x+w,y+h],fb,pad=.06)==0:
                        cost=(z-1)*20+PEN[name]+abs(cx-(sw-W)/2)/400
                        if best is None or cost<best[0]: best=(cost,z,cx,cy,name,fb)
    if not best: raise SystemExit('no fit '+k)
    _,z,cx,cy,pos,faces=best
    base=src.resize((round(W*z),round(H*z)),Image.LANCZOS).crop((round(cx),round(cy),round(cx)+W,round(cy)+H)).convert('RGBA')
    x,y=spots[pos]
    draw_text(base,L,blue,x,y,f)
    if prop:
        im=prop() if callable(prop) else {'mail':mail_card,'skill':skill_card,'progress':progress_card}[prop]()
        cands=[(W-im.width-20,24),(30,24),(W-im.width-20,H-im.height-20),(30,H-im.height-20)]
        bestp=None
        for (px,py) in cands:
            r=[px+30,py+30,px+im.width-30,py+im.height-30]
            hit=not (r[2]<x or r[0]>x+w or r[3]<y or r[1]>y+h)
            ov=overlap(r,faces,pad=.05)+(10**9 if hit else 0)
            if bestp is None or ov<bestp[0]: bestp=(ov,px,py)
        base.alpha_composite(im,(int(bestp[1]),int(bestp[2])))
    base.convert('RGB').save(f'/home/claude/bg/thumbs/th_{k}.jpg',quality=90)
    return pos,z,round(cx),round(cy)
for g in GZ: print(g[0],render(*g))
