import json, subprocess, time, sys
from playwright.sync_api import sync_playwright
srv = subprocess.Popen([sys.executable,'-m','http.server','8765','-d','docs'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(1)
from datetime import date, timedelta
today = date(2026,12,2)
def d(n): return (today - timedelta(days=n)).isoformat()
data = {
 'weight':[{'date':d(i),'weight_kg':str(round(76-i*-0.03+((i*7)%5)*0.15,1))} for i in range(0,40,1) if i%2==0],
 'daily_auto':[{'date':d(i),'sleep_min':str(360+(i*37)%120),'rhr':str(55+(i*3)%6),'hrv_ms':'42'} for i in range(0,30)],
 'alcohol':[{'datetime':d(1)+' 21:00:00','drink_type':'소주 1병','alcohol_g':'46.9'},{'datetime':d(9)+' 21:00:00','drink_type':'맥주','alcohol_g':'19.7'},{'datetime':d(15)+' 21:00:00','drink_type':'소주 1병 x2','alcohol_g':'93.7'}],
 'food':[{'id':'f1','datetime':d(0)+' 08:10:00','meal':'아침','memo':'그릭요거트','status':'분석'},{'id':'f2','datetime':d(0)+' 12:30:00','meal':'점심','memo':'제육덮밥','status':'미분석'}],
 'food_estimates':[{'food_id':'f1','kcal':'320','protein_g':'24','corrected':'FALSE','estimated_at':d(0)+' 09:00:00'}],
 'food_library':[{'id':'L1','name':'구내식당 제육덮밥','protein_g':'32','use_count':'3'}],
 'coaching':[{'date':d(0),'readiness':'보통','plan_json':json.dumps({'title':'걷기+달리기 30분','detail':'달리기 3분 / 걷기 2분 × 6회, 대화 가능한 속도'},ensure_ascii=False),'comment':'어제 음주가 있어 강도는 낮게 유지해요.'}],
 'caffeine':[],'condition':[],'workouts':[],'config':{}
}
mock = """
window.__fetch = window.fetch;
window.fetch = async (u, o) => { const url=String(u);
  if (url.startsWith('https://example.test')) {
    if (o && o.method==='POST') { window.__posts=(window.__posts||[]).concat([JSON.parse(o.body)]); return new Response(JSON.stringify({ok:true,id:'x'})); }
    if (url.includes('ping')) return new Response(JSON.stringify({ok:true,time:'now'}));
    return new Response(JSON.stringify({ok:true,data:%s}));
  } return window.__fetch(u,o); };
const RealDate = Date; const FIX = new RealDate('2026-12-02T03:00:00Z').getTime();
Date = class extends RealDate { constructor(...a){ super(...(a.length?a:[FIX])); } static now(){ return FIX; } };
localStorage.setItem('hos_settings', JSON.stringify({url:'https://example.test/exec',token:'t',alc_budget:'100',protein_gkg:'1.6'}));
""" % json.dumps(data, ensure_ascii=False)
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':390,'height':844}, device_scale_factor=2)
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type=='error' and errs.append(m.text))
    pg.add_init_script(mock); pg.goto('http://localhost:8765/index.html'); pg.wait_for_timeout(800)
    pg.screenshot(path='test/s_today.png', full_page=True)
    pg.click('nav.tabs button[data-v=log]'); pg.click('#log-seg button[data-f=alcohol]'); pg.click('#alc-presets button >> nth=0'); pg.click('#alc-plus')
    pg.screenshot(path='test/s_log.png', full_page=True)
    pg.click('#f-alcohol button[type=submit]'); pg.wait_for_timeout(500)
    print('posts', pg.evaluate('JSON.stringify(window.__posts)'))
    pg.click('nav.tabs button[data-v=trend]'); pg.wait_for_timeout(300)
    pg.screenshot(path='test/s_trend.png', full_page=True)
    b.close()
srv.terminate(); print('errors', errs)
