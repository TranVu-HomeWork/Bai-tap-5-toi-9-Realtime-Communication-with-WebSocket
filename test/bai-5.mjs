import assert from 'node:assert/strict';
import { once } from 'node:events';
import { Server } from 'socket.io';
import { io } from 'socket.io-client';
import { NestFactory } from '@nestjs/core';
import { createServer } from 'node:http';

const before = process.argv.includes('--before');
let ns, notify, stop, port;
// Chỉ tái hiện lỗi trên loopback với dữ liệu giả.
const tracked = new Map();
if (before) {
  const http = createServer();
  const server = new Server(http);
  ns = server.of('/orders');
  ns.on('connection', (socket) => {
    socket.on('order:track', (id, ack) => {
      tracked.set(socket.id, id);
      ack({ ok: true });
    });
    // Bản gốc không xóa tracked khi disconnect.
  });
  notify = (orderId, status) => ns.emit('order:updated', { orderId, status });
  http.listen(0, '127.0.0.1');
  await once(http, 'listening');
  port = http.address().port;
  stop = () => server.close();
} else {
  const { AppModule } = await import('../dist/app.module.js');
  const { OrderGateway } = await import('../dist/order/order.gateway.js');
  const app = await NestFactory.create(AppModule, { logger: false });
  await app.listen(0, '127.0.0.1');
  port = app.getHttpServer().address().port;
  const gateway = app.get(OrderGateway);
  ns = gateway.server;
  notify = gateway.notifyStatusChanged.bind(gateway);
  stop = () => app.close();
}

async function tab(id) {
  const client = io('http://127.0.0.1:' + port + '/orders', {
    forceNew: true,
    reconnection: false,
    transports: ['websocket'],
  });
  await once(client, 'connect', { signal: AbortSignal.timeout(3000) });
  const events = [];
  client.on('order:updated', (data) => events.push(data));
  client.on('barrier', (ack) => ack());
  const track = (value) =>
    client.timeout(2000).emitWithAck('order:track', value);
  if (id) assert.equal((await track(id)).ok, true);
  async function close() {
    const ended = once(ns.sockets.get(client.id), 'disconnect', {
      signal: AbortSignal.timeout(3000),
    });
    client.disconnect();
    await ended;
  }
  return { events, track, close };
}

try {
  // 50 kết nối độc lập, đợi server xác nhận đóng từng kết nối.
  for (let i = 0; i < 50; i++) {
    const t = await tab('1024');
    await t.close();
  }
  const residual = before ? tracked.size : ns.adapter.rooms.size;
  console.log('Sau 50 lần đóng:', {
    sockets: ns.sockets.size,
    rooms: ns.adapter.rooms.size,
    tracked: residual,
  });
  assert.equal(ns.sockets.size, 0);
  assert.equal(residual, before ? 50 : 0);
  const a = await tab('1024'),
    b = await tab('2048'),
    c = await tab();
  const send = async (id) => {
    notify(id, 'DANG_GIAO');
    // ACK đánh dấu mọi gói gửi trước đó đã đến từng tab.
    await ns.timeout(2000).emitWithAck('barrier');
  };
  await send('1024');
  console.log('Cập nhật 1024:', { A: a.events, B: b.events, C: c.events });
  assert.deepEqual(a.events, [{ orderId: '1024', status: 'DANG_GIAO' }]);
  for (const t of [b, c]) assert.deepEqual(t.events, before ? a.events : []);
  if (!before) {
    assert.equal((await c.track('   ')).ok, false);
    await c.track('1024');
    await c.track('1024');
    await send('1024');
    assert.equal(c.events.length, 1);
    await a.track('2048');
    await send('1024');
    await send('2048');
    assert.deepEqual(
      a.events.map((e) => e.orderId),
      ['1024', '1024', '2048'],
    );
    assert.deepEqual(
      b.events.map((e) => e.orderId),
      ['2048'],
    );
    assert.deepEqual(
      c.events.map((e) => e.orderId),
      ['1024', '1024'],
    );
  }
  for (const t of [a, b, c]) await t.close();
  assert.equal(ns.adapter.rooms.size, 0);
  console.log(
    before
      ? 'Đã tái hiện cả hai lỗi.'
      : 'Đạt: đúng phòng, đổi đơn, không trùng, dọn sạch kết nối.',
  );
} finally {
  await stop();
}
