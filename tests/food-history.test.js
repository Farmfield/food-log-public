import test from 'node:test';
import assert from 'node:assert/strict';
import {foodHistory,foodNameLines} from '../lib/food-history.js';
import {dayKey} from '../lib/daily-energy.js';

const early=new Date(2026,10,30,8,15).getTime(),late=new Date(2026,10,30,12,41).getTime();
const date=dayKey(early);
test('daily history preserves real totals, names and times, newest first',()=>{
 const report=foodHistory({totalKcal:531,entries:[{name:'Coffee',time:early,kcal:137},{name:'Lunch',time:late,kcal:394}]},date,late+10);
 assert.equal(report.totalKcal,531);assert.equal(report.asOf,late+10);
 assert.deepEqual(report.entries.map(x=>[x.name,x.kcal,x.timeLabel]),[['Lunch',394,'12:41'],['Coffee',137,'08:15']]);
});
test('empty days are zero but failed or malformed reads are never an empty log',()=>{
 assert.deepEqual(foodHistory({entries:[],totalKcal:0},date,late).entries,[]);
 for(const raw of [{error:'permission'},{status:'rejected'},null,{entries:[],totalKcal:null},{entries:[],totalKcal:-1},{totalKcal:531}])assert.throws(()=>foodHistory(raw,date));
});
test('midnight/day mismatch cannot attach yesterday’s entries to today',()=>{
 assert.throws(()=>foodHistory({date:'2026-11-29',entries:[],totalKcal:0},date));
 assert.throws(()=>foodHistory({entries:[{time:new Date(2026,10,29,23,59).getTime(),kcal:100}],totalKcal:100},date));
});
test('unknown entry energy is not converted to zero and blank names stay readable',()=>{
 const report=foodHistory({entries:[{time:early,kcal:null,name:null},{time:late,kcal:0,name:'  Apple  '}],totalKcal:0},date);
 assert.equal(report.entries[0].kcal,0);assert.equal(report.entries[0].name,'Apple');
 assert.equal(report.entries[1].kcal,null);assert.equal(report.entries[1].name,'Food entry');
});
test('combined food names fit two bounded lines without losing short names',()=>{
 assert.deepEqual(foodNameLines('Apple'),['Apple']);
 const lines=foodNameLines('Entrecote with bearnaise + Aviko Super Crunch pommes frites + Garlic baguette');
 assert.equal(lines.length,2);assert.ok(lines.every(x=>x.length<=29));assert.ok(lines[1].endsWith('…'));
 assert.equal(foodNameLines('x'.repeat(70))[0].length,29);
});
