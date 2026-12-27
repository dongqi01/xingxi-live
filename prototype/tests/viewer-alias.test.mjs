// 观众自定称呼（lib/viewer-alias.mjs）：2026-11-20 晚场「把我叫成金小鱼就行」之后，模板又念回了原昵称。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {parseAliasRequest, createViewerAliases} from '../lib/viewer-alias.mjs';
import {createAppServer} from '../server.mjs';

test('asks for a name are read; jokes, chores and questions are not', () => {
  const cases = {
    '待会别提我名字.把我叫成金小鱼就行。': {alias: '金小鱼'},
    '叫我小林就好': {alias: '小林'},
    '以后就叫我阿杰吧': {alias: '阿杰'},
    '称呼我为星星': {alias: '星星'},
    '把我叫做鲸小鱼': {alias: '鲸小鱼'},
    '叫我「小土豆」': {alias: '小土豆'},
    '别念我名字': {anonymous: true},
    '叫回我原名': {clear: true},
  };
  for (const [text, want] of Object.entries(cases)) assert.deepEqual(parseAliasRequest(text), want, text);
  for (const text of ['你叫我名字', '叫我起床', '叫我爸爸', '叫我老公', '喊我宝贝', '叫我主人', '叫我一声', '你叫什么名字', '他们都叫我小胖', '我想听你唱歌', '叫我阿鲸', '叫我习近平'])
    assert.equal(parseAliasRequest(text), null, text);
});

test('the book renames one viewer\'s events, forgets on request and survives a restart', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alias-')), file = path.join(dir, 'viewer-aliases.json');
  const ask = (viewerKey, text, nickname = '山阳县欧丽亚木门') => ({type: 'comment', viewerKey, user: {nickname}, comment: {text}});
  const book = createViewerAliases({file});
  assert.deepEqual(book.noteComment(ask('dy:a', '待会别提我名字.把我叫成金小鱼就行。')), {action: 'set', alias: '金小鱼'});
  assert.equal(book.noteComment(ask('dy:a', '把我叫成金小鱼就行')), null, 'the same alias again changes nothing');
  assert.equal(book.apply(ask('dy:a', '1')).user.nickname, '金小鱼');
  assert.equal(book.apply({type: 'gift', viewerKey: 'dy:a', user: {nickname: '山阳县欧丽亚木门'}, gift: {name: '小心心'}}).user.nickname, '金小鱼');
  assert.equal(book.apply(ask('dy:b', '1', '小林')).user.nickname, '小林', 'other viewers keep their names');
  assert.equal(book.apply({...ask('dy:a', '1'), user: {nickname: 'x', identityScope: 'event'}}).user.nickname, 'x', 'no stable identity, no alias');
  // Next show: a fresh book reads the file.
  const next = createViewerAliases({file});
  assert.equal(next.get('dy:a'), '金小鱼');
  assert.deepEqual(next.noteComment(ask('dy:a', '叫回我原名')), {action: 'clear'});
  assert.equal(createViewerAliases({file}).get('dy:a'), null);
  // 「别提我名字」 alone: the room's neutral name.
  assert.deepEqual(next.noteComment(ask('dy:c', '别念我名字', '张三丰')), {action: 'set', alias: '这位海友'});
  assert.ok(!fs.readFileSync(file, 'utf8').includes('\r\n'));
  fs.rmSync(dir, {recursive: true, force: true});
});

test('on the server: after 「把我叫成金小鱼就行」 the page only ever sees 金小鱼 for that viewer, and the next show remembers', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alias-srv-')), file = path.join(dir, 'viewer-aliases.json');
  const roomId = '7000000000000000000';
  const raw = (msgId, userId, nickname, content) => JSON.stringify({Type: 1, Data: `{"MsgId":${msgId},"RoomId":${roomId},"User":{"Id":${userId},"Nickname":"${nickname}"},"Content":"${content}"}`});
  async function show(run) {
    const sockets = [];
    class FakeWebSocket {
      constructor(url) { this.url = url; this.listeners = new Map(); sockets.push(this); }
      addEventListener(name, callback) { this.listeners.set(name, callback); }
      removeEventListener(name, callback) { if (this.listeners.get(name) === callback) this.listeners.delete(name); }
      emit(name, data = {}) { this.listeners.get(name)?.(data); }
      close() { this.emit('close'); }
    }
    const server = createAppServer({apiKey: '', credentialStore: null, viewerAliasFile: file,
      fetchImpl: async () => { throw new Error('no provider in this test'); },
      bridgeOptions: {WebSocketImpl: FakeWebSocket, retryBaseMs: 10, retryMaxMs: 20, connectTimeoutMs: 2000, statusIntervalMs: 0}});
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    const url = `http://127.0.0.1:${server.address().port}`;
    const post = (route, data) => fetch(url + route, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data)}).then(r => r.json());
    const controller = new AbortController();
    const response = await fetch(url + '/api/live/events', {signal: controller.signal});
    const reader = response.body.getReader(), decoder = new TextDecoder();
    let buffer = '';
    const nextPlatform = async () => {
      for (;;) {
        const end = buffer.indexOf('\n\n');
        if (end >= 0) { const block = buffer.slice(0, end); buffer = buffer.slice(end + 2); if (/^event: platform$/m.test(block)) return JSON.parse(/^data: (.+)$/m.exec(block)[1]); continue; }
        const part = await Promise.race([reader.read(), new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 1500))]);
        if (part.done) throw new Error('closed');
        buffer += decoder.decode(part.value, {stream: true});
      }
    };
    try {
      const {token} = await post('/api/live/claim', {clientId: 'alias-test'});
      await post('/api/live/bridge', {token, action: 'connect', roomId});
      sockets[0].emit('open');
      await run({send: data => sockets[0].emit('message', {data}), nextPlatform});
    } finally {
      try { await reader.cancel(); } catch {}
      controller.abort(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
    }
  }
  await show(async ({send, nextPlatform}) => {
    send(raw('7000000000000000001', 111, '山阳县欧丽亚木门', '待会别提我名字.把我叫成金小鱼就行。'));
    assert.equal((await nextPlatform()).user.nickname, '金小鱼', 'the ask itself is already shown under the new name');
    send(raw('7000000000000000002', 111, '山阳县欧丽亚木门', '1'));
    assert.equal((await nextPlatform()).user.nickname, '金小鱼');
    send(raw('7000000000000000003', 222, '小林', '你好'));
    assert.equal((await nextPlatform()).user.nickname, '小林');
  });
  assert.match(fs.readFileSync(file, 'utf8'), /金小鱼/);
  await show(async ({send, nextPlatform}) => {
    send(raw('7000000000000000004', 111, '山阳县欧丽亚木门', '我又来啦'));
    assert.equal((await nextPlatform()).user.nickname, '金小鱼', 'the next show still calls them 金小鱼');
  });
  fs.rmSync(dir, {recursive: true, force: true});
});
