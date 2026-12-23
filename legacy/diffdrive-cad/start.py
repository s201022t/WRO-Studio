from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
import os, webbrowser, threading
from urllib.parse import urlsplit
ROOT = Path(__file__).resolve().parent
os.chdir(ROOT)
class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".mjs": "text/javascript", ".js": "text/javascript", ".wasm": "application/wasm"}
    def do_GET(self):
        if urlsplit(self.path).path == '/':
            self.send_response(302)
            self.send_header('Location', '/competition/')
            self.end_headers()
            return
        super().do_GET()
    def translate_path(self, path):
        url = urlsplit(path).path
        if url == '/': path = '/competition/index.html'
        elif url.startswith(('/assets/', '/maps/', '/occt/')): path = '/public' + path
        return super().translate_path(path)
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()
if __name__ == '__main__':
    server = ThreadingHTTPServer(('127.0.0.1', 3000), Handler)
    url = 'http://127.0.0.1:3000/competition/'
    print('DiffDrive Studio:', url, flush=True)
    threading.Timer(.4, lambda: webbrowser.open(url)).start()
    try: server.serve_forever()
    except KeyboardInterrupt: server.server_close()
