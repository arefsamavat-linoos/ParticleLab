# description: [logic] Serves Particle Lab locally and prepares images for point-cloud rendering.
"""Local, single-user particle preparation service. Images never leave localhost."""
from pathlib import Path
import os
ROOT = Path(__file__).resolve().parent
os.environ['HF_HOME'] = str(ROOT / 'models' / 'huggingface')
os.environ['U2NET_HOME'] = str(ROOT / 'models' / 'rembg')
os.environ['HF_HUB_DISABLE_XET'] = '1'
import argparse, base64, hashlib, io, json, threading, time, traceback, uuid
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse
import numpy as np
from PIL import Image, ImageOps

CACHE = ROOT / 'cache'
CACHE.mkdir(exist_ok=True)
MODEL_ID = 'depth-anything/Depth-Anything-V2-Small-hf'
jobs = {}
job_lock = threading.Lock()
inference_lock = threading.Lock()
models = None

def load_models():
    global models
    if models is None:
        import torch
        from transformers import AutoImageProcessor, AutoModelForDepthEstimation
        from rembg import new_session
        device = 'cuda' if torch.cuda.is_available() else 'cpu'
        torch.set_num_threads(min(8, os.cpu_count() or 4))
        local_model = ROOT / 'models' / 'depth-anything-v2-small'
        location = str(local_model) if (local_model / 'READY').exists() else MODEL_ID
        processor = AutoImageProcessor.from_pretrained(location, use_fast=False)
        model = AutoModelForDepthEstimation.from_pretrained(location).to(device).eval()
        session = new_session('u2netp', providers=['CPUExecutionProvider'])
        models = (processor, model, session, device)
    return models

def update(jid, **kwargs):
    with job_lock:
        jobs[jid].update(kwargs)

def prepare(jid, raw, remove_bg):
    try:
        key = hashlib.sha256(raw + str(remove_bg).encode() + b'v2').hexdigest()[:24]
        folder = CACHE / key
        manifest = folder / 'result.json'
        if manifest.exists():
            update(jid, state='done', result=json.loads(manifest.read_text()))
            return
        with inference_lock:
            update(jid, message='Loading local models…', progress=10)
            processor, model, session, device = load_models()
            import torch
            from rembg import remove
            image = ImageOps.exif_transpose(Image.open(io.BytesIO(raw))).convert('RGBA')
            image.thumbnail((1400, 1400), Image.Resampling.LANCZOS)
            # Estimate depth before matting; background provides contextual depth cues.
            rgb = Image.new('RGB', image.size, (127, 127, 127))
            rgb.paste(image, mask=image.getchannel('A'))
            update(jid, message=f'Estimating depth on {device.upper()}…', progress=30)
            inputs = processor(images=rgb, return_tensors='pt').to(device)
            with torch.inference_mode():
                prediction = model(**inputs).predicted_depth
                prediction = torch.nn.functional.interpolate(prediction.unsqueeze(1), size=(image.height, image.width), mode='bicubic', align_corners=False).squeeze()
            depth = prediction.cpu().numpy()
            update(jid, message='Removing background…' if remove_bg else 'Keeping original alpha…', progress=65)
            if remove_bg:
                cutout = remove(rgb, session=session).convert('RGBA')
                alpha = np.asarray(cutout.getchannel('A'), dtype=np.float32) * np.asarray(image.getchannel('A'), dtype=np.float32) / 255
                image.putalpha(Image.fromarray(alpha.astype('uint8')))
            mask = np.asarray(image.getchannel('A')) > 32
            if mask.sum() < 100:
                raise ValueError('No foreground found. Disable background removal for this image.')
            lo, hi = np.percentile(depth[mask], [2, 98])
            normalized = np.clip((depth - lo) / max(float(hi-lo), 1e-6), 0, 1)
            # Crop color and depth identically to the subject, keeping a small margin.
            ys, xs = np.where(mask)
            margin = 12
            box = (max(0,int(xs.min())-margin), max(0,int(ys.min())-margin), min(image.width,int(xs.max())+margin+1), min(image.height,int(ys.max())+margin+1))
            folder.mkdir(exist_ok=True)
            image.crop(box).save(folder / 'color.png')
            Image.fromarray((normalized*65535).astype('uint16')).crop(box).save(folder / 'depth16.png')
            Image.fromarray((normalized*255).astype('uint8')).crop(box).save(folder / 'depth.png')
            result = {'id':key, 'color':f'/cache/{key}/color.png', 'depth':f'/cache/{key}/depth.png', 'depth16':f'/cache/{key}/depth16.png', 'width':box[2]-box[0], 'height':box[3]-box[1], 'device':device, 'model':MODEL_ID}
            manifest.write_text(json.dumps(result), encoding='utf-8')
            update(jid, state='done', progress=100, result=result)
    except Exception as exc:
        traceback.print_exc()
        update(jid, state='error', message=str(exc))

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def send_json(self, value, code=200):
        data = json.dumps(value).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        path = urlparse(self.path).path
        if path == '/api/health':
            return self.send_json({'ok':True, 'models_loaded':models is not None})
        if path.startswith('/api/jobs/'):
            with job_lock:
                job = dict(jobs.get(path.rsplit('/',1)[-1], {'state':'error','message':'Unknown job'}))
            return self.send_json(job)
        # Only publish frontend, prepared assets and Three.js (not source/models/venv).
        if path == '/':
            self.path = '/index.html'
        elif path not in ('/index.html','/style.css','/app.js','/engine.js') and not path.startswith(('/cache/','/node_modules/three/build/','/node_modules/three/examples/jsm/')):
            return self.send_error(404)
        resolved = Path(self.translate_path(self.path)).resolve()
        if not resolved.is_relative_to(ROOT) or resolved.is_dir():
            return self.send_error(404)
        relative = resolved.relative_to(ROOT).as_posix()
        if relative not in ('index.html','style.css','app.js','engine.js') and not relative.startswith(('cache/','node_modules/three/build/','node_modules/three/examples/jsm/')):
            return self.send_error(404)
        return super().do_GET()

    def do_POST(self):
        # Browser requests must come from this server; never accept cross-site jobs.
        if self.headers.get('Origin') not in (None, 'http://127.0.0.1:8766', 'http://localhost:8766'):
            return self.send_json({'error':'Invalid origin'}, 403)
        if self.path != '/api/prepare':
            return self.send_json({'error':'Unknown endpoint'}, 404)
        try:
            size = int(self.headers.get('Content-Length',0))
            if not 0 < size <= 32*1024*1024:
                raise ValueError('Maximum upload is 24 MB.')
            payload = json.loads(self.rfile.read(size))
            raw = base64.b64decode(payload['image'], validate=True)
            with job_lock:
                if sum(j['state']=='working' for j in jobs.values()) >= 4:
                    return self.send_json({'error':'Queue full. Wait for existing images.'}, 429)
                jid = uuid.uuid4().hex
                jobs[jid] = {'state':'working','message':'Queued…','progress':0}
            threading.Thread(target=prepare, args=(jid,raw,bool(payload.get('remove_bg',True))), daemon=True).start()
            return self.send_json({'job':jid},202)
        except Exception as exc:
            return self.send_json({'error':str(exc)},400)

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--download', action='store_true')
    parser.add_argument('--open', action='store_true', help='Open the app in the default browser.')
    args = parser.parse_args()
    if args.download:
        load_models()
        print('Both models downloaded and ready.')
    else:
        address = ('127.0.0.1', 8766)
        url = f'http://{address[0]}:{address[1]}'
        with ThreadingHTTPServer(address, Handler) as server:
            print(f'Particle Lab: {url}', flush=True)
            if args.open:
                threading.Thread(target=webbrowser.open, args=(url,), daemon=True).start()
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                pass
