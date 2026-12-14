#!/usr/bin/env python3
"""Serve ThumbSync AI Video locally and bridge to a loopback-only ComfyUI."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit, parse_qs
import argparse
import http.client
import re
import shutil
import webbrowser

HOST, PORT, COMFY_PORT = "127.0.0.1", 8765, 8188
ORIGIN = f"http://{HOST}:{PORT}"
PAGE = Path(__file__).with_name("index.html")

class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.handle_request()
    def do_POST(self):
        self.handle_request()
    def do_HEAD(self):
        self.handle_request()
    def handle_request(self):
        if self.headers.get("Host") != f"{HOST}:{PORT}" or self.headers.get("Origin") not in (None, ORIGIN) or self.headers.get("Sec-Fetch-Site") == "cross-site":
            self.send_error(403, "Local access only")
            return
        path = urlsplit(self.path)
        if self.command in ("GET", "HEAD") and path.path in ("/", "/index.html"):
            body = PAGE.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            if self.command == "GET":
                self.wfile.write(body)
            return
        if not path.path.startswith("/comfy/"):
            self.send_error(404)
            return
        target = path.path[len("/comfy"):]
        allowed = self.command in ("GET", "HEAD") and (target in ("/system_stats", "/object_info", "/queue") or re.fullmatch(r"/history/[a-zA-Z0-9-]{1,80}", target) or target == "/view")
        allowed = allowed or (self.command == "POST" and target in ("/prompt", "/upload/image") and self.headers.get("Origin") == ORIGIN)
        if not allowed:
            self.send_error(403, "Unsupported route")
            return
        if target == "/view" and parse_qs(path.query).get("type") != ["output"]:
            self.send_error(403, "Only generated output can be viewed")
            return
        try:
            n = int(self.headers.get("Content-Length", "0"))
            if n < 0 or n > 32 * 1024 * 1024:
                self.send_error(413)
                return
            body = self.rfile.read(n) if self.command == "POST" else None
            headers = {}
            for key in ("Content-Type", "Range"):
                if self.headers.get(key):
                    headers[key] = self.headers[key]
            conn = http.client.HTTPConnection(HOST, COMFY_PORT, timeout=120)
            try:
                conn.request(self.command, target + ("?" + path.query if path.query else ""), body=body, headers=headers)
                res = conn.getresponse()
                self.send_response(res.status)
                for key in ("Content-Type", "Content-Length", "Content-Range", "Accept-Ranges", "Content-Disposition"):
                    if res.getheader(key):
                        self.send_header(key, res.getheader(key))
                self.send_header("Cache-Control", "no-store")
                self.send_header("X-Content-Type-Options", "nosniff")
                self.end_headers()
                if self.command != "HEAD":
                    shutil.copyfileobj(res, self.wfile, 64 * 1024)
            finally:
                conn.close()
        except (BrokenPipeError, ConnectionResetError):
            pass
        except (OSError, ValueError, http.client.HTTPException) as exc:
            self.send_error(502, f"ComfyUI is not reachable on 127.0.0.1:{COMFY_PORT}")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--comfy-port", type=int, default=8188, help="Local ComfyUI port")
    args = parser.parse_args()
    if not 1 <= args.comfy_port <= 65535 or args.comfy_port == PORT:
        parser.error("Choose a valid ComfyUI port other than 8765")
    COMFY_PORT = args.comfy_port
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print("ThumbSync AI Video:", ORIGIN, flush=True)
    print(f"Start ComfyUI separately on 127.0.0.1:{COMFY_PORT}. Ctrl+C to stop.", flush=True)
    webbrowser.open(ORIGIN)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
