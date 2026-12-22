import { Injectable } from '@nestjs/common';
import type {
  Actor,
  Board,
  Command,
  CustomerOrder,
  Delivery,
  Job,
} from './events.js';
import { E } from './events.js';

@Injectable()
export class DispatchService {
  readonly drivers = ['D1', 'D2'];
  private rows: Delivery[] = [
    {
      id: '1024',
      owner: 'C1',
      driver: null,
      place: 'Kho Hà Nội',
      stage: 'WAITING',
      reason: '',
      version: 0,
    },
    {
      id: '2048',
      owner: 'C2',
      driver: 'D2',
      place: 'Cầu Giấy',
      stage: 'BLOCKED',
      reason: 'Xe hỏng',
      version: 0,
    },
  ];
  private active(driver: string) {
    return this.rows.some((r) => r.driver === driver && r.stage !== 'DONE');
  }
  board(online: (id: string) => boolean): Board {
    return {
      orders: this.rows,
      drivers: this.drivers.map((id) => ({
        id,
        online: online(id),
        free: online(id) && !this.active(id),
      })),
    };
  }
  orders(id: string): CustomerOrder[] {
    return this.rows
      .filter((r) => r.owner === id)
      .map(({ id, stage, place, version }) => ({ id, stage, place, version }));
  }
  jobs(id: string): Job[] {
    return this.rows
      .filter((r) => r.driver === id && r.stage !== 'DONE')
      .map(({ owner, ...job }) => job);
  }
  apply(
    who: Actor,
    event: string,
    payload: unknown,
    online: (id: string) => boolean,
  ): string | null {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload))
      return 'Dữ liệu không hợp lệ.';
    const cmd = payload as Command;
    const row = this.rows.find((r) => r.id === cmd.id);
    const assign = event === E.assign;
    if (
      !row ||
      (assign
        ? who.role !== 'operator'
        : who.role !== 'driver' || row.driver !== who.id)
    )
      return 'Bạn không có quyền thao tác đơn này.';
    if (row.version !== cmd.version)
      return 'Đơn đã thay đổi. Vui lòng xem lại.';
    if (row.stage === 'DONE') return 'Đơn đã giao xong.';
    if (assign) {
      const id = cmd.driver;
      if (!id || !this.drivers.includes(id) || !online(id) || this.active(id))
        return 'Hãy chọn tài xế đang trực tuyến và rảnh.';
      if (row.driver && row.stage !== 'BLOCKED' && online(row.driver))
        return 'Tài xế đang thực hiện đơn.';
      row.driver = id;
      row.stage = 'ASSIGNED';
      row.reason = '';
    } else if (event === E.block) {
      const reason = typeof cmd.reason === 'string' ? cmd.reason.trim() : '';
      if (!reason || reason.length > 160)
        return 'Nhập lý do từ 1 đến 160 ký tự.';
      row.stage = 'BLOCKED';
      row.reason = reason;
    } else if (event === E.progress) {
      if (row.stage === 'ASSIGNED' || row.stage === 'BLOCKED') {
        row.stage = 'MOVING';
        row.place = row.place.replace(/^Đang đi từ /, '');
        row.place = 'Đang đi từ ' + row.place;
      } else if (row.stage === 'MOVING') {
        row.stage = 'DONE';
        row.place = 'Đã bàn giao';
      } else return 'Không thể chuyển trạng thái.';
      row.reason = '';
    } else return 'Thao tác không hợp lệ.';
    row.version++;
    return null;
  }
}
