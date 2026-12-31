# ThumbSync Studio

Browser-based batch creator for vertical thumb-motion videos, cinematic photo grading, and AI depth-based 3D SBS still images. No inference API key or server is required. Images and audio are processed locally.

## Use
1. Open index.html in a recent desktop Chrome or Edge browser, or publish using GitHub Pages.
2. Choose a parent folder with one image subfolder per video, or select individual images. Use numbered filenames for ordering.
3. Choose 720p or 1080p, 2–40 images, speed, first movement and optional music. The intro lasts two movement intervals (2 seconds by default).
4. Click Generate batch, keep the tab visible and download the results. MP4 is available when the browser encoder supports it; otherwise WebM.

The demo button loads three original, browser-generated illustrated sets. These are not the separately rendered offline sample MP4s. No actual motion tracking or automatic beat detection is included. Use only media you own or are licensed to use.

## Publish
In Settings > Pages, choose Deploy from a branch, main, /(root), then Save. The expected URL is https://swayam-siddhi-academic-solutions.github.io/ThumbSync-Studio/ after deployment succeeds.

## AI 3D SBS Depth Studio
1. Choose the AI 3D SBS Depth Studio tab and select up to 40 images.
2. Preview the first image to estimate relative depth with Depth Anything V2 Small, using WebGPU or CPU/WASM. The first run downloads the model and runtime.
3. Adjust intensity and screen-plane depth. Choose Full SBS (two complete eye frames), Half SBS (horizontally compressed eye frames), or red/cyan anaglyph.
4. Choose HD, Full HD, or 4K-height output and a per-eye aspect ratio. The default is 8:9 per eye, producing a normal 16:9 packed Full SBS image. Fill entire eye view crops proportionally without black padding; choose top/center/bottom for portrait photographs or preserve whole photo with padding. Generate PNG or JPEG files and download separately or as a ZIP.

Default Full SBS at 1080px height is 1920 × 1080 (960 × 1080 per eye); at 2160px height it is 3840 × 2160. Choose Cinema widescreen for 3840 × 1080 at 1080px height. Half SBS compresses eye widths and requires matching player settings. Use the single-eye preview to inspect undistorted proportions. Large exports may exceed device memory. Start with a moderate depth setting and one photo. Select the matching SBS mode in your VR viewer. Depth is estimated from a single photo; hidden areas use simple background-neighbor filling, which may produce edge artifacts. No neural upscaling or 3D video generation is included in this module. Cinematic Image Studio retains ordinary grading and resizing.

Model: https://huggingface.co/onnx-community/depth-anything-v2-small

## Photo-to-Video Studio
- Add up to 40 photos and reorder with arrows or filename sorting.
- Full HD landscape (1920 × 1080) or portrait (1080 × 1920), 24/30 FPS.
- Crossfade, fade through black, slide left/right/up, wipe or cut. Choose image duration and overlap.
- Zoom in/out, directional pan, alternating motion or static. Adjust zoom and pan travel; choose crop or padding.
- Preview, optional looped audio, and local MP4 export when supported (WebM otherwise). Keep the browser tab visible during recording.
- Select normal photos, Full SBS, or standard Half SBS inputs. In stereo mode both eyes receive identical camera motion and transitions separately. Export is an unsqueezed Full SBS pair inside the selected Full HD frame. Landscape is recommended for VR. No conversion of 2D images to 3D is performed by this workspace.
- Large batches are downsampled as needed to limit decoded memory. Encoder bitrate and frame rate depend on the browser and device.

## AI 3D SBS Video Studio (v3.3)
- Convert a local 2D clip of up to 60 seconds using the shared Depth Anything V2 Small model. Choose a start offset and length; preview the first selected frame before export.
- Every-frame AI depth, or refresh every 2/4 frames with motion-triggered updates. Motion-gated depth smoothing reduces some flicker; it is not a dedicated temporally trained video model. Occlusion filling approximates hidden pixels, so edges and moving objects can show artifacts.
- Full SBS packed landscape 1920×1080, widescreen Full SBS 3840×1080, standard Half SBS 1920×1080, portrait Full SBS 1080×1920; corresponding 720p options. 12/24/30 FPS and adjustable depth, crop, convergence and bitrate.
- Offline frame timestamps via Mediabunny 1.66.5 and WebCodecs. MP4/H.264 when supported or WebM/VP9/VP8. Original audio conversion is optional and depends on source/container codec support; if it fails, try WebM or disable audio. No upload or paid API. First use downloads dependencies and model weights.
- Start with 5–10 seconds, every-frame depth, 25–35% strength, and 24 FPS. Use desktop Chrome or Edge with WebCodecs; large clips can be slow and memory intensive. Flat SBS only, not VR180/360. Browser inference/encoding and headset comfort require real-device testing.


## AI 360° VR Studio (v3.4, experimental)
- Open the dedicated AI 360° VR Studio tab. Use a stitched monoscopic full-sphere equirectangular video (2:1, e.g. 3840×1920). Dual-fisheye, cubemap, VR180, prepacked stereo and ordinary flat footage must be converted or handled elsewhere. A 2:1 aspect ratio alone does not establish that a source is spherical.
- Choose trim offset and up to 60 seconds; start with 5 seconds. The existing Depth Anything V2 Small model runs twice per refreshed depth frame with shifted longitude and blended results. The depth model was trained for ordinary images rather than calibrated spherical depth. Temporal filtering, circular disparity/hole fill and pole taper reduce but do not eliminate artifacts. This is simulated stereo, not true omnidirectional stereo capture.
- Per-eye resolutions: 960×480, 1920×960, 2560×1280, 3840×1920. Full SBS doubles width; top-bottom doubles height. For example 1920×960 per eye gives 3840×960 SBS or 1920×1920 top-bottom. The highest setting gives 7680×1920 SBS or 3840×3840 top-bottom. Upsampling cannot recover missing original detail.
- Preview the first frame and drag to look around the single-eye perspective. This preview is not a headset test. Default depth 25%, 24 FPS, every-frame depth and 55% motion-gated smoothing. Use low depth, especially for close objects. If there is discomfort, stop watching and reduce depth or use the original mono 360 video.
- Offline WebCodecs H.264 MP4 encoding (no WebM fallback in this workspace). Both Google spherical metadata V1 UUID/XML and V2 st3d/sv3d tags are added to the MP4 without moving the media payload. Select matching 360° stereo layout manually if the player does not detect tags. Compatibility depends on the player and decoder. The original audio can be converted when the codecs allow; retry without audio if necessary. Spatial audio metadata is not preserved.
- Desktop Chrome/Edge over HTTPS recommended. Model/runtime download on first use, then local processing; no video uploads or paid API. 4K per eye can exceed device memory or hardware H.264 encoder limits; lower resolution if unsupported. Longer clips must be rendered in sections.
- Validation: JavaScript syntax and synthetic MP4 metadata insertion for both layouts checked; full browser inference, real video encoding and headset playback still require testing.
- Source collection: ideally native 4K (3840×1920) or higher, 24/30 FPS, stable horizon, minimal camera movement, good lighting and permissions to use the footage. Keep originals and avoid downloading low-resolution copies. Respect temple filming rules.


## ScriptFilm Studio (text-to-video)
Open [the standalone workspace](script-to-video/index.html) or the published Pages URL at https://swayam-siddhi-academic-solutions.github.io/ThumbSync-Studio/script-to-video/ after deployment.

- Paste an English script, create scenes, edit headlines and narration, and optionally attach licensed images or clips to each scene. Default graphics highlight numbers extracted from the script, not fabricated data.
- Four local Kokoro neural voices, optional music, scene-level burned-in captions and SRT export. The first voice run downloads model and runtime files from jsDelivr/Hugging Face; no paid API key. Silent mode avoids the model download.
- 720p/1080p landscape, portrait and square; MP4 if the browser supports its encoder, otherwise WebM. Export records in real time, so keep the tab visible. Start with a short test on desktop Chrome/Edge. Model inference and complete video export have not yet been tested on a real browser/device.
- No automatic photorealistic image or motion-video generation, stock retrieval, or word-level subtitle timing in this version. Uploaded video audio is muted; narration and optional background music provide the audio track.
- Script splitter and JavaScript syntax checked. The other ThumbSync workspaces are unchanged.

### ScriptFilm v1.1 — responsiveness update
AI voice inference runs in a dedicated module Web Worker, with single-thread WASM settings when exposed by the library. Cancel terminates the worker; loading and per-scene generation have timeouts. Model processing can still be slow or memory intensive. Use uploaded narration (MP3/WAV/M4A) or silent mode to bypass the model. Uploaded narration uses approximate scene durations proportional to word counts, not speech alignment. Both scripts pass syntax validation; live model inference and recording remain unverified on a real device. Start at 720p with one short scene.


## Video Stitcher (v3.5)
Open https://swayam-siddhi-academic-solutions.github.io/ThumbSync-Studio/video-stitcher/ after Pages deploys, or use the new Video Stitcher link on the homepage. ScriptFilm Studio is now also linked from the homepage.

- Add up to 60 local videos, preview, reorder, remove or sort naturally by filename. Direct cuts join them in order using continuous output timestamps.
- 720p/1080p, landscape/portrait/square, 24/30 FPS, crop or preserve framing, standard/high bitrate. Media is re-encoded; not a lossless stream-copy tool. Original audio is optional and resampled to 48 kHz stereo, with silence for clips without sound. VR metadata is not retained.
- Uses Mediabunny 1.66.5 with browser WebCodecs; MP4 H.264/AAC if supported or WebM VP9/VP8 + Opus. No inference models, uploads or paid API. Input format support depends on decoder availability. Desktop Chrome/Edge over HTTPS recommended.
- V1.1: Direct-to-disk mode uses a seekable StreamTarget with ordinary MP4 output (no in-memory fast start), requires Chrome/Edge File System Access API and a separate Choose file & start click. No fixed duration or size cap in disk mode; available disk and browser resources still matter. Browser download retains a 650 MB estimated safety limit but no 15-minute limit. Total duration and size are shown before encoding. Compact bitrate is available. Syntax checked; end-to-end disk encoding and audio synchronization require real browser testing.

### Video Stitcher v1.2 — fast join
Default Fast join + Browser download copies compatible H.264/AAC streams into a single MP4 using packet timestamps, preserving encoded quality and original dimensions. Checks decoder configurations, audio presence, rotation and first keyframe before copying; incompatible clips require Re-encode. Browser mode avoids the File System Access quota path but retains a 650 MB input safety limit and needs sufficient RAM. Output size is roughly the total source size. Re-encode + Compact + Browser download is the fallback for mismatched clips. Direct disk saving can still hit browser or OS quota limits. Syntax validated; browser playback and synchronization across actual clips remain unverified.


## Video Background Studio (ThumbSync v3.6)
Open https://swayam-siddhi-academic-solutions.github.io/ThumbSync-Studio/video-background/ after Pages deployment, or choose Video Background Studio on the homepage.
- Upload a local talking-head clip. MediaPipe Tasks Vision 0.10.21 SelfieSegmenter (square) separates person/background on-device. CPU default; GPU experimental. First use downloads runtime and lightweight model. The model does not regenerate facial features; imperfect masks may affect hair, shoulders, accessories and fast motion.
- Five illustrated studio sets, original background blur, or a custom photo. Adjust confidence threshold, softness, temporal smoothing and background blur; preview the current source frame before rendering.
- Original aspect ratio, up to 1280 or 1920 long-edge pixels without upscaling, 24/30 FPS. Offline timestamp-based Mediabunny/WebCodecs output, MP4 if supported or WebM; original audio optional. Start with a 5–10 second HD clip. Maximum 300 seconds and 200 MB estimated output per export; split longer clips and join in Video Stitcher.
- Syntax validation and homepage link checked; live model loading, mask quality, end-to-end encoding and audio sync remain unverified on a real browser. No paid API or video upload.

### Video Background Studio v1.2
Custom background photo chooser is now prominent, with preview, reselect button, fit/crop, 100–200% zoom and horizontal/vertical position. Optional speech cleanup uses an independent worker for spectral noise reduction, 75 Hz rumble filtering, compression and adjustable output gain. Preview eight seconds of enhanced audio before rendering. Enhancement downmixes to 48 kHz mono; uncheck it to retain original audio without these effects. Best for steady background noise, not overlapping speech or strong echo. Synthetic noise/tone test and JS syntax passed; browser integration and final AV sync still require real-device testing. Existing export caps remain unchanged.

### Background & Audio Studio v1.3 (ThumbSync v3.8)
- Compact desktop console: source/export and side-by-side monitors above four simultaneous control panels (background, lighting, DSLR look, audio). Sticky actions; narrower screens wrap naturally and may scroll.
- Charcoal, matte grey and dark-grey backgrounds; optional red/blue glows, custom photo fitting, blur and mask adjustment. One-click Cinematic Neon and Natural look controls.
- Person-mask-based simulated relighting: red rim on left, blue fill on right, central key, highlight, shadow fill, spread and softness. Subject bounds track each frame. Lighting changes the original pixels, not generated facial identity.
- DSLR-style processing: adjustable spatial denoise, detail, sharpening, clarity, contrast, color, highlight roll-off, optional color-based skin smoothing and background depth blur. Off, Low, Medium, High, Cinematic Portrait and Custom settings. Cannot recover missing optical detail or true 3D lighting.
- Existing local audio cleanup and audio preview retained. Same 5-minute / 200 MB estimated export cap. Processing can be slower than real time, especially Full HD.
- JS syntax, control ID references, and synthetic directional lighting/bypass checks passed. Real-browser layout, segmentation quality, playback and rendering remain unverified.

### Background & Audio Studio v1.4 (ThumbSync v3.9)
Adds Clean white edges one-click preset, mask contraction (0–4 mask-resolution pixels), white halo suppression, interior-color-based despill, inward feathering and top-of-subject hair preservation heuristic. Cleanup is applied to each frame and preview, including when DSLR look and lighting are disabled. Reduces sharpening and rim-light contribution around corrected edges. Excessive contraction can remove hair or thin features; color correction can affect legitimate bright edges. Defaults: contraction 1, dehalo 65%, despill 45%, feather 25%, hair 65%. Syntax, IDs and synthetic mask/color tests passed; live deployment and actual footage quality are not verified. No extra model required.

### ThumbSync V4.0 — unified creator console
All ten workspaces use the compact studio design: motion-sync Video, Cinematic Image, AI 3D SBS photo, Photo-to-Video, AI 3D SBS video, AI 360 VR, ScriptFilm, Video Stitcher, local AI Video Generator, and the existing Background & Audio Studio V1.4. The shared layout stylesheet and DOM-only console script arrange existing controls into columns, compact preview panels, bounded media queues and sticky action areas. Existing processing engines and control IDs are preserved. The local AI generator embeds the console assets so the existing local server needs no additional route. If you use a previously downloaded local generator, download the current repository again and restart its local server. No AI model changes. Small screens wrap panels and may require scrolling; long queues scroll internally. Source-level checks and JavaScript syntax passed; actual browser layout and end-to-end exports are not yet verified.


## Voice Changer (local speech-to-speech)

Open `voice-changer/` from the main ThumbSync workspace navigation. Upload MP3/WAV/M4A or record via the browser microphone, select a warm, natural or bright feminine-tone preset, preview the first 15 seconds, and export the complete 24 kHz mono PCM WAV (up to 15 minutes). Import the WAV into ScriptFilm Studio as uploaded narration or another video editor. Version 2 replaces individual pulse manipulation with continuous waveform-aligned time stretching and band-limited resampling, cepstral resonance correction, softer presets and dynamic harshness control while maintaining the original sample count, approximate pauses and speech timing. Reprocess original recordings, not already-converted exports. This is DSP rather than neural voice conversion: realistic results vary by source and settings. All audio processing stays on-device; the worker requires no external model/API. Microphone recording requires HTTPS and browser permission. Run `node voice-changer/voice-transform.test.js` to verify the DSP duration and pitch regression tests.


## Neural Voice Studio (local companion)

For a target female vocal identity rather than pitch/formant processing, open `voice-changer/neural/` from Voice Changer. The companion runs a separately installed Seed-VC offline speech model with a permitted 3–30 second female reference, keeping the source recording as the performance input. Follow the Apple Silicon setup/launch instructions; the public GitHub Pages guide does not run inference itself. The local interface supports a 15-second preview, full conversion up to five minutes, a quality selector, cancellation, and WAV download. No hosted audio API is used. First conversion downloads model weights. Kannada/Kanglish pronunciation quality and actual Mac performance require testing. See `voice-changer/neural/README.md` for installation, upstream model terms, and validation scope. The integration regression test uses a stub CLI, not actual voice inference.
