"""Real localhost Chromium test; actual HTTP, workers, storage and clipboard."""
from pathlib import Path
import os,sys,threading,json
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parent.parent;sys.path.insert(0,str(ROOT));os.chdir(ROOT)
from start import Handler
server=ThreadingHTTPServer(('127.0.0.1',0),Handler);threading.Thread(target=server.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{server.server_port}/competition/'
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox']);ctx=b.new_context(viewport={'width':1440,'height':900},permissions=['clipboard-read','clipboard-write']);page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.goto(url);page.wait_for_function('JSON.parse(localStorage.getItem("diffdrive-studio-v1")||"{}").graphReady',timeout=15000)
  def project():return page.evaluate('JSON.parse(localStorage.getItem("diffdrive-studio-v1"))')
  p=project();print('nodes',len(p['points']),'lines',len(p['lines']),flush=True);assert len([n for n in p['points'] if n['source']=='line'])==56;assert len([n for n in p['points'] if n['source']=='slot'])==24
  def click(x,y,dx=0,dy=0,**kw):
   r=page.locator('#map').bounding_box();s=min((r['width']-48)/2362,(r['height']-48)/1143);page.mouse.click(r['x']+(r['width']-2362*s)/2+x*s+dx,r['y']+(r['height']-1143*s)/2+(1143-y)*s+dy,**kw)
  for i in ['graph-n-9','graph-n-6']:
   n=next(n for n in p['points'] if n['id']==i);click(n['x'],n['y'],dx=3,dy=2);page.wait_for_function('!document.querySelector("#copy").disabled',timeout=15000);assert project()['actions'][-1]['point']=={'x':n['x'],'y':n['y']}
  code=page.locator('#code').inner_text();print(code,flush=True);assert code.count('line(')>=2
  page.locator('#copy').click();assert 'line(' in page.evaluate('navigator.clipboard.readText()');page.wait_for_timeout(1050)
  if os.getenv('PREVIEW_PATH'):page.screenshot(path=os.environ['PREVIEW_PATH'])
  page.locator('#undo').click();page.wait_for_function('!document.querySelector("#copy").disabled');assert len(project()['actions'])==1
  page.locator('#redo').click();page.wait_for_function('!document.querySelector("#copy").disabled');assert len(project()['actions'])==2
  page.reload();page.wait_for_function('!document.querySelector("#copy").disabled');assert len(project()['points'])==80
  page.locator('#play').click();page.wait_for_timeout(300);assert float(page.locator('#seek').input_value())>0
  assert not errors,errors;print('Live Chromium: graph worker, snapping, line code, clipboard, undo/redo, reload, playback PASS',flush=True);b.close()
finally:server.shutdown();server.server_close()
