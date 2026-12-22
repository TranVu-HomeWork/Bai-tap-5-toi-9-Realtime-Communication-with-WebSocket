import { Injectable } from '@nestjs/common';
import type { Response } from 'express';

type Alert = { sku: string; at: number };
@Injectable()
export class DashboardService {
  private clients = new Set<Response>();
  private orders = 0;
  private revenue = 0;
  private alerts = new Map<string, Alert>();
  private resolved: (Alert & { resolvedAt: number })[] = [];
  private version = 0;
  private updated = Date.now();
  private heartbeat = setInterval(
    () => this.broadcast('heartbeat', Date.now()),
    4000,
  );
  private demo?: NodeJS.Timeout;

  onModuleInit() {
    const mode = process.env.DASHBOARD_DEMO;
    if (mode === 'off') return;
    const tick = () => {
      const hour = Number(
        new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Asia/Ho_Chi_Minh',
          hour: '2-digit',
          hourCycle: 'h23',
        }).format(new Date()),
      );
      const night =
        mode === 'night' || (mode !== 'peak' && (hour < 6 || hour >= 22));
      this.demo = setTimeout(
        () => {
          const count = this.orders + 1;
          this.recordOrder(100000 + (count % 9) * 25000);
          if (count % 3 === 0)
            this.stockChanged('SF-' + (100 + (count % 5)), 0);
          if (count % 3 === 1)
            this.stockChanged('SF-' + (100 + ((count + 3) % 5)), 10);
          tick();
        },
        night ? 120000 : 5000,
      );
    };
    tick();
  }
  recordOrder(amount: number) {
    if (!Number.isSafeInteger(amount) || amount < 0)
      throw new Error('Số tiền không hợp lệ');
    this.orders++;
    this.revenue += amount;
    this.publish();
  }
  stockChanged(sku: string, stock: number) {
    if (stock === 0 && !this.alerts.has(sku))
      this.alerts.set(sku, { sku, at: Date.now() });
    else if (stock > 0 && this.alerts.has(sku)) {
      this.resolved.unshift({
        ...this.alerts.get(sku)!,
        resolvedAt: Date.now(),
      });
      this.resolved.length = Math.min(20, this.resolved.length);
      this.alerts.delete(sku);
    } else return;
    this.publish();
  }
  private snapshot() {
    return {
      resolved: this.resolved,
      version: this.version,
      updated: this.updated,
      orders: this.orders,
      revenue: this.revenue,
      alerts: [...this.alerts.values()],
    };
  }
  private publish() {
    this.version++;
    this.updated = Date.now();
    this.broadcast('snapshot', this.snapshot());
  }
  private frame(event: string, data: unknown) {
    return 'event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n';
  }
  private broadcast(event: string, data: unknown) {
    const frame = this.frame(event, data);
    for (const res of this.clients) {
      if (res.destroyed || res.writableEnded || !res.write(frame)) {
        this.clients.delete(res);
        res.destroy();
      }
    }
  }
  subscribe(res: Response) {
    res.set({
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();
    this.clients.add(res);
    res.once('close', () => this.clients.delete(res));
    res.write(
      'retry: ' +
        (1000 + Math.floor(Math.random() * 501)) +
        '\n\n' +
        this.frame('snapshot', this.snapshot()),
    );
  }
  get connections() {
    return this.clients.size;
  }
  onModuleDestroy() {
    clearInterval(this.heartbeat);
    clearTimeout(this.demo);
    for (const res of this.clients) res.end();
    this.clients.clear();
  }
}
