"""Serve the bundled production UI with Python only; no npm install required."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import argparse
import threading
import webbrowser

ROOT=Path(__file__).resolve().parents[1]/'dist'
class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        target=Path(self.translate_path(self.path))
        if not target.exists() and not self.path.startswith('/assets/'):
            self.path='/index.html'
        super().do_GET()
    def end_headers(self):
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Cache-Control','no-cache')
        super().end_headers()

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--port',type=int,default=4173);p.add_argument('--no-browser',action='store_true');a=p.parse_args()
    if not (ROOT/'index.html').exists():raise SystemExit('Bundled build missing. Run npm ci then npm run build.')
    url=f'http://127.0.0.1:{a.port}'
    print(f'AeroLink demo: {url}\nKeep this terminal open. Press Ctrl+C to stop.')
    if not a.no_browser:threading.Timer(.7,lambda:webbrowser.open(url)).start()
    try:
        with ThreadingHTTPServer(('127.0.0.1',a.port),partial(Handler,directory=str(ROOT))) as server:server.serve_forever()
    except KeyboardInterrupt:pass
    except OSError as exc:raise SystemExit(f'Could not start server: {exc}. Close any existing demo on port {a.port}.')
