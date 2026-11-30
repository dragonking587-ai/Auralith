import type { AudioSnapshot } from "../audio/engine";
import type { EffectKind, Project } from "../scene/types";
import { sceneViewport } from "../scene/transform";
import { buildPathField, buildPropAlphaField, fieldKey, regionGeomMode } from "../scene/pathSdf";
import { buildShapeField } from "../scene/shapeSdf";
import type { Region } from "../scene/types";
import { syncFireworks, type FireCfg } from "../scene/fireworksSim";
import type { LiveReaction } from "../scene/reactions";

const VS = `attribute vec2 a; void main(){ gl_Position=vec4(a,0.0,1.0); }`;
const FS = `
precision highp float;
uniform vec2 uRes; uniform float uTime; uniform float uMod;
uniform vec3 uA; uniform vec3 uB; uniform vec3 uC; uniform float uKind; uniform float uInt;
uniform vec2 uOrigin; uniform float uRadius;
uniform float uP0; uniform float uP1; uniform float uP2;
uniform float uQ; uniform float uBass; uniform float uLow; uniform float uMid; uniform float uHigh; uniform float uBeat; uniform float uTransient;
uniform float uMagicQ; uniform float uMagicBass; uniform float uMagicLow; uniform float uMagicMid; uniform float uMagicHigh; uniform float uMagicTransient; uniform float uMagicBeat; uniform float uMagicShock;
uniform sampler2D uMask; uniform float uUseMask;
uniform sampler2D uSdf; uniform float uUseSdf; uniform float uApply; uniform float uBoundW; uniform float uPathT;
uniform vec2 uVpXY; uniform vec2 uVpWH;
float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float n2(vec2 p){ vec2 i=floor(p),f=fract(p); float a=hash(i),b=hash(i+vec2(1,0)),c=hash(i+vec2(0,1)),d=hash(i+vec2(1,1)); vec2 u=f*f*(3.0-2.0*f); return mix(a,b,u.x)+(c-a)*u.y*(1.0-u.x)+(d-b)*u.x*u.y; }
float fbm(vec2 p){ float v=0.0,a=0.5; v+=a*n2(p); p=p*2.03; a*=0.5; v+=a*n2(p); p=p*2.03; a*=0.5; v+=a*n2(p); p=p*2.03; a*=0.5; v+=a*n2(p); return v; }
float fbmQ(vec2 p, float q){
  float v=0.0,a=0.5; int oct = int(clamp(q,0.0,3.0))+2;
  for(int i=0;i<6;i++){ if(i>=oct) break; v+=a*n2(p); p=p*2.07+vec2(1.7,9.2); a*=0.5; }
  return v;
}
vec2 warp(vec2 p, float t, float amp){
  float n1 = fbm(p*1.1 + vec2(t*0.17, -t*0.11));
  float n2b = fbm(p*1.3 + vec2(-t*0.13, t*0.19) + 17.0);
  return p + amp*vec2(n1-0.5, n2b-0.5);
}
float envAR(float x, float atk, float rel){ return smoothstep(0.0, max(atk,0.02), x) * (1.0-smoothstep(1.0-max(rel,0.02), 1.0, x)); }
vec3 hueShift(vec3 c, float h){ return mix(c, vec3(c.g, c.b, c.r), clamp(abs(h)*2.0, 0.0, 1.0)); }
// RC49_2_ENGINE_UPGRADE: renderer-only realism helpers. UI/layout/assets are intentionally untouched.
float h1(float n){ return fract(sin(n*91.713+17.17)*43758.5453123); }
float sdSeg(vec2 p0, vec2 a0, vec2 b0){ vec2 pa=p0-a0, ba=b0-a0; float den=max(dot(ba,ba),0.00001); float h=clamp(dot(pa,ba)/den,0.0,1.0); return length(pa-ba*h); }
float softDot(vec2 q, float sharp){ return exp(-dot(q,q)*sharp); }
vec2 flowWarp(vec2 q, float tt, float amount){ float e=0.035; float nx=fbm(q+vec2(e,0.0)+tt)-fbm(q-vec2(e,0.0)+tt); float ny=fbm(q+vec2(0.0,e)-tt)-fbm(q-vec2(0.0,e)-tt); return q+vec2(ny,-nx)*amount; }
void main(){
  vec2 uv = gl_FragCoord.xy/uRes;
  vec2 p = (gl_FragCoord.xy - uOrigin)/max(uRadius*(0.35+uP1), 8.0);
  float d = length(p);
  float along = 0.0;
  if (uUseSdf > 0.5) {
    vec2 css = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
    vec2 suv = (css - uVpXY) / max(uVpWH, vec2(1.0));
    vec4 f = texture2D(uSdf, suv);
    float sd = (f.r - 0.5) * 2.0;
    along = f.g;
    if (uApply < 0.5) d = max(sd, 0.0) * 8.0 + (1.0 - f.b) * 8.0;
    else if (uApply < 1.5) d = abs(sd) * (10.0 / max(uBoundW, 0.04));
    else d = max(-sd, 0.0) * 8.0 + f.b * 8.0;
    p = vec2(along * 2.0 - 1.0, sd * 4.0);
  }
  float ang = atan(p.y,p.x);
  float t = uTime;
  float k = uKind;
  float m = clamp(uMod,0.0,2.5);
  float p0 = clamp(uP0,0.0,2.0);
  float p1 = clamp(uP1,0.0,2.0);
  float p2 = clamp(uP2,0.0,2.0);
  vec3 col = uA;
  float a = 0.0;
  if (k < 1.5) {
    float pulse = 0.5+0.5*sin(t*6.2831*(0.4+p0*1.8)+p2*6.2831);
    float sz = 1.0 + pulse*0.55*p0*m;
    a = exp(-d*sz*2.2)*(0.25+m*pulse);
    col = mix(uA,uB,pulse);
  } else if (k < 2.5) {
    float flick = n2(vec2(floor(t*(6.0+p0*28.0)), 3.1));
    float micro = n2(vec2(t*40.0, 8.0));
    float stab = mix(flick, 0.7, p2);
    a = exp(-d*2.4)*(0.15+m*(0.2+0.8*stab)+micro*0.12*p0);
    col = mix(uA,uB,flick);
  } else if (k < 3.5) {
    float env = exp(-fract(t*(0.4+p0))* (3.0+p2*8.0));
    float hold = smoothstep(0.15,0.0,abs(fract(t*0.35)-0.08));
    a = exp(-d*(1.6-0.4*env))*(env*1.4+hold*0.2)*m;
    col = mix(uA,uB,env);
  } else if (k < 4.5) {
    float rate = 2.0+p0*14.0;
    float duty = clamp(p1,0.05,0.9);
    float ph = fract(t*rate);
    float on = step(ph, duty);
    a = exp(-d*1.8)*on*m*(0.7+p2);
    col = mix(uA,uB,step(0.5,fract(t*rate*0.5)));
  } else if (k < 5.5) {
    float core = exp(-d*(2.4+p1*2.0));
    float midb = exp(-d*(0.85+p2));
    float spill = exp(-d*(0.22+0.08*p0));
    a = (core*0.95 + midb*0.42 + spill*0.16)*(0.28+m)*p0;
    col = mix(mix(uC,uA,core), uB, smoothstep(0.15,1.1,d));
  } else if (k < 6.5) {
    float br = 0.5+0.5*sin(t*6.2831*(0.06+p0*0.5));
    float inh = smoothstep(-0.2,1.0,sin(t*(0.4+p0)));
    a = exp(-d*(1.4-0.4*br))*(0.18+0.55*br)*m;
    col = mix(uA,uB,inh);
  } else if (k < 7.5) {
    float tail = exp(-fract(t*0.7)* (1.2+p2*4.0));
    a = exp(-d*1.3)*tail*m*(0.4+p0);
    col = mix(uB,uA,tail);
  } else if (k < 8.5) {
    a = 0.0;
    for (int i=0;i<6;i++) {
      float fi = float(i);
      float e = exp(-d*(1.5+fi*0.25))*exp(-fi*(0.35+p2))* (0.5+0.5*sin(t*4.0 - fi*(0.8+p0)));
      a += e;
    }
    a *= 0.35*m;
    col = mix(uA,uB,clamp(d,0.0,1.0));
  } else if (k < 9.5) {
    float dir = p2*6.2831;
    vec2 nrm = vec2(cos(dir),sin(dir));
    float sweep = fract(dot(p,nrm)*0.35 + t*(0.3+p0));
    float band = exp(-abs(sweep-0.5)* (14.0+p1*20.0));
    a = band*exp(-d*0.6)*m;
    col = mix(uA,uB,sweep);
  } else if (k < 10.5) {
    float cone = abs(ang);
    float pool = exp(-d*(1.8+p0*2.0));
    float focus = exp(-cone*(2.0+p2*6.0));
    a = pool*mix(1.0,focus,p1)*m*0.9;
    col = mix(uA,uB,d);
  } else if (k < 11.5) {
    float rad = 0.48 + 0.18*p0 + 0.12*sin(t*(0.6+uMid))*uBeat*0.15;
    float ring = abs(d-rad);
    float broken = 0.65 + 0.35*smoothstep(p2,1.2,abs(sin(ang*3.0+t*0.4)));
    float inner = exp(-max(d-rad,0.0)*6.0);
    a = (exp(-ring*(14.0+p1*22.0))*broken + inner*0.22 + exp(-d*4.0)*0.08)*m;
    col = mix(mix(uA,uB,smoothstep(0.2,0.9,d)), uC, exp(-ring*30.0));
  } else if (k < 12.5) {
    float rays = pow(abs(sin(ang*(4.0+floor(p0*16.0))+t*p2)), 10.0+p1*10.0);
    a = rays*exp(-d*1.3)*m;
    col = mix(uA,uB,rays);
  } else if (k < 13.5) {
    float shafts = pow(abs(sin(ang*3.0 + n2(p*2.0+t*0.2)*2.0)), 4.0);
    float haze = fbm(uv*3.0+t*0.05)*0.35;
    a = (shafts*0.7+haze)*exp(-d*0.55)*m*(0.4+p0);
    col = mix(uA,uB,haze);
  } else if (k < 14.5) {
    float core = exp(-d*8.0);
    float streak = exp(-abs(p.y)*20.0)*exp(-abs(p.x)*1.2);
    float ghost = 0.0;
    for (int i=1;i<=4;i++) {
      vec2 gp = p + normalize(p+vec2(0.001))*float(i)*(0.12+p1*0.1);
      ghost += exp(-length(gp)*10.0)* (0.18/float(i));
    }
    a = (core*1.2+streak*p0+ghost)*m;
    col = mix(uA,uB,core);
  } else if (k < 15.5) {
    float spikes = pow(abs(sin(ang*(3.0+floor(2.0+p0*14.0)))), 16.0+p1*20.0);
    float burst = exp(-fract(t*(1.0+p2))*4.0);
    a = (spikes*exp(-d*1.1)+exp(-d*6.0))*burst*m;
    col = mix(uA,uB,spikes);
  } else if (k < 16.5) {
    float path = uUseSdf>0.5 ? d : abs(d-0.55);
    float segs = 6.0+floor(p2*10.0);
    float flow = uUseSdf>0.5 ? fract(along - t*(0.35+p0+uBeat*0.6)) : fract(ang/6.2831*segs - t*(0.35+p0+uBeat*0.6)+fbm(p*2.0)*uMid);
    float coreLine = exp(-path*(10.0+p1*16.0));
    float pulse = exp(-abs(flow-0.5)*(18.0+p1*10.0));
    a = coreLine*(0.35+pulse)*m;
    col = mix(mix(uA,uB,flow), uC, pulse);
  } else if (k < 17.5) {
    float rip = 0.0; float hi=0.0;
    for (int i=0;i<6;i++) {
      float rad = fract(t*(0.18+p0+uBeat*0.25)+float(i)*(0.12+p2*0.08));
      float edge = abs(d-(0.15+rad*(0.25+p1)));
      float ring = exp(-edge*(14.0+18.0*(1.0-p2)));
      float turb = 1.0 + (fbm(p*4.0+t)-0.5)*uMid*0.6;
      rip += ring*turb*exp(-rad*1.6);
      hi += exp(-edge*40.0)*exp(-rad);
    }
    a = rip*m*0.55;
    col = mix(mix(uA,uB,d), uC, clamp(hi,0.0,1.0));
  } else if (k < 18.5) {
    float rad = fract(t*(1.1+p0*2.4)+uBeat*0.15);
    float edge = abs(d-rad*1.35);
    float ring = exp(-edge*(20.0+p2*28.0));
    float kick = exp(-rad*2.4)*(0.7+uBeat);
    float tail = exp(-max(rad*1.35-d,0.0)*3.0)*0.18*kick;
    a = (ring*1.3+tail)*kick*m;
    col = mix(mix(uA,uB,rad), uC, ring);
  } else if (k < 19.5) {
    // Magic Energy realism tiers are deliberately experimental. Performance keeps
    // the inexpensive live look; High and Cinematic add progressively richer
    // plasma structure, orbital ribbons, electrical detail, haze and shockwaves.
    float mq = clamp(uMagicQ,0.0,2.0);
    float mb = clamp(uMagicBass,0.0,2.0);
    float ml = clamp(uMagicLow,0.0,2.0);
    float mm = clamp(uMagicMid,0.0,2.0);
    float mh = clamp(uMagicHigh,0.0,2.0);
    float mt = clamp(uMagicTransient,0.0,2.0);
    float bt = clamp(uMagicBeat,0.0,2.0);
    float shockAge = clamp(uMagicShock,0.0,1.0);

    float coreR = 0.145 + p0*0.115 + mb*0.055 + bt*0.03;
    float coreD = d/max(coreR,0.055);
    float core = exp(-coreD*coreD*2.25);
    float hotCore = exp(-coreD*coreD*7.0)*(0.85 + mb*0.85 + bt*0.55);
    float shellR = 0.34 + p0*0.055 + mb*0.055 + bt*0.025;
    float shell = exp(-abs(d-shellR)*(24.0+mq*7.0))*(0.35+mb*0.45+bt*0.25);

    if (mq < 0.5) {
      float swirl = ang + t*(0.35+mm*0.45) + fbm(p*1.8)*1.4;
      vec2 tp = vec2(cos(swirl),sin(swirl))*d;
      float mass = fbm(tp*(1.6+p0*2.0)+t*0.12);
      float tendN = 4.0+floor(p2*8.0);
      float tend = pow(abs(sin(ang*tendN + mass*5.0 + t*(0.7+mm))), 2.2+p1);
      tend *= exp(-d*(0.9+0.4*(1.0-p1)));
      float spark = step(0.94, hash(floor(p*18.0)+floor(t*12.0)))*mh;
      float dissolve = smoothstep(1.18,0.35,d+mass*0.22);
      a = (core*1.2 + hotCore*0.55 + shell*0.3 + tend*0.72*m + exp(-d*0.55)*0.18*m + spark*0.3)*dissolve;
      col = mix(mix(uB,uA,core), uC, clamp(hotCore+spark,0.0,1.0));
    } else {
      float qNoise = min(3.0, uQ + mq*0.65);
      vec2 mp = warp(p*(1.05+p0*0.55), t*(0.28+mm*0.24), 0.14+ml*0.11+mm*0.07);
      float massA = fbmQ(mp*(1.35+p0*0.65)+vec2(t*(0.08+ml*0.07),-t*0.055), qNoise);
      float massB = fbmQ(warp(mp*2.1+7.3,t*0.37,0.16)*(1.15+p1*0.35), qNoise);
      float volume = smoothstep(0.16,0.76,massA*0.72+massB*0.42) * exp(-d*(0.58+0.08*(1.0-p1)));
      volume *= (0.38+ml*0.48+mm*0.32);

      float tendN = 4.0 + floor(p2*8.0);
      float filamentWave = abs(sin(ang*tendN + d*(5.2+ml*2.2) - t*(0.7+mm*1.6) + massA*5.4));
      float tend = pow(max(0.0,1.0-filamentWave), 3.2+p1*1.7);
      tend *= exp(-d*(0.62+0.18*(1.0-p1))) * (0.35+mm*0.85+ml*0.35);

      float orbit1R = 0.43 + 0.075*sin(ang*2.0 + t*(0.55+mm*0.9) + massA*1.8);
      float orbit2R = 0.58 + 0.085*sin(ang*3.0 - t*(0.42+mm*0.75) + massB*2.1);
      float orbit1 = exp(-abs(d-orbit1R)*(30.0+p1*12.0));
      float orbit2 = exp(-abs(d-orbit2R)*(27.0+p1*10.0));
      float cine = step(1.5,mq);
      float orbit3R = 0.73 + 0.095*sin(ang*2.0 + t*(0.34+mm*0.65) + massA*2.6);
      float orbit3 = exp(-abs(d-orbit3R)*(24.0+p1*9.0))*cine;
      float orbitGlow = (orbit1*0.72 + orbit2*0.55 + orbit3*0.48)*(0.4+mm*0.65+bt*0.2);

      float arcPhase = abs(sin(ang*(5.0+p2*5.0) + massB*7.0 + t*(1.7+mt*2.7)));
      float arcs = pow(max(0.0,1.0-arcPhase), 15.0+p1*8.0);
      arcs *= exp(-d*0.48) * (0.08+mt*1.55+mh*0.3);

      vec2 sparkCell = floor((p+vec2(t*0.018,-t*0.026))*(20.0+mq*8.0));
      float sparkHash = hash(sparkCell + floor(t*(10.0+mh*8.0)));
      float sparkGate = step(0.985 - mh*0.055 - mq*0.006, sparkHash);
      float sparkZone = smoothstep(0.18,0.38,d) * (1.0-smoothstep(1.12,1.5,d));
      float sparks = sparkGate*sparkZone*(0.25+mh*1.35+mt*0.45);

      float shockR = 0.24 + shockAge*1.18;
      float shock = exp(-abs(d-shockR)*(30.0+mq*8.0));
      shock *= (1.0-shockAge)*(0.25+mt*1.7);

      float hazeN = fbmQ(warp(p*0.82+vec2(0.0,-t*(0.025+ml*0.03)),t*0.2,0.22), qNoise);
      float haze = smoothstep(0.28,0.78,hazeN) * exp(-d*0.42) * (0.08+ml*0.22+mm*0.12);
      haze *= 0.55 + cine*0.8;

      float dissolve = smoothstep(1.5,0.28,d + (massA-0.5)*0.18);
      float plasma = volume*0.75 + tend*0.9 + orbitGlow + haze;
      a = (core*1.05 + hotCore*0.82 + shell*0.7 + plasma*m + arcs*0.85 + sparks*0.9 + shock*1.15)*dissolve;

      vec3 plasmaCol = mix(uB,uA,clamp(massA*0.22+core*0.45,0.0,1.0));
      col = plasmaCol;
      col = mix(col,uA,clamp(core+shell*0.22,0.0,1.0));
      col = mix(col,uC,clamp(hotCore*0.85+arcs+sparks+shock*0.8,0.0,1.0));
      col = hueShift(col, bt*0.025);
    }
  } else if (k < 20.5) {
    vec2 fp = p;
    fp += vec2(n2(p+t*0.07), n2(p.yx-t*0.06)-0.5)*(0.15+p2*0.4+uBass*0.2);
    float field = fbm(fp*(1.2+p0*3.2)+vec2(t*(0.16+p1), t*0.11));
    float fil = smoothstep(0.32,0.72,field)*smoothstep(0.88,0.52,field);
    fil = pow(fil, 0.65+p2*0.4);
    float spark = step(0.94, hash(floor(fp*22.0)+floor(t*16.0)))*uHigh;
    a = (fil*0.95 + field*0.18 + spark*0.4)*mix(0.55,1.0,m);
    col = mix(mix(uA,uB,field), uC, fil*0.7+spark);
    col = hueShift(col, t*0.03+uMid*0.05);
  } else if (k < 21.5) {
    float absorb = smoothstep(0.15,1.1,d);
    float tend = pow(abs(sin(ang*(4.0+p2*8.0)+fbm(p)*4.0+t)), 3.0)*exp(-d*(0.8+p1));
    float rim = exp(-abs(d-0.55)*18.0);
    a = (1.0-absorb)*0.55*p0 + tend*0.5*m + rim*0.7;
    col = mix(uA*0.25, uB, tend);
    col = mix(col, uC, rim);
  } else if (k < 22.5) {
    float hole = smoothstep(0.42+p0*0.15, 0.28, d);
    float rim = exp(-abs(d-(0.38+p0*0.12))*(16.0+p1*20.0));
    float inner = fbm(vec2(ang*1.2, d*3.0-t*(0.3+p2)))*hole;
    a = rim*1.2*m + inner*0.55 + exp(-d*0.4)*0.08;
    col = mix(uA, uB, inner);
    col = mix(col, uC, rim);
  } else if (k < 23.5) {
    float arms = 3.0+floor(p2*5.0);
    float spiral = fract(ang/6.2831*arms + d*(2.0+p0*4.0) - t*(0.4+p1+uBeat*0.4));
    float arm = exp(-abs(spiral-0.5)*(14.0+p1*10.0))*exp(-d*0.45);
    float core = exp(-d*(3.0+p0));
    a = arm*m + core;
    col = mix(mix(uA,uB,spiral), uC, core);
  } else if (k < 24.5) {
    float beam = exp(-abs(p.x)*(8.0+p1*18.0))*smoothstep(1.1,-0.1,p.y*(0.6+p0));
    float turb = 0.7+0.3*n2(vec2(p.y*6.0-t, p.x*10.0));
    a = beam*turb*m;
    col = mix(uA, uC, exp(-abs(p.x)*30.0));
  } else if (k < 25.5) {
    // Energy sparks: short-lived electrical filaments, not generic dots.
    float energy = 0.0; float hot = 0.0;
    for(int i=0;i<12;i++){
      float fi=float(i); float age=fract(t*(0.42+p0*0.85)+h1(fi*7.31));
      float ang0=6.2831853*h1(fi*11.7+3.0); float spd=0.35+0.75*h1(fi*4.17+9.0);
      vec2 vel=vec2(cos(ang0),sin(ang0))*spd;
      vec2 cur=vel*age + vec2(0.0,-0.12*age*age);
      vec2 prv=vel*max(age-0.08,0.0) + vec2(0.0,-0.12*max(age-0.08,0.0)*max(age-0.08,0.0));
      float life=(1.0-age)*(1.0-age); float trail=exp(-sdSeg(p,prv,cur)*(72.0+p1*90.0))*life;
      float core=softDot(p-cur,620.0)*life; energy+=trail*0.72+core*1.35; hot+=core;
    }
    a=energy*m*(0.45+uHigh*0.55+uTransient*0.45);
    col=mix(mix(uB,uA,0.62),uC,clamp(hot,0.0,1.0));
  } else if (k < 26.5) {
    float wisp = fbm(p*1.4+vec2(t*0.08, t*0.05));
    float aura = exp(-d*(0.7+p1))* (0.25+wisp*0.7);
    a = aura*m*(0.45+p0);
    col = mix(uA, uB, wisp);
    col = mix(col, uC, exp(-d*4.0));
  } else if (k < 27.5) {
    // Natural lightning: leader path, forks, return stroke and afterglow.
    float sid=floor(t*(1.2+p0*2.2)); float age=fract(t*(1.2+p0*2.2));
    float yv=clamp((p.y+1.25)/2.5,0.0,1.0);
    float coarse=(n2(vec2(floor(yv*14.0),sid*1.73))-0.5)*(0.34+p2*0.34);
    float fine=(n2(vec2(floor(yv*46.0),sid*4.11+7.0))-0.5)*(0.08+p2*0.12);
    float center=coarse+fine; float dist=abs(p.x-center);
    float core=exp(-dist*(115.0+p1*120.0)); float corona=exp(-dist*(16.0+p1*18.0));
    float ay=0.12+0.55*h1(sid+2.0); float ax=(n2(vec2(floor(ay*14.0),sid*1.73))-0.5)*(0.34+p2*0.34);
    float dir=mix(-1.0,1.0,step(0.5,h1(sid+9.0)));
    vec2 ba=vec2(ax,ay*2.5-1.25), bb=ba+vec2(dir*(0.28+0.45*h1(sid+6.0)),0.38+0.48*h1(sid+12.0));
    float fork=exp(-sdSeg(p,ba,bb)*(72.0+p1*90.0));
    float flash=exp(-age*24.0)+0.52*exp(-abs(age-0.075)*88.0)+0.22*exp(-abs(age-0.145)*72.0);
    float after=exp(-age*5.2)*0.16;
    a=(core*1.55+corona*0.42+fork*0.72)*(flash+after)*(0.52+m*0.72);
    col=mix(mix(uA,uB,0.38),uC,clamp(core+fork*0.7,0.0,1.0));
  } else if (k < 28.5) {
    // Electric crawl follows the selected edge/path with travelling micro-arcs.
    float pathv=uUseSdf>0.5?along:(ang/6.2831853+0.5);
    float edge=uUseSdf>0.5?exp(-abs(d)*(58.0+p1*70.0)):exp(-abs(d-0.55)*(55.0+p1*70.0));
    float phase=fract(pathv*(5.0+p2*13.0)-t*(0.45+p0*2.2));
    float packet=exp(-abs(phase-0.5)*(16.0+p2*25.0));
    float jitter=0.55+0.45*n2(vec2(floor(pathv*70.0),floor(t*18.0)));
    float filament=edge*(0.16+packet*1.25)*jitter;
    a=filament*m*(0.45+uHigh*0.7+uTransient*0.3);
    col=mix(uA,uC,clamp(packet*0.9,0.0,1.0));
  } else if (k < 29.5) {
    float hit = exp(-fract(t*(0.25+p0)+uBeat)* (3.0+p2*6.0));
    a = hit*m*(0.4+p1);
    col = mix(uA, uC, hit);
  } else if (k < 30.5) {
    float core = exp(-abs(p.x)*(28.0+p1*40.0));
    float glow = exp(-abs(p.x)*(8.0+p2*8.0))*0.35;
    float len = smoothstep(1.05,-0.2,p.y*(0.5+p0));
    a = (core+glow)*len*m;
    col = mix(uA, uC, core);
  } else if (k < 31.5) {
    // Layered flame body with domain-warped tongues, hot core and audio-fed turbulence.
    vec2 fp=p; fp.y+=0.28;
    vec2 wp=flowWarp(fp*vec2(1.25,0.88)+vec2(0.0,-t*0.34),t*0.055,0.24+p2*0.18+uMid*0.09);
    float yn=clamp((fp.y+1.05)/2.2,0.0,1.0); float taper=0.78*(1.0-yn*0.78);
    float n=fbmQ(wp*3.25+vec2(0.0,-t*0.42),2.0+p2*1.5);
    float nFine=fbm(wp*7.0+vec2(4.0,-t*0.8));
    float edge=taper-abs(fp.x+(n-0.5)*(0.32+p2*0.2));
    float body=smoothstep(-0.12,0.08,edge+0.12*nFine)*(1.0-smoothstep(0.74,1.08,yn));
    float tongues=smoothstep(0.34,0.82,n)*smoothstep(0.02,0.42,edge+0.18)*(1.0-yn);
    float hotcore=smoothstep(0.06,0.34,edge)*smoothstep(0.48,0.95,1.0-yn);
    float flick=0.82+0.18*n2(vec2(floor(t*18.0),3.7));
    a=(body*0.72+tongues*0.58+hotcore*0.5)*flick*(0.42+m*0.62+uBass*0.16);
    col=mix(uB,uA,clamp(1.0-yn+n*0.22,0.0,1.0)); col=mix(col,uC,hotcore*0.72);
  } else if (k < 32.5) {
    // Embers rise buoyantly, drift in turbulence and cool during their lifetime.
    float glow=0.0; float heat=0.0;
    for(int i=0;i<14;i++){ float fi=float(i); float age=fract(t*(0.12+p0*0.28)+h1(fi*13.1));
      float sx=(h1(fi*7.7)-0.5)*1.35; float rise=-1.0+age*2.15;
      float drift=sin(age*8.0+fi*2.1)*0.09+(h1(fi*5.2)-0.5)*p2*0.22;
      vec2 q=p-vec2(sx+drift,rise); float life=sin(3.14159*age);
      float c=softDot(q,700.0)*life; float halo=softDot(q,105.0)*life; glow+=c+halo*0.28; heat+=c*(1.0-age); }
    a=glow*m*(0.34+uBass*0.28+uHigh*0.24); col=mix(uB,uA,clamp(heat,0.0,1.0)); col=mix(col,uC,clamp(heat*0.55,0.0,1.0));
  } else if (k < 33.5) {
    // Sparks use ballistic trajectories, gravity, incandescent cores and short luminous trails.
    float sparks=0.0; float sparkHot=0.0;
    for(int i=0;i<16;i++){ float fi=float(i); float age=fract(t*(0.3+p0*0.75)+h1(fi*9.31));
      float theta=mix(-2.85,-0.30,h1(fi*4.91+2.0)); float dir=h1(fi*3.2)>0.5?1.0:-1.0;
      vec2 v=vec2(cos(theta)*dir, -sin(theta))*(0.46+0.75*h1(fi*6.7+8.0));
      vec2 cur=v*age+vec2(0.0,-0.72*age*age); float pa=max(age-0.095,0.0); vec2 prv=v*pa+vec2(0.0,-0.72*pa*pa);
      float life=(1.0-age)*(1.0-age); float line=exp(-sdSeg(p,prv,cur)*(92.0+p1*95.0))*life; float c=softDot(p-cur,850.0)*life;
      sparks+=line*0.9+c*1.45; sparkHot+=c; }
    a=sparks*m*(0.42+uTransient*0.72+uHigh*0.34); col=mix(uA,uB,0.24); col=mix(col,uC,clamp(sparkHot*1.2,0.0,1.0));
  } else if (k < 34.5) {
    float above = smoothstep(-0.1, 0.55, p.y);
    float field = fbmQ(warp(p*2.2, t*(0.4+p0), 0.3), uQ);
    float heat = exp(-d*(0.55+p1)) * above * (0.25+field);
    a = heat*0.28*m;
    col = mix(uA, uC, field);
  } else if (k < 35.5) {
    // Smoke rolls upward in layered turbulent density instead of a flat translucent cloud.
    vec2 sp=flowWarp(p*0.72+vec2(0.0,-t*(0.055+p0*0.08)),t*0.025,0.34+p2*0.26);
    float low=fbmQ(sp*2.15,2.0); float detail=fbm(sp*5.1+vec2(4.0,-t*0.12));
    float plume=smoothstep(0.28,0.76,low*0.78+detail*0.22)*exp(-abs(p.x)*0.42);
    float base=exp(-max(p.y+0.65,0.0)*0.52); a=plume*base*(0.16+0.48*p0)*m;
    col=mix(uA,uB,clamp(detail*0.45,0.0,1.0));
  } else if (k < 36.5) {
    // Mist is broad, low-frequency and horizontally drifting with soft density pockets.
    vec2 mp=p*0.48+vec2(t*(0.028+p0*0.055),sin(t*0.08)*0.08);
    float layer1=fbmQ(mp*2.0,1.5); float layer2=fbmQ(mp*3.1+11.0,1.0);
    float mist=smoothstep(0.30,0.72,layer1*0.66+layer2*0.34);
    a=mist*(0.10+0.34*p1)*m*exp(-abs(p.y)*0.34); col=mix(uA,uB,layer2*0.28);
  } else if (k < 37.5) {
    a = 0.35*m;
    col = hueShift(mix(uA,uB,0.5), p0-1.0 + uBass*0.2);
  } else if (k < 38.5) {
    float pulse = 0.5+0.5*sin(t*(2.0+p0*6.0));
    float sep = (p1+uBeat)*0.08;
    col = vec3(uA.r, uB.g, uC.b);
    a = (0.25+pulse*0.5)*m;
    col = mix(uA, col, clamp(sep*8.0,0.0,1.0));
  } else if (k < 39.5) {
    float band = fract(ang/6.2831*6.0 + d*(2.0+p0) + t*p1);
    a = exp(-d*0.7)*m*0.6;
    col = mix(uA, uB, band);
    col = mix(col, uC, exp(-d*5.0));
  } else if (k < 40.5) {
    float tube = exp(-abs(d-0.5)*(18.0+p1*22.0));
    float bloom = exp(-abs(d-0.5)*3.5)*0.35;
    float buzz = 0.75+0.25*n2(vec2(t*(6.0+p2*10.0), 2.0));
    a = (tube+bloom)*buzz*m;
    col = mix(uA, uC, tube);
  } else if (k < 41.5) {
    float segs = 3.0+floor(p2*8.0);
    float chase = fract(ang/6.2831*segs - t*(0.45+p0+uBeat*0.5));
    float seg = exp(-abs(chase-0.5)*(16.0+p1*14.0))*exp(-abs(d-0.52)*8.0);
    a = seg*m;
    col = mix(uA, uC, seg);
  } else if (k < 42.5) {
    float sh = fbm(p*(3.0+p1*6.0)+vec2(t*(0.2+p0), 0.0));
    float silk = smoothstep(0.4,0.75,sh)*smoothstep(0.9,0.55,sh);
    a = silk*exp(-d*0.4)*m*0.55;
    col = mix(uA, uC, silk);
  } else if (k < 43.5) {
    float g = hash(floor(p*(14.0+p0*30.0))+floor(t*(4.0+p1*10.0+uHigh*6.0)));
    a = step(0.88,g)*exp(-d*0.3)*m;
    col = mix(uA, uC, g);
  } else if (k < 44.5) {
    float scan = 0.5+0.5*sin(uv.y*(40.0+p1*80.0)+t*(0.8+p0));
    float ghost = abs(sin(uv.x*20.0+t*0.3+uMid));
    a = (0.18+scan*0.25+ghost*0.2)*m;
    col = mix(uA, uB, scan);
    col = mix(col, uC, ghost*0.4);
  } else if (k < 45.5) {
    float blk = hash(floor(uv*(6.0+p1*16.0)+floor(t*(3.0+p0+uBeat*4.0))));
    float tear = step(0.7, blk);
    a = (0.12+tear*0.7)*m;
    col = mix(uA, uC, tear);
  } else if (k < 46.5) {
    float pulse = 0.5+0.5*sin(t*(1.2+p0)+p2);
    float shad = exp(-d*(1.2+p1))*pulse;
    a = shad*m;
    col = mix(uA*0.15, uB, 1.0-pulse);
  } else if (k < 47.5) {
    a = (0.18+p0*0.25)*m*(0.5+uBass*0.4);
    col = mix(uA*0.2, vec3(0.02), 0.6);
  } else if (k < 48.5) {
    float mask = exp(-d*(1.4+p1*2.0));
    a = mask*(0.2+p0*0.4)*m;
    col = uA*0.2;
  } else if (k < 49.5) {
    float surge = 0.4+0.6*uBeat;
    a = 0.22*m*surge;
    col = mix(uA, uC, surge);
  } else if (k < 50.5) {
    // Rain: depth-varied slanted streaks with intermittent bright droplets.
    float rain=0.0;
    for(int i=0;i<18;i++){ float fi=float(i); float lane=(h1(fi*4.7)-0.5)*2.8; float speed=0.75+1.25*h1(fi*8.2+2.0);
      float yy=1.45-mod(t*speed+h1(fi*3.3)*3.0,3.0); float wind=(p2-0.5)*0.42; vec2 a0=vec2(lane+wind*yy,yy); vec2 b0=a0+vec2(-wind*0.16,-(0.16+p1*0.25));
      float streak=exp(-sdSeg(p,a0,b0)*(115.0+p1*100.0)); rain+=streak*(0.35+0.65*h1(fi*6.1)); }
    a=rain*(0.20+p1*0.11)*m*(0.55+uHigh*0.4); col=mix(uA,uC,0.22);
  } else if (k < 51.5) {
    float wet = exp(-abs(uv.y-0.72)*(8.0+p1*10.0))*fbm(vec2(uv.x*8.0, t*0.2+p0));
    a = wet*0.45*m;
    col = mix(uA, uC, wet);
  } else if (k < 52.5) {
    // Snow: independently drifting flakes with depth, soft bloom and non-uniform fall speeds.
    float snow=0.0;
    for(int i=0;i<16;i++){ float fi=float(i); float z=0.35+0.65*h1(fi*9.9); float yy=1.35-mod(t*(0.08+p0*0.22)*z+h1(fi*2.2)*2.7,2.7);
      float xx=(h1(fi*4.3)-0.5)*2.65+sin(t*(0.24+z*0.3)+fi)*0.12*p2; vec2 q=p-vec2(xx,yy);
      snow+=softDot(q,180.0+z*650.0)*(0.28+0.72*z); }
    a=snow*m*(0.34+p1*0.25); col=mix(uA,uC,0.45);
  } else if (k < 53.5) {
    // Ash: irregular, slowly tumbling flakes carried by convection.
    float ash=0.0;
    for(int i=0;i<14;i++){ float fi=float(i); float age=fract(t*(0.055+p0*0.16)+h1(fi*4.2)); float yy=-1.25+age*2.55;
      float xx=(h1(fi*8.7)-0.5)*2.35+sin(t*0.45+fi*1.7)*0.18*(0.4+p2); vec2 q=p-vec2(xx,yy);
      float tumble=0.28+0.72*abs(sin(t*(1.0+h1(fi)*2.0)+fi)); ash+=softDot(q*vec2(0.72,1.5),310.0)*tumble*sin(3.14159*age); }
    a=ash*m*(0.22+p1*0.28); col=mix(uA,uB,0.22);
  } else if (k < 54.5) {
    // Dust motes: slow suspended particles with depth shimmer, not falling snow.
    float dust=0.0;
    for(int i=0;i<12;i++){ float fi=float(i); float xx=(h1(fi*3.1)-0.5)*2.4+sin(t*0.12+fi)*0.15; float yy=(h1(fi*7.2)-0.5)*2.0+cos(t*0.09+fi*1.4)*0.12;
      float tw=0.38+0.62*pow(0.5+0.5*sin(t*(0.7+h1(fi)*1.8)+fi*2.2),6.0); dust+=softDot(p-vec2(xx,yy),260.0+500.0*h1(fi+4.0))*tw; }
    a=dust*m*(0.18+p1*0.25); col=mix(uA,uC,0.28);
  } else if (k < 55.5) {
    // Aurora curtains: vertically stretched, folded ribbons with layered color and slow organic drift.
    vec2 ap=flowWarp(p*vec2(0.62,0.34)+vec2(t*(0.018+p0*0.035),0.0),t*0.012,0.22+p2*0.18);
    float fold=sin(ap.x*7.0+fbm(ap*2.4)*4.0+t*0.16); float ribbon=pow(max(0.0,0.5+0.5*fold),3.2);
    float veil=smoothstep(0.15,0.82,fbmQ(ap*2.2+9.0,2.0)); float vertical=exp(-abs(p.y)*0.55);
    a=(ribbon*0.58+veil*0.25)*vertical*m*(0.32+uMid*0.28); col=mix(uA,uB,clamp(0.5+0.5*fold,0.0,1.0)); col=mix(col,uC,ribbon*0.18);
  } else if (k < 56.5) {
    // Atmospheric haze: broad depth falloff and gently advected density variation.
    vec2 hp=p*0.31+vec2(t*(0.012+p0*0.025),-t*0.006); float hz=fbmQ(hp*2.0,1.5);
    float depth=exp(-d*(0.28+p1*0.32)); a=smoothstep(0.24,0.78,hz)*depth*m*(0.10+0.28*p0); col=mix(uA,uB,hz*0.22);
  } else if (k < 57.5) {
    float line = exp(-abs(uv.y-0.55)*(10.0+p1*12.0));
    float wave = 0.5+0.5*sin(uv.x*(10.0+p2*20.0)+t*(0.4+p0));
    a = line*wave*0.5*m;
    col = mix(uA, uC, wave);
  } else if (k < 58.5) {
    // Caustics: moving intersecting light ridges instead of a generic wave texture.
    vec2 cp=flowWarp(p*1.35+vec2(t*0.10,-t*0.07),t*0.02,0.18+p2*0.18);
    float c1=abs(sin(cp.x*8.5+sin(cp.y*5.2+t*0.4))); float c2=abs(sin(cp.y*9.2+sin(cp.x*4.7-t*0.33)));
    float ridge=pow(1.0-min(c1,c2),7.0+p1*7.0); a=ridge*m*(0.28+uHigh*0.3); col=mix(uA,uC,ridge*0.65);
  } else if (k < 59.5) {
    // Water ripples: multiple decaying rings with subtle turbulence and highlight/underside separation.
    float rip=0.0; float hi=0.0;
    for(int i=0;i<5;i++){ float fi=float(i); float age=fract(t*(0.12+p0*0.34)+fi*0.19); float rr=age*(0.35+p1*1.15);
      float wob=(fbm(p*3.0+fi*4.0+t*0.08)-0.5)*0.06*p2; float edge=abs(d+wob-rr); float ring=exp(-edge*(45.0+p1*45.0))*exp(-age*1.8); rip+=ring; hi+=exp(-edge*95.0)*exp(-age*2.2); }
    a=rip*m*(0.32+uBeat*0.18); col=mix(uA,uB,clamp(rip*0.35,0.0,1.0)); col=mix(col,uC,clamp(hi*0.5,0.0,1.0));
  } else if (k < 60.5) {
    float lens = exp(-d*(1.2+p1*2.0));
    float fringe = abs(sin(d*(8.0+p0*10.0)+t*0.2));
    a = lens*0.28*m + fringe*lens*0.2;
    col = mix(uA, uC, fringe);
  } else if (k < 61.5) {
    // Frost grows from edges as branching crystalline veins with granular ice fill.
    float edge=uUseSdf>0.5?exp(-abs(d)*(14.0+p0*22.0)):exp(-abs(d-0.72)*(12.0+p0*20.0));
    float crystal=pow(abs(sin(ang*(6.0+floor(p2*10.0))+fbm(p*4.2)*5.0)),10.0); float grain=fbm(p*18.0);
    a=(edge*(0.42+crystal*0.8)+smoothstep(0.72,0.92,grain)*0.16)*m; col=mix(uB,uC,0.55+0.35*crystal);
  } else if (k < 62.5) {
    // Crystal growth: faceted radial shards with staged extension and bright leading tips.
    float growth=clamp(fract(t*(0.06+p0*0.15))*1.35,0.0,1.0); float facets=5.0+floor(p2*13.0);
    float ray=pow(abs(cos(ang*facets)),20.0+p1*18.0); float body=ray*step(d,growth*(0.45+p1*0.7))*exp(-d*0.8);
    float tip=ray*exp(-abs(d-growth*(0.45+p1*0.7))*48.0); a=(body*0.45+tip*1.1)*m; col=mix(uB,uC,clamp(tip,0.0,1.0));
  } else if (k < 63.5) {
    // Ice shimmer: thin moving specular highlights over a cold translucent field.
    float grain=fbm(p*9.0); float spec=pow(max(0.0,sin((p.x+p.y*0.55)*18.0+t*(0.5+p0*1.7)+grain*4.0)),18.0+p1*16.0);
    float base=exp(-d*0.75)*0.12; a=(base+spec*(0.32+p2*0.5))*m; col=mix(uB,uC,0.45+0.5*spec);
  } else if (k < 64.5) {
    // Frozen breath: discrete soft puffs that curl, expand and dissipate.
    float breath=0.0;
    for(int i=0;i<6;i++){ float fi=float(i); float age=fract(t*(0.10+p0*0.22)+fi*0.17); vec2 c=vec2(-0.65+age*1.2, (h1(fi)-0.5)*0.42+sin(age*5.0+fi)*0.1*p2);
      float radius=0.05+age*(0.18+p1*0.22); float q=length(p-c)/radius; breath+=exp(-q*q*1.7)*(1.0-age)*(0.5+0.5*h1(fi+2.0)); }
    a=breath*m*0.34; col=mix(uA,uC,0.48);
  } else if (k < 65.5) {
    // Fireflies: organic wandering agents with asynchronous bioluminescent blink envelopes.
    float flies=0.0; float cores=0.0;
    for(int i=0;i<12;i++){ float fi=float(i); float sx=(h1(fi*2.3)-0.5)*1.9; float sy=(h1(fi*5.1)-0.5)*1.45;
      float wx=sin(t*(0.18+0.24*h1(fi+1.0))+fi*1.91)*0.22+sin(t*0.07+fi)*0.08; float wy=cos(t*(0.16+0.27*h1(fi+4.0))+fi*1.27)*0.18;
      vec2 q=p-vec2(sx+wx,sy+wy); float blink=pow(max(0.0,0.5+0.5*sin(t*(0.7+1.1*h1(fi+8.0))+fi*2.17)),7.0);
      float core=softDot(q,1100.0)*blink; float halo=softDot(q,95.0)*blink; flies+=core+halo*0.32; cores+=core; }
    a=flies*m*(0.24+0.55*p2+uHigh*0.12); col=mix(uA,uB,0.24); col=mix(col,uC,clamp(cores,0.0,1.0));
  } else if (k < 66.5) {
    // Bioluminescent spores drift as a denser, softer volumetric swarm with slow pulses.
    float spores=0.0;
    for(int i=0;i<16;i++){ float fi=float(i); float age=fract(t*(0.035+p0*0.11)+h1(fi*4.4)); float xx=(h1(fi*3.7)-0.5)*2.2+sin(t*0.15+fi)*0.16; float yy=-1.1+age*2.25+cos(t*0.12+fi*1.3)*0.1;
      float pulse=0.35+0.65*pow(0.5+0.5*sin(t*(0.35+h1(fi)*0.75)+fi),4.0); spores+=softDot(p-vec2(xx,yy),190.0+350.0*h1(fi+7.0))*pulse; }
    a=spores*m*(0.20+p1*0.28); col=mix(uA,uB,0.45+0.25*sin(t*0.08));
  } else if (k < 67.5) {
    float rune = exp(-abs(d-0.48)*(12.0+p1*16.0));
    float flow = exp(-abs(fract(ang*3.0 - t*(0.3+p0))-0.5)*18.0);
    a = (rune+flow*0.6)*m;
    col = mix(uA, uC, flow);
  } else if (k < 68.5) {
    float phase = fract(t*(0.2+p0)+uBeat*0.15);
    float ring = exp(-abs(d-(0.25+phase*0.4))*(14.0+p1*10.0));
    float core = exp(-d*(3.0+p2))*step(0.35, phase);
    a = (ring+core)*m;
    col = mix(uA, uC, core+phase);
  } else if (k < 69.5) {
    // Shadow tendrils: multiple curling filaments that grow outward rather than a single radial blob.
    float tend=0.0;
    for(int i=0;i<7;i++){ float fi=float(i); float dir=-1.0+2.0*h1(fi*5.2); float len=0.25+0.75*fract(t*(0.08+p0*0.22)+h1(fi*3.7));
      float yy=mix(-0.8,0.8,h1(fi*8.1)); vec2 a0=vec2(0.0,yy*0.35); vec2 b0=vec2(dir*len,yy+sin(t*0.3+fi)*0.22*p2);
      tend+=exp(-sdSeg(p,a0,b0)*(20.0+p1*38.0))*exp(-length(p)*0.22); }
    a=tend*m*0.28; col=mix(uA,vec3(0.0),0.62);
  } else if (k < 70.5) {
    float disc = smoothstep(0.42+p0*0.15, 0.35, d);
    float corona = exp(-abs(d-(0.4+p0*0.12))*(10.0+p1*16.0));
    a = disc*0.55 + corona*m;
    col = mix(uA*0.05, uC, corona);
  } else if (k < 71.5) {
    float pull = exp(-d*(0.8+p1));
    a = pull*0.4*m + exp(-d*6.0)*0.3;
    col = mix(uA, uC, exp(-d*4.0));
  } else if (k < 72.5) {
    float warp = fbm(p*(1.4+p0)+t*0.08);
    a = exp(-d*(0.6+p1))* (0.25+warp*0.5)*m;
    col = mix(uA, uB, warp);
  } else if (k < 73.5) {
    float segs = 4.0+floor(p2*8.0);
    float kal = abs(fract(ang/6.2831*segs)-0.5);
    a = exp(-kal*(6.0+p1))*exp(-d*0.4)*m;
    col = mix(uA, uC, kal);
  } else if (k < 74.5) {
    float shard = hash(floor(p*(5.0+p0*8.0)));
    float edge = abs(sin(ang*6.0+shard*8.0));
    a = step(0.55, shard)*exp(-d*0.3)*m*0.45 + exp(-abs(edge-0.7)*20.0)*0.3;
    col = mix(uA, uC, edge);
  } else if (k < 75.5) {
    float pix = hash(floor(uv*(12.0+p1*24.0)));
    a = step(pix, p0*0.6+uBeat*0.2)*m*0.5;
    col = mix(uA, uC, pix);
  } else if (k < 76.5) {
    float scan = exp(-abs(uv.y-fract(t*(0.25+p0)))*(18.0+p1*20.0));
    a = scan*m;
    col = mix(uA, uC, scan);
  } else if (k < 77.5) {
    float sep = p0*0.15+uBeat*0.05;
    col = vec3(uA.r, uB.g, uC.b);
    a = 0.28*m;
    col = mix(uA, col, clamp(sep*6.0,0.0,1.0));
  } else if (k < 78.5) {
    float burn = smoothstep(0.2,0.9, uv.y + fbm(uv*3.0)*0.2 - (0.3+p0*0.4));
    float hot = exp(-abs(burn-0.5)*8.0);
    a = burn*m*0.5 + hot*0.35;
    col = mix(uA, uC, hot);
  } else if (k < 79.5) {
    // Celestial stars: depth-layered field with rare bright stars and independent twinkle.
    vec2 cell=floor((p+2.0)*vec2(28.0,18.0)); vec2 local=fract((p+2.0)*vec2(28.0,18.0))-0.5; float seed=hash(cell);
    float exists=step(0.84-p0*0.08,seed); vec2 ofs=vec2(hash(cell+3.1)-0.5,hash(cell+7.7)-0.5)*0.5;
    float tw=0.42+0.58*pow(0.5+0.5*sin(t*(0.5+hash(cell+9.0)*2.0)+seed*40.0),8.0);
    float star=softDot(local-ofs,160.0)*exists*tw; float cross=(exp(-abs((local-ofs).x)*70.0)+exp(-abs((local-ofs).y)*70.0))*star*0.22;
    a=(star+cross)*m*(0.34+p1*0.5); col=mix(uA,uC,clamp(star,0.0,1.0));
  } else if (k < 80.5) {
    // Cosmic nebula: multi-scale domain-warped gas, dark lanes and embedded luminous knots.
    vec2 np=flowWarp(p*0.58+vec2(t*0.009,-t*0.006),t*0.008,0.48+p2*0.35);
    float gas=fbmQ(np*2.3,3.0); float wisps=fbmQ(np*5.2+13.0,2.0); float lane=smoothstep(0.34,0.62,abs(gas-wisps));
    float knots=pow(max(0.0,fbm(np*9.0)-0.66),3.0)*12.0; a=(gas*0.28+wisps*0.18+knots*0.5)*(0.55+0.45*lane)*m;
    col=mix(uA,uB,clamp(wisps*0.9,0.0,1.0)); col=mix(col,uC,clamp(knots,0.0,0.55));
  } else if (k < 81.5) {
    float mk = uUseMask > 0.5 ? texture2D(uMask, uv).r : 0.0;
    float path = fract(ang/6.2831 - t*(0.25+p0+uMid*0.4));
    vec3 rb = 0.5+0.5*cos(6.2831*path + vec3(0.0,2.094,4.188));
    float chase = exp(-abs(fract(path*(1.0+p2*3.0))-0.5)*18.0);
    float flick = 0.82+0.18*n2(vec2(t*9.0,2.0))*uHigh;
    float tube = mk;
    float bloom = mk * 0.22 * (0.5+p1);
    a = (tube*1.05 + bloom + chase*mk*0.25)*flick*m;
    col = mix(mix(uA,uB,path), rb, 0.55);
    col = mix(col, uC, tube);
    if (mk < 0.04) a = 0.0;
  } else {
    a = exp(-d*2.0)*(0.2+m);
    col = mix(uA,uB,0.5);
  }
  // RC49_2_ENGINE_TONEMAP: gentle highlight rolloff shared by every existing effect.
  float rawA=max(a,0.0); float coreLight=smoothstep(0.72,1.55,rawA);
  col=mix(col,uC,coreLight*0.14); float outA=1.0-exp(-rawA*1.08);
  gl_FragColor = vec4(col, clamp(outA*uInt,0.0,1.0));
}
`;

function compile(gl: WebGL2RenderingContext, type: number, src: string, label: string) {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s) || "shader compile failed";
    console.error("APP_BOOT_FAILED stage=SHADERS_COMPILE error=" + label + " " + log);
    const numbered = src.split("\n").map((line, i) => String(i + 1).padStart(3, "0") + " | " + line).join("\n");
    console.error("SHADER_SOURCE " + label + "\n" + numbered);
    throw new Error(label + ": " + log);
  }
  return s;
}
const KIND_INDEX: Record<EffectKind, number> = {
  Pulse:1,Flicker:2,LightSurge:3,Strobe:4,GlowBloom:5,BreathingGlow:6,Afterglow:7,EchoPulse:8,WaveSweep:9,Spotlight:10,
  Halo:11,LightRays:12,GodRays:13,LensFlare:14,Starburst:15,
  EnergyFlow:16,EnergyRipple:17,Shockwave:18,MagicEnergy:19,Plasma:20,VoidEnergy:21,Portal:22,Vortex:23,EnergyBeam:24,EnergySparks:25,
  SpectralAura:26,LightningArc:27,EmeraldBolt:27,ElectricCrawl:28,ThunderFlash:29,Laser:30,
  RealisticFlame:31,Embers:32,Sparks:33,HeatDistortion:34,SmokeFog:35,Mist:36,
  HueShift:37,ChromaticPulse:38,PrismaticLight:39,NeonGlow:40,NeonChase:41,Shimmer:42,GlitterSparkle:43,HolographicDistortion:44,GlitchLight:45,
  ShadowPulse:46,RoomDim:47,LocalDim:48,ContrastSurge:49,
  Rain:50,WetReflection:51,Snow:52,Ash:53,DustMotes:54,Aurora:55,AtmosphericHaze:56,WaterReflection:57,Caustics:58,WaterRipple:59,Refraction:60,
  FrostIce:61,CrystalGrowth:62,IceShimmer:63,FrozenBreath:64,Fireflies:65,
  BioluminescentSpores:66,RuneGlow:67,SigilActivation:68,ShadowTendrils:69,Eclipse:70,
  GravityWell:71,SpatialWarp:72,Kaleidoscope:73,MirrorFracture:74,PixelDissolve:75,
  ScanlinePulse:76,RgbSplit:77,FilmBurn:78,CelestialStars:79,CosmicNebula:80,SmartNeon:81
};
export function bandOf(snap: AudioSnapshot, map: string) {
  switch (map) {
    case "Raw": return snap.raw; case "Bass": return snap.bass; case "Low": return snap.low;
    case "Mid": return snap.mid; case "High": return snap.high; case "FullMix": return snap.fullMix;
    case "Beat": return snap.beat; case "Transient": return snap.transient; default: return 1;
  }
}
const BVS = `attribute vec2 a; attribute vec2 u; varying vec2 v; void main(){ v=u; gl_Position=vec4(a,0.0,1.0); }`;
const BFS = `precision highp float; varying vec2 v; uniform sampler2D tex; void main(){ gl_FragColor = texture2D(tex, v); }`;

export class GlRenderer {
  private gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private bgProg: WebGLProgram;
  private buf: WebGLBuffer;
  private bgBuf: WebGLBuffer;
  private tex: WebGLTexture | null = null;
  private maskTex: WebGLTexture | null = null;
  private hasMask = false;
  private hasBackdrop = false;
  private sdfTex: WebGLTexture | null = null;
  private sdfKey = "";
  private propTex = new Map<string, WebGLTexture>();
  private propPix = new Map<string, { data: Uint8ClampedArray; w: number; h: number }>();
  fps = 0;
  lastW = 0;
  lastH = 0;
  private frames = 0;
  private lastFps = performance.now();
  private magicAudio = new Map<string, { bass:number; low:number; mid:number; high:number; transient:number; beat:number; shock:number; last:number; lastTrigger:number }>();
  constructor(private canvas: HTMLCanvasElement) {
    console.log("RENDERER_INIT_BEGIN");
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: true, preserveDrawingBuffer: true })
      || canvas.getContext("webgl", { alpha: false, antialias: true, preserveDrawingBuffer: true }) as WebGL2RenderingContext | null;
    if (!gl) throw new Error("WebGL2 required");
    console.log("WEBGL2_CONTEXT_OK");
    this.gl = gl;
    console.log("SHADERS_COMPILE_BEGIN");
    const p = gl.createProgram()!;
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VS, "VS"));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, FS, "FS"));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || "link");
    this.prog = p;
    const bp = gl.createProgram()!;
    gl.attachShader(bp, compile(gl, gl.VERTEX_SHADER, BVS, "BVS"));
    gl.attachShader(bp, compile(gl, gl.FRAGMENT_SHADER, BFS, "BFS"));
    gl.linkProgram(bp);
    if (!gl.getProgramParameter(bp, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(bp) || "bg link");
    this.bgProg = bp;
    this.buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
    this.bgBuf = gl.createBuffer()!;
    console.log("SHADERS_COMPILE_OK RENDERER_INIT_OK");
  }
  setBackdrop(img: HTMLImageElement | null) {
    const gl = this.gl;
    if (!img) {
      this.hasBackdrop = false;
      console.log("[ImageLoad] STATE_UPDATED backdrop=none");
      return;
    }
    if (!this.tex) this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    this.hasBackdrop = true;
    console.log("[ImageLoad] DECODE_OK", img.naturalWidth, "x", img.naturalHeight);
    console.log("[ImageLoad] STATE_UPDATED backdrop=texture");
  }
  registerProp(id: string, img: HTMLImageElement) {
    const gl = this.gl;
    let tex = this.propTex.get(id);
    if (!tex) { tex = gl.createTexture()!; this.propTex.set(id, tex); }
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    try {
      const c = document.createElement("canvas");
      c.width = img.naturalWidth || img.width;
      c.height = img.naturalHeight || img.height;
      const ctx = c.getContext("2d");
      if (ctx && c.width > 0) {
        ctx.drawImage(img, 0, 0);
        const idata = ctx.getImageData(0, 0, c.width, c.height);
        this.propPix.set(id, { data: idata.data, w: c.width, h: c.height });
      }
    } catch (e) {
      console.warn("[Prop] pixel read failed", e);
    }
  }
  setNeonMask(src: HTMLCanvasElement | null) {
    const gl = this.gl;
    if (!src) { this.hasMask = false; return; }
    if (!this.maskTex) this.maskTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    this.hasMask = true;
  }
  private drawBackdrop(w: number, h: number, vp: { x: number; y: number; w: number; h: number }) {
    if (!this.hasBackdrop || !this.tex) return;
    const gl = this.gl;
    const yGL = h - vp.y - vp.h;
    const x0 = (vp.x / w) * 2 - 1;
    const x1 = ((vp.x + vp.w) / w) * 2 - 1;
    const y0 = (yGL / h) * 2 - 1;
    const y1 = ((yGL + vp.h) / h) * 2 - 1;
    const data = new Float32Array([
      x0, y0, 0, 0,
      x1, y0, 1, 0,
      x0, y1, 0, 1,
      x1, y1, 1, 1,
    ]);
    gl.useProgram(this.bgProg);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bgBuf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    const a = gl.getAttribLocation(this.bgProg, "a");
    const u = gl.getAttribLocation(this.bgProg, "u");
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(u);
    gl.vertexAttribPointer(u, 2, gl.FLOAT, false, 16, 8);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.uniform1i(gl.getUniformLocation(this.bgProg, "tex"), 0);
    gl.disable(gl.BLEND);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  private drawPropRaster(w: number, h: number, vp: { x: number; y: number; w: number; h: number }, project: Project, r: Region) {
    const tex = this.propTex.get(r.id);
    if (!tex) return;
    const gl = this.gl;
    const pw = Math.max(1, r.width || r.radius * 2);
    const ph = Math.max(1, r.height || r.radius * 2);
    const sx = vp.x + ((r.x - pw / 2) / project.width) * vp.w;
    const sy = vp.y + ((r.y - ph / 2) / project.height) * vp.h;
    const sw = (pw / project.width) * vp.w;
    const sh = (ph / project.height) * vp.h;
    const yGL = h - sy - sh;
    const x0 = (sx / w) * 2 - 1;
    const x1 = ((sx + sw) / w) * 2 - 1;
    const y0 = (yGL / h) * 2 - 1;
    const y1 = ((yGL + sh) / h) * 2 - 1;
    const data = new Float32Array([x0, y0, 0, 0, x1, y0, 1, 0, x0, y1, 0, 1, x1, y1, 1, 1]);
    gl.useProgram(this.bgProg);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bgBuf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    const a = gl.getAttribLocation(this.bgProg, "a");
    const u = gl.getAttribLocation(this.bgProg, "u");
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(u);
    gl.vertexAttribPointer(u, 2, gl.FLOAT, false, 16, 8);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(gl.getUniformLocation(this.bgProg, "tex"), 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  draw(project: Project, snap: AudioSnapshot, cssW: number, cssH: number, viewCss?: { x: number; y: number; w: number; h: number }, colorOverrides?: Record<string, string>, reactions?: any[]) {
    const gl = this.gl;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(2, Math.floor(cssW * dpr)), h = Math.max(2, Math.floor(cssH * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0.02, 0.02, 0.04, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    const base = viewCss
      ? { x: viewCss.x * dpr, y: viewCss.y * dpr, w: viewCss.w * dpr, h: viewCss.h * dpr }
      : sceneViewport(w, h, project.width, project.height, project.fit);
    const vp = base;
    gl.enable(gl.SCISSOR_TEST);
    const yGL = Math.max(0, Math.floor(h - vp.y - vp.h));
    gl.scissor(Math.max(0,Math.floor(vp.x)), yGL, Math.max(1,Math.floor(vp.w)), Math.max(1,Math.floor(vp.h)));
    gl.clearColor(0.05, 0.05, 0.07, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.SCISSOR_TEST);
    this.drawBackdrop(w, h, vp);
    for (const r of project.regions) {
      if (r.kind === "Prop" && r.propVisible !== false && r.propDataUrl) this.drawPropRaster(w, h, vp, project, r);
    }
    gl.useProgram(this.prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    const loc = gl.getAttribLocation(this.prog, "a");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const t = performance.now() / 1000;
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    for (const r of project.regions) {
      for (const e of r.effects) {
        if (!e.enabled) continue;
        const ox = vp.x + ((r.x + (e.offsetX || 0)) / project.width) * vp.w;
        const oy = vp.y + (1 - (r.y + (e.offsetY || 0)) / project.height) * vp.h;
        const rad = Math.max(8, (r.radius + (e.expansion || 0) + (e.spread || 0)) * (vp.w / project.width) * Math.max(0.05, e.fxScaleX || e.scale || r.sx || 1));
        const audio = e.audio === "Manual" ? 1 : bandOf(snap, e.audio);
        const mod = e.audio === "Manual" ? e.intensity : e.intensity * (1 - e.audioInfluence + e.audioInfluence * audio);
        const c = hex(colorOverrides?.[e.id] || e.color), c2 = hex(e.color2);
        let magicQ = 0, magicBass = 0, magicLow = 0, magicMid = 0, magicHigh = 0, magicTransient = 0, magicBeat = 0, magicShock = 1;
        if (e.kind === "MagicEnergy") {
          magicQ = e.realismQuality === "Cinematic" ? 2 : e.realismQuality === "High" ? 1 : 0;
          const nowMagic = performance.now() / 1000;
          let env = this.magicAudio.get(e.id);
          if (!env) {
            env = { bass:0, low:0, mid:0, high:0, transient:0, beat:0, shock:1, last:nowMagic, lastTrigger:-100 };
            this.magicAudio.set(e.id, env);
          }
          const dtMagic = Math.min(0.05, Math.max(0.001, nowMagic - env.last));
          env.last = nowMagic;
          const response = Math.max(0.15, Number(e.responseSpeed ?? 1));
          const decay = Math.max(0.05, Number(e.decay ?? 0.7));
          const smoothMagic = (cur: number, target: number, releaseScale = 1) => {
            const tau = target > cur ? 0.028 / response : (0.09 + decay * 0.55) * releaseScale;
            return cur + (target - cur) * (1 - Math.exp(-dtMagic / Math.max(0.008, tau)));
          };
          const cap = (v: number) => Math.max(0, Math.min(2, v));
          env.bass = smoothMagic(env.bass, cap(snap.bass * Number(e.bassInfluence ?? 1)));
          env.low = smoothMagic(env.low, cap(snap.low * Number(e.lowMidPlasma ?? 1)));
          env.mid = smoothMagic(env.mid, cap(snap.mid * Number(e.midMotion ?? 1)));
          env.high = smoothMagic(env.high, cap(snap.high * Number(e.highSparkDensity ?? 1)), 0.7);
          const transientTarget = cap(snap.transient * Number(e.transientStrength ?? 1));
          env.transient = smoothMagic(env.transient, transientTarget, 0.42);
          env.beat = smoothMagic(env.beat, cap(snap.beat * Number(e.beatPulse ?? 0.8)), 0.5);
          if (transientTarget > 0.13 && nowMagic - env.lastTrigger > 0.18) {
            env.shock = 0;
            env.lastTrigger = nowMagic;
          }
          env.shock = Math.min(1, env.shock + dtMagic * (1.05 + response * 0.45));
          magicBass = env.bass; magicLow = env.low; magicMid = env.mid; magicHigh = env.high;
          magicTransient = env.transient; magicBeat = env.beat; magicShock = env.shock;
        }
        gl.uniform2f(gl.getUniformLocation(this.prog, "uRes"), w, h);
        // RC49_HOTFIX_FIRE_MOTION: speed 1.00 is now calibrated to natural fire motion.
        const naturalTimeScale = e.kind === "RealisticFlame" ? 0.68 : 1.0;
        gl.uniform1f(gl.getUniformLocation(this.prog, "uTime"), t * e.speed * project.masters.motion * naturalTimeScale);
        gl.uniform1f(gl.getUniformLocation(this.prog, "uMod"), mod * project.masters.intensity);
        gl.uniform3f(gl.getUniformLocation(this.prog, "uA"), c[0]*project.masters.brightness, c[1]*project.masters.brightness, c[2]*project.masters.brightness);
        gl.uniform3f(gl.getUniformLocation(this.prog, "uB"), c2[0], c2[1], c2[2]);
        const c3 = hex(e.color3 || "#c8f4ff");
        gl.uniform3f(gl.getUniformLocation(this.prog, "uC"), c3[0], c3[1], c3[2]);
        const q = project.quality === "Ultra" ? 3 : project.quality === "High" ? 2 : project.quality === "Medium" ? 1 : 0;
        gl.uniform1f(gl.getUniformLocation(this.prog, "uQ"), q);
        gl.uniform1f(gl.getUniformLocation(this.prog, "uBass"), snap.bass);
        gl.uniform1f(gl.getUniformLocation(this.prog, "uLow"), snap.low);
        gl.uniform1f(gl.getUniformLocation(this.prog, "uMid"), snap.mid);
        gl.uniform1f(gl.getUniformLocation(this.prog, "uHigh"), snap.high);
        gl.uniform1f(gl.getUniformLocation(this.prog, "uBeat"), snap.beat);
        gl.uniform1f(gl.getUniformLocation(this.prog, "uTransient"), snap.transient);
        gl.uniform1f(gl.getUniformLocation(this.prog, "uMagicQ"), magicQ);
        gl.uniform1f(gl.getUniformLocation(this.prog, "uMagicBass"), magicBass);
        gl.uniform1f(gl.getUniformLocation(this.prog, "uMagicLow"), magicLow);
        gl.uniform1f(gl.getUniformLocation(this.prog, "uMagicMid"), magicMid);
        gl.uniform1f(gl.getUniformLocation(this.prog, "uMagicHigh"), magicHigh);
        gl.uniform1f(gl.getUniformLocation(this.prog, "uMagicTransient"), magicTransient);
        gl.uniform1f(gl.getUniformLocation(this.prog, "uMagicBeat"), magicBeat);
        gl.uniform1f(gl.getUniformLocation(this.prog, "uMagicShock"), magicShock);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
        gl.uniform1i(gl.getUniformLocation(this.prog, "uMask"), 1);
        gl.uniform1f(gl.getUniformLocation(this.prog, "uUseMask"), (this.hasMask && e.kind==="SmartNeon") ? 1.0 : 0.0);
        const geom = e.geomMode || regionGeomMode(r);
        const apply = e.applyMode || (r.kind === "Prop" ? "boundary" : "boundary");
        const useSdf = geom !== "point" && (r.kind === "Trace" && r.points.length >= 2 || r.kind === "Prop" || r.kind === "Shape");
        gl.uniform2f(gl.getUniformLocation(this.prog, "uVpXY"), vp.x, vp.y);
        gl.uniform2f(gl.getUniformLocation(this.prog, "uVpWH"), vp.w, vp.h);
        gl.uniform1f(gl.getUniformLocation(this.prog, "uApply"), apply === "inside" ? 0 : apply === "outside" ? 2 : 1);
        gl.uniform1f(gl.getUniformLocation(this.prog, "uBoundW"), Number((e as any).boundaryWidth ?? 0.35));
        if (useSdf) {
          const baseKey = fieldKey(r, project.width, project.height);
          const key = r.kind === "Shape" ? `${baseKey}|shape:${r.shape||"rect"}|rot:${r.rotation||0}|corner:${r.cornerRadius||0}|inner:${r.innerRadius||0}|sides:${r.sides||0}` : baseKey;
          if (!this.sdfTex) this.sdfTex = gl.createTexture();
          if (this.sdfKey !== key) {
            let field: { data: Uint8Array; res: number };
            if (r.kind === "Prop") {
              const pix = this.propPix.get(r.id);
              field = pix
                ? buildPropAlphaField(pix.data, pix.w, pix.h, r, project.width, project.height, 256)
                : buildPathField(
                    [
                      { x: r.x - (r.width || 80) / 2, y: r.y - (r.height || 80) / 2 },
                      { x: r.x + (r.width || 80) / 2, y: r.y - (r.height || 80) / 2 },
                      { x: r.x + (r.width || 80) / 2, y: r.y + (r.height || 80) / 2 },
                      { x: r.x - (r.width || 80) / 2, y: r.y + (r.height || 80) / 2 },
                    ],
                    true,
                    project.width,
                    project.height,
                    256
                  );
            } else if (r.kind === "Shape") {
              field = buildShapeField(r, project.width, project.height, 256);
            } else {
              field = buildPathField(r.points, !!r.pathClosed || geom === "mask", project.width, project.height, 256);
            }
            gl.activeTexture(gl.TEXTURE2);
            gl.bindTexture(gl.TEXTURE_2D, this.sdfTex);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, field.res, field.res, 0, gl.RGBA, gl.UNSIGNED_BYTE, field.data);
            this.sdfKey = key;
          } else {
            gl.activeTexture(gl.TEXTURE2);
            gl.bindTexture(gl.TEXTURE_2D, this.sdfTex);
          }
          gl.uniform1i(gl.getUniformLocation(this.prog, "uSdf"), 2);
          gl.uniform1f(gl.getUniformLocation(this.prog, "uUseSdf"), 1);
        } else {
          gl.uniform1f(gl.getUniformLocation(this.prog, "uUseSdf"), 0);
        }
        gl.activeTexture(gl.TEXTURE0);
        gl.uniform1f(gl.getUniformLocation(this.prog, "uKind"), KIND_INDEX[e.kind] ?? 0);
        gl.uniform1f(gl.getUniformLocation(this.prog, "uInt"), e.opacity);
        gl.uniform2f(gl.getUniformLocation(this.prog, "uOrigin"), ox, oy);
        gl.uniform1f(gl.getUniformLocation(this.prog, "uRadius"), rad);
        gl.uniform1f(gl.getUniformLocation(this.prog, "uP0"), e.p0 ?? 0.65);
        gl.uniform1f(gl.getUniformLocation(this.prog, "uP1"), e.p1 ?? 0.5);
        gl.uniform1f(gl.getUniformLocation(this.prog, "uP2"), e.p2 ?? 0.4);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    }
    if (reactions && reactions.length) {
      const fwLive = (reactions as LiveReaction[]).filter((r) => r.reactionId === "fireworks");
      if (fwLive.length) {
        const now = performance.now();
        const dt = Math.min(0.05, ((now - (this as any)._fwT) || 16) / 1000);
        (this as any)._fwT = now;
        const dots = syncFireworks(fwLive, (id) => {
          const rx = fwLive.find((x) => x.eventId === id);
          const s = rx?.cfg;
          const cfg: FireCfg = {
            intensity: rx?.intensity ?? 0.75, brightness: s?.brightness ?? 1, bloom: s?.bloom ?? 0.55,
            lightSpill: s?.lightSpill ?? 0.45, exposureFlash: s?.exposureFlash ?? 0.55,
            burstCount: s?.burstCount ?? 3, durationMs: rx?.durationMs ?? 4200,
            launchHeight: s?.launchHeight ?? 0.72, spread: s?.spread ?? 0.55,
            explosionRadius: s?.explosionRadius ?? 0.22, sparkCount: s?.sparkCount ?? 48,
            trailLength: s?.trailLength ?? 0.45, starLifetime: s?.starLifetime ?? 1,
            gravity: s?.gravity ?? 0.42, airDrag: s?.airDrag ?? 0.55,
            windDir: s?.windDir ?? 0.2, wind: s?.wind ?? 0.12, turbulence: s?.turbulence ?? 0.25,
            smokeAmt: s?.smokeAmt ?? 0.5, smokePersist: s?.smokePersist ?? 0.7,
            smokeExp: s?.smokeExp ?? 0.6, smokeSoft: s?.smokeSoft ?? 0.8,
            glitterAmt: s?.glitterAmt ?? 0.25, glitterFreq: s?.glitterFreq ?? 0.6,
            crackleAmt: s?.crackleAmt ?? 0.15, secondary: s?.secondary ?? true,
            secondaryChance: s?.secondaryChance ?? 0.35, depthVar: s?.depthVar ?? 0.4,
            imperfection: s?.imperfection ?? 0.45, tempVar: s?.tempVar ?? 0.3,
            colorA: s?.colorA || "#ffd27a", colorB: s?.colorB || "#ff4d2a", colorC: s?.colorC || "#fff6c8",
            shellMode: (s?.shellMode as FireCfg["shellMode"]) || "random",
            marginL: s?.marginL ?? 0.08, marginR: s?.marginR ?? 0.08, marginT: s?.marginT ?? 0.08, marginB: s?.marginB ?? 0.12,
            quality: project.quality || "High", audioReactive: !!s?.audioReactive,
            bass: snap.bass, mid: snap.mid, high: snap.high, beat: snap.beat
          };
          return cfg;
        }, dt);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        for (const d of dots) {
          const ox = vp.x + d.x * vp.w;
          const oy = vp.y + (1 - d.y) * vp.h;
          gl.uniform2f(gl.getUniformLocation(this.prog, "uRes"), w, h);
          gl.uniform1f(gl.getUniformLocation(this.prog, "uTime"), t);
          gl.uniform1f(gl.getUniformLocation(this.prog, "uMod"), d.a);
          gl.uniform3f(gl.getUniformLocation(this.prog, "uA"), d.cr, d.cg, d.cb);
          gl.uniform3f(gl.getUniformLocation(this.prog, "uB"), d.cr, d.cg, d.cb);
          gl.uniform1f(gl.getUniformLocation(this.prog, "uUseSdf"), 0);
          gl.uniform1f(gl.getUniformLocation(this.prog, "uUseMask"), 0);
          gl.uniform2f(gl.getUniformLocation(this.prog, "uOrigin"), ox, oy);
          gl.uniform1f(gl.getUniformLocation(this.prog, "uRadius"), Math.max(4, d.r));
          gl.uniform1f(gl.getUniformLocation(this.prog, "uKind"), d.kind === "smoke" ? KIND_INDEX.SmokeFog : KIND_INDEX.GlowBloom);
          gl.uniform1f(gl.getUniformLocation(this.prog, "uInt"), d.a);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      }
      const kindMap: Record<string, number> = {
        lightning: KIND_INDEX.LightningArc,
        rune_burst: KIND_INDEX.RuneGlow,
        meteor_shower: KIND_INDEX.EnergySparks
      };
      const extra: Record<string, number> = {
        lightning: KIND_INDEX.ThunderFlash,
        rune_burst: KIND_INDEX.SigilActivation,
        meteor_shower: KIND_INDEX.Laser
      };
      for (const rx of reactions) {
        if (rx.reactionId === "fireworks") continue;
        const age = Math.max(0, (Date.now() - rx.started) / Math.max(200, rx.durationMs || 2000));
        if (age >= 1) continue;
        const fade = age < 0.15 ? age / 0.15 : (1 - age);
        const bursts = Math.max(1, Math.min(8, rx.burstCount || 4));
        for (let i = 0; i < bursts; i++) {
          const seed = (rx.seed || 1) * (i + 1.37);
          const px = 0.12 + (Math.abs(Math.sin(seed * 12.9898)) % 1) * 0.76;
          const py = 0.18 + (Math.abs(Math.sin(seed * 78.233)) % 1) * 0.55;
          const ox = vp.x + px * vp.w;
          const oy = vp.y + (1 - py) * vp.h;
          const shell = (rx as any).shellMode || "random";
          const shellMul = shell==="willow"?1.25:shell==="ring"?0.85:shell==="palm"?1.1:1;
          const rad = Math.max(24, vp.w * (0.08 + (rx.intensity || 0.7) * 0.16) * shellMul * (1 + 0.2 * Math.sin(seed)));
          const ca = hex(rx.colorA || "#ffd27a"), cb = hex(rx.colorB || "#ff4d2a");
          gl.uniform2f(gl.getUniformLocation(this.prog, "uRes"), w, h);
          gl.uniform1f(gl.getUniformLocation(this.prog, "uTime"), t * 1.4 + seed);
          gl.uniform1f(gl.getUniformLocation(this.prog, "uMod"), (rx.intensity || 0.7) * fade * (1 + snap.beat * 0.25));
          gl.uniform3f(gl.getUniformLocation(this.prog, "uA"), ca[0], ca[1], ca[2]);
          gl.uniform3f(gl.getUniformLocation(this.prog, "uB"), cb[0], cb[1], cb[2]);
          gl.uniform1f(gl.getUniformLocation(this.prog, "uUseSdf"), 0);
          gl.uniform1f(gl.getUniformLocation(this.prog, "uUseMask"), 0);
          gl.uniform2f(gl.getUniformLocation(this.prog, "uOrigin"), ox, oy);
          gl.uniform1f(gl.getUniformLocation(this.prog, "uRadius"), rad);
          gl.uniform1f(gl.getUniformLocation(this.prog, "uKind"), kindMap[rx.reactionId] || KIND_INDEX.Sparks);
          gl.uniform1f(gl.getUniformLocation(this.prog, "uInt"), fade);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          gl.uniform1f(gl.getUniformLocation(this.prog, "uKind"), extra[rx.reactionId] || KIND_INDEX.Embers);
          gl.uniform1f(gl.getUniformLocation(this.prog, "uRadius"), rad * 1.35);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
      }
    }
    this.lastW = w; this.lastH = h;
    this.frames++;
    const now = performance.now();
    if (now - this.lastFps > 500) { this.fps = this.frames * 1000 / (now - this.lastFps); this.frames = 0; this.lastFps = now; }
  }

  readCleanRgba(): { width: number; height: number; pixels: Uint8Array } | null {
    const gl = this.gl;
    const w = this.lastW || this.canvas.width;
    const h = this.lastH || this.canvas.height;
    if (w < 2 || h < 2) return null;
    const pixels = new Uint8Array(w * h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    return { width: w, height: h, pixels };
  }
}

function hex(h: string): [number, number, number] {
  const n = (h || "#f4d27a").replace("#", "");
  return [parseInt(n.slice(0,2)||"f4",16)/255, parseInt(n.slice(2,4)||"d2",16)/255, parseInt(n.slice(4,6)||"7a",16)/255];
}
