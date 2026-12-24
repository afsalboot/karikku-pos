// Ray-marched karikku scene for the launch splash. See render.cjs.
precision highp float;
uniform vec2 uSize;     // canvas px
uniform vec2 uMin;      // world-plane coords of the lower left corner
uniform float uPx;      // px per world unit
uniform vec2 uJit;      // sub-pixel jitter
uniform float uSeed;
uniform int uMode;      // 0 whole nut + block, 1 cut nut + block, 2 cap, 3 knife + arm
uniform mat3 uRot;      // cap tumble
const float PITCH = 0.47;
const vec3 CUTP = vec3(0.0, 0.52, 0.0);
const vec3 CUTN = vec3(0.0698, 0.9871, 0.1444);
const vec3 CAPC = vec3(0.0, 0.8, 0.0);

float h1(float n){ return fract(sin(n)*43758.5453); }
float h3(vec3 p){ p=fract(p*0.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float ns(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ return .5*ns(p)+.25*ns(p*2.03+7.)+.125*ns(p*4.1+3.)+.0625*ns(p*8.3+1.); }
float smin(float a,float b,float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }
float smax(float a,float b,float k){ return -smin(-a,-b,k); }
float ell(vec3 p,vec3 r){ float a=length(p/r),b=length(p/(r*r)); return a*(a-1.)/b; }
float cone(vec3 p,vec3 a,vec3 b,float ra,float rb){ vec3 pa=p-a,ba=b-a; float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.); return length(pa-ba*h)-mix(ra,rb,h); }

float nut(vec3 p){
  float a=atan(p.z,p.x);
  float lobe=1.+.03*cos(3.*a+.6)*smoothstep(1.2,.2,abs(p.y));
  vec3 q=vec3(p.x/lobe,p.y,p.z/lobe);
  q.xz*=1.+.06*smoothstep(.1,-1.1,p.y);           // narrows to the base
  return ell(q,vec3(1.,1.14,1.))-.006*fbm(p*3.);
}
float cavity(vec3 p){ return ell(p-vec3(0.,-.06,0.),vec3(.74,.86,.74)); }
float calyx(vec3 p){
  p-=vec3(.0,1.10,0.); float a=atan(p.z,p.x), r=length(p.xz);
  float R=.30+.055*cos(6.*a);
  float leaf=max(abs(p.y+.35*r*r-.012)-.022,r-R);
  return smin(leaf,cone(p,vec3(0.),vec3(.03,.16,.0),.085,.065),.06);
}
float cutD(vec3 p){ return dot(p-CUTP,CUTN); }

vec2 mn(vec2 a,vec2 b){ return a.x<b.x?a:b; }
// materials: 1 nut, 2 calyx, 3 water, 4 block, 5 blade, 6 handle, 7 skin, 8 brass
vec2 knife(vec3 p){
  // Local frame: x along the blade (tip at -x), y out of the cut plane, z to the edge.
  vec3 q=p-CUTP; q.y=dot(p-CUTP,CUTN);
  float x=q.x;
  float edge=.24+.10*smoothstep(1.0,-.5,x)-.30*smoothstep(-.75,-1.32,x);
  float spine=-.17-.02*sin(x*2.)+.13*smoothstep(-.8,-1.35,x);
  float prof=max(max(q.z-edge,spine-q.z)*.8,max(-1.34-x,x-1.02));
  float thick=mix(.020,.002,smoothstep(edge-.13,edge,q.z));
  float blade=smax(prof,abs(q.y)-thick,.004);
  vec3 g=q-vec3(1.45,0.,0.);
  float handle=length(vec2(max(abs(g.x)-.46,0.),length(g.yz*vec2(1.,.8))-.078-.012*cos(g.x*6.)))-.0;
  handle=max(length(g.yz*vec2(1.,.8))-.078-.012*cos(g.x*6.),abs(g.x)-.5);
  float brass=max(length(g.yz*vec2(1.,.85))-.098,abs(g.x+.46)-.045);
  // Hand, palm down over the grip
  vec3 h=q;
  float s=1e3;
  for(int i=0;i<4;i++){
    float f=float(i), X=1.19+.148*f, w=.079-.006*step(2.5,f);
    float reach=(i==1)?.025:((i==3)?-.03:0.);
    vec3 k=vec3(X+.02,.155,.05+reach), a=vec3(X-.005,.115,.215+reach), b=vec3(X-.015,-.08,.215+reach), c=vec3(X-.01,-.15,.03);
    float d=smin(cone(h,k,a,w+.012,w),cone(h,a,b,w,w*.95),.03);
    d=smin(d,cone(h,b,c,w*.95,w*.85),.03);
    s=(i==0)?d:smin(s,d,.022);
  }
  vec3 b=h-vec3(1.44,.12,-.17);
  float ca=.94,sa=.34; b.xz=vec2(ca*b.x-sa*b.z,sa*b.x+ca*b.z);
  float palm=ell(b,vec3(.33,.135,.36));
  s=smin(s,palm,.10);
  // thumb along the grip towards the blade
  float th=smin(cone(h,vec3(1.32,.05,-.32),vec3(1.10,.10,-.14),.10,.082),cone(h,vec3(1.10,.10,-.14),vec3(1.00,.095,.05),.080,.066),.05);
  s=smin(s,th,.07);
  // wrist and forearm
  float arm=smin(cone(h,vec3(1.52,.10,-.36),vec3(1.95,.13,-.60),.165,.155),cone(h,vec3(1.95,.13,-.60),vec3(3.6,.25,-1.05),.155,.235),.12);
  arm=smin(arm,cone(h,vec3(3.6,.25,-1.05),vec3(7.,.5,-1.7),.235,.29),.1);
  s=smin(s,arm,.16);
  s-=.0035*fbm(h*vec3(14.,14.,20.));
  vec2 r=vec2(blade,5.); r=mn(r,vec2(handle,6.)); r=mn(r,vec2(brass,8.)); r=mn(r,vec2(s,7.));
  return r;
}
vec2 map(vec3 p){
  if(uMode==3) return knife(p);
  if(uMode==2){
    p=(p-CAPC)*uRot+CAPC;
    float d=max(smax(nut(p),-cutD(p),.012),-cavity(p));
    d+=.004*(ns(p*vec3(30.,30.,30.))-.5)*step(cutD(p),.02);
    return mn(vec2(d*.8,1.),vec2(calyx(p)*.6,2.));
  }
  vec2 r;
  float n=nut(p);
  if(uMode==0) r=mn(vec2(n*.85,1.),vec2(calyx(p)*.6,2.));
  else {
    float c=cutD(p);
    float d=max(smax(n,c+.006*(fbm(p*vec3(5.,5.,22.))-.5),.014),-cavity(p));
    r=vec2(d*.8,1.);
    float w=max(cavity(p)-.004,p.y-.385-.004*sin(p.x*16.+2.*p.z)-.003*sin(p.z*21.));
    r=mn(r,vec2(w*.8,3.));
  }
  // block
  vec3 b=p-vec3(0.,-1.47,0.); float a=atan(b.z,b.x);
  float R=1.45+.05*sin(a*3.+1.)+.03*sin(a*7.)+.022*abs(sin(a*17.+3.*ns(vec3(a*4.,b.y*2.,0.))));
  float bl=smax(length(b.xz)-R,abs(b.y)-.40,.05);
  bl+=.008*smoothstep(.72,.80,ns(vec3(b.x*2.2+b.z*3.,b.z*14.-b.x*6.,1.)))*step(.3,b.y);
  return mn(r,vec2(bl*.7,4.));
}
vec3 nrm(vec3 p){ vec2 e=vec2(.0015,0.); float d=map(p).x;
  return normalize(vec3(map(p+e.xyy).x-map(p-e.xyy).x,map(p+e.yxy).x-map(p-e.yxy).x,map(p+e.yyx).x-map(p-e.yyx).x)); }
float shadow(vec3 o,vec3 d){ float t=.02; for(int i=0;i<50;i++){ float h=map(o+d*t).x; if(h<.0008) return 0.; t+=clamp(h,.012,.2); if(t>5.) break; } return 1.; }
float ao(vec3 p,vec3 n){ float s=0.,w=1.; for(int i=1;i<6;i++){ float h=.055*float(i); s+=(h-map(p+n*h).x)*w; w*=.72; } return clamp(1.-1.5*s,0.,1.); }
vec3 env(vec3 d){ // dusk grove with a big soft window top left, warm lamp at the right
  vec3 c=mix(vec3(.035,.06,.04),vec3(.20,.27,.21),smoothstep(-.3,.9,d.y));
  c+=vec3(2.6,2.5,2.2)*smoothstep(.80,.95,dot(d,normalize(vec3(-.55,.72,.45))));
  c+=vec3(1.3,.95,.5)*smoothstep(.86,.98,dot(d,normalize(vec3(.9,.35,-.15))));
  return c; }
void main(){
  vec2 uv=uMin+(gl_FragCoord.xy+uJit)/uPx;
  float cp=cos(PITCH),sp=sin(PITCH);
  vec3 F=vec3(0.,-sp,-cp),U=vec3(0.,cp,-sp),R=vec3(1.,0.,0.);
  vec3 o=R*uv.x+U*uv.y-F*7., d=F;
  float t=2.; vec2 m=vec2(0.); bool hit=false;
  for(int i=0;i<220;i++){ m=map(o+d*t); if(m.x<.0007){hit=true;break;} t+=m.x*.85; if(t>13.) break; }
  if(!hit){ gl_FragColor=vec4(0.); return; }
  vec3 p=o+d*t,n=nrm(p),lp=p;
  if(uMode==2) lp=(p-CAPC)*uRot+CAPC;
  vec3 col=vec3(.5); float gl=.3,rough=1.,sss=0.; vec3 sc=vec3(0.);
  if(m.y<1.5){
    float a=atan(lp.z,lp.x);
    bool cutFace = (uMode==1 && cutD(lp)>-.016) || (uMode==2 && (cutD(lp)<.016||cavity(lp)<.01)) || (uMode==1&&cavity(lp)<.01);
    if(!cutFace){
      float v=fbm(lp*2.2+3.), streak=ns(vec3(a*22.,lp.y*1.3,2.));
      col=mix(vec3(.10,.27,.025),vec3(.27,.46,.055),smoothstep(.25,.75,v));
      col=mix(col,vec3(.42,.52,.10),.55*smoothstep(.55,1.05,lp.y+.25*v));
      col*=.86+.26*streak;
      float sp1=smoothstep(.77,.86,ns(lp*17.))*smoothstep(.45,.6,ns(lp*3.1+9.));
      col=mix(col,vec3(.17,.11,.035),.65*sp1);
      float scar=smoothstep(.80,.84,ns(vec3(a*5.,lp.y*20.+a*3.,5.)))*smoothstep(.55,.7,ns(lp*2.3+4.));
      col=mix(col,vec3(.26,.19,.07),.6*scar);
      gl=.65; rough=.0; sc=vec3(.05,.10,.01);
      n=normalize(n+.05*(vec3(ns(lp*26.),ns(lp*26.+5.),ns(lp*26.+9.))-.5));
    } else {
      float c=cavity(lp), rim=-nut(lp);
      float fib=ns(vec3(a*46.,c*7.,1.))*.6+ns(vec3(lp.x*34.,lp.y*34.,lp.z*34.))*.4;
      vec3 husk=mix(vec3(.72,.60,.36),vec3(.93,.87,.66),smoothstep(.2,.75,fib));
      husk=mix(husk,vec3(.80,.82,.45),smoothstep(.09,.03,rim)*.8);
      col=mix(husk,vec3(.24,.42,.05),smoothstep(.035,.018,rim));
      float sh=smoothstep(.062,.072,c)*smoothstep(.108,.094,c);
      col=mix(col,vec3(.50,.31,.13),.85*sh);
      col=mix(col,vec3(.95,.95,.90),smoothstep(.068,.060,c));
      gl=.22+.35*smoothstep(.07,.06,c); rough=.6; sc=vec3(.10,.09,.05);
      n=normalize(n+.16*(vec3(fib)-.5)*smoothstep(.09,.11,c));
    }
  } else if(m.y<2.5){
    col=mix(vec3(.10,.10,.03),vec3(.24,.22,.07),fbm(lp*9.)); if(length(lp.xz)<.09&&lp.y>1.2) col=vec3(.30,.20,.10); gl=.12;
  } else if(m.y<3.5){
    float r=length(p.xz)/.55; col=mix(vec3(.62,.70,.56),vec3(.80,.84,.72),smoothstep(.3,1.,r)); gl=1.; sc=vec3(.12,.14,.10);
  } else if(m.y<4.5){
    if(n.y>.6){ vec3 b=p; float r=length(b.xz+vec2(.12,.05))+.07*fbm(b*2.5);
      float ring=.5+.5*sin(r*46.+3.*ns(b*3.)); col=mix(vec3(.20,.105,.045),vec3(.40,.245,.12),.45*ring+.55*fbm(b*vec3(3.,1.,3.)));
      float cr=.7*smoothstep(.70,.82,ns(vec3(b.x*2.2+b.z*3.,b.z*14.-b.x*6.,1.))); col*=1.-.55*cr;
      float wet=smoothstep(.45,.55,fbm(b*1.8+2.)); col*=1.-.3*wet; gl=.12+.35*wet; rough=.5;
    } else { float a=atan(p.z,p.x); float f=ns(vec3(a*20.,p.y*3.,0.)); col=mix(vec3(.05,.03,.018),vec3(.19,.115,.06),f*fbm(p*7.)*1.8); gl=.06; }
  } else if(m.y<5.5){
    vec3 q=p-CUTP; float edge=.24+.10*smoothstep(1.0,-.5,q.x)-.30*smoothstep(-.75,-1.32,q.x);
    float bev=smoothstep(edge-.075,edge-.06,q.z);
    col=mix(vec3(.17,.175,.18),vec3(.40,.42,.43),bev);
    col*=.75+.5*ns(vec3(q.x*3.,q.z*70.,0.)); 
    col=mix(col,vec3(.10,.06,.035),(1.-bev)*.7*smoothstep(.48,.72,fbm(q*vec3(4.,1.,8.)+2.)));
    gl=mix(.55,1.1,bev); rough=.25; n=normalize(n+vec3(0.,0.,.25*bev)+.05*(ns(vec3(q.x*4.,q.z*60.,2.))-.5));
  } else if(m.y<6.5){ col=mix(vec3(.10,.045,.02),vec3(.27,.13,.055),ns(p*vec3(3.,30.,30.))); gl=.4;
  } else if(m.y<7.5){
    vec3 q=p-CUTP; col=mix(vec3(.30,.145,.075),vec3(.39,.20,.11),fbm(q*4.));
    col=mix(col,vec3(.24,.10,.05),.5*smoothstep(.55,.8,ns(q*vec3(16.,16.,16.)))*.5);
    gl=.24; rough=.5; sc=vec3(.09,.025,.01);
    n=normalize(n+.09*(vec3(ns(q*38.),ns(q*38.+3.),ns(q*38.+6.))-.5));
  } else { col=vec3(.75,.50,.17); gl=1.2; rough=.2; }

  vec3 rnd=vec3(h1(uSeed+1.),h1(uSeed+2.),h1(uSeed+3.))-.5;
  vec3 L=normalize(vec3(-.60,.90,.62)+.34*rnd), L2=normalize(vec3(.95,.30,-.42)+.2*rnd.zxy);
  float A=ao(p,n), sh=shadow(p+n*.006,L), sh2=shadow(p+n*.006,L2);
  float dl=dot(n,L), wrap=max((dl+.25)/1.25,0.);
  vec3 lin=vec3(2.25,2.08,1.78)*max(dl,0.)*sh + vec3(1.35,.95,.50)*max(dot(n,L2),0.)*sh2;
  lin+=mix(vec3(.10,.10,.07),vec3(.36,.44,.40),.5+.5*n.y)*A;
  vec3 c=col*lin+sc*wrap*(.35+.65*sh)*A*2.;
  vec3 H=normalize(L-d); float fr=pow(1.-max(dot(n,-d),0.),5.);
  float pw=mix(90.,18.,rough);
  c+=gl*vec3(1.,.97,.88)*pow(max(dot(n,H),0.),pw)*sh*mix(1.1,.35,rough);
  c+=env(reflect(d,n))*gl*(.05+.6*fr+(m.y>4.5&&m.y<5.5||m.y>7.5?.45:0.))*A;
  c*=m.y>6.5&&m.y<7.5?.42:.52;
  c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);
  gl_FragColor=vec4(pow(clamp(c,0.,1.),vec3(1./2.2)),1.);
}
