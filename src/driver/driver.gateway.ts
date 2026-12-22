import {
  ConnectedSocket,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Namespace, Socket } from 'socket.io';
import { socketOptions } from '../socket-options.js';

// Phiên giả lập cho bài tập.
const sessions = new Map([
  ['demo-A', { id: 'A', zone: 'HN' }],
  ['demo-B', { id: 'B', zone: 'HCM' }],
]);

@WebSocketGateway({ ...socketOptions, namespace: '/drivers' })
export class DriverGateway {
  @WebSocketServer() server: Namespace;

  afterInit(namespace: Namespace) {
    namespace.use((socket, next) => {
      const driver = sessions.get(socket.handshake.auth.token);
      if (!driver) return next(new Error('Phiên không hợp lệ'));
      socket.data.driver = driver;
      next();
    });
  }

  @SubscribeMessage('driver:subscribe')
  async subscribe(@ConnectedSocket() socket: Socket) {
    const { id, zone } = socket.data.driver;
    const rooms = ['driver:' + id, 'zone:' + zone];
    await socket.join(rooms);
    return rooms;
  }

  online(id: string) {
    return this.server.adapter.rooms.has('driver:' + id);
  }

  dispatch(id: string, orderId: string) {
    this.server.to('driver:' + id).emit('order:new', { id: orderId });
  }
}
