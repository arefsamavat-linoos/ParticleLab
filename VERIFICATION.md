# Final verification — 2026-10-23

- JavaScript syntax checked with `node --check app.js` and `node --check engine.js`.
- Python source compiled with `python -m py_compile server.py`.
- Depth Anything V2 Small and U²-NetP downloaded and loaded successfully.
- Depth checkpoint SHA-256 verified against Hugging Face's linked ETag:
  `3152477ce0d8d6978d76b995120de97cb5b928701fd0f817769f59e249a16b70`.
- Two user-provided reference screenshots uploaded through the browser UI and processed
  with actual CPU model inference. Output alpha ranges 0–255 and depth ranges 0–65535;
  cutout/depth dimensions match for both sources.
- Browser render inspected for formed subject and transition dispersion. No console
  error or shader error was reported. Play/pause and scrubbing checked.
- PNG exported through the UI and opened by Pillow: 982×576 at the test viewport.
- PLY exported through the UI: binary payload contains exactly 200,000 × 15-byte vertices.
- JSON preset exported and parsed successfully.
- A full A → B WebM recording completed through the UI and downloaded. EBML header
  validated; no offline frame-by-frame or external codec validation was performed.
- Local test exports were saved in `output/`, which is excluded from Git.

Reference screenshots already contain rendered particles and social-media UI; these
are pipeline test inputs, not a clean-photograph quality benchmark. Use original photos
to judge cutout accuracy and reconstructed subject detail. A single photograph remains
a visible-surface depth reconstruction, not a complete 360-degree model.
