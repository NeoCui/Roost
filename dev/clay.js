// Models the family's animals as soft 3D clay and saves them as transparent pictures.
// Every shape is a signed distance field; "add" melts shapes together, "hard" keeps an edge, "dome" raises a bump on the surface.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const c = (hex) => `vec3(${[1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(4)).join(',')})`;
const INK = c('#2a2329');
const PINK = c('#ff8f8a');

const HEAD = `#version 300 es
precision highp float;
out vec4 O;
uniform float N;
float D; vec3 C; float G;
const vec3 INK = ${INK};
mat2 rot(float a){float s=sin(a),k=cos(a);return mat2(k,s,-s,k);}
float E(vec3 p, vec3 r){float a=length(p/r),b=length(p/(r*r));return a*(a-1.)/max(b,1e-4);}
float ER(vec3 p, float a, vec3 r){p.xy*=rot(a);return E(p,r);}
float K(vec3 p, vec3 a, vec3 b, float r, float s){vec3 q=p-a,d=b-a;float h=clamp(dot(q,d)/dot(d,d),0.,1.);return length(q-d*h)-mix(r,s,h);}
float U(float a, float b, float k){float h=clamp(.5+.5*(a-b)/k,0.,1.);return mix(a,b,h)-k*h*(1.-h);}
void add(float d, vec3 c, float k){float h=clamp(.5+.5*(D-d)/k,0.,1.);D=mix(D,d,h)-k*h*(1.-h);float m=smoothstep(.25,.75,h);C=mix(C,c,m);G*=1.-m;}
void hard(float d, vec3 c){add(d,c,.02);}
void shiny(float d, vec3 c){if(d<D){D=d;C=c;G=1.;}}
void paint(vec3 p, vec2 o, float a, vec2 r, vec3 c, float soft){vec2 q=(p.xy-o)*rot(a)/r;float m=smoothstep(1.+soft,1.-soft,length(q))*step(0.,p.z);C=mix(C,c,m);}
void dome(vec3 p, vec2 o, vec2 r, float h, vec3 c, float g){float q=length((p.xy-o)/r);if(q<1.&&p.z>0.){D-=h*sqrt(1.-q*q);C=c;G=g;}}
void blush(vec3 p, vec2 o, float r){vec2 q=(vec2(abs(p.x),p.y)-o)/vec2(r*1.15,r);C=mix(C,${PINK},.55*exp(-dot(q,q)*1.5)*step(0.,p.z));}
void line(float w, float t, vec3 p, vec3 c){if(w<t&&p.z>0.){D-=.022*sqrt(1.-w*w/(t*t));C=c;G=.2;}}
float seg(vec2 p, vec2 a, vec2 b){p-=a;b-=a;return length(p-b*clamp(dot(p,b)/dot(b,b),0.,1.));}
float arc(vec2 p, float r, float a){p.x=abs(p.x);vec2 s=vec2(sin(a),cos(a));return s.y*p.x>s.x*p.y?length(p-s*r):abs(length(p)-r);}
float smile(vec2 p, float r, float a){return arc(vec2(p.x,-p.y),r,a);}
void eyes(vec3 p, vec2 o, float r){vec2 q=vec2(abs(p.x),p.y);dome(vec3(q,p.z),o,vec2(r,r*1.18),r*.55,INK,1.);float s=p.x>0.?1.:-1.;vec2 h=vec2(p.x-s*o.x+r*.3,p.y-o.y-r*.42);if(length(h)<r*.27&&p.z>0.){C=vec3(1.);G=.3;}}
void mew(vec3 p, vec2 o, float r, float t){vec2 q=p.xy-o;line(smile(vec2(abs(q.x)-r,q.y),r,1.35),t,p,INK);}
float bend(vec3 p, vec3 o, float R, float a0, float a1, float r0, float r1){float m=.5*(a0+a1),w=.5*(a1-a0);p-=o;p.xy*=rot(m);float a=clamp(atan(p.x,-p.y),-w,w);return length(p-vec3(R*sin(a),-R*cos(a),0.))-mix(r0,r1,(a+w)/(2.*w));}
float gum(vec3 p){return U(E(p-vec3(0,.70,0),vec3(.94,.72,.80)),E(p-vec3(0,1.28,.02),vec3(.76,.66,.68)),.45);}
`;

const TAIL = `
void map(vec3 p){D=9.;C=vec3(1.);G=0.;animal(p);}
float dist(vec3 p){map(p);return D;}
vec3 norm(vec3 p){vec2 e=vec2(.0035,-.0035);return normalize(e.xyy*dist(p+e.xyy)+e.yyx*dist(p+e.yyx)+e.yxy*dist(p+e.yxy)+e.xxx*dist(p+e.xxx));}
float shade(vec3 p, vec3 l){float r=1.,t=.05;for(int i=0;i<26;i++){float d=dist(p+l*t);r=min(r,7.*d/t);t+=clamp(d,.03,.16);if(r<.01||t>2.6)break;}return smoothstep(0.,1.,r);}
float hollow(vec3 p, vec3 n){float a=0.,w=1.;for(int i=1;i<=6;i++){float h=.055*float(i);a+=w*(h-dist(p+n*h));w*=.78;}return clamp(1.-1.25*a,0.,1.);}
void main(){
  vec2 u=gl_FragCoord.xy/N;
  vec3 ro=vec3((u.x-.5)*2.6,-.15+u.y*2.6,4.),rd=vec3(0,0,-1);
  float tilt=.10;vec3 mid=vec3(0,1.1,0);
  ro-=mid;ro.yz*=rot(tilt);rd.yz*=rot(tilt);ro+=mid;
  float t=1.5;bool hit=false;
  for(int i=0;i<150;i++){float d=dist(ro+rd*t);if(d<.0012){hit=true;break;}t+=d*.72;if(t>7.)break;}
  if(!hit){O=vec4(0);return;}
  vec3 p=ro+rd*t,n=norm(p);map(p);
  vec3 a=C;float g=G;
  vec3 key=normalize(vec3(-.50,.78,.72)),fill=normalize(vec3(.85,.22,.55)),v=-rd;
  float ao=hollow(p,n),sh=mix(.48,1.,shade(p+n*.01,key));
  float k=clamp((dot(n,key)+.38)/1.38,0.,1.);k*=k*.35+.65;
  float f=clamp((dot(n,fill)+.5)/1.5,0.,1.),sky=.5+.5*n.y;
  vec3 deep=pow(a,vec3(1.22))*vec3(1.,.93,.94);
  vec3 light=vec3(1.02,1.,.97)*k*sh*.68+vec3(.95,.97,1.)*f*.24+vec3(.98,.99,1.)*sky*.34*ao+vec3(1.,.95,.90)*(1.-sky)*.27*ao;
  float lit=clamp(dot(light,vec3(.333)),0.,1.);
  vec3 o=mix(deep,a,smoothstep(.15,.85,lit))*light*mix(.86,1.,ao);
  float edge=pow(1.-max(dot(n,v),0.),3.2);
  o+=edge*(a*.45+.10)*(.35+.65*sky)*ao*(1.-g);
  vec3 h=normalize(key+v);float s=max(dot(n,h),0.);
  o+=pow(s,26.)*.075*sh*(1.-g);
  o+=(pow(s,150.)*.85+pow(max(dot(n,normalize(fill+v)),0.),60.)*.10)*g;
  o=o*1.06;o=mix(o,o*o*(3.-2.*o),.16);
  O=vec4(pow(clamp(o,0.,1.),vec3(1./2.2)),1.);
}`;

const FEET = (x, y, z, r, col, k = '.05') => `add(E(q-vec3(${x},${y},${z}),vec3(${r})),${col},${k});`;
const ANIMALS = {
  iconbird: () => ANIMALS.bird('#f2705f', '#d94f48'),
  iconchick: () => ANIMALS.bird('#ffd561', '#f5b83d'),
  bird: (body = '#6cbcf0', wing = '#4798dc') => { const b = c(body), w = c(wing), o = c('#ffa733'); return `
    add(gum(p),${b},.01);
    paint(p,vec2(0,.62),0.,vec2(.60,.56),${c('#fff4dd')},.05);
    add(ER(q-vec3(.93,.80,.04),.42,vec3(.17,.44,.36)),${w},.07);
    add(K(p,vec3(0,1.86,0),vec3(.09,2.14,-.03),.11,.065),${w},.09);add(K(p,vec3(-.02,1.86,.02),vec3(-.10,2.07,.01),.10,.06),${w},.09);
    ${FEET('.30', '.06', '.34', '.21,.09,.28', o)}
    hard(E(p-vec3(0,1.23,.70),vec3(.175,.115,.20)),${o});
    blush(p,vec2(.50,1.19),.14);eyes(p,vec2(.31,1.38),.082);`; },
  cat: () => { const b = c('#f8ab5c'), w = c('#fff3e0'), s = c('#dc7f35'); return `
    add(U(bend(p,vec3(.58,.68,-.30),.40,-.3,1.57,.16,.145),bend(p,vec3(1.36,.68,-.30),.38,-2.55,-1.57,.115,.145),.03),mix(${b},${s},smoothstep(.90,.94,p.y)),.06);
    add(gum(p),${b},.03);
    add(K(q,vec3(.45,1.72,0),vec3(.58,2.03,-.02),.22,.085),${b},.12);hard(K(q,vec3(.462,1.76,.155),vec3(.565,1.95,.085),.095,.04),${c('#ffc2ad')});
    paint(p,vec2(0,.50),0.,vec2(.50,.47),${w},.06);paint(q,vec2(.13,1.10),0.,vec2(.24,.19),${w},.06);
    if(p.z>0.){float m=min(seg(p.xy,vec2(0,1.66),vec2(0,1.88)),seg(q.xy,vec2(.17,1.70),vec2(.19,1.87)));C=mix(C,${s},smoothstep(.052,.030,m));}
    {float m=min(seg(q.xy,vec2(.74,.98),vec2(1.0,1.0)),seg(q.xy,vec2(.80,.74),vec2(1.05,.74)));C=mix(C,${s},smoothstep(.055,.030,m)*step(q.x,.96));}
    ${FEET('.29', '.10', '.62', '.20,.14,.20', w)}
    dome(p,vec2(0,1.225),vec2(.066,.046),.035,${c('#e8707a')},.4);mew(p,vec2(0,1.155),.078,.021);
    line(min(seg(q.xy,vec2(.50,1.20),vec2(.72,1.245)),seg(q.xy,vec2(.50,1.115),vec2(.715,1.09))),.014,p,INK);
    blush(p,vec2(.46,1.04),.12);eyes(p,vec2(.32,1.37),.082);`; },
  dog: () => { const b = c('#fbe6c4'), e = c('#b87540'); return `
    add(bend(p,vec3(.62,.80,-.34),.44,.2,1.75,.15,.10),mix(${b},${e},smoothstep(.62,.68,p.y)),.06);
    float g=gum(p);add(g,${b},.03);
    paint(p,vec2(.33,1.42),-.2,vec2(.26,.29),${e},.05);
    hard(max(g-.045,abs(p.y-.86-.06*p.x*p.x)-.058)-.012,${c('#e8514f')});hard(E(p-vec3(0,.745,.86),vec3(.095,.10,.05)),${c('#ffc83d')});
    add(ER(q-vec3(.735,1.34,.30),.20,vec3(.185,.47,.20)),${e},.05);
    add(E(p-vec3(0,1.14,.52),vec3(.33,.225,.27)),${c('#fffaf0')},.10);
    hard(E(p-vec3(0,.985,.735),vec3(.085,.115,.055)),${c('#f47d8d')});
    mew(p,vec2(0,1.12),.085,.021);shiny(E(p-vec3(0,1.255,.765),vec3(.115,.082,.075)),INK);
    ${FEET('.34', '.10', '.54', '.23,.15,.26', b)}
    blush(p,vec2(.50,1.16),.12);eyes(p,vec2(.33,1.41),.082);`; },
  bunny: () => { const b = c('#fff1ec'), i = c('#ffb3b5'); return `p=(p-vec3(0,0,0))/.85;q=vec3(abs(p.x),p.yz);
    add(E(p-vec3(.86,.36,-.35),vec3(.24)),${b},.05);
    add(gum(p),${b},.03);
    add(ER(q-vec3(.33,2.20,-.03),.13,vec3(.175,.56,.14)),${b},.09);hard(ER(q-vec3(.335,2.20,.075),.13,vec3(.095,.42,.075)),${i});
    ${FEET('.40', '.11', '.58', '.24,.15,.32', b)}
    add(E(q-vec3(.25,.74,.76),vec3(.13,.16,.12)),${b},.06);
    hard(E(p-vec3(0,1.055,.675),vec3(.062,.075,.035)),vec3(1.));dome(p,vec2(0,1.225),vec2(.07,.05),.04,${c('#f0707f')},.4);mew(p,vec2(0,1.15),.08,.021);
    blush(p,vec2(.48,1.12),.15);eyes(p,vec2(.32,1.36),.085);D*=.85;`; },
  bear: () => { const b = c('#b57a48'), l = c('#f3d3a7'); return `
    add(E(q-vec3(.57,1.84,-.02),vec3(.26,.26,.17)),${b},.06);hard(E(q-vec3(.575,1.84,.09),vec3(.155,.155,.09)),${c('#e9b98a')});
    add(gum(p),${b},.05);
    paint(p,vec2(0,.52),0.,vec2(.52,.46),${c('#e2ad78')},.06);
    add(ER(q-vec3(.80,.74,.26),.30,vec3(.20,.36,.24)),${b},.07);
    add(E(p-vec3(0,1.13,.53),vec3(.33,.245,.25)),${l},.05);shiny(E(p-vec3(0,1.245,.765),vec3(.115,.082,.07)),INK);mew(p,vec2(0,1.115),.082,.021);
    add(E(q-vec3(.47,.215,.56),vec3(.265,.25,.19)),${b},.05);hard(E(q-vec3(.475,.225,.70),vec3(.15,.145,.075)),${l});
    blush(p,vec2(.50,1.17),.13);eyes(p,vec2(.33,1.40),.082);`; },
  panda: () => { const w = c('#fdfaf4'), k = c('#37343f'); return `
    add(E(q-vec3(.60,1.83,-.02),vec3(.27,.27,.18)),${k},.03);
    add(gum(p),${w},.03);
    paint(q,vec2(.335,1.36),.55,vec2(.185,.245),${k},.05);
    add(ER(q-vec3(.80,.78,.24),.34,vec3(.21,.40,.26)),${k},.05);
    add(E(q-vec3(.47,.215,.54),vec3(.27,.255,.20)),${k},.04);hard(E(q-vec3(.475,.225,.69),vec3(.145,.14,.07)),${c('#8d8795')});
    dome(p,vec2(0,1.21),vec2(.088,.062),.05,INK,.8);mew(p,vec2(0,1.12),.078,.021);
    blush(p,vec2(.52,1.08),.13);eyes(p,vec2(.325,1.385),.082);`; },
  fox: () => { const b = c('#f58440'), w = c('#fff6ea'), k = c('#5d382b'); return `
    float s=U(ER(p-vec3(.86,.62,-.34),-.30,vec3(.27,.52,.26)),E(p-vec3(1.0,1.02,-.34),vec3(.17,.24,.17)),.12);add(s,mix(${b},${w},smoothstep(.98,1.03,p.y+.18*(p.x-1.))),.05);
    add(gum(p),${b},.03);
    add(K(q,vec3(.48,1.64,0),vec3(.66,2.20,-.03),.28,.05),${b},.09);hard(K(q,vec3(.495,1.70,.185),vec3(.635,2.03,.08),.135,.03),${k});
    paint(q,vec2(.43,1.13),.42,vec2(.42,.235),${w},.05);paint(p,vec2(0,1.04),0.,vec2(.26,.20),${w},.06);paint(p,vec2(0,.42),0.,vec2(.44,.36),${w},.05);
    add(E(p-vec3(0,1.12,.55),vec3(.24,.165,.26)),${w},.12);shiny(E(p-vec3(0,1.19,.80),vec3(.095,.072,.07)),INK);line(smile(p.xy-vec2(0,1.13),.115,.95),.021,p,INK);
    ${FEET('.29', '.10', '.60', '.20,.14,.21', k)}
    blush(p,vec2(.54,1.12),.12);eyes(p,vec2(.33,1.40),.082);`; },
  lion: () => { const b = c('#f8c25a'), m = c('#c4682f'), l = c('#fff0d2'); return `
    add(U(bend(p,vec3(.52,.66,-.30),.44,-.3,1.57,.11,.095),bend(p,vec3(1.32,.66,-.30),.36,-2.35,-1.57,.085,.095),.02),${b},.04);add(ER(p-vec3(1.10,1.04,-.29),-.35,vec3(.15,.21,.15)),${m},.03);
    add(E(p-vec3(0,.52,0),vec3(.66,.54,.56)),${b},.03);
    vec3 r=p-vec3(0,1.33,-.06);float n=11.,t=atan(r.x,r.y),z=6.2832/n;t=mod(t+z*.5,z)-z*.5;vec3 w=vec3(length(r.xy)*vec2(sin(t),cos(t)),r.z);
    add(E(w-vec3(0,.66,0),vec3(.29,.27,.29)),${m},.02);add(E(r-vec3(0,0,.02),vec3(.74,.70,.44)),${m},.06);
    add(E(p-vec3(0,1.31,.24),vec3(.62,.55,.50)),${b},.03);add(E(q-vec3(.47,1.80,.24),vec3(.155,.15,.10)),${b},.04);
    add(E(q-vec3(.115,1.135,.68),vec3(.175,.135,.13)),${l},.05);dome(p,vec2(0,1.25),vec2(.095,.062),.05,${c('#7a3b26')},.5);mew(p,vec2(0,1.13),.082,.021);
    paint(p,vec2(0,.42),0.,vec2(.38,.34),${l},.07);${FEET('.33', '.10', '.46', '.22,.14,.24', b)}
    blush(p,vec2(.42,1.15),.12);eyes(p,vec2(.27,1.38),.078);`; },
  monkey: () => { const b = c('#a5683f'), f = c('#fbd7ae'); return `p.x+=.09;q=vec3(abs(p.x),p.yz);
    add(U(U(bend(p,vec3(.62,.60,-.26),.36,-.3,1.57,.11,.095),K(p,vec3(.98,.60,-.26),vec3(.98,.84,-.26),.095,.09),.02),bend(p,vec3(1.135,.84,-.26),.155,-6.0,-1.57,.062,.09),.02),${b},.04);
    add(E(q-vec3(.90,1.32,-.02),vec3(.25,.265,.15)),${b},.05);hard(E(q-vec3(.915,1.32,.085),vec3(.155,.17,.075)),${f});
    add(gum(p),${b},.05);add(K(p,vec3(0,1.88,.06),vec3(.10,2.14,.05),.10,.04),${b},.09);add(K(p,vec3(-.02,1.88,.06),vec3(-.10,2.09,.05),.09,.035),${b},.09);
    paint(q,vec2(.23,1.40),0.,vec2(.31,.32),${f},.04);paint(p,vec2(0,1.12),0.,vec2(.50,.285),${f},.04);paint(p,vec2(0,.46),0.,vec2(.48,.40),${c('#eec091')},.06);
    dome(q,vec2(.05,1.235),vec2(.024,.02),.0,${c('#6b3d28')},0.);line(smile(p.xy-vec2(0,1.21),.19,.95),.023,p,INK);
    ${FEET('.32', '.10', '.56', '.22,.14,.24', f)}
    blush(p,vec2(.46,1.12),.12);eyes(p,vec2(.27,1.40),.082);`; },
  elephant: () => { const b = c('#aebfd8'), i = c('#ffbcc2'); return `p/=.88;q=vec3(abs(p.x),p.yz);
    add(ER(q-vec3(.96,1.42,-.10),-.20,vec3(.42,.47,.17)),${b},.07);hard(ER(q-vec3(.99,1.41,.015),-.20,vec3(.285,.335,.105)),${i});
    ${FEET('.42', '.16', '.18', '.28,.24,.34', b, '.08')}
    add(gum(p),${b},.05);
    float t=U(K(p,vec3(0,1.27,.60),vec3(0,.98,.95),.20,.175),K(p,vec3(0,.98,.95),vec3(.03,.78,1.02),.175,.15),.04);t=U(t,K(p,vec3(.03,.78,1.02),vec3(.23,.76,1.06),.15,.125),.05);add(t,${b},.03);dome(p,vec2(.30,.775),vec2(.055,.065),-.02,${c('#8ea0be')},0.);
    dome(vec3(abs(q.x-.42),q.yz),vec2(.085,.085),vec2(.055,.06),.02,${c('#eef3fb')},0.);
    blush(p,vec2(.47,1.16),.135);eyes(p,vec2(.36,1.38),.080);D*=.88;`; },
  giraffe: () => { const b = c('#fccb52'), s = c('#cf8336'), k = c('#9d5b33'); return `
    add(K(p,vec3(.44,.42,-.2),vec3(.80,.30,-.2),.06,.05),${b},.06);add(E(p-vec3(.84,.26,-.2),vec3(.10,.13,.10)),${k},.03);
    add(U(E(p-vec3(0,.46,0),vec3(.60,.46,.52)),K(p,vec3(0,.55,.02),vec3(0,1.40,.04),.40,.29),.18),${b},.03);
    ${[[-.30, .62, .13, .16], [.34, .50, .15, .13], [-.16, .98, .10, .11], [.17, .86, .11, .13], [-.44, .34, .11, .10], [.12, 1.13, .07, .07]].map(([x, y, a, d]) => `paint(p,vec2(${x},${y}),.3,vec2(${a},${d}),${s},.10);`).join('')}
    add(K(q,vec3(.21,1.98,.04),vec3(.25,2.24,.02),.065,.06),${b},.05);hard(E(q-vec3(.255,2.29,.02),vec3(.105)),${k});
    add(ER(q-vec3(.66,1.90,.02),-1.05,vec3(.13,.25,.10)),${b},.06);hard(ER(q-vec3(.68,1.895,.09),-1.05,vec3(.065,.155,.05)),${c('#ffd9a8')});
    add(E(p-vec3(0,1.66,.10),vec3(.60,.46,.52)),${b},.10);paint(q,vec2(.36,1.98),.4,vec2(.13,.09),${s},.10);
    add(E(p-vec3(0,1.46,.42),vec3(.42,.25,.27)),${c('#ffe9b8')},.09);
    dome(q,vec2(.10,1.535),vec2(.030,.022),.0,${k},0.);line(smile(p.xy-vec2(0,1.50),.13,.95),.021,p,INK);
    ${FEET('.31', '.12', '.42', '.20,.16,.24', k)}
    blush(p,vec2(.47,1.52),.115);eyes(p,vec2(.33,1.74),.080);`; },
  koala: () => { const b = c('#a9b0bd'), l = c('#eef0f3'); return `
    add(E(q-vec3(.80,1.74,-.04),vec3(.40,.38,.20)),${b},.05);hard(E(q-vec3(.81,1.72,.10),vec3(.255,.245,.12)),${c('#ffdcdc')});
    add(U(E(p-vec3(0,.54,0),vec3(.62,.55,.54)),E(p-vec3(0,1.36,.06),vec3(.82,.62,.64)),.12),${b},.05);
    paint(p,vec2(0,.48),0.,vec2(.40,.37),${l},.06);
    add(ER(q-vec3(.60,.68,.26),.42,vec3(.165,.32,.20)),${b},.05);${FEET('.33', '.12', '.36', '.24,.16,.28', b)}
    shiny(E(p-vec3(0,1.32,.70),vec3(.145,.215,.10)),${c('#38323c')});line(smile(p.xy-vec2(0,1.10),.10,1.0),.020,p,INK);
    blush(p,vec2(.52,1.18),.135);eyes(p,vec2(.36,1.42),.078);`; },
  pig: () => { const b = c('#ffb9b4'), d = c('#f79492'); return `
    add(gum(p),${b},.03);
    {vec3 e=q-vec3(.56,1.80,.16);e.xy*=rot(-.62);e.yz*=rot(-.35);add(E(e,vec3(.17,.27,.09)),${d},.05);}
    ${FEET('.38', '.10', '.34', '.22,.17,.26', d)}
    add(E(p-vec3(0,1.15,.66),vec3(.265,.195,.15)),${d},.035);dome(q,vec2(.092,1.16),vec2(.038,.060),-.025,${c('#b54f5b')},0.);
    line(smile(p.xy-vec2(0,.965),.125,.95),.021,p,INK);
    blush(p,vec2(.52,1.12),.14);eyes(p,vec2(.36,1.36),.082);`; },
  penguin: () => { const b = c('#3f4867'), w = c('#fffaf2'), o = c('#ffa733'); return `
    add(gum(p),${b},.03);
    paint(q,vec2(.285,1.34),.1,vec2(.335,.37),${w},.025);paint(p,vec2(0,.68),0.,vec2(.70,.70),${w},.025);
    add(ER(q-vec3(.95,.80,.02),.38,vec3(.15,.48,.30)),${b},.05);
    ${FEET('.33', '.07', '.36', '.25,.10,.32', o)}
    hard(E(p-vec3(0,1.225,.70),vec3(.165,.10,.19)),${o});
    blush(p,vec2(.47,1.15),.13);eyes(p,vec2(.30,1.38),.080);`; },
  frog: () => { const b = c('#86cf74'), w = c('#f3f9d2'); return `
    add(E(q-vec3(.80,.36,-.02),vec3(.38,.36,.44)),${b},.05);add(E(q-vec3(.90,.09,.36),vec3(.26,.10,.26)),${b},.07);
    add(U(E(p-vec3(0,.56,.02),vec3(.72,.56,.58)),E(p-vec3(0,1.18,.08),vec3(.90,.58,.66)),.30),${b},.03);
    paint(p,vec2(0,.50),0.,vec2(.50,.40),${w},.06);
    add(E(q-vec3(.49,1.68,.10),vec3(.29,.29,.27)),${b},.10);
    dome(q,vec2(.49,1.72),vec2(.145,.160),.05,INK,.25);{vec2 h=vec2(p.x-(p.x>0.?.49:-.49)+.050,p.y-1.785);if(length(h)<.046&&p.z>0.){C=vec3(1.);G=.3;}}
    line(smile(p.xy-vec2(0,1.36),.30,.92),.024,p,INK);dome(q,vec2(.065,1.31),vec2(.020,.017),.0,${c('#3d7a3c')},0.);
    ${FEET('.31', '.09', '.60', '.22,.11,.24', b, '.06')}
    blush(p,vec2(.58,1.14),.13);`; },
  turtle: () => { const b = c('#a3d977'), s = c('#4f9a63'), r = c('#f6dfa0'); return `
    float z=E(p-vec3(0,.74,-.26),vec3(.92,.74,.60));add(z,${s},.02);
    {vec3 e=p-vec3(0,.74,-.26);vec2 a=e.xy/vec2(.92,.74);float m=abs(length(a)-.80);C=mix(C,${c('#3f8252')},smoothstep(.035,.018,min(m,abs(sin(atan(a.x,a.y)*4.))*.16*length(a)))*step(.30,length(a)));}
    hard(max(abs(z)-.03,abs(p.z+.02+.02*p.y)-.075)-.02,${r});
    add(E(p-vec3(0,.54,.16),vec3(.60,.52,.50)),${b},.03);paint(p,vec2(0,.48),0.,vec2(.41,.37),${c('#fdf3cf')},.06);
    add(E(p-vec3(0,1.40,.24),vec3(.70,.57,.58)),${b},.10);
    add(ER(q-vec3(.60,.62,.40),.60,vec3(.16,.30,.18)),${b},.06);${FEET('.38', '.12', '.44', '.23,.16,.28', b)}
    line(smile(p.xy-vec2(0,1.32),.15,1.0),.023,p,INK);blush(p,vec2(.48,1.24),.135);eyes(p,vec2(.33,1.44),.082);`; },
  hedgehog: () => { const s = c('#86594a'), f = c('#fbe6c6'), d = c('#e0a26c'); return `
    vec3 e=(p-vec3(0,1.0,-.14))/vec3(1.02,1.0,.80);float l=length(e);vec3 u=e/max(l,.001);
    float a=atan(u.x,u.z),y=asin(clamp(u.y,-1.,1.));float row=floor(y*5.2+.5),off=mod(row,2.)*.5,cnt=max(3.,floor(17.*cos(row/5.2)));
    float cx=fract(a/6.2832*cnt+off)-.5,cy=y*5.2-row;float sp=max(0.,1.-1.9*length(vec2(cx*.95,cy)))*smoothstep(.62,.25,u.z);
    add(E(p-vec3(0,1.0,-.14),vec3(1.02,1.0,.80))-.115*sp,mix(${s},${c('#c08a6c')},smoothstep(.45,1.,sp)),.02);
    add(E(q-vec3(.58,1.55,.42),vec3(.165,.165,.11)),${d},.03);
    add(U(E(p-vec3(0,.62,.34),vec3(.72,.60,.58)),E(p-vec3(0,1.12,.38),vec3(.66,.54,.52)),.25),${f},.03);
    ${FEET('.32', '.08', '.62', '.20,.12,.24', d)}add(ER(q-vec3(.40,.58,.84),.5,vec3(.115,.17,.11)),${d},.03);
    add(E(p-vec3(0,1.05,.80),vec3(.17,.12,.16)),${f},.09);shiny(E(p-vec3(0,1.10,.955),vec3(.085,.066,.06)),INK);line(smile(p.xy-vec2(0,.965),.11,.95),.021,p,INK);
    blush(p,vec2(.43,1.03),.13);eyes(p,vec2(.29,1.24),.080);`; },
  dino: () => { const b = c('#a893e6'), y = c('#ffcf57'); return `vec3 o=p;
    ${[[.02, 2.03, 0, .17], [-.36, 1.94, .50, .17], [-.66, 1.72, .95, .165], [-.80, 1.40, 1.50, .155], [-.70, 1.05, 1.75, .14], [-.70, .76, 1.45, .14], [-.84, .50, .75, .125], [-1.02, .36, .45, .10]].map(([x, yy, a, r]) => `add(ER(o-vec3(${x},${yy},-.10),${a.toFixed(2)},vec3(${(r * 0.72).toFixed(3)},${r},.09)),${y},.02);`).join('')}
    add(U(K(o,vec3(-.30,.40,-.15),vec3(-.80,.24,-.18),.34,.19),K(o,vec3(-.80,.24,-.18),vec3(-1.16,.27,-.18),.19,.07),.06),${b},.06);
    p.xz*=rot(-.34);q=vec3(abs(p.x),p.yz);
    add(U(E(p-vec3(0,.58,0),vec3(.64,.56,.58)),E(p-vec3(0,1.40,.08),vec3(.76,.60,.64)),.16),${b},.05);
    paint(p,vec2(0,.52),0.,vec2(.42,.38),${c('#efe6ff')},.06);
    add(ER(q-vec3(.60,.74,.30),.50,vec3(.135,.26,.16)),${b},.06);${FEET('.35', '.12', '.30', '.25,.17,.34', b)}
    dome(q,vec2(.07,1.40),vec2(.021,.018),.0,${c('#6f59b5')},0.);line(smile(p.xy-vec2(0,1.33),.15,1.0),.023,p,INK);
    blush(p,vec2(.50,1.24),.135);eyes(p,vec2(.35,1.46),.082);`; },
};

module.exports = { names: Object.keys(ANIMALS) };
if (require.main === module) (async () => {
  const size = Number(process.argv[3] || 512);
  const want = (process.argv[2] || 'all') === 'all' ? Object.keys(ANIMALS).filter((n) => !n.startsWith('icon')) : process.argv[2].split(',');
  const out = path.join(__dirname, 'clay');
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ channel: 'msedge', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage();
  await page.setContent('<canvas></canvas>');
  for (const name of want) {
    const t = Date.now();
    const source = `${HEAD}\nvoid animal(vec3 p){vec3 q=vec3(abs(p.x),p.yz);${ANIMALS[name]()}}\n${TAIL}`;
    const data = await page.evaluate(({ source, size }) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const gl = canvas.getContext('webgl2', { premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: false });
      if (!gl) return { error: 'no WebGL2' };
      const make = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : { error: gl.getShaderInfoLog(s) }; };
      const v = make(gl.VERTEX_SHADER, '#version 300 es\nin vec2 a;void main(){gl_Position=vec4(a,0,1);}');
      const f = make(gl.FRAGMENT_SHADER, source);
      if (f.error) return f;
      const pr = gl.createProgram(); gl.attachShader(pr, v); gl.attachShader(pr, f); gl.bindAttribLocation(pr, 0, 'a'); gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return { error: gl.getProgramInfoLog(pr) };
      gl.useProgram(pr); gl.uniform1f(gl.getUniformLocation(pr, 'N'), size);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.viewport(0, 0, size, size); gl.enable(gl.SCISSOR_TEST);
      const tile = 64;
      for (let y = 0; y < size; y += tile) for (let x = 0; x < size; x += tile) { gl.scissor(x, y, tile, tile); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.finish(); }
      const url = canvas.toDataURL('image/png');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return { url };
    }, { source, size });
    if (data.error) { console.log(name, 'FAILED', data.error.slice(0, 700)); continue; }
    fs.writeFileSync(path.join(out, `${name}.png`), Buffer.from(data.url.split(',')[1], 'base64'));
    console.log(name, `${((Date.now() - t) / 1000).toFixed(1)}s`);
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
