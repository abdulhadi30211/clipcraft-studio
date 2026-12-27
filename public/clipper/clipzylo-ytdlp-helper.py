#!/usr/bin/env python3
"""ClipZylo yt-dlp helper.

Runs on YOUR computer and lets the ClipZylo page in your browser download a
YouTube video (or only a clip range) with yt-dlp. Nothing goes through any
server: the page talks to http://127.0.0.1:8765 on this machine only.

Setup:
    pip install -U yt-dlp        (and install ffmpeg)
    python clipzylo-ytdlp-helper.py --allow-origin https://your-clipzylo-address

Keep this window open while you use the clipper. Press Ctrl+C to stop.
Only download videos you own or have permission to use.
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

DEFAULT_ORIGINS = re.compile(
    r"^(https://[a-z0-9-]+\.lovable\.app|http://(localhost|127\.0\.0\.1)(:\d+)?)$"
)
YT_URL = re.compile(
    r"^https://(www\.|m\.|music\.)?(youtube\.com/(watch\?v=|shorts/|live/|embed/)|youtu\.be/)"
    r"[A-Za-z0-9_-]{11}([&?#/].*)?$"
)
FORMATS = {"360", "480", "720", "1080"}
JOBS = {}
LOCK = threading.Lock()
WORKDIR = tempfile.mkdtemp(prefix="clipzylo-ytdlp-")
EXTRA_ORIGINS = set()


def ytdlp_cmd():
    """yt-dlp as a Python module if installed that way, else the yt-dlp program."""
    try:
        import yt_dlp  # noqa: F401

        return [sys.executable, "-m", "yt_dlp"]
    except Exception:
        exe = shutil.which("yt-dlp")
        return [exe] if exe else None


def ytdlp_version():
    cmd = ytdlp_cmd()
    if not cmd:
        return None
    try:
        out = subprocess.run(cmd + ["--version"], capture_output=True, text=True, timeout=30)
        return out.stdout.strip() or None
    except Exception:
        return None


def origin_allowed(origin):
    return bool(origin) and (origin in EXTRA_ORIGINS or bool(DEFAULT_ORIGINS.match(origin)))


def friendly_error(text):
    low = text.lower()
    if "sign in to confirm your age" in low or "age-restricted" in low:
        return "AGE_RESTRICTED", "This video is age-restricted."
    if "private video" in low:
        return "PRIVATE_VIDEO", "This video is private."
    if "members-only" in low or "join this channel" in low:
        return "MEMBERS_ONLY", "This video is for channel members only."
    if "video unavailable" in low or "has been removed" in low:
        return "VIDEO_UNAVAILABLE", "YouTube says this video is unavailable."
    if "not a bot" in low or "sign in to confirm" in low:
        return "BOT_CHECK", (
            "YouTube asked this computer to sign in. Update yt-dlp (pip install -U yt-dlp) "
            "and try again a little later."
        )
    if "ffmpeg" in low and ("not found" in low or "not installed" in low):
        return "FFMPEG_MISSING", "ffmpeg is not installed. Install ffmpeg and start the helper again."
    lines = [line for line in text.strip().splitlines() if line.strip()]
    last = lines[-1] if lines else "yt-dlp failed."
    return "YTDLP_FAILED", last[-300:]


def run_job(job_id, url, fmt, start, end):
    job = JOBS[job_id]
    cmd = ytdlp_cmd()
    if not cmd:
        job.update(status="FAILED", errorCode="YTDLP_MISSING",
                   error="yt-dlp is not installed. Run: pip install -U yt-dlp")
        return
    out_tpl = os.path.join(WORKDIR, job_id + ".%(ext)s")
    selector = (
        "bv*[height<={h}][vcodec^=avc1]+ba[ext=m4a]/bv*[height<={h}]+ba/b[height<={h}]/b"
    ).format(h=fmt)
    args = cmd + [
        "--no-playlist", "--no-warnings", "--newline", "--progress", "--no-simulate",
        "--print", "before_dl:CZMETA %(duration)s|%(title)s",
        "--progress-template", "download:CZPCT %(progress._percent_str)s",
        "-f", selector, "--merge-output-format", "mp4", "--remux-video", "mp4",
        "-o", out_tpl,
    ]
    if start is not None or end is not None:
        section = "*%s-%s" % (start if start is not None else 0, end if end is not None else "inf")
        args += ["--download-sections", section, "--force-keyframes-at-cuts"]
    args.append(url)
    job.update(status="IN_PROGRESS", progress={"stage": "extracting", "percent": 0})
    log = []
    try:
        proc = subprocess.Popen(args, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                text=True, encoding="utf-8", errors="replace")
        job["proc"] = proc
        for line in proc.stdout:
            line = line.strip()
            if not line:
                continue
            if line.startswith("CZMETA "):
                dur, _, title = line[7:].partition("|")
                job["title"] = title
                try:
                    job["duration"] = int(float(dur))
                except ValueError:
                    pass
                job["progress"] = {"stage": "downloading", "percent": 1}
            elif line.startswith("CZPCT "):
                m = re.search(r"([\d.]+)%", line)
                if m:
                    pct = min(95, int(float(m.group(1)) * 0.95))
                    job["progress"] = {"stage": "downloading",
                                       "percent": max(pct, job["progress"].get("percent", 0))}
            else:
                if "[Merger]" in line or "[VideoRemuxer]" in line or "ffmpeg" in line.lower():
                    job["progress"] = {"stage": "processing",
                                       "percent": max(96, job["progress"].get("percent", 0))}
                log.append(line)
                del log[:-40]
        code = proc.wait()
    except Exception as exc:  # pragma: no cover - defensive
        job.update(status="FAILED", errorCode="YTDLP_FAILED", error=str(exc))
        return
    if job.get("cancelled"):
        job.update(status="FAILED", errorCode="CANCELLED", error="Cancelled.")
        return
    files = [f for f in os.listdir(WORKDIR) if f.startswith(job_id + ".") and not f.endswith(".part")]
    if code != 0 or not files:
        err_code, message = friendly_error("\n".join(log))
        job.update(status="FAILED", errorCode=err_code, error=message)
        return
    path = os.path.join(WORKDIR, files[0])
    job.update(status="COMPLETED", path=path, fileSize=os.path.getsize(path), actualFormat=fmt)
    job.pop("progress", None)


def public_job(job):
    keys = ("jobId", "status", "title", "duration", "progress", "errorCode", "error",
            "fileSize", "actualFormat")
    return {k: job[k] for k in keys if k in job}


def cleanup_old():
    now = time.time()
    with LOCK:
        for job_id in [j for j, job in JOBS.items() if now - job["created"] > 3600]:
            path = JOBS[job_id].get("path")
            if path and os.path.exists(path):
                os.remove(path)
            del JOBS[job_id]


class Handler(BaseHTTPRequestHandler):
    server_version = "ClipZyloHelper/1.0"

    def log_message(self, fmt, *args):
        sys.stderr.write("  %s\n" % (fmt % args))

    def cors(self):
        origin = self.headers.get("Origin", "")
        if origin_allowed(origin):
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Allow-Private-Network", "true")
            self.send_header("Access-Control-Expose-Headers", "Content-Length, X-File-Size")
            self.send_header("Access-Control-Max-Age", "600")

    def send_json(self, status, body):
        data = json.dumps(body).encode("utf-8")
        self.send_response(status)
        self.cors()
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def guard(self):
        """Only pages you allowed may use the helper."""
        origin = self.headers.get("Origin", "")
        if origin_allowed(origin):
            return True
        if not origin and self.client_address[0] in ("127.0.0.1", "::1") and self.command == "GET":
            return True  # opened directly on this computer, e.g. /health in a browser tab
        self.send_json(403, {
            "code": "ORIGIN_NOT_ALLOWED",
            "error": "This site is not allowed. Restart the helper with: --allow-origin " + (origin or "<site address>"),
        })
        return False

    def do_OPTIONS(self):
        self.send_response(204)
        self.cors()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        if not self.guard():
            return
        parsed = urlparse(self.path)
        query = parse_qs(parsed.query)
        job_id = (query.get("jobId") or [""])[0]
        if parsed.path == "/health":
            self.send_json(200, {"ok": True, "name": "clipzylo-ytdlp-helper",
                                 "ytdlp": ytdlp_version(), "ffmpeg": bool(shutil.which("ffmpeg"))})
        elif parsed.path == "/status":
            job = JOBS.get(job_id)
            if not job:
                self.send_json(404, {"code": "NOT_FOUND", "error": "Download job not found."})
            else:
                self.send_json(200, public_job(job))
        elif parsed.path == "/file":
            job = JOBS.get(job_id)
            if not job or job.get("status") != "COMPLETED":
                self.send_json(409, {"code": "NOT_READY", "error": "The video is not ready yet."})
                return
            path = job["path"]
            self.send_response(200)
            self.cors()
            self.send_header("Content-Type", "video/mp4")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(job["fileSize"]))
            self.send_header("X-File-Size", str(job["fileSize"]))
            self.end_headers()
            try:
                with open(path, "rb") as fh:
                    shutil.copyfileobj(fh, self.wfile, 1024 * 256)
            except (BrokenPipeError, ConnectionResetError):
                pass
        else:
            self.send_json(404, {"code": "NOT_FOUND", "error": "Unknown address."})

    def do_POST(self):
        if not self.guard():
            return
        if urlparse(self.path).path != "/start":
            self.send_json(404, {"code": "NOT_FOUND", "error": "Unknown address."})
            return
        if "application/json" not in (self.headers.get("Content-Type") or ""):
            self.send_json(400, {"code": "INVALID_REQUEST", "error": "Invalid request."})
            return
        try:
            length = min(int(self.headers.get("Content-Length") or 0), 10000)
            body = json.loads(self.rfile.read(length).decode("utf-8"))
            url = str(body.get("url", ""))
            fmt = str(body.get("format", "720"))
            start = body.get("startTime")
            end = body.get("endTime")
            for value in (start, end):
                if value is not None and (not isinstance(value, int) or value < 0):
                    raise ValueError("range")
            if start is not None and end is not None and end <= start:
                raise ValueError("range")
            if not YT_URL.match(url) or fmt not in FORMATS:
                raise ValueError("url")
        except Exception:
            self.send_json(400, {"code": "INVALID_REQUEST",
                                 "error": "That is not a valid YouTube video link or clip range."})
            return
        cleanup_old()
        job_id = uuid.uuid4().hex
        JOBS[job_id] = {"jobId": job_id, "status": "IN_QUEUE", "title": "", "duration": 0,
                        "created": time.time(), "progress": {"stage": "queued", "percent": 0}}
        threading.Thread(target=run_job, args=(job_id, url, fmt, start, end), daemon=True).start()
        self.send_json(200, public_job(JOBS[job_id]))


def main():
    parser = argparse.ArgumentParser(description="ClipZylo yt-dlp helper")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--allow-origin", action="append", default=[],
                        help="Address of your ClipZylo site, e.g. https://example.com (repeatable)")
    args = parser.parse_args()
    for origin in args.allow_origin:
        EXTRA_ORIGINS.add(origin.rstrip("/"))
    version = ytdlp_version()
    print("ClipZylo yt-dlp helper is running at http://127.0.0.1:%d" % args.port)
    print("  yt-dlp : %s" % (version or "NOT FOUND - run: pip install -U yt-dlp"))
    print("  ffmpeg : %s" % ("found" if shutil.which("ffmpeg") else "NOT FOUND - install ffmpeg"))
    if EXTRA_ORIGINS:
        print("  allowed: %s" % ", ".join(sorted(EXTRA_ORIGINS)))
    print("Keep this window open. Press Ctrl+C to stop.\n")
    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        shutil.rmtree(WORKDIR, ignore_errors=True)


if __name__ == "__main__":
    main()
