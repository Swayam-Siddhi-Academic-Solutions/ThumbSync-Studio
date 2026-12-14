# ThumbSync AI Video Generator — M1 / LTX GGUF
Local video generation without paid API credits. The GitHub Pages page is a setup guide; rendering requires the local Python bridge and a running ComfyUI instance on your Mac.

## Start
1. Start your **ThumbSync AI** build in Comfy Desktop. Leave it running.
2. Download and extract the latest ThumbSync Studio repository ZIP.
3. In macOS Terminal type `cd ` (including the space), drag the extracted `ai-video` folder from Finder into Terminal, and press Return.
4. Run `python3 local_server.py`. The browser opens http://127.0.0.1:8765/.
5. If the bridge cannot connect, locate ComfyUI's actual local port in the build's startup arguments or logs, then restart the bridge using `python3 local_server.py --comfy-port PORT` (replace PORT with the number). Keep both servers loopback-only.

## Model detection
Select LTX 2B Distilled GGUF. No new models are downloaded. Use the already installed ComfyUI-GGUF extension and these files:
- ltxv-2b-0.9.6-distilled-04-25-Q4_K_M.gguf
- t5-v1_1-xxl-encoder-Q4_K_M.gguf
- LTX-Video-0.9.6-VAE-BF16.safetensors

Start with text-to-video, 320x576, 25 frames, 25 FPS, eight steps, LCM and CFG 1. This matches the settings of the user's successful manual render. Then test 49 frames at 12 FPS. This is not yet benchmarked; lower output FPS does not make generation of the same frame count faster. Close memory-heavy applications. Batch processing submits one scene at a time; keep the browser, bridge and ComfyUI running. One prompt per non-empty line. Image mode accepts sorted numbered images and either one shared prompt or one line per image; image mode is experimental and untested on the M1. Stop after current clip does not interrupt the GPU job already submitted. Outputs are WebM files in the ComfyUI output folder under ThumbSync. The old Wan option is preserved for other hardware; it is not recommended on the 8 GB M1.

## Optional finishing (FFmpeg)
Download the generated WebM clips into one folder, number them in order, then either use ThumbSync Video Stitcher / ScriptFilm Studio, or use the included Python script. FFmpeg must already be installed (if using Homebrew: `brew install ffmpeg`). Example from this ai-video folder:
```sh
python3 finish_video.py ~/Downloads/scene_01.webm ~/Downloads/scene_02.webm --output ~/Desktop/ThumbSync_Final.mp4
```
For CPU motion interpolation to 24 FPS and narration, add `--interpolate --audio ~/Downloads/narration.wav`. Interpolation is optional, slow and may introduce visual artifacts or alter the clip tail slightly. The default output is portrait 1080x1920 MP4 with aspect-ratio-preserving padding, not AI detail restoration. For landscape or square use `--format landscape` or `--format square`. The script preserves scene order, replaces source audio with optional narration, pads short narration with silence and trims long narration to the video. It refuses to overwrite an existing output. Allow temporary disk space for normalized clips and the combined file. FFmpeg processing runs locally and separately from GPU generation.

## Validation
The LTX graph follows the city96 distilled example with its GGUF text encoder connected to both prompt nodes; image conditioning follows the native LTXVImgToVideo node. The UI validates node inputs against the running engine before submitting. Actual GPU rendering must be tested on the user's local Mac; the successful manual text-to-video run does not prove API or image-to-video compatibility.
