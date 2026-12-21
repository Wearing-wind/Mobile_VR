#!/usr/bin/env python3
"""Mobile VR — zero-dependency REST backend (Python stdlib only).

Runs on the 1Panel host, reachable from the OpenResty container at 172.18.0.1:8787,
proxied publicly as https://waibhavmehta.dpdns.org/api/...

Endpoints:
  GET  /api/health              -> liveness + visit counter
  PUT  /api/sync/<key>          -> store a JSON blob (layout/notes/settings backup)
  GET  /api/sync/<key>          -> fetch it
  GET  /api/sync                -> list stored keys + timestamps
  POST /api/media               -> {name, type, data(base64)} saved to the site's media/ dir
  GET  /api/media               -> list uploaded media
  DELETE /api/media/<name>      -> remove one

Storage: flat JSON files in DATA_DIR. Media goes straight into the OpenResty
site root so nginx serves it as static files.
"""
import json, os, re, time, base64, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, unquote

DATA_DIR = '/opt/1panel/mvr-backend/data'
MEDIA_DIR = '/opt/1panel/apps/openresty/openresty/www/sites/waibhavmehta.dpdns.org/index/media'
PORT = 8787
MAX_BLOB = 4 * 1024 * 1024        # 4 MB JSON blobs
MAX_MEDIA = 40 * 1024 * 1024      # 40 MB media uploads

os.makedirs(DATA_DIR, exist_ok=True)
os.makedirs(MEDIA_DIR, exist_ok=True)

LOCK = threading.Lock()

def safe_key(k):
    return re.sub(r'[^a-zA-Z0-9._-]', '_', k)[:64]

def safe_name(n):
    return re.sub(r'[^a-zA-Z0-9._-]', '_', n)[:80]

class Handler(BaseHTTPRequestHandler):
    server_version = 'MVRBackend/1.0'

    def _json(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET,PUT,POST,DELETE,OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self._json(204, {})

    def _body(self, cap):
        n = int(self.headers.get('Content-Length') or 0)
        if n > cap:
            return None
        return self.rfile.read(n) if n else b''

    def do_GET(self):
        path = unquote(urlparse(self.path).path)
        try:
            if path == '/api/health':
                v = self._bump_visits()
                self._json(200, {'ok': True, 'service': 'mobile-vr-backend', 'time': int(time.time()), 'visits': v})
                return
            if path == '/api/sync':
                items = []
                for f in sorted(os.listdir(DATA_DIR)):
                    p = os.path.join(DATA_DIR, f)
                    items.append({'key': f[:-5] if f.endswith('.json') else f, 'size': os.path.getsize(p), 'ts': int(os.path.getmtime(p))})
                self._json(200, {'ok': True, 'items': items})
                return
            m = re.match(r'^/api/sync/([^/]+)$', path)
            if m:
                p = os.path.join(DATA_DIR, safe_key(m.group(1)) + '.json')
                if not os.path.exists(p):
                    self._json(404, {'ok': False, 'error': 'not found'})
                    return
                with open(p, 'rb') as fh:
                    raw = fh.read()
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.send_header('Content-Length', str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)
                return
            if path == '/api/media':
                out = []
                for f in sorted(os.listdir(MEDIA_DIR)):
                    p = os.path.join(MEDIA_DIR, f)
                    if os.path.isfile(p):
                        out.append({'name': f, 'size': os.path.getsize(p), 'url': '/media/' + f, 'ts': int(os.path.getmtime(p))})
                self._json(200, {'ok': True, 'items': out})
                return
            self._json(404, {'ok': False, 'error': 'unknown route'})
        except Exception as e:
            self._json(500, {'ok': False, 'error': str(e)})

    def _bump_visits(self):
        with LOCK:
            p = os.path.join(DATA_DIR, 'visits.txt')
            try:
                n = int(open(p).read().strip() or '0')
            except Exception:
                n = 0
            n += 1
            open(p, 'w').write(str(n))
            return n

    def do_PUT(self):
        path = unquote(urlparse(self.path).path)
        m = re.match(r'^/api/sync/([^/]+)$', path)
        if not m:
            self._json(404, {'ok': False, 'error': 'unknown route'})
            return
        raw = self._body(MAX_BLOB)
        if raw is None:
            self._json(413, {'ok': False, 'error': 'too large'})
            return
        try:
            json.loads(raw or b'{}')     # validate
        except Exception:
            self._json(400, {'ok': False, 'error': 'invalid JSON'})
            return
        p = os.path.join(DATA_DIR, safe_key(m.group(1)) + '.json')
        with LOCK:
            with open(p, 'wb') as fh:
                fh.write(raw or b'{}')
        self._json(200, {'ok': True, 'key': safe_key(m.group(1)), 'size': len(raw)})

    def do_POST(self):
        path = unquote(urlparse(self.path).path)
        if path != '/api/media':
            self._json(404, {'ok': False, 'error': 'unknown route'})
            return
        raw = self._body(MAX_MEDIA)
        if raw is None:
            self._json(413, {'ok': False, 'error': 'too large'})
            return
        try:
            d = json.loads(raw)
            name = safe_name(d.get('name') or 'upload.bin')
            data = base64.b64decode(d.get('data') or '')
        except Exception as e:
            self._json(400, {'ok': False, 'error': 'bad request: ' + str(e)})
            return
        if not data:
            self._json(400, {'ok': False, 'error': 'empty data'})
            return
        with LOCK:
            with open(os.path.join(MEDIA_DIR, name), 'wb') as fh:
                fh.write(data)
        self._json(200, {'ok': True, 'name': name, 'url': '/media/' + name, 'size': len(data)})

    def do_DELETE(self):
        path = unquote(urlparse(self.path).path)
        m = re.match(r'^/api/media/([^/]+)$', path)
        if not m:
            self._json(404, {'ok': False, 'error': 'unknown route'})
            return
        p = os.path.join(MEDIA_DIR, safe_name(m.group(1)))
        if os.path.exists(p):
            os.remove(p)
            self._json(200, {'ok': True})
        else:
            self._json(404, {'ok': False, 'error': 'not found'})

    def log_message(self, fmt, *args):
        pass

if __name__ == '__main__':
    print('Mobile VR backend on :' + str(PORT), flush=True)
    ThreadingHTTPServer(('0.0.0.0', PORT), Handler).serve_forever()
