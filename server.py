"""Serve the local workbench and run Tesseract on uploaded sketch crops."""
import argparse
import csv
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import threading
import webbrowser
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

WEB = Path(__file__).parent / "web"
ASSETS = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/styles.css": ("styles.css", "text/css; charset=utf-8"),
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
    "/hardware.js": ("hardware.js", "text/javascript; charset=utf-8"),
}
MAX_IMAGE = 8 * 1024 * 1024
OCR_SLOT = threading.BoundedSemaphore(2)


def tesseract_path():
    installed = shutil.which("tesseract")
    if installed:
        return installed
    if os.name == "nt":
        for key in ("ProgramFiles", "ProgramFiles(x86)"):
            if folder := os.environ.get(key):
                executable = Path(folder) / "Tesseract-OCR" / "tesseract.exe"
                if executable.is_file():
                    return str(executable)
    return None


def recognize(image, executable):
    with tempfile.TemporaryDirectory(prefix="kitchen-ocr-") as directory:
        source = Path(directory) / "sketch.png"
        source.write_bytes(image)
        result = subprocess.run(
            [executable, str(source), "stdout", "-l", "eng", "--psm", "11", "tsv"],
            capture_output=True, check=True, text=True, encoding="utf-8",
            errors="replace", timeout=30,
        )

    groups = {}
    for word in csv.DictReader(io.StringIO(result.stdout), delimiter="\t"):
        if word.get("level") != "5" or not (word.get("text") or "").strip():
            continue
        confidence = float(word["conf"])
        if confidence < 0:
            continue
        key = (word["block_num"], word["par_num"], word["line_num"])
        left, top, width, height = (
            int(word[field]) for field in ("left", "top", "width", "height")
        )
        groups.setdefault(key, []).append((word["text"], confidence, left, top, left + width, top + height))

    lines = []
    for words in groups.values():
        lines.append({
            "text": " ".join(word[0] for word in words),
            "confidence": round(sum(word[1] for word in words) / len(words)),
            "box": [min(word[2] for word in words), min(word[3] for word in words),
                    max(word[4] for word in words), max(word[5] for word in words)],
        })
    return sorted(lines, key=lambda line: (line["box"][1], line["box"][0]))


class WorkbenchHandler(BaseHTTPRequestHandler):
    def reply(self, status, content_type, payload):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(payload)

    def json_reply(self, status, payload):
        self.reply(status, "application/json", json.dumps(payload).encode())

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/api/status":
            self.json_reply(HTTPStatus.OK, {"ocrAvailable": bool(tesseract_path())})
        elif path in ASSETS:
            name, content_type = ASSETS[path]
            self.reply(HTTPStatus.OK, content_type, (WEB / name).read_bytes())
        else:
            self.send_error(HTTPStatus.NOT_FOUND)

    def do_POST(self):
        if self.path != "/api/scan":
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        origin = self.headers.get("Origin")
        if origin and urlsplit(origin).netloc != self.headers.get("Host"):
            self.json_reply(HTTPStatus.FORBIDDEN, {"error": "Open the workbench from its own address."})
            return
        if self.headers.get_content_type() != "image/png":
            self.json_reply(HTTPStatus.UNSUPPORTED_MEDIA_TYPE, {"error": "Expected a PNG image."})
            return
        length = self.headers.get("Content-Length", "")
        if not length.isdecimal() or not 0 < int(length) <= MAX_IMAGE:
            self.json_reply(HTTPStatus.BAD_REQUEST, {"error": "Image exceeds the 8 MB scan limit or is empty."})
            return
        image = self.rfile.read(int(length))
        if not image.startswith(b"\x89PNG\r\n\x1a\n"):
            self.json_reply(HTTPStatus.BAD_REQUEST, {"error": "Could not decode the sketch as PNG."})
            return
        executable = tesseract_path()
        if not executable:
            self.json_reply(HTTPStatus.SERVICE_UNAVAILABLE, {
                "error": "Install Tesseract with English data to scan sketches. You can still mark the layout manually.",
            })
            return
        if not OCR_SLOT.acquire(blocking=False):
            self.json_reply(HTTPStatus.SERVICE_UNAVAILABLE, {"error": "The scanner is busy. Try again shortly."})
            return
        try:
            lines = recognize(image, executable)
        except subprocess.TimeoutExpired:
            self.json_reply(HTTPStatus.GATEWAY_TIMEOUT, {"error": "The scan timed out. Try a smaller crop."})
        except (OSError, subprocess.CalledProcessError, ValueError):
            self.json_reply(HTTPStatus.UNPROCESSABLE_ENTITY, {
                "error": "Tesseract could not read this image. Check that its English language data is installed.",
            })
        else:
            self.json_reply(HTTPStatus.OK, {"lines": lines})
        finally:
            OCR_SLOT.release()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=3000)
    parser.add_argument("--open", action="store_true", help="Open the workbench in the default browser")
    args = parser.parse_args()
    with ThreadingHTTPServer((args.host, args.port), WorkbenchHandler) as server:
        url = f"http://{'localhost' if args.host == '0.0.0.0' else args.host}:{server.server_port}"
        print(f"Kitchen Hardware Maker is running at {url}", flush=True)
        if args.open:
            threading.Thread(target=webbrowser.open, args=(url,), daemon=True).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
