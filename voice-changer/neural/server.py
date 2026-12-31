#!/usr/bin/env python3
"""Private loopback-only ThumbSync neural voice conversion companion.
Calls a separately installed, unmodified Seed-VC inference CLI. No remote audio API.
"""
import argparse
import email.policy
from email.parser import BytesParser
import json
import os
from pathlib import Path
import secrets
import shutil
import signal
import subprocess
import tempfile
import threading
import time
import urllib.parse
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = Path(__file__).resolve().parent
MAX_UPLOAD = 70 * 1024 * 1024
MAX_SOURCE = 300.0
MAX_REFERENCE = 30.0
LOCK = threading.RLock()
JOBS = {}
CONFIG = None
ROOT = None
TOKEN = secrets.token_urlsafe(32)

def json_bytes(obj):
    return json.dumps(obj, ensure_ascii=False).encode("utf-8")

def run_checked(args, timeout=120):
    p = subprocess.run(args, capture_output=True, text=True, timeout=timeout, check=False)
    if p.returncode:
        raise RuntimeError((p.stderr or p.stdout or "Audio decoding failed.")[-1000:])
    return p.stdout

def wav_duration(path):
    with wave.open(str(path), "rb") as audio:
        if audio.getnframes() <= 0 or audio.getframerate() <= 0:
            raise ValueError("The audio file is empty.")
        return audio.getnframes() / audio.getframerate()


def wav_input(src, dst, limit=None):
    args = [CONFIG.ffmpeg, "-hide_banner", "-loglevel", "error", "-nostdin",
            "-i", str(src), "-map", "0:a:0", "-vn"]
    if limit is not None:
        args += ["-t", str(limit)]
    args += ["-ac", "1", "-ar", "22050", "-c:a", "pcm_s16le", "-y", str(dst)]
    run_checked(args, timeout=180)

def get_fields(body, content_type):
    if not content_type.lower().startswith("multipart/form-data"):
        raise ValueError("Expected multipart audio form.")
    msg = BytesParser(policy=email.policy.default).parsebytes(
        ("Content-Type: " + content_type + "\r\nMIME-Version: 1.0\r\n\r\n").encode() + body
    )
    if not msg.is_multipart():
        raise ValueError("Invalid upload format.")
    fields = {}
    for part in msg.iter_parts():
        name = part.get_param("name", header="content-disposition")
        if name not in ("source", "reference", "mode", "quality", "consent") or name in fields:
            raise ValueError("Unexpected or duplicated form field.")
        fields[name] = part.get_payload(decode=True) or b""
    return fields

def state(job):
    return {k: job[k] for k in ("id", "status", "message", "seconds", "mode", "elapsed")
            if k in job}

def update(job, **kwargs):
    with LOCK:
        job.update(kwargs)
        job["elapsed"] = round(time.monotonic() - job["started"])

def cancelled(job):
    with LOCK:
        return bool(job.get("cancel"))

def terminate(p):
    if not p or p.poll() is not None:
        return
    try:
        if os.name == "posix":
            os.killpg(p.pid, signal.SIGTERM)
        else:
            p.terminate()
    except ProcessLookupError:
        return
    try:
        p.wait(timeout=5)
    except subprocess.TimeoutExpired:
        try:
            if os.name == "posix":
                os.killpg(p.pid, signal.SIGKILL)
            else:
                p.kill()
        except ProcessLookupError:
            pass

def convert(job):
    folder = job["folder"]
    try:
        update(job, status="preparing", message="Checking and decoding source and female reference…")
        original, target = folder / "source.upload", folder / "reference.upload"
        # Decode with a strict time bound and inspect the actual PCM sample
        # count. Browser MediaRecorder WebM files often have no duration tag.
        source_bound = 15 if job["mode"] == "preview" else MAX_SOURCE + 1
        wav_input(original, folder / "source.wav", source_bound)
        wav_input(target, folder / "reference.wav", MAX_REFERENCE + 1)
        n, target_length = wav_duration(folder / "source.wav"), wav_duration(folder / "reference.wav")
        if n < 1:
            raise ValueError("The source must contain at least one second of speech.")
        if target_length < 3 or target_length > MAX_REFERENCE + .05:
            raise ValueError("Use a clean female reference of 3–30 seconds (10–25 seconds recommended).")
        if job["mode"] == "full" and n > MAX_SOURCE + .05:
            raise ValueError("Full conversion limit: 5 minutes. Split the source into shorter recordings.")
        if cancelled(job):
            raise InterruptedError("Conversion cancelled.")
        output = folder / "output"
        output.mkdir()
        # Offline speech model: no F0 conditioning so the target supplies
        # vocal identity/register. No style translation or pitch-only fallback.
        cmd = [str(CONFIG.python), "inference.py",
               "--source", str(folder / "source.wav"),
               "--target", str(folder / "reference.wav"), "--output", str(output),
               "--diffusion-steps", str(job["steps"]),
               "--length-adjust", "1.0", "--inference-cfg-rate", "0.7",
               "--f0-condition", "False", "--auto-f0-adjust", "False",
               "--semi-tone-shift", "0", "--fp16", "False"]
        env = dict(os.environ)
        env.setdefault("PYTORCH_ENABLE_MPS_FALLBACK", "1")
        env.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
        env["PYTHONUNBUFFERED"] = "1"
        update(job, status="model", message="Loading neural model or downloading weights. The first conversion may take some time.", seconds=round(n, 2))
        log = folder / "inference.log"
        with log.open("w", encoding="utf-8") as handle:
            p = subprocess.Popen(cmd, cwd=CONFIG.seed_dir, env=env,
                                 stdout=handle, stderr=subprocess.STDOUT,
                                 start_new_session=(os.name == "posix"))
            with LOCK:
                job["process"] = p
            while p.poll() is None:
                if cancelled(job):
                    terminate(p)
                    raise InterruptedError("Conversion cancelled.")
                update(job, message="Neural speech conversion running on your computer. Keep this window open.")
                time.sleep(1)
            with LOCK:
                job.pop("process", None)
        if cancelled(job):
            raise InterruptedError("Conversion cancelled.")
        if p.returncode:
            lines = log.read_text(encoding="utf-8", errors="replace").splitlines()
            detail = "\n".join(lines[-14:])[-1600:]
            raise RuntimeError("Seed-VC did not complete. Check the model setup, internet connection for weights, and available RAM.\n" + detail)
        found = sorted(output.glob("*.wav"))
        if len(found) != 1:
            raise RuntimeError("Expected one converted WAV from Seed-VC, but received " + str(len(found)) + ".")
        # Verify the output is readable and non-empty. Preserve model output
        # rather than applying pitch or time processing over it.
        with wave.open(str(found[0]), "rb") as w:
            if w.getnframes() <= 0 or w.getframerate() <= 0:
                raise RuntimeError("The model returned an empty WAV.")
            result_seconds = w.getnframes() / w.getframerate()
        if result_seconds < max(.5, n*.55) or result_seconds > n*1.55 + 1:
            raise RuntimeError("The result duration is unexpected. Try a shorter source clip.")
        result = folder / "converted.wav"
        shutil.copyfile(found[0], result)
        update(job, status="done", message="Neural conversion complete. Listen before exporting.", seconds=round(result_seconds, 2), result=result)
    except InterruptedError as e:
        update(job, status="cancelled", message=str(e))
    except Exception as e:
        update(job, status="error", message=str(e))
    finally:
        with LOCK:
            job.pop("process", None)
        # Keep only the completed WAV and short diagnostic log until the next job.
        for name in ("source.upload", "reference.upload", "source.wav", "reference.wav"):
            try:
                (folder / name).unlink(missing_ok=True)
            except OSError:
                pass
        shutil.rmtree(folder / "output", ignore_errors=True)
        if job.get("status") != "done":
            (folder / "converted.wav").unlink(missing_ok=True)

class Handler(BaseHTTPRequestHandler):
    server_version = "ThumbSync-Neural/1.0"
    def log_message(self, fmt, *args):
        # No recording names, tokens or private diagnostics in access logs.
        pass
    def send_payload(self, status, data, content_type, extra=None):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Frame-Options", "DENY")
        if extra:
            for k, v in extra.items(): self.send_header(k, v)
        self.end_headers()
        try:
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError):
            pass
    def j(self, code, obj):
        self.send_payload(code, json_bytes(obj), "application/json; charset=utf-8")
    def trusted_host(self):
        return self.headers.get("Host") in (f"127.0.0.1:{CONFIG.port}", f"localhost:{CONFIG.port}")
    def authorized(self):
        return self.trusted_host() and secrets.compare_digest(self.headers.get("X-ThumbSync-Token", ""), TOKEN)
    def do_GET(self):
        if not self.trusted_host():
            return self.j(403, {"error": "Loopback host only."})
        path = urllib.parse.urlsplit(self.path).path
        if path in ("/", "/index.html"):
            html = (HERE / "index.html").read_text(encoding="utf-8")
            html = html.replace("__LOCAL_TOKEN__", TOKEN)
            return self.send_payload(200, html.encode(), "text/html; charset=utf-8")
        if path == "/api/health":
            if not self.authorized(): return self.j(403, {"error":"Unauthorized."})
            return self.j(200, {"ready": True, "engine":"Seed-VC offline speech", "max_source":MAX_SOURCE})
        if path.startswith("/api/jobs/"):
            if not self.authorized(): return self.j(403, {"error":"Unauthorized."})
            parts = path.strip("/").split("/")
            if len(parts) not in (3,4): return self.j(404, {"error":"Not found."})
            with LOCK:
                job = JOBS.get(parts[2])
                if job is None: return self.j(404, {"error":"Conversion not found."})
                if len(parts) == 3: return self.j(200, state(job))
                if parts[3] == "audio" and job["status"] == "done":
                    try: data = job["result"].read_bytes()
                    except OSError: return self.j(404, {"error":"Result unavailable."})
                    return self.send_payload(200, data, "audio/wav")
            return self.j(404, {"error":"Result unavailable."})
        return self.j(404, {"error":"Not found."})
    def do_POST(self):
        if not self.authorized():
            return self.j(403, {"error":"Unauthorized."})
        origin = self.headers.get("Origin")
        if origin != f"http://{self.headers.get('Host')}":
            return self.j(403, {"error":"Only requests from the local Voice Studio are accepted."})
        path = urllib.parse.urlsplit(self.path).path
        if path.startswith("/api/jobs/") and path.endswith("/cancel"):
            parts = path.strip("/").split("/")
            with LOCK:
                job = JOBS.get(parts[2]) if len(parts) == 4 else None
                if not job: return self.j(404, {"error":"Conversion not found."})
                job["cancel"] = True
            return self.j(200, {"ok":True})
        if path != "/api/convert":
            return self.j(404, {"error":"Not found."})
        try:
            n = int(self.headers.get("Content-Length", "0"))
            if n <= 0 or n > MAX_UPLOAD:
                return self.j(413, {"error":"Total upload limit is 70 MB."})
            with LOCK:
                if any(j["status"] not in ("done","error","cancelled") for j in JOBS.values()):
                    return self.j(409, {"error":"A conversion is already running."})
            fields = get_fields(self.rfile.read(n), self.headers.get("Content-Type", ""))
            if not fields.get("source") or not fields.get("reference") or fields.get("consent") != b"yes":
                return self.j(400, {"error":"Source, reference, and reference voice permission confirmation are required."})
            mode = fields.get("mode", b"preview").decode("ascii")
            quality = fields.get("quality", b"balanced").decode("ascii")
            if mode not in ("preview","full") or quality not in ("balanced","studio"):
                return self.j(400, {"error":"Invalid conversion options."})
            with LOCK:
                if any(j["status"] not in ("done","error","cancelled") for j in JOBS.values()):
                    return self.j(409, {"error":"A conversion is already running."})
                for prior in JOBS.values(): shutil.rmtree(prior["folder"], ignore_errors=True)
                JOBS.clear()
                jid = secrets.token_hex(12)
                folder = ROOT / jid
                folder.mkdir(mode=0o700)
                (folder / "source.upload").write_bytes(fields["source"])
                (folder / "reference.upload").write_bytes(fields["reference"])
                job = {"id":jid,"folder":folder,"status":"queued","message":"Queued",
                       "mode":mode,"steps":25 if quality=="balanced" else 40,
                       "started":time.monotonic(),"elapsed":0,"cancel":False}
                JOBS[jid] = job
                threading.Thread(target=convert,args=(job,),daemon=True).start()
            return self.j(202, {"id":jid})
        except (ValueError, UnicodeError) as e:
            return self.j(400, {"error":str(e)})
        except Exception as e:
            return self.j(500, {"error":str(e)})

def main():
    global CONFIG, ROOT
    parser = argparse.ArgumentParser()
    parser.add_argument("--seed-dir",type=Path,required=True)
    parser.add_argument("--python",type=Path,required=True)
    parser.add_argument("--port",type=int,default=8766)
    parser.add_argument("--no-browser",action="store_true")
    CONFIG = parser.parse_args()
    CONFIG.seed_dir = CONFIG.seed_dir.resolve()
    CONFIG.python = CONFIG.python.absolute()
    CONFIG.ffmpeg, CONFIG.ffprobe = shutil.which("ffmpeg"), shutil.which("ffprobe")
    if not (CONFIG.seed_dir/"inference.py").exists() or not CONFIG.python.is_file():
        parser.error("Install Seed-VC and its Python virtual environment before launching.")
    if not CONFIG.ffmpeg or not CONFIG.ffprobe:
        parser.error("ffmpeg and ffprobe are required.")
    with tempfile.TemporaryDirectory(prefix="thumbsync-neural-") as temp:
        ROOT = Path(temp)
        server = ThreadingHTTPServer(("127.0.0.1",CONFIG.port), Handler)
        url = f"http://127.0.0.1:{CONFIG.port}/"
        print("ThumbSync Neural Voice Studio:", url, flush=True)
        print("Keep this Terminal window open. Ctrl+C stops the local server.", flush=True)
        if not CONFIG.no_browser:
            import webbrowser
            webbrowser.open(url)
        try: server.serve_forever()
        except KeyboardInterrupt: pass
        finally:
            for j in JOBS.values():
                j["cancel"] = True
                terminate(j.get("process"))
            server.server_close()

if __name__=="__main__":
    main()
