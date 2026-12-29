# オフライン起動と「開き直すだけで更新」の確認。 python3 tools/check_update.py
import functools, http.server, re, shutil, tempfile, threading, os, sys
from playwright.sync_api import sync_playwright
SRC = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = tempfile.mkdtemp() + '/g'; shutil.copytree(SRC, D, ignore=shutil.ignore_patterns('.git'))
broken = set()
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(s, *a): pass
    def do_GET(s):
        if any(b in s.path for b in broken): s.send_error(503); return
        super().do_GET()
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=D)); threading.Thread(target=srv.serve_forever, daemon=True).start()
U = f'http://127.0.0.1:{srv.server_address[1]}/'
def setv(v):
    for f, pat, rep in (('index.html', r'data-v="[^"]+"', f'data-v="{v}"'), ('js/effects.js', r'^', f'window.__part="{v}";\n')):
        s = open(f'{D}/{f}').read(); s = re.sub(r'^window.__part=.*\n', '', s) if f.endswith('.js') else s; open(f'{D}/{f}', 'w').write(re.sub(pat, rep, s, count=1))
bad = 0
def ok(n, c):
    global bad; print('OK ' if c else 'NG ', n); bad += not c
files = eval(re.search(r'id="files">([^<]+)<', open(SRC + '/index.html').read())[1])
ok('一覧のファイルが全部ある', all(os.path.exists(os.path.join(SRC, f)) for f in files))
ok('js と lib が一覧に全部入っている', all(f'./{d}/{f}' in files for d in ('js', 'lib') for f in os.listdir(f'{SRC}/{d}') if not f.startswith('LICENSE')))
with sync_playwright() as p:
    c = p.chromium.launch_persistent_context(tempfile.mkdtemp(), headless=True, viewport={'width': 390, 'height': 700}, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    def launch():
        g = c.new_page(); g.set_default_timeout(90000); g.goto(U); g.wait_for_function('window.__g'); g.evaluate('__g.manual(true)'); r = g.evaluate('[document.documentElement.dataset.v,window.__part]'); return g, r
    setv('a1'); g, r = launch(); ok('初回起動', r == ['a1', 'a1']); g.evaluate('navigator.serviceWorker.ready.then(()=>1)'); g.wait_for_timeout(1500); g.close()
    c.set_offline(True); srv_ok = True; broken.add('/'); g, r = launch(); ok('オフラインで起動', r == ['a1', 'a1']); g.close(); c.set_offline(False); broken.clear()
    setv('a2'); broken.add('physics.js'); g, r = launch(); ok('更新が途中で失敗しても前の版で起動', r == ['a1', 'a1']); g.close(); broken.clear()
    g, r = launch(); ok('開き直すだけで新しい版', r == ['a2', 'a2']); ok('古い保存が残らない', g.evaluate("caches.keys().then(k=>k.sort().join())") == 'demolish-a2,demolish-meta'); g.close(); c.close()
print('ALL OK' if not bad else 'NG あり'); sys.exit(bool(bad))
