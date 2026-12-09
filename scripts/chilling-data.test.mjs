import assert from 'node:assert/strict';
import test from 'node:test';
import * as data from '../src/lib/chilling-data.ts';
import { uiEnglish } from '../src/i18n/ui-en.ts';
import { translationsFor } from '../src/i18n/index.ts';
import { getCommunityActionError } from '../src/lib/community-data.ts';

const profile = { intro: ' 함께 걸어요 ', interests: [' 산책 ', '커피'], promptOne: '느긋하게', promptTwo: '편한 사람들' };
test('meetup errors explain the same meetup and admission failure instead of direct conversations', () => {
  assert.match(data.getChillingError(new Error('REQUEST_COOLDOWN')), /이 모임.*24시간/);
  assert.match(data.getChillingError(new Error('REQUEST_ALREADY_RESOLVED')), /참여 신청.*처리/);
  assert.match(data.getChillingError(new Error('MEETUP_FULL')), /정원/);
  assert.equal(data.getChillingErrorCode(new Error('MEETUP_FULL')), 'MEETUP_FULL');
  const hostLimit = new Error('MEETUP_HOST_CAPACITY_LIMIT');
  assert.equal(data.getChillingErrorCode(hostLimit), 'MEETUP_HOST_CAPACITY_LIMIT');
  assert.match(data.getChillingError(hostLimit), /다 찼/);
  assert.equal(getCommunityActionError(hostLimit), 'MEETUP_HOST_CAPACITY_LIMIT');
  assert.match(translationsFor('en').actionErrors.MEETUP_HOST_CAPACITY_LIMIT.body, /host/);
  for (const code of ['INVALID_CAPACITY', 'INVALID_EVENT_CAPACITY']) {
    const message = data.getChillingError(new Error(code));
    assert.match(message, /멤버십/);
    assert.doesNotMatch(message, /2~50명/);
    assert.ok(uiEnglish[message]);
  }
  assert.equal(data.getChillingErrorCode(new Error('offline')), null);
  assert.doesNotMatch(data.getChillingError(new Error('offline')), /승인|거절/);
});

test('a resolved request status contains no profile and is returned only to its requester or host', async () => {
  const row = { id: 'request', host_id: 'host', requester_id: 'viewer', status: 'cancelled' };
  const filters = [];
  const query = { select() { return this; }, eq(key, value) { filters.push([key,value]); return this; }, async maybeSingle() { return { data: row, error: null }; } };
  const client = { from: () => query };
  assert.equal((await data.loadMeetupRequestStatus(client, 'request', 'host')).status, 'cancelled');
  assert.equal((await data.loadMeetupRequestStatus(client, 'request', 'viewer')).status, 'cancelled');
  assert.equal(await data.loadMeetupRequestStatus(client, 'request', 'stranger'), null);
  assert.ok(filters.every(([key,value]) => key === 'id' && value === 'request'));
  query.maybeSingle = async () => ({ data: null, error: new Error('offline') });
  await assert.rejects(data.loadMeetupRequestStatus(client, 'request', 'host'), /offline/);
});

test('participation lookup is scoped to the current requester and preserves every resolved state', async () => {
  for (const status of ['pending', 'approved', 'rejected', 'cancelled']) {
    const filters = [];
    const row = { id: 'request', post_id: 'post', host_id: 'host', requester_id: 'viewer', status, created_at: '2026-10-05T12:00:00Z', responded_at: null };
    const query = { select() { return this; }, eq(key, value) { filters.push([key, value]); return this; }, async maybeSingle() { return { data: row, error: null }; } };
    const result = await data.loadMeetupParticipation({ from: name => { assert.equal(name, 'meetup_requests'); return query; } }, 'post', 'viewer');
    assert.equal(result.status, status);
    assert.deepEqual(filters, [['post_id', 'post'], ['requester_id', 'viewer']]);
  }
  const failure = new Error('offline');
  const query = { select() { return this; }, eq() { return this; }, async maybeSingle() { return { data: null, error: failure }; } };
  await assert.rejects(data.loadMeetupParticipation({ from: () => query }, 'post', 'viewer'), /offline/);
});

test('application identity is loaded only after the server permits the private snapshot', async () => {
  let reads = 0;
  const query = { select() { return this; }, eq() { return this; }, async maybeSingle() { reads++; return { data: { id: 'request', status: 'pending', host_id: 'host', requester_id: 'viewer', requester: { nickname: '산책친구', city_id: 'vancouver', avatar_path: null }, post: { title: '산책 모임' } }, error: null }; } };
  const client = { rpc: async () => ({ data: null, error: null }), from: () => query };
  assert.equal(await data.loadChillingApplication(client, 'request', 'viewer'), null);
  assert.equal(reads, 0, 'denied snapshots never trigger an identity query');
  client.rpc = async () => ({ data: { postId: 'post', requesterId: 'viewer', profile, answer: '함께하고 싶어요', question: '기대하는 것은?', consentVersion: 'chilling-v1', consentedAt: '2026-10-05T12:00:00Z' }, error: null });
  const application = await data.loadChillingApplication(client, 'request', 'viewer');
  assert.equal(application.request.status, 'pending');
  assert.equal(application.request.requester.nickname, '모임 멤버', 'legacy applications never borrow the community identity');
  assert.equal(application.answer, '함께하고 싶어요');
});

test('a host discards a snapshot revoked during metadata loading while its requester keeps their own copy', async () => {
  const snapshot = { postId: 'post', requesterId: 'viewer', profile, answer: '신청 답변' };
  for (const status of ['cancelled', 'rejected', null]) {
    const query = { select() { return this; }, eq() { return this; }, async maybeSingle() {
      return { data: status ? { id: 'request', host_id: 'host', requester_id: 'viewer', status } : null, error: null };
    } };
    const client = { rpc: async () => ({ data: snapshot, error: null }), from: () => query };
    assert.equal(await data.loadChillingApplication(client, 'request', 'host'), null);
    assert.equal((await data.loadChillingApplication(client, 'request', 'viewer')).answer, '신청 답변');
  }
});

test('profile save validates bounds and sends only normalized sharing fields', async () => {
  const calls = [];
  const client = { rpc: async (name, args) => { calls.push([name,args]); return {error:null}; } };
  await data.saveChillingProfile(client, {...profile, ownerId:'forged'});
  assert.deepEqual(calls, [['save_chilling_profile', {p_profile:{...profile,intro:'함께 걸어요',interests:['산책','커피']}}]]);
  // Interests and prompts are optional now; the intro and the bounds still apply.
  await assert.doesNotReject(data.saveChillingProfile(client,{...profile,interests:[],promptOne:'',promptTwo:''}));
  await assert.rejects(data.saveChillingProfile(client,{...profile,intro:' '}), /INVALID_CHILLING_PROFILE/);
  await assert.rejects(data.saveChillingProfile(client,{...profile,interests:Array(9).fill('x')}), /INVALID_CHILLING_PROFILE/);
  assert.equal(calls.length,2);
});
test('sharing requires explicit consent, trims answer, and never uploads a client snapshot', async () => {
  const calls=[];const client={rpc:async(name,args)=>{calls.push([name,args]);return {data:'request-id',error:null};}};
  await assert.rejects(data.requestChillingJoin(client,'post','hello',false,'revision'), /CHILLING_CONSENT_REQUIRED/);
  assert.equal(calls.length,0);
  assert.equal(await data.requestChillingJoin(client,'post',' hi ',true,'revision'),'request-id');
  assert.deepEqual(calls,[['request_chilling_join_v2',{p_post_id:'post',p_answer:'hi',p_consent_version:'chilling-v3',p_profile_revision:'revision'}]]);
});
test('create uses one atomic RPC; invalid event cannot publish a partial legacy post', async () => {
  const calls=[];const client={rpc:async(name,args)=>{calls.push([name,args]);return {data:'post-id',error:null};}};
  const draft={cityId:'vancouver',title:' 산책 ',body:' 같이 걸어요 ',question:' 기대하는 분위기는? ',event:{kind:'group',startsAt:'',endsAt:'',timezone:'',cadence:' 매주 토요일 ',capacity:8,category:'hobby'}};
  assert.equal(await data.createChillingEvent(client,draft),'post-id');
  assert.equal(calls.length,1);assert.equal(calls[0][0],'create_chilling_event');
  assert.deepEqual(calls[0][1],{p_city_id:'vancouver',p_title:'산책',p_body:'같이 걸어요',p_question:'기대하는 분위기는?',p_event:{eventKind:'group',startsAt:null,endsAt:null,timezone:null,cadence:'매주 토요일',capacity:8,category:'hobby'}});
  await assert.rejects(data.createChillingEvent(client,{...draft,event:{...draft.event,capacity:5001}}));
  assert.equal(calls.length,1);
});

test('cover uploads before atomic creation and removes upload on rejected creation', async () => {
  const calls=[];
  const client={storage:{from:()=>({upload:async(path,bytes)=>{calls.push(['upload',path,bytes.byteLength]);return {error:null};},remove:async paths=>{calls.push(['remove',paths]);return {error:null};}})},rpc:async(name,args)=>{calls.push(['rpc',args]);return {error:new Error('HOST_LIMIT')};}};
  const draft={userId:'owner',cityId:'vancouver',title:'산책',body:'소개',question:'질문',event:{kind:'group',startsAt:'',endsAt:'',timezone:'',cadence:'매주',capacity:8,category:'hobby'},image:{base64:'aGk=',mimeType:'image/jpeg'}};
  await assert.rejects(data.createChillingEvent(client,draft),/HOST_LIMIT/);
  assert.equal(calls[0][0],'upload');assert.equal(calls[0][2],2);
  assert.deepEqual(calls[1][1].p_image_paths,[calls[0][1]]);
  // 업로드 실패 시 원본과 함께 만들어 둔 썸네일도 지운다.
  assert.deepEqual(calls[2],['remove',[calls[0][1],calls[0][1].replace(/\.[^.]+$/,'.thumb.webp')]]);
  calls.length=0;
  await assert.rejects(data.createChillingEvent(client,{...draft,event:{...draft.event,capacity:5001}}));
  assert.equal(calls.length,0,'invalid event never uploads');
});

test('approval sends the history choice only for approvals, recruiting pause calls its RPC, and a paused meetup explains itself', async () => {
  const calls = [];
  const client = { rpc: async (name, args) => { calls.push([name, args]); return { data: 'room', error: null }; } };
  assert.equal(await data.respondMeetupRequestV2(client, 'request', 'approved', true), 'room');
  await data.respondMeetupRequestV2(client, 'request', 'approved');
  await data.respondMeetupRequestV2(client, 'request', 'rejected', true);
  await data.setMeetupRecruiting(client, 'post', false);
  assert.deepEqual(calls, [
    ['respond_meetup_request_v2', { p_request_id: 'request', p_response: 'approved', p_share_history: true }],
    ['respond_meetup_request_v2', { p_request_id: 'request', p_response: 'approved', p_share_history: false }],
    ['respond_meetup_request_v2', { p_request_id: 'request', p_response: 'rejected', p_share_history: false }],
    ['set_meetup_recruiting', { p_post_id: 'post', p_open: false }],
  ]);
  await assert.rejects(data.setMeetupRecruiting({ rpc: async () => ({ error: new Error('MEETUP_CLOSED') }) }, 'post', true), /MEETUP_CLOSED/);
  assert.equal(data.getChillingErrorCode(new Error('MEETUP_RECRUITING_CLOSED')), 'MEETUP_RECRUITING_CLOSED');
  assert.match(data.getChillingError(new Error('MEETUP_RECRUITING_CLOSED')), /새 참여 신청을 받지 않아요/);
});

test('picked weekdays ride with the cadence text, and a server without them still opens the meetup from that text', async () => {
  const recurrence={days:[6,6,1],time:'19:00',timezone:'America/Vancouver'};
  const draft={cityId:'vancouver',title:'산책',body:'소개',question:'질문',event:{kind:'group',startsAt:'',endsAt:'',timezone:'',cadence:'매주 월·토 오후 7:00',recurrence,capacity:8,category:'hobby'}};
  const calls=[];const current={rpc:async(name,args)=>{calls.push(args.p_event);return {data:'post-id',error:null};}};
  assert.equal(await data.createChillingEvent(current,draft),'post-id');
  assert.equal(calls.length,1);assert.deepEqual(calls[0].recurrence,{days:[1,6],time:'19:00',timezone:'America/Vancouver'});
  // Before 20261114180000 the server rejects the unknown key before creating anything; the retry drops only that key.
  const sent=[];const older={rpc:async(name,args)=>{sent.push(args.p_event);return 'recurrence' in args.p_event?{data:null,error:new Error('INVALID_CHILLING_EVENT')}:{data:'post-id',error:null};}};
  assert.equal(await data.createChillingEvent(older,draft),'post-id');
  assert.equal(sent.length,2);assert.equal('recurrence' in sent[1],false);assert.equal(sent[1].cadence,'매주 월·토 오후 7:00');
  // Other rejections are not retried, and one-time meetups never carry the key.
  const other={rpc:async(name,args)=>{sent.push(args.p_event);return {data:null,error:new Error('INVALID_EVENT_CADENCE')};}};
  sent.length=0;await assert.rejects(data.createChillingEvent(other,draft),/INVALID_EVENT_CADENCE/);assert.equal(sent.length,1);
  sent.length=0;await data.createChillingEvent(older,{...draft,event:{kind:'once',startsAt:new Date(Date.now()+86400000).toISOString(),endsAt:new Date(Date.now()+90000000).toISOString(),timezone:'America/Vancouver',cadence:'',recurrence,capacity:8}});
  assert.equal(sent.length,1);assert.equal('recurrence' in sent[0],false);
});

test('a saved choice answer shows in the viewer language while a written answer and the plural keys stay as they are', () => {
  const shown = data.chillingProfileShown({ ...profile, intro: 'Likes doing things together', promptOne: 'A quiet café chat', promptTwo: '조용히 걷기' }, text => uiEnglish[text] ?? text);
  assert.equal(shown.promptTwo, '조용히 걷기');
  assert.equal(data.chillingAnswerShown('promptOne', '조용한 카페에서 수다', text => `[${text}]`), '[조용한 카페에서 수다]');
  assert.equal(uiEnglish['호스트 포함 1명'], '1 person, including the host');
  assert.equal(uiEnglish[' · 1자리 남음'], ' · 1 spot left');
  assert.equal(uiEnglish['호스트 빼고 1명'], '1 member + host');
});
