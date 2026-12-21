#!/usr/bin/env python3
# JEV 交互台服务：静态页面 + /api/systemone 转发到本地 Kev(8009) + 用户交互留档
import json, os, time, urllib.request, urllib.error, threading, datetime
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

ROOT = os.path.dirname(os.path.abspath(__file__))
KEV = "http://127.0.0.1:8009/v1/systemone"
LIVE = os.path.join(ROOT, "data", "live_traces.jsonl")
LOCK = threading.Lock()

class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)
    def log_message(self, fmt, *args):
        pass
    def _json(self, code, obj):
        b = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code); self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_GET(self):
        if self.path == "/api/health":
            up = False
            try:
                urllib.request.urlopen("http://127.0.0.1:8009/", timeout=1)
                up = True
            except urllib.error.HTTPError:
                up = True
            except Exception:
                up = False
            return self._json(200, {"webapp": "ok", "kev_up": up})
        if self.path == "/api/live":
            rows = []
            if os.path.exists(LIVE):
                for l in open(LIVE, encoding="utf-8"):
                    try: rows.append(json.loads(l))
                    except Exception: pass
            return self._json(200, rows)
        if self.path == "/" or self.path.startswith("/?"):
            self.path = "/index.html"
        return super().do_GET()
    def do_POST(self):
        if self.path != "/api/systemone":
            return self._json(404, {"error": "not found"})
        n = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(n)
        t0 = time.time()
        try:
            req = urllib.request.Request(KEV, data=body, headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=180) as r:
                raw = r.read().decode("utf-8"); code = r.status
        except urllib.error.HTTPError as e:
            raw = e.read().decode("utf-8", "ignore"); code = e.code
        except Exception as e:
            return self._json(502, {"error": f"无法连接本地 Kev 服务(8009): {e}"})
        wall = round((time.time() - t0) * 1000, 1)
        try:
            reqj = json.loads(body.decode("utf-8")); respj = json.loads(raw)
            with LOCK:
                with open(LIVE, "a", encoding="utf-8") as f:
                    f.write(json.dumps({"ts": datetime.datetime.now().isoformat(timespec="seconds"), "request": reqj, "response": respj, "wall_ms": wall, "http_code": code}, ensure_ascii=False) + "\n")
        except Exception:
            pass
        b = raw.encode("utf-8")
        self.send_response(code); self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(b))); self.send_header("X-Wall-Ms", str(wall)); self.end_headers(); self.wfile.write(b)

if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8010"))
    print(f"JEV review app on http://0.0.0.0:{port}  (proxying {KEV})", flush=True)
    ThreadingHTTPServer(("0.0.0.0", port), H).serve_forever()
