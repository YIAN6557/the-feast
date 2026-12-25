// 张嘴接老鼠：下巴往下拉、嘴洞、粉色口腔、舌头、小尖牙、鼓腮帮子。全在身体那张皮的着色器里算，没有另贴一张嘴，所以没有接缝。
// 嘴自己的坐标：原点在上唇中间最靠前的地方，+x 猫的右边，+y 上，+z 朝前；单位 1 = 猫高
import * as THREE from 'three';
export const MOUTH = {
  orange: { o: [0.4850, 0.4670, 0.0265], yaw: 0, W: 0.080, H: 0.128, cheek: [0.078, -0.012, -0.055], lip: '#8a4a3c' },
  black: { o: [0.4500, 0.6640, -0.0830], yaw: 41, W: 0.076, H: 0.132, cheek: [0.066, -0.014, -0.055], lip: '#2a1716' },
};
export function mouthUniforms(id) {
  const D = MOUTH[id], a = D.yaw * Math.PI / 180, f = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)), r = new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), F = new THREE.Matrix4().makeBasis(r, new THREE.Vector3(0, 1, 0), f).setPosition(...D.o);
  return { D, F, Fi: F.clone().invert(), U: { uMk: { value: new THREE.Matrix4() }, uMi: { value: new THREE.Matrix3() }, uMo: { value: new THREE.Vector4(0, 0, D.W, D.H) }, uMc: { value: new THREE.Vector3(0, 0, 1) }, uHd: { value: 0 }, uCh: { value: new THREE.Vector3(...D.cheek) }, uLip: { value: new THREE.Color(D.lip) } } };
}
const LIP = `
uniform vec4 uMo; varying vec3 vMo;
float mW(){ return uMo.z*(.45+.55*uMo.x); }
float lipU(float x){ float k=min(1.,abs(x)/.060); return .003-.021*k*k; }`;
export const MOUTH_VERT_HEAD = LIP + `
uniform mat4 uMk; uniform mat3 uMi; uniform float uHd; uniform vec3 uCh;`;
export const MOUTH_VERT = `
vMo=vec3(0.,0.,-9.); if(uMo.x+abs(uMo.y)>.001){ float hw=dot(skinWeight,vec4(equal(skinIndex,vec4(uHd)))); vec3 p0=(uMk*vec4(position,1.)).xyz, p=p0; float W=mW(), H=uMo.w*uMo.x, dn=lipU(p.x)-p.y, q=max(0.,1.-p.x*p.x/(W*W));
  float dr=H*mix(sqrt(q),exp(-p.x*p.x/(W*W*1.5)),smoothstep(.008,.045,dn))*smoothstep(-.003,.009,dn)*smoothstep(-.20,-.06,p.z)*smoothstep(.20,.11,dn)*hw; p.y-=dr; p.z-=dr*.22*smoothstep(0.,.05,dn);
  p.y+=.010*uMo.x*hw*smoothstep(-.005,-.03,dn)*smoothstep(-.10,-.03,dn)*smoothstep(-.10,0.,p.z);
  for(int i=0;i<2;i++){ vec3 c=uCh*vec3(i==0?1.:-1.,1.,1.), d=p0-c; float g=exp(-dot(d,d)/(.062*.062))*hw*uMo.y; vec3 n=normalize(p0-c*vec3(.35,1.,1.)+vec3(0.,0.,.075)); p+=n*g*.052; }
  transformed+=uMi*(p-p0); if(hw>.5) vMo=p; }`;
export const MOUTH_FRAG_HEAD = LIP + `
uniform vec3 uMc, uLip;
float mEl(vec3 p, vec3 r){ float a=length(p/r), b=length(p/(r*r)); return a*(a-1.)/max(b,1e-5); }
vec2 mMap(vec3 p, float W, float H){ // x 距离，y 是什么：0 口腔 1 舌头 2 牙
  float yt=.003, o=uMo.x; vec2 r=vec2(-mEl(p-vec3(0.,yt-H*.50,-.055),vec3(W*1.10,H*.56+.006,.135)),0.);
  vec3 t=p-vec3(0.,yt-H*.90+.012,-.050); t.y-=.35*t.z*step(t.z,0.)*-.35; float to=mEl(t,vec3(W*.66,.022+.006*o,.074))+.0030*exp(-t.x*t.x/.00006); if(to<r.x) r=vec2(to,1.);
  vec3 f=vec3(abs(p.x)-W*.50,p.y-lipU(W*.5)-.004,p.z+.016); float h=clamp(-f.y/.022,0.,1.), fa=max(length(f.xz-vec2(0.,-.006*h*h))-.0088*sqrt(1.-h*h),-f.y-.022)*.75; if(fa<r.x) r=vec2(fa,2.); return r; }`;
export const MOUTH_FRAG = `
if(uMo.x>.01&&vMo.z>-.12){ float W=mW(), H=uMo.w*uMo.x, dU=lipU(vMo.x)-vMo.y, g=1.-length(vec2(vMo.x/W,dU/H)), ins=min(dU,g*min(W,H)), aa=max(fwidth(ins)*.75,1e-5);
  float ml=clamp(dot(reflectedLight.directDiffuse+reflectedLight.indirectDiffuse,vec3(.33))/max(.05,dot(diffuseColor.rgb,vec3(.33))),.22,1.);
  outgoingLight=mix(outgoingLight,uLip*ml,.85*smoothstep(-.0075,-.0015,ins)*smoothstep(.02,.2,uMo.x));
  if(ins>-aa){ vec3 rd=normalize(vMo-uMc), p=vMo; float s=0.; vec2 m; for(int i=0;i<26;i++){ m=mMap(p,W,H); if(m.x<.0006||s>.3) break; float st=max(m.x,.0008); p+=rd*st; s+=st; }
    vec2 e=vec2(.0015,0.); vec3 n=normalize(vec3(mMap(p+e.xyy,W,H).x-mMap(p-e.xyy,W,H).x,mMap(p+e.yxy,W,H).x-mMap(p-e.yxy,W,H).x,mMap(p+e.yyx,W,H).x-mMap(p-e.yyx,W,H).x)+1e-6);
    float dp=smoothstep(.0,.15,-p.z), l=.42+.58*max(0.,dot(n,normalize(vec3(.15,.75,.65)))); vec3 c=m.y<.5?mix(vec3(.92,.38,.40),vec3(.20,.035,.045),dp):m.y<1.5?mix(vec3(1.,.46,.49),vec3(.55,.14,.17),dp):vec3(1.,.96,.86); if(m.y>.5&&m.y<1.5) l+=.25*pow(max(0.,dot(reflect(rd,n),normalize(vec3(.1,.8,.6)))),12.); if(m.y>1.5) l=.65+.45*l;
    outgoingLight=mix(outgoingLight,c*l*ml*1.15,smoothstep(-aa,aa,ins)); } }`;
