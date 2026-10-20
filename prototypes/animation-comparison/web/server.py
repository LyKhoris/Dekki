#!/usr/bin/env python3
"""PROTOTYPE local-only static assets and JSONL evidence sink."""
import http.server,json,os,pathlib,socketserver,sys,time
root=pathlib.Path(__file__).resolve().parent
assets=pathlib.Path(os.environ['DEKKI_ASSET_DIR'])
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args): pass
 def do_GET(self):
  if self.path=='/config':
   self.send_response(200);self.end_headers();self.wfile.write(json.dumps({k:os.environ.get(k) for k in ['DEKKI_COUNT','DEKKI_AUTORUN','DEKKI_EXIT_AFTER','DEKKI_HOST']}).encode());return
  super().do_GET()
 def translate_path(self,path):
  from urllib.parse import unquote,urlsplit
  path=unquote(urlsplit(path).path)
  return str(assets/path[8:]) if path.startswith('/corpus/') else str(root/'dist'/path.lstrip('/'))
 def do_POST(self):
  data=self.rfile.read(int(self.headers.get('Content-Length',0)))
  if os.environ.get('DEKKI_LOG_PATH'):
   with open(os.environ['DEKKI_LOG_PATH'],'ab') as f:f.write(data+b'\n')
  self.send_response(204);self.end_headers()
with socketserver.TCPServer(('127.0.0.1',0),Handler) as s:
 pathlib.Path(sys.argv[1]).write_text(str(s.server_address[1]));s.serve_forever()
