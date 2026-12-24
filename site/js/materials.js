// Physically based materials with a little extra knowledge: walls know where
// their eaves are, snow knows it sparkles, rock knows where snow can rest.
import * as THREE from 'three';
import { makeSurfaces, firSpray } from './textures.js';

export const GLSL_NOISE = /* glsl */`
  float hash2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
  float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(hash2(i),hash2(i+vec2(1,0)),f.x),mix(hash2(i+vec2(0,1)),hash2(i+vec2(1,1)),f.x),f.y); }
  float fbm2(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*vnoise(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }`;

// Nine street lanterns, worked out in the shader: cheaper than nine real lights,
// and nothing on the quay is left in the dark. town.js fills in where they hang.
export const LAMPS = { value: Array.from({ length: 9 }, () => new THREE.Vector3(0, -99, 0)) };
export const GLOW = { at: { value: Array.from({ length: 7 }, () => new THREE.Vector3()) }, color: { value: Array.from({ length: 7 }, () => new THREE.Color(0)) } };
const LAMPLIGHT = /* glsl */`{ vec3 sum=vec3(0.), wn=inverseTransformDirection(normal,viewMatrix);
  if(vW.y<14.&&vW.z>-14.) for(int i=0;i<9;i++){ vec3 l=uLamps[i]-vW; float d2=dot(l,l); if(d2<130.) sum+=max(0.,dot(wn,l)/sqrt(d2)*.82+.18)*smoothstep(130.,30.,d2)/(1.1+d2); }
  sum*=vec3(1.,.60,.29)*5.2;
  if(vW.y<20.&&vW.z>-18.) for(int i=0;i<7;i++){ vec3 l=uGlow[i]-vW; float d2=dot(l,l), k=max(0.,1.-d2*d2/(i==6?331776.:83521.)); if(k>0.) sum+=uGlowC[i]*max(0.,dot(wn,l))/sqrt(d2)*pow(d2,-.8)*k*k; }
  outgoingLight+=diffuseColor.rgb*sum; }`;

function extend(mat, { vDecl = '', v = '', fDecl = '', color = '', normal = '' }) {
  mat.onBeforeCompile = (s) => {
    s.uniforms.uLamps = LAMPS; s.uniforms.uGlow = GLOW.at; s.uniforms.uGlowC = GLOW.color;
    s.vertexShader = `varying vec3 vW; ${vDecl}\n` + s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 w4=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        w4=instanceMatrix*w4;
      #endif
      vW=(modelMatrix*w4).xyz; } ${v}`);
    s.fragmentShader = `varying vec3 vW; uniform vec3 uLamps[9],uGlow[7],uGlowC[7]; ${fDecl}\n${GLSL_NOISE}\n` + s.fragmentShader
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${color}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${normal}`)
      .replace('#include <opaque_fragment>', `${LAMPLIGHT}\n#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => vDecl + v + color + normal;
  return mat;
}

export function makeMaterials() {
  const s = makeSurfaces();
  const std = (set, o = {}) => new THREE.MeshStandardMaterial({ ...set, vertexColors: true, envMapIntensity: 0.55, ...o });
  // lp: position on the house. hp: half width, eave height, gable rise, unused.
  const wall = (set) => extend(std(set, { normalScale: new THREE.Vector2(1.1, 1.1) }), {
    vDecl: 'attribute vec3 lp; attribute vec3 hp; varying vec3 vL; varying vec3 vH;', v: 'vL=lp; vH=hp;', fDecl: 'varying vec3 vL; varying vec3 vH;',
    color: `{ float slope=vH.z/vH.x, eave=(vH.y+vH.z-vL.y-abs(vL.x)*slope)/sqrt(1.+slope*slope);
      float occ=mix(.32,1.,smoothstep(.12,1.1,eave))*mix(.62,1.,smoothstep(.2,1.5,vL.y));
      if(vL.z<-.35) occ*=mix(.5,1.,smoothstep(0.,3.,vL.y-vH.y+3.));
      float run=fbm2(vec2(vL.x*7.+vH.y*9.,vL.y*.5)), damp=smoothstep(1.4,.3,vL.y+run*.8);
      diffuseColor.rgb*=occ*mix(1.,.72+run*.5,.8);
      diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.55,.56,.52),damp*.7);
      float frost=smoothstep(.70,.95,fbm2(vL.xy*9.+vH.y*31.)*.75+smoothstep(.85,.2,vL.y)*.55);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.68,.75),frost*.75); roughnessFactor=mix(roughnessFactor,.95,frost); }`,
  });
  const snow = extend(std(s.snow, { normalScale: new THREE.Vector2(0.75, 0.75), envMapIntensity: 0.8 }), {
    color: `{ float n=fbm2(vW.xz*.9); diffuseColor.rgb*=mix(vec3(.80,.86,.95),vec3(1.),n*1.3);
      vec2 g=floor(vW.xz*70.+vW.y*31.); float id=hash2(g), d=distance(vW,cameraPosition);   // a few crystals catch the light
      float tw=step(.9965,id)*step(.5,fract(id*917.+dot(normalize(cameraPosition-vW),vec3(31.,17.,23.))));
      diffuseColor.rgb+=tw*3.*smoothstep(34.,12.,d); }`,
  });
  // The square is trodden: footprints, slush and grit where people walk.
  const ground = extend(std(s.snow, { normalScale: new THREE.Vector2(1.5, 1.5), envMapIntensity: 0.8 }), {
    color: `{ float n=fbm2(vW.xz*1.1), walk=smoothstep(.42,.62,fbm2(vW.xz*vec2(.35,.8)+4.));
      float steps=smoothstep(.55,.75,vnoise(vW.xz*vec2(7.,4.5)))*walk;
      diffuseColor.rgb*=mix(vec3(.86,.9,.97),vec3(1.),n)*mix(1.,.60,walk*.6)*mix(1.,.66,steps);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.30,.27,.24),walk*smoothstep(.55,.75,fbm2(vW.xz*3.))*.45); roughnessFactor*=mix(1.,.62,walk); }`,
    normal: `{ float h0=vnoise(vW.xz*vec2(7.,4.5)); vec3 dx=dFdx(vW),dy=dFdy(vW); float hx=dFdx(h0),hy=dFdy(h0);
      vec3 grad=(hx*dx/max(dot(dx,dx),1e-6)+hy*dy/max(dot(dy,dy),1e-6))*.045*smoothstep(45.,15.,distance(vW,cameraPosition));
      normal=normalize(normal-(viewMatrix*vec4(clamp(grad,-.5,.5),0.)).xyz); }`,
  });
  const land = extend(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, envMapIntensity: 0.5 }), {
    color: `{ vec3 fn=normalize(cross(dFdx(vW),dFdy(vW))); if(fn.y<0.) fn=-fn;
      float n=fbm2(vW.xz*.55+vW.y*.35), f=fbm2(vec2(vW.x*1.4+vW.z*.6,vW.y*2.6));
      float snowy=smoothstep(.40,.60,fn.y+(n-.5)*.45+(f-.5)*.3);
      vec3 rock=mix(vec3(.035,.042,.05),vec3(.14,.15,.16),f*f*1.8);
      diffuseColor.rgb=mix(rock,vec3(.62,.69,.80)*(.78+.4*n),snowy); }`,
    normal: `{ float h0=fbm2(vW.xz*.8+vW.y*.5); vec3 dx=dFdx(vW),dy=dFdy(vW);
      vec3 grad=(dFdx(h0)*dx/max(dot(dx,dx),1e-5)+dFdy(h0)*dy/max(dot(dy,dy),1e-5))*.75;
      normal=normalize(normal-(viewMatrix*vec4(clamp(grad,-.8,.8),0.)).xyz); }`,
  });
  const spray = firSpray();
  const fir = (snowiness) => {
    const m = extend(new THREE.MeshStandardMaterial({ map: spray, alphaTest: 0.32, side: THREE.DoubleSide, roughness: 0.85, envMapIntensity: 0.5 }), {
      vDecl: 'varying vec3 vK; varying vec2 vS;', v: 'vK=position; vS=uv;', fDecl: 'varying vec3 vK; varying vec2 vS;',
      color: `{ diffuseColor.a*=1.+.25*max(0.,.5*log2(max(dot(dFdx(vS*512.),dFdx(vS*512.)),1.)));
        float load=fbm2(vW.xz*2.6+vW.y*1.7), spine=1.-abs(vS.x-.5)*1.5;
        float s=smoothstep(${(0.78 - snowiness * 0.5).toFixed(2)},${(0.98 - snowiness * 0.5).toFixed(2)},load*spine+vnoise(vS*vec2(70.,46.)+vW.xz*3.)*.24)*(gl_FrontFacing?1.:.12);
        float tip=smoothstep(.0,1.,vS.y); diffuseColor.rgb*=(.10+1.25*tip*tip)*(gl_FrontFacing?1.:.35); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.50,.56,.64)*(.35+.65*tip),s); }`,
    });
    m.color.set(0xb9c9b4);
    return m;
  };
  const wool = extend(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, envMapIntensity: 0.4 }), {
    vDecl: 'attribute vec4 face; attribute vec3 dye; varying vec3 vK,vDye; varying vec4 vF;', v: 'vK=position; vF=face; vDye=dye;', fDecl: 'varying vec3 vK,vDye; varying vec4 vF;',
    color: `{ if(vF.x>6.) diffuseColor.rgb*=vDye; float knit=vnoise(vec2(vK.x+vK.z,vK.y)*150.); diffuseColor.rgb*=.80+.34*knit; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.7,.76,.84),smoothstep(.60,.85,vnoise(vK.xz*190.))*smoothstep(.80,.97,dot(normalize(vNormal),normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz)))*step(1.2,vK.y)*step(2.,vF.x)*.22);
      if(abs(vF.x-5.)<.4) diffuseColor.rgb*=.55+.9*vnoise(vec2(atan(vK.x,vK.z)*70.,vK.y*22.))*(.6+.8*vnoise(vec2(atan(vK.x,vK.z)*210.,vK.y*30.)));   // hair
      if(vF.x<2.&&vK.z>.0){                                       // skin, eyes, brows and lips, laid over the sculpted face
        vec2 f=vec2(abs(vF.x),vF.y), e=f-vec2(.032,.0085); vec3 skin=diffuseColor.rgb/(.80+.34*knit);
        skin*=.93+.14*vnoise(vF.xy*190.)+.08*(vnoise(vF.xy*60.)-.5);
        float flush=exp(-dot((f-vec2(.043,-.024))*vec2(1.,1.3),(f-vec2(.043,-.024))*vec2(1.,1.3))*2600.)*.55+exp(-dot(f-vec2(0.,-.027),f-vec2(0.,-.027))*9000.)*.7;
        skin*=mix(vec3(1.),vec3(1.12,.80,.76),flush);
        skin*=1.-.28*exp(-dot(e*vec2(.75,1.),e*vec2(.75,1.))*5500.);                                                                              // soft shade round the eye
        float jawline=smoothstep(-.034,-.05,f.y)+smoothstep(.034,.05,f.x)*smoothstep(.0,-.02,f.y); skin=mix(skin,skin*vec3(.60,.62,.68),vF.w*min(1.,jawline)*(.45+.55*vnoise(vF.xy*900.)));
        vec2 b=f-vec2(.032,.0285+.0035*smoothstep(.018,.034,f.x)-.006*smoothstep(.038,.052,f.x)); float hairs=.55+.6*vnoise(vec2(f.x*900.+f.y*700.,f.y*260.));
        skin*=1.-.72*smoothstep(.0044-.055*max(b.x,0.),.0008,abs(b.y))*smoothstep(.0205,.0150,abs(b.x))*hairs;
        f.y-=6.5*f.x*f.x*smoothstep(-.036,-.044,f.y);                                                                                             // a hint of a smile
        float bow=.0016*exp(-pow((f.x-.006)/.005,2.)), top=-.0492+bow-3.7*f.x*f.x*2.2, low=-.0692+f.x*f.x*19., lip=smoothstep(-.0004,.0012,top-f.y)*smoothstep(-.0004,.0014,f.y-low)*smoothstep(.0242,.0215,f.x);
        skin=mix(skin,skin*vec3(.86,.54,.52),lip*.8); skin*=1.-.55*smoothstep(.0014,.0003,abs(f.y+.0585))*smoothstep(.0245,.021,f.x);
        float rough=mix(.62,.42,lip);
        float slit=length(vec2(e.x/.0142,(e.y-e.x*.08)/(e.y>0.?.0056:.0047)));
        skin*=1.-.7*smoothstep(.34,.0,abs(slit-1.05))*smoothstep(-.001,.0012,e.y); skin*=1.-.3*smoothstep(.2,.0,abs(slit-1.05));                  // lashes
        if(slit<1.){ vec2 g=vec2(vF.x-sign(vF.x)*.032,vF.y-.0091); float r=length(g);
          vec3 iris=mix(vec3(.045,.018,.007),mix(vec3(.07,.075,.03),vec3(.09,.15,.21),smoothstep(.5,.9,vF.z)),smoothstep(.1,.4,vF.z))*(.6+.9*vnoise(vec2(atan(g.y,g.x)*6.,r*500.)));
          vec3 ball=mix(vec3(.46,.42,.39),vec3(.40,.20,.17),smoothstep(.009,.014,abs(e.x))*.5);
          ball=mix(ball,iris,smoothstep(.0061,.0056,r)); ball*=1.-.6*smoothstep(.0011,.0,abs(r-.0058)); ball=mix(ball,vec3(.004),smoothstep(.0027,.0022,r));
          ball*=mix(.45,1.,smoothstep(1.,.45,slit+max(0.,e.y)*60.));                                                                              // lid shadow
          ball+=vec3(.9,.82,.7)*smoothstep(.0013,.0006,length(g-vec2(-.0018,.0022)));
          skin=mix(ball,skin,smoothstep(.93,1.,slit)); rough=.15; }
        diffuseColor.rgb=skin; roughnessFactor=rough; }
      if(vK.y<1.36&&vK.y>.5){ if(vK.z<0.) diffuseColor.rgb*=1.-.45*smoothstep(.006,.002,abs(vK.x));            // back seam
        else { diffuseColor.rgb*=1.-.4*smoothstep(.006,.002,abs(vK.x+.045)); vec2 b=vec2(vK.x+.012,mod(vK.y,.13)-.065); if(vK.y>.85&&vK.z>.09) diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.03,.022,.015),smoothstep(.013,.010,length(b))); } } }`,
  });
  return {
    board: wall(s.board), clap: wall(s.clap), trim: extend(std(s.trim), {}), wood: extend(std(s.wood), {}), stone: extend(std(s.stone, { normalScale: new THREE.Vector2(1.6, 1.6) }), {}), brick: extend(std(s.brick), {}),
    bark: std(s.bark), snow, ground, land, fir: fir(0.42), pine: fir(0.62), wool,
    iron: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.75, envMapIntensity: 1 }),
    ice: new THREE.MeshStandardMaterial({ color: 0xc7dcec, roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.62, envMapIntensity: 3 }),
    glow: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 1.75, 0.6) }),
  };
}

// A lit room seen through old glass. The view ray is traced into a box behind
// the pane, so walls and furniture shift as you move.
export function windowMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: `attribute float lit; attribute float seed; attribute vec2 dims;
      varying float vLit; varying float vSeed; varying vec2 vUv; varying vec2 vDims; varying vec3 vRay; varying vec3 vWN; varying vec3 vWV;
      void main(){ vLit=lit; vSeed=seed; vUv=uv; vDims=dims; mat4 M=modelMatrix*instanceMatrix; vec4 w=M*vec4(position,1.);
        vec3 X=normalize(M[0].xyz),Y=normalize(M[1].xyz),Z=normalize(M[2].xyz), v=w.xyz-cameraPosition;
        vRay=vec3(dot(v,X),dot(v,Y),dot(v,Z)); vWN=Z; vWV=v; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `varying float vLit; varying float vSeed; varying vec2 vUv; varying vec2 vDims; varying vec3 vRay; varying vec3 vWN; varying vec3 vWV; ${GLSL_NOISE}
      float h1(float n){ return fract(sin(vSeed*91.7+n*37.3)*4375.5); }
      void main(){
        vec2 p=(vUv-.5)*vDims; vec3 r=normalize(vRay);
        // room: 2.6 wide, 2.4 high, 2.8 deep, the window a little off centre
        vec3 o=vec3(p.x+(h1(1.)-.5)*.9,p.y-.12,0.), lo=vec3(-1.3,-1.15,-2.8), hi=vec3(1.3,1.25,0.);
        vec3 t=(mix(lo,hi,step(0.,r))-o)/r; t.z=r.z<0.?(lo.z-o.z)/r.z:1e3;
        float d=min(t.x,min(t.y,t.z)); vec3 q=o+r*d;
        vec3 wallc=mix(vec3(.80,.60,.38),mix(vec3(.55,.62,.50),vec3(.72,.42,.32),step(.66,h1(2.))),step(.45,h1(2.)));
        vec3 lamp=vec3((h1(3.)-.5)*1.3,.55,-1.5);
        float fall=1./(.35+1.5*dot(q-lamp,q-lamp));
        vec3 c=wallc;
        if(d==t.z){ vec2 a=q.xy-vec2((h1(4.)-.5)*1.5,.12); vec2 b=abs(a)-vec2(.28,.2);                     // picture
          float fr=step(max(b.x,b.y),.0); c=mix(c,vec3(.10,.06,.04),fr); c=mix(c,vec3(.45,.42,.34)*(.4+vnoise(a*14.+vSeed*9.)),step(max(b.x,b.y),-.035));
          float sx=q.x-(h1(5.)-.5)*1.8; float shelf=step(abs(sx),.42)*step(q.y,.55)*step(-1.1,q.y);          // bookcase
          if(h1(6.)>.45&&shelf>.5){ float rr=fract((q.y+1.1)*3.); c=mix(vec3(.16,.08,.04),vec3(.5,.25,.15)*(.35+hash2(floor(vec2(sx*26.,(q.y+1.1)*3.)))),step(.14,rr)*step(rr,.62+.3*hash2(floor(vec2(sx*26.,3.))))); }
          c*=q.y<-.45?.72:1.; }
        else if(d==t.y) c=q.y<0.?vec3(.30,.17,.09)*(.7+.5*vnoise(q.xz*vec2(12.,2.))):vec3(.85,.78,.66);
        c*=vec3(1.,.66,.32)*fall*1.15;
        c+=vec3(1.,.62,.25)*.55*exp(-9.*length((o+r*max(0.,dot(lamp-o,r))-lamp)*vec3(1.,1.2,1.)))*step(0.,dot(lamp-o,r))*2.2;  // the lamp itself
        // curtains hang just inside the glass, lit from behind
        vec2 k=p+r.xy/max(-r.z,.2)*.10; float hw=vDims.x*.5, drape=hw*(.52+.26*h1(7.))+.07*sin(k.y*2.4+vSeed*6.)*(1.-(k.y/vDims.y+.5));
        float cur=smoothstep(drape-.012,drape+.012,abs(k.x));
        float pel=smoothstep(.02,.0,vDims.y*.5-.17-k.y-.025*sin(k.x*34.));
        float fold=.55+.45*sin(k.x*70.+sin(k.y*3.)*1.5);
        c=mix(c,mix(vec3(.95,.70,.42),vec3(.90,.42,.24),step(.6,h1(8.)))*(.16+.13*fold)*(1.1-.35*p.y),max(cur,pel)*.93);
        // a candle bridge on the sill: seven flames on an arch
        if(h1(9.)>.42&&vDims.y>1.){ vec2 s=p+r.xy/max(-r.z,.2)*.07-vec2(0.,-vDims.y*.5+.06);
          float arch=abs(length(s*vec2(1.,.92))-.235); float base=step(abs(s.x),.26)*step(abs(s.y),.022);
          float dark=max(step(arch,.011)*step(0.,s.y),base); vec3 fl=vec3(0.);
          for(int i=-3;i<=3;i++){ float x=float(i)*.074, y=.255*sqrt(max(0.,1.-x*x/.058)); float bar=step(abs(s.x-x),.0075)*step(0.,s.y)*step(s.y,y+.05); dark=max(dark,bar);
            vec2 e=(s-vec2(x,y+.078))*vec2(1.5,1.); fl+=vec3(1.,.66,.28)*(exp(-dot(e,e)*3600.)*2.6+exp(-dot(e,e)*260.)*.16); }
          c=mix(c,vec3(.03,.015,.008),dark); c+=fl*.8; }
        c*=.15+vLit*2.2;
        // the pane: wavy reflection of a cold sky, frost creeping in from the corners
        vec3 n=normalize(vWN+vec3(vnoise(p*5.+vSeed*20.)-.5,vnoise(p*4.+vSeed*31.)-.5,0.)*.07), R=reflect(normalize(vWV),n);
        float F=.05+.6*pow(1.-max(0.,-dot(normalize(vWV),n)),4.);
        vec3 skyc=mix(vec3(.012,.018,.026),vec3(.03,.06,.085),smoothstep(-.1,.5,R.y));
        c=c*(1.-F)+skyc*(F*2.4+.12);
        vec2 e=vDims*.5-abs(p); float fr=smoothstep(.34,.0,length(max(vec2(.30)-e,0.))<.001?1.:.42-length(max(vec2(.30)-e,0.)))*fbm2(p*22.);
        fr=smoothstep(.10,.55,fr*1.2)*.6; c=mix(c,c*.5+vec3(.05,.065,.08)+vec3(.20,.13,.07)*vLit,fr);
        gl_FragColor=vec4(c,1.);
      }`,
  });
}
