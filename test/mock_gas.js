// Minimal in-memory mock of Apps Script services for local testing of Code.gs
const fs = require('fs'), vm = require('vm'), crypto = require('crypto');
function makeSheet(header){ const rows=[header.slice()];
  return { rows,
    getLastRow(){return rows.length;},
    appendRow(r){rows.push(r.map(String));},
    getRange(r,c,nr=1,nc=1){ return {
      getValues(){const o=[];for(let i=0;i<nr;i++){o.push(rows[r-1+i].slice(c-1,c-1+nc).map(v=>v===undefined?'':v));}return o;},
      getDisplayValues(){return this.getValues().map(a=>a.map(String));},
      setValues(v){v.forEach((row,i)=>{while(rows.length<r+i)rows.push([]);row.forEach((x,j)=>rows[r-1+i][c-1+j]=String(x));});},
      setValue(x){this.setValues([[x]]);}};},
    getDataRange(){const nc=Math.max(...rows.map(r=>r.length));return {getDisplayValues(){return rows.map(r=>{const a=r.map(String);while(a.length<nc)a.push('');return a;});}};}
  };}
function load(){
  const code=fs.readFileSync(__dirname+'/../apps-script/Code.gs','utf8');
  const sheets={}; const props={};
  const ctx={ console,
    SpreadsheetApp:{openById(){return {getSheetByName(n){return sheets[n];}};}},
    Utilities:{getUuid:()=>crypto.randomUUID(),formatDate:(d,tz,f)=>f.includes('HH')?'2026-12-02 11:00:00':(f==='yyyy-MM-dd'?'2026-12-02':'20261202_110000'),
      base64Decode:s=>Buffer.from(s,'base64'),newBlob:(b,m,n)=>({b,m,n})},
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]||null,setProperty:(k,v)=>props[k]=v})},
    LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
    ContentService:{MimeType:{JSON:'json'},createTextOutput:s=>({setMimeType(){return {getContent:()=>s};}})},
    DriveApp:{createFolder:()=>({getId:()=>'FOLDER'}),getFolderById:()=>({createFile:()=>({getId:()=>'PHOTOID'})})},
    Logger:{log:()=>{}}, Date, JSON, Math, Object, String, Number, isNaN, parseFloat };
  vm.createContext(ctx); vm.runInContext(code,ctx);
  const SCHEMA=vm.runInContext('SCHEMA',ctx);
  for(const t of Object.keys(SCHEMA)) sheets[t]=makeSheet(SCHEMA[t]);
  sheets.coaching=makeSheet(['date','readiness','plan_json','comment','created_at']);
  sheets.config=makeSheet(['key','value','note']); sheets.raw_inbox=makeSheet(['received_at','source','payload']);
  ctx.setup(); return {ctx,sheets,token:props.API_TOKEN};
}
module.exports={load};
