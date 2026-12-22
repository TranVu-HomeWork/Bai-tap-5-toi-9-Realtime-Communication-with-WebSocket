import { Server } from 'socket.io';
import type { Server as HttpServer } from 'node:http';

type Driver = { id: string; zone: string };
export function driverServer(http: HttpServer, sessions: Map<string, Driver>) {
  const io = new Server(http, { pingInterval: 3000, pingTimeout: 4000 });
  io.use((socket, next) => {
    const driver = sessions.get(socket.handshake.auth.token);
    if (!driver) return next(new Error('Phiên không hợp lệ'));
    socket.data.driver = driver;
    next();
  });

  io.on('connection', socket => {
    const { id, zone } = socket.data.driver as Driver;
    socket.on('driver:subscribe', async (ack: unknown) => {
      if (typeof ack !== 'function') return;
      const rooms = ['driver:' + id, 'zone:' + zone];
      await socket.join(rooms);
      ack(rooms);
    });
  });

  // Adapter mặc định tự xóa socket đã ngắt, kể cả khi không nhận được pong.
  const online = (id: string) => io.of('/').adapter.rooms.has('driver:' + id);
  const dispatch = (id: string, orderId: string) =>
    io.to('driver:' + id).emit('order:new', { id: orderId });
  return { io, online, dispatch };
}
