import { socketOptions } from '../socket-options.js';
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Namespace, Socket } from 'socket.io';

const ORDER_ID = /^[a-zA-Z0-9_-]{1,64}$/;
const PREFIX = 'order:';

@WebSocketGateway({ ...socketOptions, namespace: '/orders' })
export class OrderGateway {
  @WebSocketServer()
  server: Namespace;

  handleConnection(client: Socket) {
    console.debug('Connected:', client.id);
  }

  handleDisconnect(client: Socket) {
    // Socket.IO tự rời tất cả phòng khi socket ngắt kết nối.
    console.debug('Disconnected:', client.id);
  }

  @SubscribeMessage('order:track')
  handleTrack(
    @MessageBody() orderId: unknown,
    @ConnectedSocket() client: Socket,
  ) {
    const id = typeof orderId === 'string' ? orderId.trim() : '';
    if (!ORDER_ID.test(id)) {
      const error = { ok: false, error: 'Mã đơn không hợp lệ' };
      client.emit('message', error);
      return error;
    }

    // Adapter mặc định lưu phòng trong bộ nhớ. Mỗi tab theo dõi một đơn.
    const room = PREFIX + id;
    for (const previous of client.rooms) {
      if (previous.startsWith(PREFIX) && previous !== room) {
        client.leave(previous);
      }
    }
    client.join(room);
    const result = { ok: true, orderId: id };
    client.emit('message', result);
    return result;
  }

  notifyStatusChanged(orderId: string, status: string) {
    this.server.to(PREFIX + orderId).emit('order:updated', { orderId, status });
  }
}
