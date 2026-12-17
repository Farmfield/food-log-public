// Zepp 10.10.5: j9i.q, vdl.b, tpa.a0; food is uploaded in UTC day buckets.
import { mealSample } from '../lib/meal-format.js';
import { FOOD_PRESETS } from '../lib/food-presets.js';
const DAY = 86400000;
const FIELDS = ['deviceId', 'deviceSN', 'deviceSource', 'deviceType', 'timeZone'];
const clone = value => JSON.parse(JSON.stringify(value));
const parse = value => typeof value === 'string' ? JSON.parse(value) : value;
export function stable(value) {
  if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + stable(value[k])).join(',') + '}';
  return JSON.stringify(value);
}
export function decodeRle(text, count) {
  if (typeof text !== 'string') throw new Error('metadata');
  const result = [];
  for (const part of text.split(';')) {
    const comma = part.indexOf(','), n = Number(part.slice(0, comma));
    if (comma < 1 || !Number.isInteger(n) || n < 1 || result.length + n > count) throw new Error('metadata');
    for (let i = 0; i < n; i++) result.push(part.slice(comma + 1));
  }
  if (result.length !== count) throw new Error('metadata');
  return result;
}
export function encodeRle(values) {
  const runs = [];
  values.forEach(value => {
    if (runs.length && runs[runs.length - 1].value === value) runs[runs.length - 1].count++;
    else runs.push({value, count: 1});
  });
  return runs.map(run => run.count + ',' + run.value).join(';');
}
function envelope(response) {
  if (Number(response.status) < 200 || Number(response.status) >= 300) throw new Error('read HTTP');
  const body = parse(response.body);
  if (!body || body.error || body.success === false || (body.code !== undefined && ![0, 1, 200].includes(Number(body.code)))) throw new Error('read body');
  if (body.next !== undefined && body.next !== null && body.next !== '') throw new Error('pagination');
  const items = Array.isArray(body) ? body : body.items;
  if (!Array.isArray(items)) throw new Error('read shape');
  return items;
}
export function decodeDay(items, day, userId) {
  // Refuse an unknown/ambiguous response rather than interpret it as an empty day.
  if (items.length > 1) throw new Error('multiple buckets');
  if (!items.length) return {records: [], extra: {}};
  const event = items[0];
  if (event.eventType !== 'Food' || event.subType !== 'real_data' || Number(event.timestamp) !== day ||
    (event.userId !== undefined && String(event.userId) !== String(userId))) throw new Error('wrong bucket');
  const value = clone(parse(event.value));
  if (!value || !Array.isArray(value.samples) || !Number.isSafeInteger(value.startTime)) throw new Error('samples');
  const count = value.samples.length;
  const metadata = {};
  for (const field of FIELDS) {
    if (field === 'deviceType' && value[field] === undefined) metadata[field] = Array(count).fill('-1');
    else metadata[field] = count ? decodeRle(value[field], count) : [];
  }
  const records = value.samples.map((sample, index) => {
    if (!sample || !Number.isSafeInteger(sample.s)) throw new Error('sample time');
    const record = {sample: clone(sample), meta: {}};
    for (const key of ['s', 'e', 'u']) {
      if (sample[key] !== undefined && !Number.isSafeInteger(sample[key])) throw new Error('sample time');
      record[key] = value.startTime + (sample[key] === undefined ? sample.s : sample[key]);
    }
    if (record.s < day || record.s >= day + DAY) throw new Error('sample day');
    FIELDS.forEach(field => { record.meta[field] = metadata[field][index]; });
    return record;
  });
  const extra = {...value};
  delete extra.startTime; delete extra.samples;
  FIELDS.forEach(field => delete extra[field]);
  return {records, extra};
}
function recordKey(record) {
  const sample = {...record.sample};
  delete sample.s; delete sample.e; delete sample.u;
  return stable({sample, s: record.s, e: record.e, u: record.u, meta: record.meta});
}
function counts(records) {
  const result = {};
  records.forEach(record => { const key = recordKey(record); result[key] = (result[key] || 0) + 1; });
  return result;
}
export function makeEvent(dayData, operation) {
  const records = dayData.records.concat([{
    s: operation.time, e: operation.time + 1, u: operation.updated || operation.time,
    meta: {deviceId: '', deviceSN: '', deviceSource: '-1', deviceType: '-1', timeZone: operation.zone},
    sample: mealSample(operation)
  }]).sort((a, b) => a.s - b.s);
  const base = Math.min(...records.map(record => record.s));
  const value = {...dayData.extra, startTime: base};
  FIELDS.forEach(field => { value[field] = encodeRle(records.map(record => record.meta[field])); });
  value.samples = records.map(record => {
    const sample = {...record.sample, s: record.s - base};
    if (record.e !== record.s || sample.e !== undefined) sample.e = record.e - base;
    if (record.u !== record.s || sample.u !== undefined) sample.u = record.u - base;
    return sample;
  });
  return {eventType: 'Food', subType: 'real_data', timestamp: operation.day, value};
}
export function verifyDay(data, operation) {
  const own = data.records.filter(record => record.sample.uuid === operation.id || record.sample.foodLogId === operation.id);
  if (!own.length) return 'pending';
  if (own.length !== 1 || own[0].sample.energy !== operation.kcal || own[0].s !== operation.time ||
      own[0].sample.mealType !== operation.mealType) return 'conflict';
  if (operation.formatVersion === 2 && (own[0].e !== operation.time + 1 ||
    own[0].sample.uuid !== operation.id || own[0].sample.foodLogId !== operation.id ||
    own[0].sample.recognizeType !== (operation.foodKey ? 'appText' : 'appNutritionFacts'))) return 'conflict';
  const after = counts(data.records);
  for (const key of Object.keys(operation.baseline)) if (after[key] !== operation.baseline[key]) return 'conflict';
  return 'saved';
}
async function bounded(task, ms = 15000) {
  let timer;
  try { return await Promise.race([Promise.resolve().then(task), new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), ms);
  })]); } finally { clearTimeout(timer); }
}
export function createFoodRegistry({getSession, request, storage, now = () => Date.now(), delay = ms => new Promise(r => setTimeout(r, ms))}) {
  let running;
  function load() {
    const items = JSON.parse(storage.get() || '[]');
    if (!Array.isArray(items)) throw new Error('journal');
    return items;
  }
  function remember(op) {
    const items = load().filter(item => item.id !== op.id);
    const pending = items.filter(item => item.state === 'pending' || item.state === 'conflict');
    storage.set(JSON.stringify([...pending, ...items.filter(item => item.state !== 'pending' && item.state !== 'conflict').slice(-9), op]));
  }
  async function session() {
    const account = await bounded(getSession);
    const host = String(account.domains || '').split(',').map(s => s.trim().replace(/^https?:\/\//, '').replace(/\/$/, ''))
      .find(s => /^api-mifit(?:-[a-z0-9]+)*\.(?:zepp|huami)\.com$/.test(s));
    if (!host || !account.appToken || !account.userId) throw new Error('session');
    return {...account, userId: String(account.userId), host};
  }
  function headers(account) {
    // Current installed Zepp APK: xrm(17) -> fn10(5) -> uf10(7) -> pzk.h.
    // Version/channel/build are verified against this Pixel's 10.10.5-play APK.
    return {'Content-Type': 'application/json; charset=utf-8', apptoken: account.appToken,
      appname: 'com.huami.midong', appplatform: 'android_phone', channel: 'play',
      cv: '151997_10.10.5-play', vn: '10.10.5-play', vb: '202610301740', v: '2.0',
      lang: 'en_US', country: 'US', timezone: account.zone || 'Europe/Stockholm',
      'User-Agent': 'Zepp/10.10.5-play (Pixel 7a; Android 17; Density/2.625)'};
  }
  async function read(account, day) {
    const response = await bounded(() => request({method: 'GET', headers: headers(account),
      url: 'https://' + account.host + '/v2/users/me/events?eventType=Food&subType=real_data&from=' + day + '&to=' + (day + DAY - 1) + '&limit=200&reverse=false'}));
    return decodeDay(envelope(response), day, account.userId);
  }
  async function confirm(account, op, attempts = 1) {
    for (let i = 0; i < attempts; i++) {
      if (i) await delay(1500);
      try {
        const state = verifyDay(await read(account, op.day), op);
        if (state !== 'pending') {
          op.state = state; remember(op);
          return {status: state, message: state === 'saved' ? 'Saved to Zepp cloud' : 'Data mismatch. Do not retry.'};
        }
      } catch (_) { /* A failed read never triggers a repeated POST. */ }
    }
    return {status: 'pending', message: 'Not confirmed. Tap Check save.'};
  }
  async function run(params, submit) {
    if (!/^[a-zA-Z0-9-]{8,80}$/.test(params.id || '') || !Number.isInteger(params.kcal) || params.kcal < 1 || params.kcal > 10000 ||
      !Number.isInteger(params.mealType) || params.mealType < 1 || params.mealType > 7) return {status: 'rejected', message: 'Choose kcal and a meal.'};
    if (params.foodKey && (!Object.prototype.hasOwnProperty.call(FOOD_PRESETS, params.foodKey) || FOOD_PRESETS[params.foodKey].energy !== params.kcal))
      return {status: 'rejected', message: 'Food and kcal do not match.'};
    let account;
    try { account = await session(); } catch (_) { return {status: 'pending', message: 'Open Zepp, then Check save.'}; }
    const entries = load();
    const old = entries.find(item => item.id === params.id && item.userId === account.userId);
    if (old) {
      if (old.kcal !== params.kcal || old.mealType !== params.mealType || (old.foodKey || null) !== (params.foodKey || null))
        return {status: 'conflict', message: 'Pending save details changed.'};
      if (old.state === 'rejected') return {status: 'rejected', message: 'Zepp rejected this entry.'};
      return confirm(account, old);
    }
    if (!submit) return {status: 'missing', message: 'Not submitted. Tap Save meal.'};
    // A second operation must not overwrite a bucket with an unresolved write.
    if (entries.some(item => item.userId === account.userId && ['pending', 'conflict'].includes(item.state)))
      return {status: 'blocked', message: 'An earlier save needs checking.'};
    const time = now(), day = Math.floor(time / DAY) * DAY;
    let first, latest;
    try {
      first = await read(account, day);
      latest = await read(account, day);
      if (stable(first) !== stable(latest)) return {status: 'rejected', message: 'Food log changed. Try again.'};
    } catch (_) { return {status: 'rejected', message: 'Food read failed. Nothing sent.'}; }
    // Save the original batch before changing it. Never store session credentials.
    const op = {id: params.id, kcal: params.kcal, mealType: params.mealType, time, day,
      updated: now(), formatVersion: 2, foodKey: params.foodKey || null,
      zone: account.zone || 'UTC', userId: account.userId, baseline: counts(latest.records), backup: latest, state: 'pending'};
    remember(op);
    let rejection = false, http;
    try {
      const response = await bounded(() => request({method: 'POST', url: 'https://' + account.host + '/v2/users/me/events',
        headers: {...headers(account), forceCommit: 'true', 'X-Request-Id': op.id}, body: JSON.stringify([makeEvent(latest, op)])}), 25000);
      http = Number(response.status);
      rejection = http >= 400 && http < 500;
      if (http >= 200 && http < 300) {
        try { const body = parse(response.body);
          rejection = !!(body && (body.error || body.success === false || (body.code !== undefined && ![0, 1, 200].includes(Number(body.code)))));
        } catch (_) { /* Read back the actual record. */ }
      }
    } catch (_) { /* POST delivery is unknown: only read from now on. */ }
    const result = await confirm(account, op, rejection ? 1 : 2);
    if (result.status !== 'pending' || !rejection) return result;
    op.state = 'rejected'; remember(op);
    return {status: 'rejected', message: 'Zepp rejected save (HTTP ' + http + ').'};
  }
  function dispatch(params, submit) {
    if (running) return running.id === params.id ? running.task : Promise.resolve({status: 'blocked', message: 'Another save is running.'});
    const task = run(params, submit).finally(() => { running = null; });
    running = {id: params.id, task};
    return task;
  }
  async function inspect() {
    const account = await session();
    const last = load().filter(item => item.userId === account.userId).sort((a, b) => b.time - a.time)[0];
    const day = last ? last.day : Math.floor(now() / DAY) * DAY;
    const data = await read(account, day);
    const own = last && data.records.find(record => record.sample.uuid === last.id || record.sample.foodLogId === last.id);
    const idGroups = new Map();
    const idInfo = value => {
      if (typeof value !== 'string') return {type: typeof value};
      if (!idGroups.has(value)) idGroups.set(value, idGroups.size + 1);
      return {length: value.length, group: idGroups.get(value), uuidFormat: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)};
    };
    return {
      status: 'diagnostic', cloudMatch: !!(own && own.sample.energy === last.kcal && own.s === last.time),
      recordCount: data.records.length, cloudKcal: data.records.reduce((sum, record) => sum + Number(record.sample.energy || 0), 0),
      operationState: last ? last.state : 'none',
      records: data.records.map(record => ({
        ours: !!(last && record.sample.foodLogId === last.id),
        fields: Object.keys(record.sample).sort(), time: record.s, end: record.e, updated: record.u,
        energy: record.sample.energy, mealType: record.sample.mealType,
        source: record.meta.deviceSource, deviceType: record.meta.deviceType, zone: record.meta.timeZone,
        hasDeviceId: !!record.meta.deviceId, hasDeviceSN: !!record.meta.deviceSN,
        sample: Object.fromEntries(Object.entries(record.sample).filter(([key]) => !['uuid', 'foodLogId', 'imageUrls', 'imageIds'].includes(key))),
        uuidInfo: idInfo(record.sample.uuid), foodLogIdInfo: idInfo(record.sample.foodLogId)
      }))
    };
  }
  return {save: params => dispatch(params, true), check: params => dispatch(params, false), inspect};
}
