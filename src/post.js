import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
export function makePost(renderer, scene, camera, lite) {
  const rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: lite ? 2 : 4 }), c = new EffectComposer(renderer, rt); c.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(16, 16), .34, .75, 1.1); c.addPass(bloom); c.addPass(new OutputPass());
  const grade = new ShaderPass({ uniforms: { tDiffuse: { value: null }, t: { value: 0 }, hurt: { value: 0 }, low: { value: 0 }, white: { value: 0 }, black: { value: 0 }, ca: { value: 0 }, res: { value: new THREE.Vector2(1, 1) } },
    vertexShader: `varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }`,
    fragmentShader: `varying vec2 u; uniform sampler2D tDiffuse; uniform float t,hurt,low,white,black,ca; uniform vec2 res;
      float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      void main(){ vec2 d=u-.5; float r2=dot(d*vec2(1.,.8),d*vec2(1.,.8)); vec2 o=d*r2*(.006+ca*.05); vec3 c=vec3(texture2D(tDiffuse,u-o).r,texture2D(tDiffuse,u).g,texture2D(tDiffuse,u+o).b);
      float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,.93-low*.7); c=mix(c,c*vec3(.93,1.,1.07)+vec3(.0,.003,.007),1.-smoothstep(0.,.45,l)); c=mix(c,c*vec3(1.04,1.,.94),smoothstep(.4,.9,l)); c=mix(c,c*c*(3.-2.*c),.22);
      c*=1.-smoothstep(.08,.52,r2)*.72; float e=smoothstep(.06,.34,r2); c=mix(c,vec3(.32,.015,.01)*(.35+l),e*(hurt*.75+low*(.35+.15*sin(t*5.)))); c+=(h(gl_FragCoord.xy+fract(t)*vec2(311.,173.))-.5)*.036*(1.-l*.6);
      c=mix(c,vec3(1.),white); c*=1.-black; gl_FragColor=vec4(c,1.); }` }); c.addPass(grade);
  return { u: grade.uniforms, render: (dt) => c.render(dt), size(w, h, pr) { c.setPixelRatio(pr); c.setSize(w, h); bloom.setSize(w * pr / (lite ? 3 : 2), h * pr / (lite ? 3 : 2)); } };
}
