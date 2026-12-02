// Health OS — 계산 지표 (LLM 없이 코드로 계산하는 것들)
// 브라우저와 Node 테스트 양쪽에서 사용
(function (root) {
  const DAY = 86400000;

  const num = v => {
    if (v === '' || v === null || v === undefined) return null;
    const n = parseFloat(String(v).replace(/,/g, ''));
    return isNaN(n) ? null : n;
  };
  const dayKey = s => String(s || '').slice(0, 10);
  const addDays = (key, n) => new Date(Date.parse(key + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
  const range = (endKey, days) => Array.from({ length: days }, (_, i) => addDays(endKey, i - days + 1));

  /** 트렌드 체중: 일별 마지막 측정값 → 지수이동평균(빈 날은 직전 추세 유지) */
  function trendWeight(weightRows, endKey, days, alpha = 0.1) {
    const byDay = {};
    weightRows.forEach(r => { const w = num(r.weight_kg); if (w && w > 20) byDay[dayKey(r.date)] = w; });
    const keys = Object.keys(byDay).sort();
    if (!keys.length) return [];
    const start = keys[0] < addDays(endKey, -days + 1) ? keys[0] : addDays(endKey, -days + 1);
    let ema = null; const out = [];
    for (let k = start; k <= endKey; k = addDays(k, 1)) {
      const w = byDay[k] ?? null;
      if (w !== null) ema = ema === null ? w : ema + alpha * (w - ema);
      if (k >= addDays(endKey, -days + 1)) out.push({ date: k, weight: w, trend: ema === null ? null : Math.round(ema * 100) / 100 });
    }
    return out;
  }

  /** 일별 알코올 g */
  function alcoholByDay(alcoholRows) {
    const m = {};
    alcoholRows.forEach(r => { const g = num(r.alcohol_g); if (g) m[dayKey(r.datetime)] = (m[dayKey(r.datetime)] || 0) + g; });
    return m;
  }

  /**
   * 음주 점수 0–100 (높을수록 좋음). 최근 7일 기준.
   *  - 총량 40점: 주간 예산 대비 (예산 이하로 마실수록 높음)
   *  - 금주일 30점: 7일 중 마시지 않은 날 비율
   *  - 폭음 20점: 하루 bingeG 이상 마신 날 0일=20, 1일=10, 2일 이상=0
   *  - 추세 10점: 직전 3주 주평균보다 적으면 10, 같으면 5, 많으면 0 (선형)
   */
  function alcoholScore(alcoholRows, endKey, budgetG, bingeG = 60) {
    const m = alcoholByDay(alcoholRows);
    const last7 = range(endKey, 7), prev21 = range(addDays(endKey, -7), 21);
    const g7 = last7.reduce((s, k) => s + (m[k] || 0), 0);
    const prevWeekly = prev21.reduce((s, k) => s + (m[k] || 0), 0) / 3;
    const freeDays = last7.filter(k => !m[k]).length;
    const bingeDays = last7.filter(k => (m[k] || 0) >= bingeG).length;
    const budget = budgetG > 0 ? budgetG : null;
    // 예산 이하면 만점, 초과분이 예산만큼 쌓이면 0점
    const volScore = budget ? (g7 <= budget ? 40 : Math.round(40 * Math.max(0, 1 - (g7 - budget) / budget))) : null;
    const freeScore = Math.round(30 * freeDays / 7);
    const bingeScore = bingeDays === 0 ? 20 : bingeDays === 1 ? 10 : 0;
    let trendScore = 5;
    if (prevWeekly > 0) trendScore = Math.round(Math.max(0, Math.min(10, 5 + 5 * (prevWeekly - g7) / prevWeekly)));
    else if (g7 > 0) trendScore = 0; else trendScore = 10;
    const score = volScore === null ? null : volScore + freeScore + bingeScore + trendScore;
    return { score, g7: Math.round(g7 * 10) / 10, prevWeekly: Math.round(prevWeekly * 10) / 10, freeDays, bingeDays,
             parts: { volume: volScore, free: freeScore, binge: bingeScore, trend: trendScore }, needsBudget: !budget };
  }

  /** 주별 알코올 합계 (최근 n주) */
  function alcoholWeekly(alcoholRows, endKey, weeks) {
    const m = alcoholByDay(alcoholRows);
    return Array.from({ length: weeks }, (_, i) => {
      const end = addDays(endKey, -7 * (weeks - 1 - i));
      return { week_end: end, g: Math.round(range(end, 7).reduce((s, k) => s + (m[k] || 0), 0) * 10) / 10 };
    });
  }

  /** 식단: food 행 + 최신 추정(보정 우선)을 묶어서 일별 합계 */
  function foodDaily(foodRows, estimateRows) {
    const best = {};
    estimateRows.forEach(e => {
      const cur = best[e.food_id];
      const isUser = String(e.corrected).toUpperCase() === 'TRUE';
      if (!cur || isUser || (!cur._user && e.estimated_at >= cur.estimated_at)) best[e.food_id] = Object.assign({ _user: isUser }, e);
    });
    const days = {};
    foodRows.forEach(f => {
      const k = dayKey(f.datetime);
      const d = days[k] || (days[k] = { meals: 0, pending: 0, kcal: 0, protein_g: 0, items: [] });
      d.meals++;
      const e = best[f.id];
      if (e) { d.kcal += num(e.kcal) || 0; d.protein_g += num(e.protein_g) || 0; }
      else d.pending++;
      d.items.push(Object.assign({}, f, { estimate: e || null }));
    });
    Object.values(days).forEach(d => { d.kcal = Math.round(d.kcal); d.protein_g = Math.round(d.protein_g * 10) / 10; });
    return days;
  }

  function seriesByDay(rows, field, endKey, days) {
    const m = {}; rows.forEach(r => { const v = num(r[field]); if (v !== null) m[dayKey(r.date)] = v; });
    return range(endKey, days).map(k => ({ date: k, value: m[k] ?? null }));
  }

  const api = { num, dayKey, addDays, range, trendWeight, alcoholByDay, alcoholScore, alcoholWeekly, foodDaily, seriesByDay };
  if (typeof module !== 'undefined') module.exports = api; else root.Metrics = api;
})(this);
