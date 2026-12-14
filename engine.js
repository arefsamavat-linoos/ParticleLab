// description: [ui, logic] Samples images into point clouds and renders particle transitions with Three.js.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export const defaults = {count:200000,size:1.4,depth:0.65,drift:0.012,shed:0.1,fall:1.3,scatter:2.2,duration:5,hold:2,cameraMotion:0.2,cameraMode:'orbit',mono:false,background:'#080a0e'};
export function random(seed=42){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}

export async function readPixels(url){
  const image = new Image(); image.src=url; await image.decode();
  const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0);
  return {width:image.width,height:image.height,data:ctx.getImageData(0,0,image.width,image.height).data};
}

// Seeded stratified sampling keeps silhouettes, image detail and identical counts.
export function sampleImage(color,depth,count,seed){
  const rng=random(seed), valid=[];const w=color.width,h=color.height;
  for(let i=0;i<w*h;i++)if(color.data[i*4+3]>40)valid.push(i);
  if(!valid.length)throw Error('Image has no visible foreground');
  const positions=new Float32Array(count*3),colors=new Float32Array(count*3);
  const scale=3/Math.max(w,h);const c=new THREE.Color();
  for(let i=0;i<count;i++){
    const pixel=valid[Math.min(valid.length-1,Math.floor((i+rng())/count*valid.length))];
    const x=pixel%w,y=Math.floor(pixel/w),j=i*3,k=pixel*4;
    positions[j]=(x+rng()-.5-w/2)*scale;positions[j+1]=-(y+rng()-.5-h/2)*scale;
    positions[j+2]=depth.data[k]/255-.5;
    c.setRGB(color.data[k]/255,color.data[k+1]/255,color.data[k+2]/255,THREE.SRGBColorSpace);
    colors.set([c.r,c.g,c.b],j);
  }
  return {positions,colors};
}

export function sampleForm(count,kind){
  const rng=random(77+kind),positions=new Float32Array(count*3),colors=new Float32Array(count*3);
  for(let i=0;i<count;i++){
    const u=rng()*Math.PI*2,v=Math.acos(2*rng()-1),j=i*3;
    let x,y,z;
    if(kind===0){const r=.85+.15*Math.cos(5*u)*Math.sin(v)**3;x=r*Math.sin(v)*Math.cos(u);y=1.45*r*Math.cos(v);z=r*Math.sin(v)*Math.sin(u);}
    else{const b=rng()*Math.PI*2,r=.85+.3*Math.cos(b);x=r*Math.cos(u);y=r*Math.sin(u);z=.3*Math.sin(b);}
    positions.set([x,y,z],j);
    const shade=.6+.4*Math.max(0,(z+.6)/1.6);colors.set(kind===0?[shade*.9,shade*.72,shade*.5]:[shade*.45,shade*.75,shade*.9],j);
  }return {positions,colors};
}

const vertex=`
attribute vec3 target;attribute vec3 colorA;attribute vec3 colorB;attribute vec4 seed;
uniform float uTime,uProgress,uDepth,uSize,uDpr,uScatter,uDrift,uShed,uFall,uMono;
varying vec3 vColor;varying float vAlpha;
void main(){
 float t=smoothstep(0.,1.,clamp((uProgress-seed.w*.16)/.84,0.,1.));
 float envelope=sin(t*3.14159265);
 vec3 a=position,b=target;a.z*=uDepth;b.z*=uDepth;
 vec3 p=mix(a,b,t);
 vec3 cloud=seed.xyz*uScatter;
 cloud.x+=sin(seed.y*5.+t*6.283)*.35*uScatter;
 cloud.z+=cos(seed.x*6.+t*6.283)*.35*uScatter;
 p=mix(p,cloud,pow(envelope,.8));
 p+=uDrift*vec3(sin(uTime*.7+seed.x*25.),cos(uTime*.8+seed.y*23.),sin(uTime+seed.z*21.));
 float shed=step(seed.w,uShed);float life=fract(uTime*.16+seed.x*.8+seed.z);
 float travel=smoothstep(.1,1.,life)*shed;
 p.y-=travel*uFall;p.x+=sin(life*5.+seed.y*12.)*travel*.4;p.z+=travel*seed.z*.9;
 vAlpha=mix(1.,(1.-smoothstep(.72,1.,life))*.75,shed);
 vec3 rgb=mix(colorA,colorB,t);float gray=dot(rgb,vec3(.2126,.7152,.0722));vColor=mix(rgb,vec3(gray),uMono);
 vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
 gl_PointSize=clamp(uSize*uDpr*4.5/max(.2,-mv.z),.6,14.);
}`;
const fragment=`varying vec3 vColor;varying float vAlpha;void main(){float r=length(gl_PointCoord-.5);if(r>.5)discard;float a=(1.-smoothstep(.32,.5,r))*vAlpha;if(a<.04)discard;gl_FragColor=vec4(vColor,a);#include <tonemapping_fragment>
#include <colorspace_fragment>
}`.replace(';#include',';\n#include');

export class ParticleEngine{
 constructor(element){
  this.element=element;this.settings={...defaults};this.scene=new THREE.Scene();
  this.renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,preserveDrawingBuffer:true});
  this.renderer.setPixelRatio(Math.min(devicePixelRatio,2));this.renderer.setClearColor(defaults.background);
  element.appendChild(this.renderer.domElement);this.camera=new THREE.PerspectiveCamera(38,1,.05,100);this.camera.position.set(0,0,5.6);
  this.controls=new OrbitControls(this.camera,this.renderer.domElement);this.controls.enableDamping=true;
  this.controls.minDistance=1;this.controls.maxDistance=15;
  this.uniforms={};for(const name of ['Time','Progress','Depth','Size','Dpr','Scatter','Drift','Shed','Fall','Mono'])this.uniforms['u'+name]={value:0};
  this.material=new THREE.ShaderMaterial({uniforms:this.uniforms,vertexShader:vertex,fragmentShader:fragment,transparent:true,depthWrite:false,vertexColors:false});
  this.resizeObserver=new ResizeObserver(()=>this.resize());this.resizeObserver.observe(element);
 }
 resize(){const w=this.element.clientWidth,h=this.element.clientHeight;this.renderer.setSize(w,h);this.camera.aspect=w/Math.max(1,h);this.camera.updateProjectionMatrix();}
 setClouds(a,b){
  this.clouds=[a,b];if(this.points){this.scene.remove(this.points);this.points.geometry.dispose();}
  const geometry=new THREE.BufferGeometry(),n=a.positions.length/3,rng=random(123),seeds=new Float32Array(n*4);
  for(let i=0;i<seeds.length;i+=4){seeds[i]=rng()*2-1;seeds[i+1]=rng()*2-1;seeds[i+2]=rng()*2-1;seeds[i+3]=rng();}
  for(const [name,array,size] of [['position',a.positions,3],['target',b.positions,3],['colorA',a.colors,3],['colorB',b.colors,3],['seed',seeds,4]])geometry.setAttribute(name,new THREE.BufferAttribute(array,size));
  this.points=new THREE.Points(geometry,this.material);this.points.frustumCulled=false;this.scene.add(this.points);
 }
 render(time,progress){
  const s=this.settings,u=this.uniforms;
  for(const [key,value]of Object.entries({Time:time,Progress:progress,Depth:s.depth,Size:s.size,Dpr:this.renderer.getPixelRatio(),Scatter:s.scatter,Drift:s.drift,Shed:s.shed,Fall:s.fall,Mono:s.mono?1:0}))u['u'+key].value=value;
  this.renderer.setClearColor(s.background);
  this.controls.update();
  // Temporary camera offset: OrbitControls retains the user's base framing.
  const base=this.camera.position.clone(),rotation=this.camera.quaternion.clone();
  const offset=base.clone().sub(this.controls.target);
  if(s.cameraMode==='orbit')offset.applyAxisAngle(new THREE.Vector3(0,1,0),Math.sin(time*.24)*s.cameraMotion);
  if(s.cameraMode==='push')offset.multiplyScalar(1-Math.sin(time*.3)*s.cameraMotion*.23);
  this.camera.position.copy(this.controls.target).add(offset);this.camera.lookAt(this.controls.target);
  this.renderer.render(this.scene,this.camera);
  this.camera.position.copy(base);this.camera.quaternion.copy(rotation);
 }
 resetCamera(){this.camera.position.set(0,0,5.6);this.controls.target.set(0,0,0);this.controls.update();}
 exportPLY(index){
  const cloud=this.clouds[index];const n=cloud.positions.length/3;
  const header=new TextEncoder().encode('ply\nformat binary_little_endian 1.0\nelement vertex '+n+'\nproperty float x\nproperty float y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nend_header\n');
  const body=new ArrayBuffer(n*15),view=new DataView(body),c=new THREE.Color();
  for(let i=0;i<n;i++){const j=i*3,k=i*15;view.setFloat32(k,cloud.positions[j],true);view.setFloat32(k+4,cloud.positions[j+1],true);view.setFloat32(k+8,cloud.positions[j+2]*this.settings.depth,true);c.setRGB(...cloud.colors.subarray(j,j+3)).convertLinearToSRGB();view.setUint8(k+12,Math.round(c.r*255));view.setUint8(k+13,Math.round(c.g*255));view.setUint8(k+14,Math.round(c.b*255));}
  return new Blob([header,body],{type:'application/octet-stream'});
 }
}
