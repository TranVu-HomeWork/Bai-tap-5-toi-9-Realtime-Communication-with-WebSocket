import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../dist/app.module.js';
import { DashboardService } from '../dist/dashboard/dashboard.service.js';
process.env.DASHBOARD_DEMO = 'off';
const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0, '127.0.0.1');
const svc = app.get(DashboardService);
const url = (await app.getUrl()) + '/dashboard/stream';

const log = (...args) => console.log(new Date().toISOString(), ...args);
const clients = [];
let cutoff,
  blackout = 0,
  idleDrops = 0;
app.getHttpServer().prependListener('request', (req, res) => {
  if (!req.url.startsWith('/dashboard/stream')) return;
  const id = new URL(req.url, url).searchParams.get('id');
  if (id === '1' && Date.now() < blackout) {
    res.destroy();
    return;
  }
  if (id === '1') cutoff = () => res.destroy();
  let idle, hard;
  const write = res.write.bind(res);
  res.write = (...args) => {
    clearTimeout(idle);
    idle = setTimeout(() => {
      idleDrops++;
      res.destroy();
    }, 60000);
    return write(...args);
  };
  if (id === '2') hard = setTimeout(() => res.end(), 60000);
  res.on('close', () => {
    clearTimeout(idle);
    clearTimeout(hard);
  });
});
async function until(fn, ms = 8000) {
  const end = Date.now() + ms;
  while (!fn()) {
    if (Date.now() > end) throw Error('Timeout ' + fn);
    await wait(20);
  }
}
try {
  const page = await (await fetch((await app.getUrl()) + '/dashboard')).text();
  assert.ok(page.includes('ShopFast'));
  new Function(page.split('<script>')[1].split('</script>')[0]);
  for (let i = 0; i < 40; i++) {
    const stream = new EventSource(url + '?id=' + i);
    const c = { stream, opens: 0, beats: 0, data: null };
    clients.push(c);
    stream.onopen = () => c.opens++;
    stream.addEventListener('heartbeat', () => c.beats++);
    stream.addEventListener('snapshot', (e) => {
      c.data = JSON.parse(e.data);
      c.received = Date.now();
    });
  }
  await until(() => clients.every((c) => c.data));
  log('40 kết nối, bắt đầu 64 giây không thay đổi dữ liệu.');
  await wait(64500);
  assert.equal(idleDrops, 0);
  assert.equal(clients[0].opens, 1);
  assert.ok(clients[0].beats >= 15);
  assert.ok(clients[2].opens >= 2);
  assert.equal(svc.connections, 40);
  log(
    'Idle 60s: không bị ngắt, heartbeat:',
    clients[0].beats,
    '; giới hạn cứng 60s: số lần mở',
    clients[2].opens,
  );
  svc.recordOrder(125000);
  svc.stockChanged('SF-101', 0);
  await until(() => clients.every((c) => c.data.alerts.length === 1));
  const latency = () =>
    Math.max(...clients.map((c) => c.received - c.data.alerts.at(-1).at));
  log('Cảnh báo tới 40/40, chậm nhất', latency(), 'ms');
  assert.ok(latency() < 10000);
  blackout = Date.now() + 3000;
  cutoff();
  log('Mất kết nối màn hình 1 trong 3 giây');
  svc.stockChanged('SF-103', 0);
  svc.stockChanged('SF-103', 8);
  svc.stockChanged('SF-102', 0);
  await until(() =>
    clients.every(
      (c) => c.data.alerts.length === 2 && c.data.alerts[1].sku === 'SF-102',
    ),
  );
  log('Nhận lại đủ 2 cảnh báo sau', latency(), 'ms');
  assert.ok(latency() < 10000);
  assert.equal(clients[1].data.revenue, 125000);
  assert.equal(clients[1].data.resolved[0].sku, 'SF-103');
  log('PASS: giữ lịch sử cảnh báo đã xử lý trong lúc mất mạng.');
  svc.stockChanged('SF-101', 5);
  await until(() =>
    clients.every(
      (c) => c.data.alerts.length === 1 && c.data.alerts[0].sku === 'SF-102',
    ),
  );
  log('PASS: nhập lại hàng xóa cảnh báo đúng SKU.');
} finally {
  clients.forEach((c) => c.stream.close());
  await wait(250);
  await app.close();
  assert.equal(svc.connections, 0);
  log('Còn 0 kết nối.');
}
