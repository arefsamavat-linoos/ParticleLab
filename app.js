// description: [ui, logic] Connects Particle Lab controls to image preparation, playback, and exports.
import {ParticleEngine,defaults,readPixels,sampleImage,sampleForm} from './engine.js';
const $=id=>document.getElementById(id);
let engine;
try{engine=new ParticleEngine($('viewport'));}catch(e){$('notice').textContent='WebGL initialization failed: '+e.message;throw e;}
window.particleLab={engine};
const settings=engine.settings,sources=[null,null],manifests=[null,null],versions=[0,0];
let playing=true,time=0,elapsed=0,last=performance.now(),progress=0,recording=null;
function notify(message){$('notice').textContent=message;}
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);}
function rebuild(){const n=settings.count;engine.setClouds(...sources.map((source,i)=>source?sampleImage(source.color,source.depth,n,42+i):sampleForm(n,i)));}
function syncControls(){for(const key of Object.keys(defaults)){const el=$(key);if(!el)continue;if(el.type==='checkbox')el.checked=settings[key];else el.value=settings[key];const out=el.parentElement.querySelector('output');if(out)out.value=key==='count'?Math.round(settings[key]/1000)+'k':settings[key];}}
for(const key of Object.keys(defaults)){
 const el=$(key);if(!el)continue;
 el.addEventListener(key==='count'?'change':'input',()=>{settings[key]=el.type==='checkbox'?el.checked:el.type==='range'?Number(el.value):el.value;syncControls();if(key==='count')rebuild();});
}
syncControls();rebuild();notify('Sample geometry only. Upload your two photos to use real AI depth + cutouts.');

async function upload(file,index){
 if(!file)return;if(file.size>24*1024*1024){notify('Please choose an image under 24 MB.');return;}
 const version=++versions[index],slot=index?'B':'A',removeBg=$('removeBg').checked;
 let jobCard=$('job'+slot);if(!jobCard){jobCard=document.createElement('div');jobCard.id='job'+slot;jobCard.className='job';$('jobs').appendChild(jobCard);}
 const jobText=document.createElement('span'),bar=document.createElement('progress');bar.max=100;jobCard.replaceChildren(jobText,bar);jobCard.className='job';
 const setStatus=(message,value)=>{jobText.textContent=slot+' · '+message;bar.value=value;};
 setStatus('Reading image…',0);
 try{
  const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.onerror=reject;r.readAsDataURL(file);});
  const response=await fetch('/api/prepare',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({image:data,remove_bg:removeBg})});
  const start=await response.json();if(!response.ok)throw Error(start.error);
  let result;
  while(versions[index]===version){
   const response=await fetch('/api/jobs/'+start.job);if(!response.ok)throw Error('Job status request failed');const job=await response.json();
   if(job.state==='error')throw Error(job.message);setStatus(job.message||'Ready',job.progress||0);
   if(job.state==='done'){result=job.result;break;}await new Promise(resolve=>setTimeout(resolve,700));
  }
  if(!result||versions[index]!==version)return;
  const [color,depth]=await Promise.all([readPixels(result.color),readPixels(result.depth)]);
  if(versions[index]!==version)return;
  sources[index]={color,depth};manifests[index]=result;rebuild();elapsed=0;progress=0;
  $('thumb'+slot).src=result.color;$('thumb'+slot).hidden=false;
  setStatus('Ready · '+result.width+'×'+result.height+' · '+result.device.toUpperCase(),100);
  $('subjectLabel').textContent=sources.every(Boolean)?'PHOTO A ⇄ PHOTO B':'PHOTO '+slot+' + SAMPLE FORM';
  $('assets').replaceChildren();manifests.forEach((m,i)=>{if(!m)return;const row=document.createElement('div');row.className='asset-links';for(const [name,path]of [['Cutout PNG',m.color],['Depth 16-bit',m.depth16]]){const a=document.createElement('a');a.href=path;a.download=(i?'B':'A')+'-'+name+'.png';a.textContent=(i?'B':'A')+' · '+name;row.appendChild(a);}$('assets').appendChild(row);});
  notify(sources.every(Boolean)?'Both photos ready. Play, scrub or adjust the material.':'First photo ready. Choose the other photo to complete the morph.');
 }catch(e){if(versions[index]!==version)return;jobCard.className='job error';setStatus(e.message,0);notify('Preparation failed. See the source card for details.');}
}
for(const [i,slot]of ['A','B'].entries()){
 $('file'+slot).onchange=e=>upload(e.target.files[0],i);
 $('card'+slot).ondragover=e=>{e.preventDefault();};$('card'+slot).ondrop=e=>{e.preventDefault();upload(e.dataTransfer.files[0],i);};
}
function updatePlay(){ $('play').textContent=playing?'❚❚ Pause':'▶ Play';}
$('play').onclick=()=>{playing=!playing;updatePlay();};
$('restart').onclick=()=>{time=0;elapsed=0;progress=0;};
$('progress').oninput=e=>{playing=false;progress=Number(e.target.value);elapsed=settings.hold+progress*settings.duration;updatePlay();};
$('resetCamera').onclick=()=>engine.resetCamera();
$('demo').onclick=()=>{if(recording)return;for(let i=0;i<2;i++){versions[i]++;sources[i]=null;manifests[i]=null;$('thumb'+(i?'B':'A')).hidden=true;$('file'+(i?'B':'A')).value='';}$('assets').replaceChildren();$('jobs').replaceChildren();rebuild();elapsed=0;progress=0;$('subjectLabel').textContent='SAMPLE FORMS';notify('Sample geometry only. Upload photos for real AI preparation.');};
$('save').onclick=()=>download(new Blob([JSON.stringify({version:1,settings,camera:{position:engine.camera.position.toArray(),target:engine.controls.target.toArray()}},null,2)],{type:'application/json'}),'particle-preset.json');
$('load').onclick=()=>$('presetFile').click();
$('presetFile').onchange=async e=>{try{const data=JSON.parse(await e.target.files[0].text());if(data.version!==1||!data.settings)throw Error('Unsupported preset');for(const key of Object.keys(defaults)){const el=$(key),v=data.settings[key];if(v===undefined)continue;if(el.type==='range'){if(typeof v!=='number'||!Number.isFinite(v))throw Error('Invalid '+key);settings[key]=Math.max(+el.min,Math.min(+el.max,v));}else if(el.type==='checkbox')settings[key]=Boolean(v);else if(key==='background'&&/^#[0-9a-f]{6}$/i.test(v))settings[key]=v;else if(key==='cameraMode'&&['orbit','push','manual'].includes(v))settings[key]=v;}if(data.camera&&['position','target'].every(k=>Array.isArray(data.camera[k])&&data.camera[k].length===3&&data.camera[k].every(v=>typeof v==='number'&&Number.isFinite(v)))){engine.camera.position.fromArray(data.camera.position);engine.controls.target.fromArray(data.camera.target);}syncControls();rebuild();notify('Preset loaded. Photo files are kept separately.');}catch(e){notify('Cannot load preset: '+e.message);}};
$('ply').onclick=()=>{download(engine.exportPLY(progress<.5?0:1),'subject-'+(progress<.5?'A':'B')+'.ply');notify('PLY exports the formed subject with current depth, without the moving scatter.');};
$('snapshot').onclick=()=>{engine.render(time,progress);engine.renderer.domElement.toBlob(blob=>{if(blob)download(blob,'particle-lab.png');});};
$('record').onclick=()=>{
 if(recording){recording.stop();return;}
 const canvas=engine.renderer.domElement;if(!canvas.captureStream||!window.MediaRecorder){notify('This browser does not support WebM recording.');return;}
 const mime=['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'].find(type=>MediaRecorder.isTypeSupported(type));if(!mime){notify('No supported WebM encoder.');return;}
 const stream=canvas.captureStream(30),chunks=[];const recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:12000000});
 recording=recorder;time=0;elapsed=0;playing=true;updatePlay();$('record').textContent='■ Stop & save WebM';
 const oldLoop=$('loop').checked;$('loop').checked=false;
 recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
 recorder.onstop=()=>{download(new Blob(chunks,{type:mime}),'particle-transition.webm');stream.getTracks().forEach(t=>t.stop());recording=null;$('record').textContent='● Record one cycle · WebM';$('loop').checked=oldLoop;document.querySelectorAll('aside input,aside select,aside button').forEach(el=>el.disabled=false);engine.controls.enabled=true;notify('Recording saved.');};
 recorder.onerror=e=>notify('Recording error: '+(e.error?.message||'encoder failed'));
 document.querySelectorAll('aside input,aside select,aside button').forEach(el=>{if(el.id!=='record')el.disabled=true;});engine.controls.enabled=false;recorder.start();notify('Recording one A → B cycle. Keep this tab visible.');
};
let frames=0,statTime=performance.now();
function frame(now){
 const dt=Math.min((now-last)/1000,.1);last=now;
 if(playing){time+=dt;elapsed+=dt;const h=settings.hold,d=settings.duration,cycle=2*(h+d);
  if(recording||!$('loop').checked){progress=Math.max(0,Math.min(1,(elapsed-h)/d));if(elapsed>=2*h+d){playing=false;updatePlay();if(recording)recording.stop();}}
  else{const phase=elapsed%cycle;progress=phase<h?0:phase<h+d?(phase-h)/d:phase<2*h+d?1:1-(phase-2*h-d)/d;}
 }
 engine.render(time,progress);$('progress').value=progress;$('progressText').textContent=Math.round(progress*100)+'%';
 frames++;if(now-statTime>1000){$('stats').textContent=Math.round(frames*1000/(now-statTime))+' FPS · '+(settings.count/1000).toFixed(0)+'K POINTS';frames=0;statTime=now;}
 requestAnimationFrame(frame);
}requestAnimationFrame(frame);
