/* Health OS PWA — v0.1 */
(() => {
  const M = window.Metrics;
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const LS = {
    get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  };
  const S = () => LS.get('hos_settings', {});
  const todayKey = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
  const nowStr = () => new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 19);
  let cache = LS.get('hos_cache', null);
  let trendDays = 30;

  /* ---------- 서버 ---------- */
  async function post(action, data) {
    const s = S();
    const item = { action, data, queued_at: nowStr() };
    if (!s.url || !s.token) { enqueue(item); return { ok: false, queued: true }; }
    try {
      // text/plain 본문 → CORS preflight 없이 Apps Script로 전송
      const res = await fetch(s.url, { method: 'POST', body: JSON.stringify({ token: s.token, action, data }) });
      const j = await res.json();
      if (!j.ok) throw new Error(j.error || 'error');
      return j;
    } catch (e) {
      if (String(e.message).includes('unauthorized')) { toast('토큰이 맞지 않아요'); return { ok: false }; }
      enqueue(item); return { ok: false, queued: true };
    }
  }
  async function getRecent(days = 120) {
    const s = S(); if (!s.url || !s.token) return null;
    const res = await fetch(`${s.url}?token=${encodeURIComponent(s.token)}&action=recent&days=${days}`);
    const j = await res.json(); if (!j.ok) throw new Error(j.error);
    return j.data;
  }
  function enqueue(item) { const q = LS.get('hos_queue', []); q.push(item); LS.set('hos_queue', q); updateQueueInfo(); }
  async function flush() {
    const q = LS.get('hos_queue', []); if (!q.length) return 0;
    const s = S(); if (!s.url || !s.token) return 0;
    const rest = []; let sent = 0;
    for (const it of q) {
      try {
        const res = await fetch(s.url, { method: 'POST', body: JSON.stringify({ token: s.token, action: it.action, data: it.data }) });
        const j = await res.json(); if (j.ok) sent++; else rest.push(it);
      } catch { rest.push(it); }
    }
    LS.set('hos_queue', rest); updateQueueInfo(); return sent;
  }
  function updateQueueInfo() {
    const n = LS.get('hos_queue', []).length;
    $('#queue-info').textContent = n ? `${n}건이 아직 전송되지 않았어요.` : '대기 중인 기록이 없어요.';
  }
  async function refresh() {
    $('#sync').textContent = '동기화 중…';
    try {
      const sent = await flush();
      const d = await getRecent(120);
      if (d) { cache = d; LS.set('hos_cache', d); LS.set('hos_synced', nowStr()); }
      $('#sync').textContent = d ? `동기화 ${nowStr().slice(11, 16)}` + (sent ? ` · ${sent}건 전송` : '') : '설정에서 서버를 연결하세요';
    } catch (e) {
      $('#sync').textContent = `오프라인 · ${(LS.get('hos_synced', '') || '').slice(5, 16)}`;
    }
    renderAll();
  }

  /* ---------- 탭 ---------- */
  const TITLES = { today: '오늘', log: '기록', trend: '추세', settings: '설정' };
  $$('nav.tabs button').forEach(b => b.onclick = () => {
    $$('nav.tabs button').forEach(x => x.classList.toggle('on', x === b));
    $$('.view').forEach(v => v.classList.toggle('active', v.id === 'v-' + b.dataset.v));
    $('#title').textContent = TITLES[b.dataset.v];
    if (b.dataset.v === 'trend') renderTrend();
    window.scrollTo(0, 0);
  });
  $$('#log-seg button').forEach(b => b.onclick = () => {
    $$('#log-seg button').forEach(x => x.classList.toggle('on', x === b));
    $$('.logf').forEach(f => f.hidden = f.id !== 'f-' + b.dataset.f);
  });
  $$('#range-seg button').forEach(b => b.onclick = () => {
    $$('#range-seg button').forEach(x => x.classList.toggle('on', x === b));
    trendDays = Number(b.dataset.d); renderTrend();
  });

  /* ---------- 공통 입력 위젯 ---------- */
  function bindChips(root = document) {
    root.querySelectorAll('.chips[data-name]').forEach(g => {
      g.querySelectorAll('.chip').forEach(c => c.onclick = () => {
        if (g.classList.contains('multi')) c.classList.toggle('on');
        else g.querySelectorAll('.chip').forEach(x => x.classList.toggle('on', x === c));
      });
    });
  }
  function chipVal(form, name) {
    const g = form.querySelector(`[data-name="${name}"]`); if (!g) return '';
    return [...g.querySelectorAll('.on')].map(x => x.textContent).join(', ');
  }
  $$('.scale').forEach(s => {
    for (let i = 1; i <= 5; i++) { const b = document.createElement('button'); b.type = 'button'; b.textContent = i; s.appendChild(b); }
    s.querySelectorAll('button').forEach(b => b.onclick = () => s.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)));
  });
  const scaleVal = (form, name) => (form.querySelector(`.scale[data-name="${name}"] .on`) || {}).textContent || '';
  function resetForm(form) {
    form.reset(); form.querySelectorAll('.on').forEach(x => { if (!x.closest('#log-seg')) x.classList.remove('on'); });
  }
  let toastT; function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2200); }
  async function save(form, action, data, label) {
    const btn = form.querySelector('button[type=submit]'); if (btn) btn.disabled = true;
    const r = await post(action, data);
    if (btn) btn.disabled = false;
    toast(r.ok ? `${label} 저장됨` : r.queued ? `${label}: 오프라인 저장, 나중에 전송` : '저장 실패');
    if (r.ok || r.queued) { resetForm(form); refresh(); }
  }

  /* ---------- 식단 ---------- */
  function defaultMeal() {
    const h = Number(new Date().toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Seoul' }));
    return h < 10 ? '아침' : h < 15 ? '점심' : h < 21 ? '저녁' : '간식';
  }
  function presetMeal() {
    const g = $('#f-food [data-name="meal"]'); const m = defaultMeal();
    g.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c.textContent === m));
  }
  let photoB64 = null;
  $('#food-photo').onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    photoB64 = await resizeImage(file, 1024, 0.8);
    const p = $('#food-prev'); p.src = photoB64; p.style.display = 'block'; $('#photo-btn').textContent = '사진 바꾸기';
  };
  function resizeImage(file, max, q) {
    return new Promise((ok, fail) => {
      const img = new Image(); const url = URL.createObjectURL(file);
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        ok(c.toDataURL('image/jpeg', q));
      };
      img.onerror = fail; img.src = url;
    });
  }
  $('#f-food').onsubmit = async e => {
    e.preventDefault(); const f = e.target;
    const memo = f.memo.value.trim();
    if (!photoB64 && !memo) { toast('사진이나 메모 중 하나는 필요해요'); return; }
    await save(f, 'food', { meal: chipVal(f, 'meal') || defaultMeal(), memo, photo_base64: photoB64 || undefined }, '식단');
    photoB64 = null; $('#food-prev').style.display = 'none'; $('#photo-btn').textContent = '사진 찍기 · 앨범에서 고르기'; presetMeal();
  };
  function renderLibrary() {
    const lib = (cache && cache.food_library) || [];
    const box = $('#lib-list');
    if (!lib.length) { box.innerHTML = '<span class="muted">아직 없어요. Claude가 분석한 식사를 보정하면 여기에 쌓여요.</span>'; return; }
    box.innerHTML = '';
    lib.slice().sort((a, b) => (b.use_count || 0) - (a.use_count || 0)).forEach(l => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.dataset.id = l.id;
      b.textContent = `${l.name} · ${l.protein_g}g`;
      b.onclick = () => box.querySelectorAll('.chip').forEach(x => x.classList.toggle('on', x === b));
      box.appendChild(b);
    });
  }
  $('#lib-save').onclick = async () => {
    const sel = $('#lib-list .on'); if (!sel) { toast('메뉴를 골라 주세요'); return; }
    const f = $('#f-food');
    const r = await post('food_library_use', { library_id: sel.dataset.id, portion: chipVal(f, 'portion') || '보통', meal: chipVal(f, 'meal') || defaultMeal() });
    toast(r.ok ? '단골 메뉴 저장됨' : r.queued ? '오프라인 저장' : '저장 실패'); refresh();
  };

  /* ---------- 체중 ---------- */
  $('#f-weight').onsubmit = e => {
    e.preventDefault(); const f = e.target;
    const d = { date: todayKey(), time: nowStr().slice(11, 16) };
    ['weight_kg', 'waist_cm', 'neck_cm', 'inbody_fat_pct'].forEach(k => { if (f[k].value) d[k] = Number(f[k].value); });
    save(f, 'weight', d, '체중');
  };

  /* ---------- 음주 ---------- */
  // 도수·용량은 대략적인 기본값 (제품마다 다름)
  const ALC = [
    ['소주 1병', 360, 16.5], ['소주 1잔', 50, 16.5], ['맥주 500ml', 500, 5], ['맥주 355ml 캔', 355, 5],
    ['와인 1잔', 150, 13], ['막걸리 1병', 750, 6], ['위스키 1샷', 30, 40], ['하이볼 1잔', 350, 7],
  ];
  let alcCount = 1;
  ALC.forEach(([name, ml, abv]) => {
    const b = document.createElement('button'); b.type = 'button';
    b.innerHTML = `${name}<span>${ml}ml · ${abv}%</span>`;
    b.onclick = () => {
      $$('#alc-presets button').forEach(x => x.classList.toggle('on', x === b));
      const f = $('#f-alcohol'); f.volume_ml.value = ml; f.abv_pct.value = abv; f.dataset.type = name; calcAlc();
    };
    $('#alc-presets').appendChild(b);
  });
  function calcAlc() {
    const f = $('#f-alcohol'); const g = Number(f.volume_ml.value) * alcCount * Number(f.abv_pct.value) / 100 * 0.789;
    $('#alc-count').textContent = alcCount;
    $('#alc-calc').textContent = g ? `순수 알코올 약 ${g.toFixed(1)}g` : '';
  }
  $('#alc-minus').onclick = () => { alcCount = Math.max(1, alcCount - 1); calcAlc(); };
  $('#alc-plus').onclick = () => { alcCount++; calcAlc(); };
  $('#f-alcohol').oninput = calcAlc;
  $('#f-alcohol').onsubmit = async e => {
    e.preventDefault(); const f = e.target;
    if (!f.volume_ml.value || !f.abv_pct.value) { toast('종류를 고르거나 용량·도수를 입력하세요'); return; }
    await save(f, 'alcohol', {
      drink_type: (f.dataset.type || '직접 입력') + (alcCount > 1 ? ` x${alcCount}` : ''),
      volume_ml: Number(f.volume_ml.value) * alcCount, abv_pct: Number(f.abv_pct.value), context_tag: chipVal(f, 'context_tag'),
    }, '음주');
    alcCount = 1; f.dataset.type = ''; calcAlc();
  };

  /* ---------- 카페인 ---------- */
  // mg은 대략적인 추정치 (매장·크기에 따라 차이 큼)
  const CAF = [['아메리카노 톨', 150], ['아메리카노 그란데', 225], ['라떼', 75], ['에스프레소 1샷', 75], ['콜드브루', 200], ['에너지 드링크', 80], ['녹차', 30], ['콜라 1캔', 35]];
  CAF.forEach(([name, mg]) => {
    const b = document.createElement('button'); b.type = 'button'; b.innerHTML = `${name}<span>약 ${mg}mg</span>`;
    b.onclick = () => { $$('#caf-presets button').forEach(x => x.classList.toggle('on', x === b)); const f = $('#f-caffeine'); f.mg.value = mg; f.dataset.item = name; };
    $('#caf-presets').appendChild(b);
  });
  $('#f-caffeine').onsubmit = e => {
    e.preventDefault(); const f = e.target;
    if (!f.mg.value) { toast('종류를 고르거나 mg을 입력하세요'); return; }
    save(f, 'caffeine', { item: f.dataset.item || '직접 입력', mg: Number(f.mg.value) }, '카페인');
  };

  /* ---------- 컨디션 ---------- */
  $('#f-condition').onsubmit = e => {
    e.preventDefault(); const f = e.target;
    const d = { date: todayKey(), energy: scaleVal(f, 'energy'), mood: scaleVal(f, 'mood'), stress: scaleVal(f, 'stress'),
      sleep_quality: scaleVal(f, 'sleep_quality'), symptoms: chipVal(f, 'symptoms'), tags: chipVal(f, 'tags'), note: f.note.value.trim() };
    save(f, 'condition', d, '컨디션');
  };

  /* ---------- 운동 ---------- */
  $('#f-workout').onsubmit = e => {
    e.preventDefault(); const f = e.target;
    const type = chipVal(f, 'type'); if (!type) { toast('종류를 골라 주세요'); return; }
    const d = { date: todayKey(), start_time: nowStr().slice(11, 16), type, source: 'manual', note: f.note.value.trim() };
    ['duration_min', 'distance_km', 'avg_hr', 'rpe'].forEach(k => { if (f[k].value) d[k] = Number(f[k].value); });
    if (d.distance_km && d.duration_min) {
      if (type === '러닝') d.pace_min_per_km = Math.round(d.duration_min / d.distance_km * 100) / 100;
      if (type === '수영') d.swim_pace_100m = Math.round(d.duration_min / (d.distance_km * 10) * 100) / 100;
    }
    save(f, 'workout', d, '운동');
  };

  /* ---------- 설정 ---------- */
  function loadSettings() {
    const s = S(); const f = $('#f-settings');
    ['url', 'token', 'alc_budget', 'binge_g', 'protein_gkg'].forEach(k => f[k].value = s[k] ?? '');
  }
  $('#f-settings').onsubmit = async e => {
    e.preventDefault(); const f = e.target;
    const s = {}; ['url', 'token', 'alc_budget', 'binge_g', 'protein_gkg'].forEach(k => s[k] = f[k].value.trim());
    LS.set('hos_settings', s);
    $('#set-status').textContent = '연결 확인 중…';
    try {
      const j = await (await fetch(`${s.url}?token=${encodeURIComponent(s.token)}&action=ping`)).json();
      $('#set-status').textContent = j.ok ? `연결됨 (${j.time})` : `실패: ${j.error}`;
      if (j.ok) refresh();
    } catch (err) { $('#set-status').textContent = '연결 실패: URL을 확인해 주세요'; }
  };
  $('#flush').onclick = async () => { const n = await flush(); toast(n ? `${n}건 전송됨` : '보낼 기록이 없거나 아직 오프라인이에요'); refresh(); };

  /* ---------- 렌더: 오늘 ---------- */
  const fmtMin = m => m == null ? '–' : `${Math.floor(m / 60)}시간 ${Math.round(m % 60)}분`;
  function renderToday() {
    const d = cache; const t = todayKey(); const s = S();
    if (!d) { $('#t-todo').innerHTML = '<li>설정 탭에서 서버를 연결하세요</li>'; return; }

    // 코칭
    const coach = (d.coaching || []).slice().sort((a, b) => a.date < b.date ? 1 : -1)[0];
    if (coach) {
      let plan = ''; try { const p = JSON.parse(coach.plan_json || '{}'); plan = p.title ? `<div class="big" style="font-size:20px">${esc(p.title)}</div>${p.detail ? `<div style="margin-top:4px">${esc(p.detail)}</div>` : ''}` : ''; } catch {}
      $('#coach-body').innerHTML = `${coach.date !== t ? `<span class="pill warn">${coach.date} 기준</span> ` : ''}${coach.readiness ? `<span class="pill">컨디션 ${esc(coach.readiness)}</span>` : ''}${plan}<div class="muted" style="margin-top:6px">${esc(coach.comment || '')}</div>`;
    }

    // 체중
    const tw = M.trendWeight(d.weight || [], t, 14);
    const last = tw.filter(x => x.trend != null).at(-1);
    if (last) {
      const wk = tw.find(x => x.date === M.addDays(t, -7));
      const diff = wk && wk.trend != null ? last.trend - wk.trend : null;
      $('#t-weight').innerHTML = `${last.trend.toFixed(1)}<small>kg</small>`;
      $('#t-weight-sub').innerHTML = diff == null ? '7일 변화 계산 중' : `7일 <span class="${diff > 0 ? 'delta-up' : 'delta-down'}">${diff > 0 ? '+' : ''}${diff.toFixed(2)}kg</span>`;
    }
    // 수면
    const da = (d.daily_auto || []).find(r => M.dayKey(r.date) === t);
    if (da && da.sleep_min) {
      $('#t-sleep').innerHTML = fmtMin(M.num(da.sleep_min)).replace('시간', '<small>시간</small>').replace('분', '<small>분</small>');
      $('#t-sleep-sub').textContent = [da.rhr && `안정심박 ${da.rhr}`, da.hrv_ms && `HRV ${da.hrv_ms}`].filter(Boolean).join(' · ');
    } else { $('#t-sleep').textContent = '–'; $('#t-sleep-sub').textContent = '단축어 데이터 없음'; }
    // 단백질
    const fd = M.foodDaily(d.food || [], d.food_estimates || [])[t] || { meals: 0, pending: 0, kcal: 0, protein_g: 0 };
    const target = last ? Math.round(last.trend * (Number(s.protein_gkg) || 1.6)) : null;
    $('#t-protein').innerHTML = `${fd.protein_g}<small>g${target ? ` / ${target}g` : ''}</small>`;
    $('#t-protein-bar').style.width = target ? Math.min(100, fd.protein_g / target * 100) + '%' : '0';
    $('#t-protein-sub').textContent = `식사 ${fd.meals}회 · 약 ${fd.kcal}kcal` + (fd.pending ? ` · 분석 대기 ${fd.pending}건` : '');
    // 음주
    const as = M.alcoholScore(d.alcohol || [], t, Number(s.alc_budget), Number(s.binge_g) || 60);
    $('#t-alc').innerHTML = as.score == null ? '<small>예산 설정 필요</small>' : `${as.score}<small>점</small>`;
    $('#t-alc-sub').textContent = `7일 ${as.g7}g · 금주 ${as.freeDays}일` + (as.bingeDays ? ` · 폭음 ${as.bingeDays}일` : '') + (as.prevWeekly ? ` · 직전 3주 평균 ${as.prevWeekly}g/주` : '');
    // 할 일
    const todo = [];
    if (!(d.weight || []).some(r => M.dayKey(r.date) === t)) todo.push('아침 체중');
    if (fd.meals === 0) todo.push('식단 (사진 한 장이면 충분)');
    if (!(d.condition || []).some(r => M.dayKey(r.date) === t)) todo.push('컨디션 체크');
    if (!da) todo.push('단축어 실행 (수면·심박)');
    $('#t-todo').innerHTML = todo.length ? todo.map(x => `<li>${x}</li>`).join('') : '<li>오늘 기록 완료</li>';
  }

  function renderTodayList() {
    const d = cache; const t = todayKey(); if (!d) return;
    const items = [];
    (d.weight || []).filter(r => M.dayKey(r.date) === t).forEach(r => items.push(`체중 ${r.weight_kg}kg`));
    const fd = M.foodDaily(d.food || [], d.food_estimates || [])[t];
    (fd ? fd.items : []).forEach(f => items.push(`${f.meal} ${esc(f.memo || '(사진)')} ${f.estimate ? `· ${f.estimate.kcal}kcal 단백질 ${f.estimate.protein_g}g` : '· <span class="pill warn">분석 대기</span>'}`));
    (d.alcohol || []).filter(r => M.dayKey(r.datetime) === t).forEach(r => items.push(`음주 ${esc(r.drink_type)} · ${r.alcohol_g}g`));
    (d.caffeine || []).filter(r => M.dayKey(r.datetime) === t).forEach(r => items.push(`카페인 ${esc(r.item)} · ${r.mg}mg`));
    (d.workouts || []).filter(r => M.dayKey(r.date) === t).forEach(r => items.push(`운동 ${esc(r.type)} ${r.duration_min ? r.duration_min + '분' : ''} ${r.distance_km ? r.distance_km + 'km' : ''}`));
    $('#today-list').innerHTML = items.length ? items.map(x => `<div class="list-item">${x}</div>`).join('') : '없음';
  }

  /* ---------- 렌더: 추세 (SVG) ---------- */
  function chart(svg, series, { bars = false, yFmt = v => v, labels = [] } = {}) {
    const W = svg.clientWidth || 320, H = 150, P = { l: 34, r: 8, t: 10, b: 20 };
    const all = series.flatMap(s => s.data.filter(v => v != null));
    if (!all.length) { svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle">데이터 없음</text>`; return; }
    let lo = Math.min(...all), hi = Math.max(...all);
    if (bars) lo = 0; if (hi === lo) { hi += 1; lo -= bars ? 0 : 1; }
    const pad = (hi - lo) * 0.1; if (!bars) lo -= pad; hi += pad;
    const n = series[0].data.length;
    const x = i => P.l + (n === 1 ? 0.5 : i / (n - 1)) * (W - P.l - P.r);
    const y = v => P.t + (1 - (v - lo) / (hi - lo)) * (H - P.t - P.b);
    let out = '';
    [lo, (lo + hi) / 2, hi].forEach(v => { out += `<line x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${P.l - 4}" y="${y(v) + 3}" text-anchor="end">${yFmt(v)}</text>`; });
    if (labels.length) [[0, 'start'], [Math.floor((n - 1) / 2), 'middle'], [n - 1, 'end']].forEach(([i, a]) => { out += `<text x="${x(i)}" y="${H - 4}" text-anchor="${a}">${labels[i]}</text>`; });
    series.forEach(s => {
      if (bars) {
        const bw = Math.max(2, (W - P.l - P.r) / n * 0.7);
        s.data.forEach((v, i) => { if (v != null) out += `<rect x="${x(i) - bw / 2}" y="${y(v)}" width="${bw}" height="${y(lo) - y(v)}" rx="2" fill="${s.color}"/>`; });
      } else {
        if (s.line) { let d = '', pen = false; s.data.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${x(i)},${y(v)}`; pen = true; }); out += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2"/>`; }
        if (s.dots) s.data.forEach((v, i) => { if (v != null) out += `<circle cx="${x(i)}" cy="${y(v)}" r="2.5" fill="${s.color}"/>`; });
      }
    });
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = out;
  }
  function renderTrend() {
    const d = cache; if (!d) return; const t = todayKey(); const n = trendDays;
    const keys = M.range(t, n); const lab = keys.map(k => k.slice(5).replace('-', '/'));
    const tw = M.trendWeight(d.weight || [], t, n);
    const twMap = Object.fromEntries(tw.map(x => [x.date, x]));
    chart($('#ch-weight'), [
      { data: keys.map(k => twMap[k] ? twMap[k].weight : null), color: 'var(--sub)', dots: true },
      { data: keys.map(k => twMap[k] ? twMap[k].trend : null), color: 'var(--accent)', line: true },
    ], { yFmt: v => v.toFixed(1), labels: lab });
    chart($('#ch-sleep'), [{ data: M.seriesByDay(d.daily_auto || [], 'sleep_min', t, n).map(p => p.value == null ? null : p.value / 60), color: 'var(--accent)' }], { bars: true, yFmt: v => v.toFixed(0), labels: lab });
    chart($('#ch-rhr'), [{ data: M.seriesByDay(d.daily_auto || [], 'rhr', t, n).map(p => p.value), color: 'var(--warn)', line: true, dots: true }], { yFmt: v => v.toFixed(0), labels: lab });
    const weeks = Math.max(4, Math.round(n / 7)); const aw = M.alcoholWeekly(d.alcohol || [], t, weeks);
    chart($('#ch-alc'), [{ data: aw.map(w => w.g), color: 'var(--warn)' }], { bars: true, yFmt: v => v.toFixed(0), labels: aw.map(w => w.week_end.slice(5).replace('-', '/')) });
    const budget = Number(S().alc_budget); $('#ch-alc-sub').textContent = budget ? `주간 예산 ${budget}g` : '설정에서 주간 예산을 정하면 점수가 계산돼요.';
    const fd = M.foodDaily(d.food || [], d.food_estimates || []);
    chart($('#ch-protein'), [{ data: keys.map(k => fd[k] && fd[k].protein_g ? fd[k].protein_g : null), color: 'var(--accent)' }], { bars: true, yFmt: v => v.toFixed(0), labels: lab });
  }

  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  function renderAll() { renderToday(); renderTodayList(); renderLibrary(); if ($('#v-trend').classList.contains('active')) renderTrend(); updateQueueInfo(); }

  /* ---------- 시작 ---------- */
  bindChips(); presetMeal(); loadSettings(); renderAll(); refresh();
  window.addEventListener('online', refresh);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
