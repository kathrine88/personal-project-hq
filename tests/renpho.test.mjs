import test from 'node:test';
import assert from 'node:assert/strict';
import {normalize} from '../supabase/functions/renpho-sync/normalize.mjs';
import {mergeWeight} from '../js/renpho.js';
const now=Date.parse('2026-12-30T15:00:00Z');
const sample={metric:'weight',value:70,unit:'kg',source:'RENPHO Health',measured_at:'2026-12-30T12:30:00Z'};
test('mass converts to pounds and local day',()=>{assert.deepEqual(normalize(sample,now),{metric:'weight',value:154.3236,day:'2026-12-30',measured_at:'2026-12-30T12:30:00.000Z'});});
test('accepts body fat, BMI and lean mass',()=>{for(const [metric,value,unit] of [['body_fat',28.2,'%'],['bmi',25,'count'],['lean_mass',100,'lb']])assert.equal(normalize({...sample,metric,value,unit},now).value,value);});
test('rejects earlier readings, other sources, unsupported metrics, invalid units and future measurements',()=>{for(const patch of [{measured_at:'2025-12-30T12:30:00Z'},{source:'Oura'},{metric:'waist'},{unit:'st'},{value:-2},{value:'bad'},{value:'70 lb'},{measured_at:'2026-12-30T12:30'},{measured_at:'2026-02-30T12:30Z'},{measured_at:'2027-01-01T12:00:00Z'}])assert.throws(()=>normalize({...sample,...patch},now));});
test('one date per weight chart, latest imported reading, preserve manual entries',()=>{const read=(day,stamp,value)=>({metric:'weight',day,measured_at:day+'T'+stamp+'Z',value});const a=read('2026-12-30','08:00:00',160),b=read('2026-12-30','09:00:00',159),old=read('2025-12-30','09:00:00',170),manual={id:'manual',logged_on:'2026-12-30',pounds:158};assert.equal(mergeWeight([],[b,a,old])[0].pounds,159);assert.equal(mergeWeight([],[b,a,old]).length,1);assert.deepEqual(mergeWeight([manual],[a,b]),[manual]);});

test('Shortcuts numeric text and alternative ISO format',()=>{
  for(const [value,measured_at] of [['70','2026-12-30T12:30:00+0000'],['70 kg','2026-12-30T12:30Z']]){
    assert.equal(normalize({...sample,value,measured_at},now).value,154.3236);
  }
  assert.throws(()=>normalize({...sample,value:'70 lb'},now),/selected unit/);
  assert.throws(()=>normalize({...sample,measured_at:'30\/12\/2026'},now),/ISO 8601/);
});

test('normalizes hidden whitespace on shortcut keys and text while preserving allowlist',()=>{
  assert.equal(normalize({'metric\u200b':' Weight ','source ':'RENPHO\u00a0Health',unit:' kg ',value:70,measured_at:sample.measured_at},now).value,154.3236);
  assert.throws(()=>normalize({...sample,source:'Oura'},now),/Source must/);
  assert.throws(()=>normalize({...sample,metric:['weight']},now),/Metric must/);
  assert.throws(()=>normalize({...sample,'metric ':'weight'},now),/Duplicate field/);
  const {source,...missing}=sample;
  assert.throws(()=>normalize(missing,now),/Missing source/);
});
