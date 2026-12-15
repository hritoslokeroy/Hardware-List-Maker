"""Serve the workbench and its bundled browser OCR assets."""
import argparse
import json
from pathlib import Path
import threading
import webbrowser
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

WEB = Path(__file__).parent / "web"
OCR_DIR = "vendor/ocr"
OCR_ASSETS = {
    f"{OCR_DIR}/tesseract.esm.min.js": "text/javascript; charset=utf-8",
    f"{OCR_DIR}/worker.min.js": "text/javascript; charset=utf-8",
    f"{OCR_DIR}/tesseract-core-lstm.wasm.js": "text/javascript; charset=utf-8",
    f"{OCR_DIR}/eng.traineddata.gz": "application/gzip",
}
ASSETS = {
    "index.html": "text/html; charset=utf-8",
    "styles.css": "text/css; charset=utf-8",
    "app.js": "text/javascript; charset=utf-8",
    "hardware.js": "text/javascript; charset=utf-8",
    "ocr.js": "text/javascript; charset=utf-8",
    "cabinet-scan.js": "text/javascript; charset=utf-8",
    **OCR_ASSETS,
}


class WorkbenchHandler(BaseHTTPRequestHandler):
    def reply(self, content_type, payload):
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/api/status":
            status = {"ocrAvailable": all((WEB / name).is_file() for name in OCR_ASSETS)}
            self.reply("application/json", json.dumps(status).encode())
            return
        name = "index.html" if path == "/" else path[1:]
        if name not in ASSETS or not (WEB / name).is_file():
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        self.reply(ASSETS[name], (WEB / name).read_bytes())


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
