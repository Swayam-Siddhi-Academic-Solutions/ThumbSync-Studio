#!/usr/bin/env python3
"""Finish local generated clips sequentially using an installed FFmpeg."""
import argparse
from pathlib import Path
import shutil
import subprocess
import tempfile

def run(*args):
    subprocess.run(["ffmpeg", "-hide_banner", "-nostdin", "-y", *map(str,args)], check=True)

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("clips", nargs="+", type=Path, help="Input clips in intended scene order")
    p.add_argument("--output", type=Path, default=Path("ThumbSync_Final.mp4"))
    p.add_argument("--format", choices=("portrait","landscape","square"), default="portrait")
    p.add_argument("--interpolate", action="store_true", help="CPU motion interpolation; slower than ordinary frame duplication")
    p.add_argument("--audio", type=Path, help="Optional narration or mixed audio file")
    p.add_argument("--fps", type=int, choices=(24,25,30), default=24)
    args=p.parse_args()
    if not shutil.which("ffmpeg"): p.error("Install FFmpeg first (macOS with Homebrew: brew install ffmpeg).")
    clips=[f.resolve() for f in args.clips]
    output=args.output.resolve()
    if any(not f.is_file() for f in clips): p.error("Every input clip must exist.")
    if output in clips or (args.audio and output==args.audio.resolve()): p.error("Output must differ from inputs.")
    if args.audio and not args.audio.is_file(): p.error("Audio file not found.")
    if output.exists(): p.error("Output already exists. Choose another --output filename.")
    w,h={"portrait":(1080,1920),"landscape":(1920,1080),"square":(1080,1080)}[args.format]
    with tempfile.TemporaryDirectory(prefix="thumbsync-") as temp:
        root=Path(temp)
        paths=[]
        for i,clip in enumerate(clips):
            print(f"Finishing scene {i+1}/{len(clips)}: {clip.name}",flush=True)
            dest=root/f"scene_{i:04d}.mp4"
            # Interpolate at the source resolution, then upscale; pad rather than crop.
            # FFmpeg interpolation needs neighboring frames and may shorten the tail.
            motion=f"tpad=stop_mode=clone:stop_duration=0.2,minterpolate=fps={args.fps}:mi_mode=mci" if args.interpolate else f"fps={args.fps}"
            filters=f"{motion},scale={w}:{h}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p"
            run("-i",clip,"-map","0:v:0","-an","-vf",filters,"-c:v","libx264","-preset","fast","-crf","20","-threads","2",dest)
            paths.append(dest.name)
        listing=root/"scenes.txt"
        listing.write_text("".join(f"file '{name}'\n" for name in paths),encoding="utf-8")
        joined=root/"joined.mp4"
        run("-f","concat","-safe","1","-i",listing,"-c","copy",joined)
        if args.audio:
            run("-i",joined,"-i",args.audio,"-map","0:v:0","-map","1:a:0","-c:v","copy","-c:a","aac","-af","apad","-shortest","-movflags","+faststart",output)
        else:
            run("-i",joined,"-c","copy","-movflags","+faststart",output)
    print(f"Exported: {output}",flush=True)

if __name__=="__main__":
    main()
