const M=require('../docs/metrics.js'); const assert=require('assert');
const t='2026-12-20';
const w=[{date:'2026-12-10',weight_kg:'75'},{date:'2026-12-15',weight_kg:'74'},{date:'2026-12-20',weight_kg:'73'}];
const tw=M.trendWeight(w,t,14); assert.equal(tw.length,14); assert.equal(tw.at(-1).weight,73);
assert.ok(tw.at(-1).trend<75 && tw.at(-1).trend>73, tw.at(-1).trend);
const alc=[{datetime:'2026-12-19 22:00:00',alcohol_g:'70'},{datetime:'2026-12-16 20:00:00',alcohol_g:'20'},{datetime:'2026-12-05 20:00:00',alcohol_g:'90'}];
const s=M.alcoholScore(alc,t,100,60);
assert.equal(s.g7,90); assert.equal(s.freeDays,5); assert.equal(s.bingeDays,1);
assert.equal(s.parts.volume,40); assert.equal(s.parts.free,21); assert.equal(s.parts.binge,10);
assert.equal(s.prevWeekly,30); assert.equal(s.parts.trend,0); assert.equal(s.score,71);
assert.equal(M.alcoholScore([],t,null).score,null);
assert.equal(M.alcoholScore([],t,100).score,100);
const fd=M.foodDaily([{id:'a',datetime:'2026-12-20 12:00:00'},{id:'b',datetime:'2026-12-20 19:00:00'}],
 [{food_id:'a',kcal:'700',protein_g:'30',corrected:'FALSE',estimated_at:'2026-12-21 07:00:00'},{food_id:'a',kcal:'650',protein_g:'35',corrected:'TRUE',estimated_at:'2026-12-21 09:00:00'}]);
assert.equal(fd[t].protein_g,35); assert.equal(fd[t].pending,1);
console.log('metrics PASS', s);
