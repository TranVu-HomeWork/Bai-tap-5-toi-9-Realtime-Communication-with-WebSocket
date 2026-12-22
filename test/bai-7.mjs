import { NestFactory } from '@nestjs/core';
import { AppModule } from '../dist/app.module.js';

import assert from 'node:assert/strict';
import { io } from 'socket.io-client';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0, '127.0.0.1');
const base = await app.getUrl();
const clients = [];
const next = (c, event) =>
  once(c, event, { signal: AbortSignal.timeout(5500) }).then(([data]) => data);
async function connect(token) {
  const c = io(base + '/chat', {
    auth: { token },
    forceNew: true,
    reconnection: false,
  });
  clients.push(c);
  await next(c, 'connect');
  return c;
}
async function ask(c, event, data, response) {
  const reply = next(c, response);
  c.emit(event, data);
  return reply;
}
const open = (c, id) => ask(c, 'open', id, 'history');
try {
  const html = await (await fetch(base + '/support')).text();
  assert.ok(html.includes('ShopFast'));
  new Function(html.split('<script>')[1].split('</script>')[0]);
  assert.ok((await fetch(base + '/socket.io/socket.io.js')).ok);
  const a = await connect('demo-a'),
    a2 = await connect('demo-a'),
    b = await connect('demo-b'),
    staff = await connect('staff-1'),
    other = await connect('staff-2');
  const { id } = await open(a);
  assert.equal((await open(a2)).id, id);
  const bid = (await open(b)).id;
  assert.notEqual(id, bid);
  await open(staff, id);
  await open(staff, bid);
  assert.match(await ask(other, 'open', id, 'chat:error'), /nhân viên khác/);
  assert.match(
    await ask(b, 'send', { id, key: 'x', text: 'X' }, 'chat:error'),
    /chưa tham gia/,
  );
  console.log(
    'PASS: hai tab chung phiên, một nhân viên phụ trách hai phiên, chặn sai người.',
  );
  const counts = [0, 0, 0, 0];
  [a, a2, staff, b].forEach((c, i) => c.on('message', () => counts[i]++));
  const latency = async (sender, key, text) => {
    const received = [a, a2, staff].map((c) => next(c, 'message'));
    const t = Date.now();
    sender.emit('send', { id, key, text });
    const all = await Promise.all(received);
    const end = Date.now();
    console.log(
      text,
      new Date(t).toISOString(),
      '→',
      new Date(end).toISOString(),
      end - t,
      'ms',
    );
    assert.ok(end - t < 1000);
    assert.ok(all.every((x) => x.id === id && x.message.text === text));
    return all[0].message;
  };
  const first = await latency(a, 'one', 'Khách gửi');
  a2.emit('send', { id, key: 'one', text: 'Khách gửi' });
  await latency(staff, 'two', 'CSKH trả lời');
  a.emit('seen', { id, messageId: first.id });
  const history = await open(a2);
  assert.equal(history.messages.length, 2);
  assert.equal(history.messages[0].seen, false);
  const seen = next(a2, 'seen');
  staff.emit('seen', { id, messageId: first.id });
  assert.equal((await seen).messageId, first.id);
  assert.deepEqual(counts, [2, 2, 2, 0]);
  console.log(
    'PASS: hai tab nhận đúng 2 tin, khách khác nhận 0. Chỉ bên nhận xác nhận đã xem.',
  );
  for (const text of ['', '   ', 'x'.repeat(20000)]) {
    const error = await ask(
      a,
      'send',
      { id, key: 'invalid', text },
      'chat:error',
    );
    assert.match(error, text.length > 2000 ? /2.000/ : /nội dung/);
    console.log(text.length, 'ký tự:', error);
  }
  const typing = await ask(a, 'typing', id, 'typing');
  assert.equal(typing.active, true);
  await wait(450);
  const endTyping = next(staff, 'typing');
  const start = Date.now();
  a.emit('typing', id);
  assert.equal((await endTyping).active, false);
  const elapsed = Date.now() - start;
  console.log('Tắt đang soạn sau lần gõ cuối:', elapsed, 'ms');
  assert.ok(elapsed >= 2950 && elapsed < 3500);
  const queued = next(a, 'state');
  staff.emit('leave', id);
  assert.equal((await queued).agent, null);
  const assigned = next(a, 'state');
  const resumed = await open(other, id);
  assert.equal((await assigned).agent, 'Minh');
  assert.equal(resumed.messages.length, 2);
  assert.equal(resumed.messages[0].seen, true);
  const dropped = next(a, 'state');
  other.disconnect();
  assert.equal((await dropped).agent, null);
  const closed = next(a2, 'closed');
  a.emit('close:chat', id);
  assert.equal(await closed, id);
  assert.notEqual((await open(a)).id, id);
  console.log(
    'PASS: rời phiên, tiếp nhận lại, mất kết nối, đóng và tạo phiên mới.',
  );
} finally {
  clients.forEach((c) => c.disconnect());
  await app.close();
}
