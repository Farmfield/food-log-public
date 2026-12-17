import test from 'node:test';
import assert from 'node:assert/strict';
import {createFoodRegistry, decodeDay, makeEvent, decodeRle, encodeRle, stable} from '../app-side/food-api.js';
import {newMealId, mealSample} from '../lib/meal-format.js';

const DAY = 86400000, time = 1795950000000, day = Math.floor(time / DAY) * DAY;
const meal = {id: 'food-test-entry-0001', kcal: 530, mealType: 3};
const existing = () => ({eventType: 'Food', subType: 'real_data', timestamp: day, value: {
  startTime: day + 3600000, deviceId: '1,phone;1,watch', deviceSN: '2,', deviceSource: '1,-1;1,10813697',
  timeZone: '2,Europe/Stockholm', futureMetadata: {preserve: true},
  samples: [
    {s: 0, e: 1000, u: 2000, uuid: 'old-a', foodLogId: 'original-a', energy: 320, mealType: 1,
      carbohydrates: 12.5, foodName: 'Existing breakfast', imageUrls: ['original-image'], futureField: 'keep'},
    {s: 3600000, uuid: 'old-b', foodLogId: 'original-b', energy: 150, mealType: 2}
  ]
}});

test('new meals follow the observed native ID/time/recognition structure without invented nutrients', () => {
  const id = newMealId();
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  const sample = mealSample({id, kcal: 530, mealType: 3, time, updated: time + 2500});
  assert.equal(sample.uuid, sample.foodLogId);
  assert.equal(sample.e, 1); assert.equal(sample.u, 2500);
  assert.equal(sample.recognizeType, 'appNutritionFacts');
  assert.deepEqual(JSON.parse(sample.jsonExtra), {recognizeSourceType: 'appNutritionFacts', mediaInfos: []});
  for (const key of ['carbohydrates', 'protein', 'fatTotal', 'fiber', 'measureWeight']) assert.equal(key in sample, false);
});
function fixture(initial = [], mode = 'replace') {
  let cloud = structuredClone(initial), journal = '', postCount = 0;
  const requests = [];
  const dependencies = {
    getSession: async () => ({appToken: 'secret-test-token', userId: '42', domains: 'api-mifit-de2.zepp.com', zone: 'Europe/Stockholm'}),
    storage: {get: () => journal, set: value => { journal = value; }}, now: () => time, delay: async () => {},
    request: async request => {
      requests.push(request);
      if (request.method === 'POST') {
        postCount++;
        const posted = JSON.parse(request.body);
        cloud = posted;
        if (mode === 'append-badly') {
          const value = cloud[0].value, count = value.samples.length;
          for (const field of ['deviceId', 'deviceSN', 'deviceSource', 'deviceType', 'timeZone']) {
            const values = decodeRle(value[field], count);
            value[field] = encodeRle(values.concat(values[0]));
          }
          value.samples.push(structuredClone(value.samples[0]));
        }
        return {status: 200, body: {code: 1}};
      }
      return {status: 200, body: {items: structuredClone(cloud)}};
    }
  };
  return {dependencies, registry: createFoodRegistry(dependencies), requests,
    get cloud() {return cloud;}, get journal() {return journal;}, get postCount() {return postCount;}};
}

test('adds a meal while preserving earlier meals, nutrients, identifiers and metadata', async () => {
  const f = fixture([existing()]);
  const before = decodeDay([existing()], day, '42');
  assert.equal((await f.registry.save(meal)).status, 'saved');
  const posted = f.requests.find(request => request.method === 'POST');
  assert.equal(posted.headers.forceCommit, 'true');
  assert.equal(JSON.parse(posted.body)[0].value.samples.length, 3);
  const after = decodeDay(f.cloud, day, '42');
  assert.deepEqual(after.records.slice(0, 2), before.records);
  assert.deepEqual(after.extra, before.extra);
  assert.equal(after.records[2].sample.energy, 530);
  assert.equal(after.records[2].sample.mealType, 3);
  assert.equal(after.records[2].sample.foodLogId, meal.id);
  assert.equal(after.records[2].s, time);
  for (const key of ['carbohydrates', 'protein', 'fatTotal', 'fiber']) assert.equal(key in after.records[2].sample, false);
  assert.equal(f.journal.includes('secret-test-token'), false);
});

test('reference-food save includes complete known nutrients and native client metadata, preserving earlier meals', async () => {
  const f = fixture([existing()]);
  const params = {id: newMealId(), foodKey: 'apple', kcal: 95, mealType: 3};
  assert.equal((await f.registry.save(params)).status, 'saved');
  const post = f.requests.find(request => request.method === 'POST');
  const value = JSON.parse(post.body)[0].value;
  assert.equal(value.samples.length, 3);
  const sample = value.samples[2];
  assert.equal(sample.foodName, 'Apple'); assert.equal(sample.energy, 95);
  assert.equal(sample.carbohydrates, 25.1); assert.equal(sample.fatTotal, 0.3);
  assert.equal(sample.protein, 0.5); assert.equal(sample.fiber, 4.4);
  assert.equal(sample.measureWeight, 180); assert.equal(sample.weightUnit, 1);
  assert.equal(sample.recognizeType, 'appText');
  assert.equal(sample.e - sample.s, 1);
  assert.equal(post.headers.channel, 'play');
  assert.equal(post.headers.cv, '151997_10.10.5-play');
  assert.equal(post.headers.timezone, 'Europe/Stockholm');
  const wrong = {...params, id: newMealId(), kcal: 100};
  assert.equal((await f.registry.save(wrong)).status, 'rejected');
  assert.equal(f.postCount, 1);
});

test('two separate meals in one day remain separate and contribute their own kcal', async () => {
  const f = fixture();
  assert.equal((await f.registry.save(meal)).status, 'saved');
  assert.equal((await f.registry.save({...meal, id: 'food-test-entry-0002', kcal: 280, mealType: 5})).status, 'saved');
  assert.deepEqual(f.cloud[0].value.samples.map(sample => sample.energy), [530, 280]);
  assert.equal(f.postCount, 2);
});

test('diagnostics read the saved meal without another POST or exposing credentials and identifiers', async () => {
  const f = fixture([existing()]);
  await f.registry.save(meal);
  const report = await f.registry.inspect();
  assert.equal(report.cloudMatch, true);
  assert.equal(report.recordCount, 3);
  assert.equal(report.cloudKcal, 1000);
  assert.equal(report.records.filter(record => record.ours).length, 1);
  assert.equal(report.records[0].sample.foodName, 'Existing breakfast');
  for (const privateText of ['secret-test-token', 'original-a', 'old-a', 'original-image', 'food-test-entry-0001'])
    assert.equal(JSON.stringify(report).includes(privateText), false);
  assert.equal(f.postCount, 1);
});

test('concurrent and repeated requests never repeat the POST', async () => {
  const f = fixture();
  const results = await Promise.all([f.registry.save(meal), f.registry.save(meal)]);
  assert.equal(results[0].status, 'saved'); assert.equal(results[1].status, 'saved');
  await f.registry.save(meal);
  assert.equal(f.postCount, 1);
});

test('an HTTP 200 with no entry is pending, and another meal is blocked', async () => {
  const f = fixture();
  const normal = f.dependencies.request;
  f.dependencies.request = async request => request.method === 'POST' ? {status: 200, body: {}} : normal(request);
  const registry = createFoodRegistry(f.dependencies);
  assert.equal((await registry.save(meal)).status, 'pending');
  assert.equal((await registry.save({...meal, id: 'food-test-entry-0002'})).status, 'blocked');
});

test('lost POST response is recovered by a new service instance without posting again', async () => {
  const f = fixture();
  const normal = f.dependencies.request;
  let lost = false;
  f.dependencies.request = async request => {
    if (request.method === 'POST') { await normal(request); lost = true; throw Error('lost reply'); }
    if (lost) throw Error('offline');
    return normal(request);
  };
  assert.equal((await createFoodRegistry(f.dependencies).save(meal)).status, 'pending');
  lost = false;
  assert.equal((await createFoodRegistry(f.dependencies).check(meal)).status, 'saved');
  assert.equal(f.postCount, 1);
});

test('unknown responses, pagination and malformed existing metadata prevent any POST', async () => {
  for (const body of [null, {}, {code: 401, items: []}, {items: [], next: {timestamp: day}},
    {items: [{...existing(), userId: 'different-account'}]},
    {items: [{...existing(), value: {...existing().value, deviceId: '1,only-one'}}]},
    {items: [existing(), existing()]}]) {
    const f = fixture();
    f.dependencies.request = async () => ({status: 200, body});
    assert.equal((await createFoodRegistry(f.dependencies).save(meal)).status, 'rejected');
    assert.equal(f.postCount, 0);
  }
});

test('a changing preflight batch prevents a stale write', async () => {
  const f = fixture(); let reads = 0;
  f.dependencies.request = async () => ({status: 200, body: {items: ++reads === 1 ? [] : [existing()]}});
  assert.equal((await createFoodRegistry(f.dependencies).save(meal)).status, 'rejected');
  assert.equal(f.postCount, 0);
});

test('a server-side duplicate is detected rather than reported as a good save', async () => {
  const f = fixture([existing()], 'append-badly');
  assert.equal((await f.registry.save(meal)).status, 'conflict');
  assert.equal((await f.registry.save({...meal, id: 'food-test-entry-0002'})).status, 'blocked');
  assert.equal(f.postCount, 1);
});

test('RLE and time rebasing preserve source values, duration and update times', () => {
  assert.deepEqual(decodeRle(encodeRle(['', '', 'watch', 'phone', 'phone']), 5), ['', '', 'watch', 'phone', 'phone']);
  const before = decodeDay([existing()], day, '42');
  const event = makeEvent(before, {...meal, day, time: day + 1, zone: 'Europe/Stockholm'});
  const after = decodeDay([event], day, '42');
  assert.equal(stable(after.records.slice(1)), stable(before.records.map(record => ({...record,
    sample: {...record.sample, s: record.s - (day + 1), ...(record.sample.e === undefined ? {} : {e: record.e - (day + 1)}),
      ...(record.sample.u === undefined ? {} : {u: record.u - (day + 1)})}}))));
});
