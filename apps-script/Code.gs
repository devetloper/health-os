/**
 * Health OS — Apps Script API (v0.2)
 *
 * 설치: Health OS DB 시트 > 확장 프로그램 > Apps Script 에 이 파일 붙여넣기
 *  1) 함수 목록에서 setup 실행 (권한 승인) → 실행 로그에 API 토큰 출력
 *  2) 배포 > 새 배포 > 유형: 웹 앱 / 실행: 나 / 액세스: 모든 사용자
 *
 * 요청 형식 (POST, body = JSON 문자열):
 *   { "token": "...", "action": "weight", "data": { ... } }
 * 조회 (GET):
 *   ?token=...&action=ping
 *   ?token=...&action=recent&days=30
 */

const SHEET_ID = '1JL2864DexvgyqlJl7y9oiX-VvqSk7qnnIPRE3Z5cdCc';
const TZ = 'Asia/Seoul';
const ETHANOL_DENSITY = 0.789; // g/ml

// 탭별 헤더 (시트 1행과 동일해야 함)
const SCHEMA = {
  daily_auto: ['date','sleep_min','sleep_start','sleep_end','rhr','hrv_ms','steps','active_kcal','exercise_min','vo2max','received_at'],
  workouts:   ['id','date','start_time','type','duration_min','distance_km','avg_hr','max_hr','pace_min_per_km','swim_pace_100m','source','rpe','note','created_at'],
  weight:     ['id','date','time','weight_kg','waist_cm','neck_cm','inbody_fat_pct','note','created_at'],
  food:       ['id','datetime','meal','photo_file_id','memo','library_id','portion','status','created_at'],
  alcohol:    ['id','datetime','drink_type','volume_ml','abv_pct','alcohol_g','context_tag','note','created_at'],
  caffeine:   ['id','datetime','item','mg','created_at'],
  condition:  ['date','energy','mood','stress','sleep_quality','symptoms','tags','note','created_at'],
  food_estimates: ['food_id','items','kcal','protein_g','carb_g','fat_g','confidence','corrected','estimated_at','estimated_by'],
  food_library:   ['id','name','portion_base','kcal','protein_g','carb_g','fat_g','use_count','updated_at'],
};

// 조회용 탭과 날짜 기준 열
const READ_TABS = {
  daily_auto: 'date', workouts: 'date', weight: 'date', food: 'datetime', alcohol: 'datetime',
  caffeine: 'datetime', condition: 'date', food_estimates: 'estimated_at', coaching: 'date',
};
const PORTION = { '반': 0.5, '보통': 1, '많이': 1.5 };

// 같은 날짜면 덮어쓰는 탭 (하루 1행)
const UPSERT_BY_DATE = { daily_auto: true, condition: true };

/* ---------- 최초 1회 설정 ---------- */
function setup() {
  const props = PropertiesService.getScriptProperties();
  let token = props.getProperty('API_TOKEN');
  if (!token) {
    token = Utilities.getUuid().replace(/-/g, '');
    props.setProperty('API_TOKEN', token);
  }
  let folderId = props.getProperty('PHOTO_FOLDER_ID');
  if (!folderId) {
    folderId = DriveApp.createFolder('Health OS Photos').getId();
    props.setProperty('PHOTO_FOLDER_ID', folderId);
    setConfig_('photo_folder_id', folderId);
  }
  Logger.log('API_TOKEN: ' + token);
  Logger.log('PHOTO_FOLDER_ID: ' + folderId);
}

/* ---------- 엔드포인트 ---------- */
function doPost(e) {
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, error: 'invalid_json' });
  }
  if (!checkToken_(body.token)) return json_({ ok: false, error: 'unauthorized' });

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    logRaw_(body.action, body.data);
    const result = route_(body.action, body.data || {});
    return json_(Object.assign({ ok: true }, result));
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function doGet(e) {
  const p = e.parameter || {};
  if (!checkToken_(p.token)) return json_({ ok: false, error: 'unauthorized' });
  if (p.action === 'ping') return json_({ ok: true, time: now_() });
  if (p.action === 'recent') return json_({ ok: true, data: recent_(Number(p.days) || 30) });
  return json_({ ok: false, error: 'unknown_action' });
}

/* ---------- 라우팅 ---------- */
function route_(action, d) {
  switch (action) {
    case 'daily_auto': return write_('daily_auto', normalizeDaily_(d));
    case 'workout':    return write_('workouts', Object.assign({ source: 'auto' }, d));
    case 'weight':     return write_('weight', d);
    case 'alcohol':    return write_('alcohol', withAlcoholGrams_(d));
    case 'caffeine':   return write_('caffeine', d);
    case 'condition':  return write_('condition', d);
    case 'food':       return write_('food', withPhoto_(d));
    case 'food_library_use': return foodFromLibrary_(d);
    case 'food_correct':     return foodCorrect_(d);
    case 'batch':      return { results: (d.items || []).map(it => route_(it.action, it.data || {})) };
    default: throw new Error('unknown_action: ' + action);
  }
}

/* ---------- 쓰기 ---------- */
function write_(tab, obj) {
  const sheet = ss_().getSheetByName(tab);
  const cols = SCHEMA[tab];
  if (cols.indexOf('id') === 0 && !obj.id) obj.id = Utilities.getUuid().slice(0, 8);
  if (cols.indexOf('created_at') >= 0) obj.created_at = now_();
  if (cols.indexOf('received_at') >= 0) obj.received_at = now_();
  if (cols.indexOf('date') >= 0 && !obj.date) obj.date = today_();
  if (cols.indexOf('datetime') >= 0 && !obj.datetime) obj.datetime = now_();

  const row = cols.map(c => (obj[c] === undefined || obj[c] === null) ? '' : obj[c]);

  if (UPSERT_BY_DATE[tab]) {
    const r = findRowByValue_(sheet, 0, obj.date);
    if (r > 0) {
      // 빈 값으로 기존 값을 지우지 않도록 병합
      const old = sheet.getRange(r, 1, 1, cols.length).getValues()[0];
      const merged = row.map((v, i) => (v === '' ? old[i] : v));
      sheet.getRange(r, 1, 1, cols.length).setValues([merged]);
      return { tab, mode: 'updated', row: r };
    }
  }
  sheet.appendRow(row);
  return { tab, mode: 'appended', id: obj.id || obj.date };
}

function findRowByValue_(sheet, colIdx, value) {
  const last = sheet.getLastRow();
  if (last < 2) return -1;
  const vals = sheet.getRange(2, colIdx + 1, last - 1, 1).getDisplayValues();
  for (let i = vals.length - 1; i >= 0; i--) {
    if (String(vals[i][0]) === String(value)) return i + 2;
  }
  return -1;
}

/* ---------- 변환 ---------- */
function withAlcoholGrams_(d) {
  const ml = Number(d.volume_ml), abv = Number(d.abv_pct);
  if (ml > 0 && abv > 0) d.alcohol_g = Math.round(ml * (abv / 100) * ETHANOL_DENSITY * 10) / 10;
  return d;
}

function withPhoto_(d) {
  if (d.photo_base64) {
    const folderId = PropertiesService.getScriptProperties().getProperty('PHOTO_FOLDER_ID');
    const bytes = Utilities.base64Decode(d.photo_base64.replace(/^data:image\/\w+;base64,/, ''));
    const name = Utilities.formatDate(new Date(), TZ, 'yyyyMMdd_HHmmss') + '_' + (d.meal || 'meal') + '.jpg';
    const file = DriveApp.getFolderById(folderId).createFile(Utilities.newBlob(bytes, 'image/jpeg', name));
    d.photo_file_id = file.getId();
    delete d.photo_base64;
  }
  d.status = d.status || '미분석';
  return d;
}

// 단축어는 값이 비거나 목록 형태로 올 수 있어 숫자로 정리
function normalizeDaily_(d) {
  const num = v => {
    if (v === undefined || v === null || v === '') return '';
    const n = parseFloat(String(v).replace(/,/g, ''));
    return isNaN(n) ? '' : Math.round(n * 10) / 10;
  };
  // 수면: "6시간 42분", "6h 42m", 초(> 2000), 시간(< 24) 등 어떤 형태로 와도 분으로 변환
  const toMin = v => {
    if (v === undefined || v === null || v === '') return '';
    const s = String(v).replace(/,/g, '');
    const h = s.match(/([\d.]+)\s*(시간|h|hr)/i), m = s.match(/([\d.]+)\s*(분|m(?!s)|min)/i);
    if (h || m) return Math.round((h ? parseFloat(h[1]) * 60 : 0) + (m ? parseFloat(m[1]) : 0));
    const n = parseFloat(s); if (isNaN(n)) return '';
    if (n > 2000) return Math.round(n / 60);   // 초
    if (n < 24) return Math.round(n * 60);     // 시간
    return Math.round(n);                      // 분
  };
  if ('sleep_hours' in d) { d.sleep_min = toMin(Number(d.sleep_hours) * 60); delete d.sleep_hours; }
  if ('sleep_min' in d) d.sleep_min = toMin(d.sleep_min);
  if ('exercise_min' in d && /시간|분|h|m/i.test(String(d.exercise_min))) d.exercise_min = toMin(d.exercise_min);
  ['rhr','hrv_ms','steps','active_kcal','exercise_min','vo2max'].forEach(k => { if (k in d) d[k] = num(d[k]); });
  return d;
}

/* ---------- 조회 ---------- */
function recent_(days) {
  const since = new Date(Date.now() - days * 86400000);
  const out = {};
  Object.keys(READ_TABS).forEach(tab => {
    const rows = readTab_(tab);
    const col = READ_TABS[tab];
    out[tab] = rows.filter(r => r[col] && new Date(String(r[col]).slice(0, 10)) >= since);
  });
  out.food_library = readTab_('food_library');
  out.config = Object.fromEntries(readTab_('config').map(r => [r.key, r.value]));
  return out;
}

function readTab_(tab) {
  const vals = ss_().getSheetByName(tab).getDataRange().getDisplayValues();
  const head = vals.shift();
  return vals.filter(r => r.join('') !== '').map(r => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

/* ---------- 식단: 라이브러리 원탭 / 보정 ---------- */
// data: { library_id, portion: '반'|'보통'|'많이', meal, memo }
function foodFromLibrary_(d) {
  const sheet = ss_().getSheetByName('food_library');
  const r = findRowByValue_(sheet, 0, d.library_id);
  if (r < 0) throw new Error('library_not_found');
  const lib = sheet.getRange(r, 1, 1, SCHEMA.food_library.length).getValues()[0];
  const f = PORTION[d.portion] || 1;
  const food = write_('food', { meal: d.meal, memo: d.memo || lib[1], library_id: d.library_id, portion: d.portion || '보통', status: '라이브러리' });
  write_('food_estimates', {
    food_id: food.id, items: lib[1] + ' x' + f,
    kcal: Math.round(lib[3] * f), protein_g: Math.round(lib[4] * f * 10) / 10,
    carb_g: Math.round(lib[5] * f * 10) / 10, fat_g: Math.round(lib[6] * f * 10) / 10,
    confidence: '라이브러리', corrected: false, estimated_at: now_(), estimated_by: 'library',
  });
  sheet.getRange(r, 8, 1, 2).setValues([[Number(lib[7] || 0) + 1, now_()]]);
  return { food_id: food.id };
}

// data: { food_id, items, kcal, protein_g, carb_g, fat_g, save_to_library: true, name, portion_base }
function foodCorrect_(d) {
  write_('food_estimates', {
    food_id: d.food_id, items: d.items, kcal: d.kcal, protein_g: d.protein_g, carb_g: d.carb_g, fat_g: d.fat_g,
    confidence: '사용자', corrected: true, estimated_at: now_(), estimated_by: 'user',
  });
  const fs = ss_().getSheetByName('food');
  const r = findRowByValue_(fs, 0, d.food_id);
  if (r > 0) fs.getRange(r, 8).setValue('보정');
  let libId = null;
  if (d.save_to_library) {
    libId = write_('food_library', {
      name: d.name || d.items, portion_base: d.portion_base || '1인분',
      kcal: d.kcal, protein_g: d.protein_g, carb_g: d.carb_g, fat_g: d.fat_g, use_count: 1, updated_at: now_(),
    }).id;
  }
  return { food_id: d.food_id, library_id: libId };
}

/* ---------- 유틸 ---------- */
function ss_() { return SpreadsheetApp.openById(SHEET_ID); }
function now_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss'); }
function today_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function checkToken_(t) {
  const token = PropertiesService.getScriptProperties().getProperty('API_TOKEN');
  return !!token && t === token;
}

function logRaw_(action, data) {
  const copy = JSON.parse(JSON.stringify(data || {}));
  if (copy.photo_base64) copy.photo_base64 = '[photo ' + copy.photo_base64.length + ' chars]';
  ss_().getSheetByName('raw_inbox').appendRow([now_(), action, JSON.stringify(copy).slice(0, 45000)]);
}

function setConfig_(key, value) {
  const sheet = ss_().getSheetByName('config');
  const r = findRowByValue_(sheet, 0, key);
  if (r > 0) sheet.getRange(r, 2).setValue(value);
  else sheet.appendRow([key, value, '']);
}

/* ---------- 편집기에서 실행하는 자체 테스트 ---------- */
function selfTest() {
  const token = PropertiesService.getScriptProperties().getProperty('API_TOKEN');
  const fake = payload => ({ postData: { contents: JSON.stringify(Object.assign({ token }, payload)) } });
  [
    { action: 'weight',   data: { weight_kg: 0, note: 'TEST - 삭제 예정' } },
    { action: 'alcohol',  data: { drink_type: 'TEST 소주', volume_ml: 360, abv_pct: 16.5, note: 'TEST' } },
    { action: 'daily_auto', data: { date: '2000-01-01', sleep_min: '420', steps: '8,000' } },
  ].forEach(p => Logger.log(doPost(fake(p)).getContent()));
}
