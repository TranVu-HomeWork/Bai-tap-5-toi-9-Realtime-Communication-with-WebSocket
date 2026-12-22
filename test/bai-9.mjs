import { NestFactory } from '@nestjs/core';
import { AppModule } from '../dist/app.module.js';
import { DispatchGateway } from '../dist/dispatch/dispatch.gateway.js';
import { E } from '../dist/dispatch/events.js';
import { io } from 'socket.io-client';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import assert from 'node:assert/strict';
process.env.DASHBOARD_DEMO = 'off';
const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0, '127.0.0.1');
const url = (await app.getUrl()) + '/dispatch';
const gateway = app.get(DispatchGateway);
const ns = gateway.server;
const clients = [];
const unexpected = [];
const next = (c, event) =>
  once(c, event, { signal: AbortSignal.timeout(3500) }).then(([data]) => data);
function create(auth) {
  const c = io(url, {
    auth,
    forceNew: true,
    autoConnect: false,
    reconnection: false,
    transports: ['websocket'],
  });
  clients.push(c);
  return c;
}
async function join(id, event) {
  const token = [...gateway.sessions].find(([, a]) => a.id === id)[0];
  const c = create({ token });
  c.onAny((name, data) => {
    if (![E.session, E.error, event].includes(name)) unexpected.push(name);
    if (event === name) c.view = data;
  });
  const session = next(c, E.session),
    snapshot = next(c, event);
  c.connect();
  assert.equal((await session).id, id);
  await snapshot;
  return c;
}
async function until(fn) {
  for (let i = 0; i < 150; i++) {
    if (fn()) return;
    await wait(20);
  }
  throw Error('Timeout ' + fn);
}
async function deny(c, event, data) {
  const err = next(c, E.error);
  c.emit(event, data);
  assert.ok(await err);
}
try {
  const page = await (await fetch(url)).text();
  assert.ok(page.includes('ShopFast'));
  new Function(page.split('<script>')[1].split('</script>')[0]);
  for (const auth of [
    {},
    { token: 'invalid' },
    { role: 'operator', token: null },
  ]) {
    const bad = create(auth);
    const result = next(bad, 'connect_error');
    bad.connect();
    assert.match((await result).message, /Token/);
    assert.equal(bad.connected, false);
  }
  assert.equal(ns.sockets.size, 0);
  console.log(
    'PASS: từ chối thiếu token, sai token và giả mạo vai trò lúc bắt tay.',
  );
  const op = await join('OP', E.board);
  const a = await join('C1', E.orders),
    b = await join('C2', E.orders);
  const d1 = await join('D1', E.jobs),
    d2 = await join('D2', E.jobs);
  await until(() => op.view.drivers.every((d) => d.online));
  assert.deepEqual(
    a.view.map((o) => o.id),
    ['1024'],
  );
  assert.deepEqual(
    b.view.map((o) => o.id),
    ['2048'],
  );
  assert.deepEqual(Object.keys(b.view[0]).sort(), [
    'id',
    'place',
    'stage',
    'version',
  ]);
  assert.equal(d1.view.length, 0);
  assert.equal(d2.view[0].id, '2048');
  assert.ok(!('owner' in d2.view[0]));
  console.log(
    'PASS: 5 client đồng thời. OP thấy 2 đơn, C1 chỉ 1024, C2 chỉ 2048, D1 rảnh, D2 gặp sự cố.',
  );
  const cmd = { id: '1024', version: 0, driver: 'D1' };
  await deny(a, E.assign, { ...cmd, role: 'operator' });
  await deny(d2, E.progress, cmd);
  await deny(op, E.assign, null);
  await deny(op, E.assign, { ...cmd, driver: 'D2' });
  op.emit(E.assign, cmd);
  await until(() => d1.view.length === 1 && a.view[0].stage === 'ASSIGNED');
  await deny(d1, E.progress, cmd);
  await deny(d1, E.block, { id: '1024', version: 1, reason: ' ' });
  d1.emit(E.progress, { id: '1024', version: 1 });
  await until(() => a.view[0].stage === 'MOVING');
  d1.emit(E.block, { id: '1024', version: 2, reason: 'Đường bị ngập' });
  await until(
    () =>
      op.view.orders[0].reason === 'Đường bị ngập' &&
      a.view[0].stage === 'BLOCKED',
  );
  assert.equal(a.view[0].reason, undefined);
  console.log(
    'PASS: chặn sai quyền, tài xế bận, phiên bản cũ và lý do rỗng. Khách không thấy lý do nội bộ.',
  );
  const old = d1.id;
  d1.io.engine.transport.ws.terminate();
  await until(() => !op.view.drivers[0].online);
  assert.ok(!ns.adapter.rooms.has('actor:D1') && !ns.adapter.rooms.has(old));
  assert.equal(ns.sockets.size, 4);
  console.log(
    'PASS: ngắt TCP đột ngột D1, giải phóng phòng, OP thấy offline, giữ 4 kết nối.',
  );
  d2.emit(E.progress, { id: '2048', version: 0 });
  await until(() => b.view[0].stage === 'MOVING');
  d2.emit(E.progress, { id: '2048', version: 1 });
  await until(() => op.view.drivers[1].free);
  op.emit(E.assign, { id: '1024', version: 3, driver: 'D2' });
  await until(
    () => d2.view[0]?.id === '1024' && a.view[0].stage === 'ASSIGNED',
  );
  const back = await join('D1', E.jobs);
  assert.equal(back.view.length, 0);
  await deny(back, E.progress, { id: '1024', version: 4 });
  assert.deepEqual(unexpected, []);
  console.log(
    'PASS: chuyển đơn 1024 sang D2. D1 trở lại không còn quyền với đơn cũ.',
  );
  for (const c of clients) c.disconnect();
  await until(() => ns.sockets.size === 0 && ns.adapter.rooms.size === 0);
  console.log('PASS: 0 socket, 0 phòng sau khi đóng.');
} finally {
  for (const c of clients) c.disconnect();
  await app.close();
}
