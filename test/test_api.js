const {load}=require('./mock_gas'); const assert=require('assert');
const {ctx,sheets,token}=load();
const post=(action,data,t=token)=>JSON.parse(ctx.doPost({postData:{contents:JSON.stringify({token:t,action,data})}}).getContent());
assert.equal(post('weight',{weight_kg:70},'bad').error,'unauthorized');
assert.ok(post('weight',{weight_kg:72.3}).ok);
const a=post('alcohol',{drink_type:'맥주',volume_ml:500,abv_pct:5}); assert.ok(a.ok);
assert.equal(sheets.alcohol.rows[1][5],'19.7');
// upsert merge
post('batch',{items:[{action:'daily_auto',data:{date:'2026-12-01',steps:'9,120',active_kcal:'540.4'}},{action:'daily_auto',data:{date:'2026-12-02',sleep_min:'402.6',rhr:'58'}}]});
post('daily_auto',{date:'2026-12-01',exercise_min:'35'});
const d1=sheets.daily_auto.rows.find(r=>r[0]==='2026-12-01'); assert.equal(d1[6],'9120'); assert.equal(d1[8],'35');
assert.equal(sheets.daily_auto.rows.length,3);
// food photo
const f=post('food',{meal:'점심',memo:'제육',photo_base64:'data:image/jpeg;base64,'+Buffer.from('x').toString('base64')});
assert.equal(sheets.food.rows[1][3],'PHOTOID'); assert.equal(sheets.food.rows[1][7],'미분석');
assert.ok(!sheets.raw_inbox.rows.some(r=>r[2].includes('eA==')));
// correct + library
const c=post('food_correct',{food_id:f.id,items:'제육덮밥',kcal:750,protein_g:32,carb_g:95,fat_g:25,save_to_library:true,name:'구내식당 제육덮밥'});
assert.ok(c.library_id); assert.equal(sheets.food.rows[1][7],'보정');
const u=post('food_library_use',{library_id:c.library_id,portion:'많이',meal:'저녁'});
assert.ok(u.ok); const est=sheets.food_estimates.rows.at(-1); assert.equal(est[2],'1125'); assert.equal(est[3],'48');
assert.equal(sheets.food_library.rows[1][7],'2');
// recent
const r=JSON.parse(ctx.doGet({parameter:{token,action:'recent',days:'30'}}).getContent());
assert.ok(r.ok); assert.equal(r.data.weight.length,1); assert.equal(r.data.food_library.length,1); assert.ok('race_date' in r.data.config===false);
console.log('ALL PASS', Object.keys(r.data));
// sleep formats
const cases=[['6시간 42분',402],['25200',420],['6.5',390],['402.6',403],['7h 5m',425]];
cases.forEach(([v,exp],i)=>{ post('daily_auto',{date:'2026-11-0'+(i+1),sleep_min:v}); const row=sheets.daily_auto.rows.find(r=>r[0]==='2026-11-0'+(i+1)); assert.equal(row[1],String(exp),v); });
console.log('sleep PASS');
