import { io } from 'socket.io-client';

export function driverClient(url: string, token: string, show = console.log) {
  const socket = io(url + '/drivers', {
    auth: { token },
    forceNew: true,
    transports: ['websocket'],
    autoConnect: false,
    reconnection: true,
    reconnectionAttempts: 12,
    reconnectionDelay: 1500,
    reconnectionDelayMax: 10000,
    randomizationFactor: 0.25,
    timeout: 5000,
  });

  socket.on('connect', () => {
    show('Đã kết nối. Đang đăng ký lại phòng.');
    socket
      .timeout(3000)
      .emit('driver:subscribe', (err: Error | null, rooms: string[]) => {
        if (err) {
          if (socket.connected) socket.io.engine.close();
          return;
        }
        show('Sẵn sàng nhận đơn: ' + rooms.join(', '));
      });
  });
  socket.on('disconnect', (reason) => {
    show(
      'Mất kết nối (' +
        reason +
        '). ' +
        (socket.active ? 'Đang tự nối lại…' : 'Đã dừng.'),
    );
  });
  socket.io.on('reconnect_attempt', (n) => show('Thử nối lại lần ' + n));
  socket.io.on('reconnect_failed', () =>
    show('Hết lượt thử. Vui lòng kiểm tra mạng.'),
  );
  socket.on('connect_error', (err) =>
    show('Chưa kết nối được: ' + err.message),
  );
  socket.on('order:new', (order) => show('Đơn mới: ' + order.id));
  return socket.connect();
}
