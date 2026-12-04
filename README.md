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
