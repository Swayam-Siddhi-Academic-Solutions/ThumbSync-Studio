# ThumbSync Neural Voice Studio (local companion)

This workspace performs **speech-to-speech neural voice conversion**, not TTS and not a browser pitch filter. The separate Seed-VC V1 offline speech model takes an original recording plus a reference voice, with no source pitch conditioning. It attempts to preserve what the speaker says while matching the reference vocal identity. Start with Kannada / Kanglish test clips; pronunciation fidelity and naturalness are not guaranteed.

## Mac setup (Apple Silicon)
1. Install Git, Python 3.10 and FFmpeg (if Homebrew is present: `brew install git python@3.10 ffmpeg`).
2. From the ThumbSync project root, review and run `bash voice-changer/neural/install-mac.sh`. It clones the separate upstream Seed-VC repository into `~/.thumbsync-voice/seed-vc` and installs its official macOS dependencies in a private Python virtual environment. No sudo, no system-wide pip.
3. Run `bash voice-changer/neural/start-mac.sh`. The companion binds only to `127.0.0.1:8766` and opens your browser. Keep Terminal open. The first inference downloads weights and may need several GB of disk space; conversion can be slow or run out of memory on an 8 GB Mac. This uses the V1 offline model rather than loading both V1 and heavier V2.
4. Upload your original recording and a 3–30 second clean female speech reference that you have permission to use. A 10–25 second Kannada reference in the desired delivery is recommended. Confirm permission, select Balanced, preview 15 seconds, then convert the full recording (up to 5 minutes). Export WAV. 

For longer videos split the original into separate segments. The neural model does not guarantee exact timing or every pronunciation. Test the language, voice, and sync before publication. If your reference changes the accent undesirably, choose a different authorized same-language reference.

## Linux / manually installed model

Install the separate upstream Seed-VC project following its installation guide. With that Python environment active, run:

```sh
python voice-changer/neural/server.py --seed-dir /absolute/path/to/seed-vc --python /absolute/path/to/venv/bin/python
```

FFmpeg and FFprobe must be in PATH. The server only supports local use and does not expose a public HTTP API, upload recordings to hosted inference, or store API keys. It retains the last result temporarily until the next conversion or server shutdown; download the output before beginning another. The upstream project and weights are independently distributed under GPL-3.0; this adapter invokes the unmodified upstream command line as a separate process. See the [Seed-VC source](https://github.com/Plachtaa/seed-vc) and [model card](https://huggingface.co/Plachta/Seed-VC) for their own terms and dependencies. The source/reference rights remain the user's responsibility.

## Validation scope

The companion is designed for Seed-VC's documented `inference.py` command. Its CLI is run with speech configuration (no F0 conditioning), 25 or 40 denoising steps, and length adjustment 1.0. The HTTP flow, audio preparation, argument construction, output validation, and cancellation can be tested independently; actual neural inference requires installed model weights and compatible PyTorch hardware. No quality claim is made until the user's own Kannada recordings and female reference have been auditioned.
