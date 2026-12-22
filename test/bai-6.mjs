import { NestFactory } from '@nestjs/core';
import net from 'node:net';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { driverClient } from '../client/driver-client.ts';
import { AppModule } from '../dist/app.module.js';
import { DriverGateway } from '../dist/driver/driver.gateway.js';
import { OrderGateway } from '../dist/order/order.gateway.js';
import { io as connect } from 'socket.io-client';

const host = '127.0.0.1';
async function listen(server) {
  server.listen(0, host);
  await once(server, 'listening');
  return server.address().port;
}
async function until(check, ms = 16000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw Error('Quá thời gian kiểm thử');
    await wait(30);
  }
}
const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0, host);
const port = app.getHttpServer().address().port;
const drivers = app.get(DriverGateway);
const orders = app.get(OrderGateway);
const io = drivers.server;
async function orderTest() {
  assert.equal(io.server, orders.server.server);
  const client = connect('http://' + host + ':' + port + '/orders', {
    transports: ['websocket'],
  });
  try {
    await once(client, 'connect', { signal: AbortSignal.timeout(3000) });
    await client.timeout(2000).emitWithAck('order:track', '1024');
    await wait(2000);
    const received = once(client, 'order:updated', {
      signal: AbortSignal.timeout(3000),
    });
    orders.notifyStatusChanged('1024', 'DANG_GIAO');
    assert.equal((await received)[0].orderId, '1024');
    console.log(
      'PASS /orders: nhận 1024 khi /drivers đang thử lại trên cùng server.',
    );
  } finally {
    client.disconnect();
  }
}
const start = Date.now();
async function scenario(id) {
  const log = (msg) =>
    console.log(
      ((Date.now() - start) / 1000).toFixed(2) + 's [' + id + '] ' + msg,
    );
  let up = true;
  const links = new Set();
  const attempts = [];
  const proxy = net.createServer((client) => {
    client.on('error', () => client.destroy());
    if (!up) return client.destroy();
    const backend = net.connect(port, host);
    backend.on('error', () => backend.destroy());
    links.add(client);
    client.on('close', () => {
      links.delete(client);
      backend.destroy();
    });
    backend.on('close', () => client.destroy());
    client.pipe(backend).pipe(client);
  });
  function network(state) {
    up = state;
    if (!up) for (const link of links) link.destroy();
    log(up ? 'Bật mạng' : 'Ngắt mạng');
  }
  const socket = driverClient(
    'http://' + host + ':' + (await listen(proxy)),
    'demo-' + id,
    log,
  );
  const orders = [];
  socket.on('order:new', (o) => orders.push(o.id));
  socket.io.on('reconnect_attempt', () => attempts.push(Date.now()));
  const ready = () =>
    socket.connected && io.adapter.rooms.get('driver:' + id)?.has(socket.id);
  try {
    await until(ready);
    const rooms = () =>
      [...io.sockets.get(socket.id).rooms]
        .filter((r) => r !== socket.id)
        .sort();
    const original = rooms();
    assert.deepEqual(original, [
      'driver:' + id,
      'zone:' + (id === 'A' ? 'HN' : 'HCM'),
    ]);
    if (id === 'A') {
      network(false);
      await wait(15000);
      assert.ok(!drivers.online(id));
      network(true);
    } else {
      for (let n = 0; n < 10; n++) {
        network(false);
        await wait(400);
        network(true);
        await wait(2600);
      }
    }
    await until(ready);
    assert.deepEqual(rooms(), original);
    drivers.dispatch(id, 'DH-' + id);
    await until(() => orders.length > 0);
    assert.deepEqual(orders, ['DH-' + id]);
    log('Đúng phòng và đơn. Số lần thử: ' + attempts.length);
    assert.ok(attempts.length > 0 && attempts.length <= 12);
    for (let i = 1; i < attempts.length; i++)
      assert.ok(attempts[i] - attempts[i - 1] >= 1000);
    if (id === 'A') {
      // Giữ TCP mở nhưng chặn cả hai chiều như khi thiết bị mất nguồn.
      log('Dừng truyền dữ liệu không gửi FIN');
      for (const link of links) {
        link.unpipe();
        link.pause();
      }
      await until(() => !drivers.online(id), 8500);
      log('Server đánh dấu offline sau khi thiếu pong');
    }
  } finally {
    socket.disconnect();
    for (const link of links) link.destroy();
    proxy.close();
  }
}
try {
  const results = await Promise.allSettled([
    orderTest(),
    scenario('A'),
    scenario('B'),
  ]);
  for (const r of results) if (r.status === 'rejected') throw r.reason;
  await until(() => io.adapter.rooms.size === 0);
  console.log(
    'PASS: khôi phục phòng, nhận đơn, giới hạn thử lại, offline và dọn phòng.',
  );
} finally {
  await app.close();
}
