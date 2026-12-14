# Particle Lab

Particle Lab turns two images into colored 3D point clouds and animates the transition between them. Depth estimation and background removal run on your machine. The browser renders the particles with Three.js.

## Quick start on Windows

Install Python 3.12 with the Windows Python Launcher (`py`), Node.js 22 with npm, and Git. Use a browser with WebGL 2 support, such as a current version of Edge or Chrome.

```powershell
git clone https://github.com/arefsamavat-linoos/ParticleLab.git
cd ParticleLab
npm run setup
npm start
```

Open [Particle Lab](http://127.0.0.1:8766/) after the server prints its address. Keep the terminal open while you use the app. Press `Ctrl+C` to stop it. You can also double-click `start.cmd` to launch the server and open the default browser.

`npm run setup` creates a Python virtual environment if needed, installs Python packages from `requirements.txt`, and installs Three.js using `package-lock.json`. The sample forms work as soon as the server starts. The first photo upload downloads the depth and background-removal models and requires internet access. To download and load both models ahead of time, run `npm run models`.

## Make a particle transition

1. Click **Try sample forms** to see a transition using procedural shapes, or choose images in the **A** and **B** slots. The `assets/` directory includes two transparent marble portraits you can upload.
2. Leave **Remove background on upload** enabled for ordinary photos. Disable it before uploading a transparent PNG or to include the full image.
3. Play the transition or scrub it manually. Drag to orbit, scroll to zoom, and right-drag to pan. Adjust particle size, depth, and scatter to suit your images.
4. Export a screenshot as PNG, record a cycle as WebM, or save the formed subject as a colored PLY point cloud. You can also save a JSON preset for settings and camera, and download the prepared cutout and 16-bit depth map from each image card.

Single-image depth describes the visible surface. Small camera movements work best. Input images are resized to a maximum of 1,400 pixels on the longest side before processing. WebM recording runs in real time at the current viewport size.

## Project layout

| Path | Purpose |
| --- | --- |
| `index.html`, `style.css`, `app.js` | Interface, photo uploads, playback, and export controls |
| `engine.js` | Point-cloud sampling and WebGL rendering |
| `server.py` | Local HTTP server and model inference |
| `assets/` | Optional sample images |
| `setup.cmd`, `start.cmd`, `package.json` | Windows setup, launch, and maintenance commands |

Depth Anything V2 Small estimates relative depth. U²-NetP, through rembg, removes the background. The server binds to `127.0.0.1`. Model files are stored in `models/`, and prepared user images are stored in `cache/`. Both directories are ignored by Git. To clear prepared images, stop the server and remove `cache/`.

The browser sends a base64-encoded image and a `remove_bg` flag to `POST /api/prepare`. It polls `GET /api/jobs/<job-id>` for status and the prepared color and depth URLs. `ParticleEngine` accepts clouds of positions and linear RGB colors as `Float32Array` values and can render a frame with `render(timeSeconds, transitionProgress)`.

## Troubleshooting

- If `py -3.12` fails, install Python 3.12 with its Windows launcher and reopen the terminal.
- If PowerShell blocks `npm.ps1`, use `npm.cmd run setup` and `npm.cmd start`.
- If port `8766` is already in use, close the existing process using the port or open the app if Particle Lab is already running.
- If the first upload fails while loading models, check internet access and run `npm run models` to see the error in the terminal.
- If the viewport reports a WebGL error, check that WebGL 2 and hardware acceleration are available in your browser.
- For a source syntax check, run `npm run check` after setup.

## Dependencies and model licenses

- [Three.js](https://github.com/mrdoob/three.js) and [rembg](https://github.com/danielgatis/rembg) use the MIT license.
- The [Depth Anything V2 Small checkpoint](https://huggingface.co/depth-anything/Depth-Anything-V2-Small-hf) and [U²-NetP](https://github.com/xuebinqin/U-2-Net) use Apache 2.0.
