import { WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { randomUUID } from 'node:crypto';
import type { Namespace, Socket } from 'socket.io';
import { socketOptions } from '../socket-options.js';

type Message = {
  id: string;
  from: string;
  text: string;
  time: number;
  seen: boolean;
};
type Session = {
  id: string;
  customer: string;
  agent: string | null;
  messages: Message[];
  timers: Map<string, NodeJS.Timeout>;
};
const accounts = new Map([
  ['demo-a', 'An'],
  ['demo-b', 'Bình'],
  ['staff-1', 'Lan'],
  ['staff-2', 'Minh'],
]);
const info = ({ id, customer, agent }: Session) => ({ id, customer, agent });

@WebSocketGateway({ ...socketOptions, namespace: '/chat' })
export class ChatGateway {
  @WebSocketServer() server: Namespace;
  private sessions = new Map<string, Session>();

  afterInit(ns: Namespace) {
    ns.use((socket, next) => {
      const token = socket.handshake.auth.token;
      const name = accounts.get(token);
      if (!name) return next(new Error('Vui lòng chọn lại tài khoản.'));
      socket.data = { name, staff: token.startsWith('staff-') };
      next();
    });
  }

  private list() {
    this.server
      .to('staff')
      .emit('sessions', [...this.sessions.values()].map(info));
  }

  private stopTyping(s: Session, from: string) {
    const timer = s.timers.get(from);
    if (!timer) return;
    clearTimeout(timer);
    s.timers.delete(from);
    this.server.to(s.id).emit('typing', { id: s.id, from, active: false });
  }

  private leave(s: Session) {
    if (!s.agent) return;
    this.stopTyping(s, s.agent);
    this.server.in('user:' + s.agent).socketsLeave(s.id);
    s.agent = null;
    this.server.to(s.id).emit('state', info(s));
    this.list();
  }

  handleDisconnect(socket: Socket) {
    const { name, staff } = socket.data;
    if (this.server.adapter.rooms.has('user:' + name)) return;
    for (const s of this.sessions.values()) {
      if (staff && s.agent === name) this.leave(s);
      else if (s.customer === name) this.stopTyping(s, name);
    }
  }

  handleConnection(socket: Socket) {
    const { name, staff } = socket.data;
    socket.join('user:' + name);
    if (staff) {
      socket.join('staff');
      socket.emit('sessions', [...this.sessions.values()].map(info));
    }
    const error = (message: string) => socket.emit('chat:error', message);
    const member = (id: unknown) => {
      const s = typeof id === 'string' ? this.sessions.get(id) : undefined;
      if (
        s &&
        socket.rooms.has(s.id) &&
        (staff ? s.agent : s.customer) === name
      )
        return s;
      error('Bạn chưa tham gia phiên này.');
    };

    socket.on('open', (id?: unknown) => {
      let s = staff
        ? this.sessions.get(typeof id === 'string' ? id : '')
        : [...this.sessions.values()].find((item) => item.customer === name);
      if (!s) {
        if (staff) return error('Phiên không còn mở.');
        s = {
          id: randomUUID(),
          customer: name,
          agent: null,
          messages: [],
          timers: new Map(),
        };
        this.sessions.set(s.id, s);
      }
      if (staff) {
        if (s.agent && s.agent !== name)
          return error('Phiên đã có nhân viên khác.');
        s.agent = name;
      }
      socket.join(s.id);
      socket.emit('history', { ...info(s), me: name, messages: s.messages });
      this.server.to(s.id).emit('state', info(s));
      this.list();
    });

    socket.on(
      'send',
      (data?: { id?: unknown; key?: unknown; text?: unknown }) => {
        const s = member(data?.id);
        if (!s) return;
        const raw = data?.text;
        if (typeof raw !== 'string' || !raw.trim())
          return error('Bạn hãy nhập nội dung tin nhắn.');
        if (raw.length > 2000)
          return error('Tin nhắn quá dài. Tối đa 2.000 ký tự.');
        if (
          typeof data?.key !== 'string' ||
          !/^[a-zA-Z0-9_-]{1,64}$/.test(data.key)
        )
          return error('Mã tin nhắn không hợp lệ.');
        const id = name + ':' + data.key;
        if (s.messages.some((m) => m.id === id)) return;
        const message = {
          id,
          from: name,
          text: raw.trim(),
          time: Date.now(),
          seen: false,
        };
        s.messages.push(message);
        this.stopTyping(s, name);
        this.server.to(s.id).emit('message', { id: s.id, message });
      },
    );

    socket.on('typing', (id: unknown) => {
      const s = member(id);
      if (!s) return;
      const old = s.timers.get(name);
      if (old) clearTimeout(old);
      else
        this.server
          .to(s.id)
          .emit('typing', { id: s.id, from: name, active: true });
      s.timers.set(
        name,
        setTimeout(() => this.stopTyping(s, name), 3000),
      );
    });

    socket.on('seen', (data?: { id?: unknown; messageId?: unknown }) => {
      const s = member(data?.id);
      const m = s?.messages.find((item) => item.id === data?.messageId);
      if (!s || !m || m.from === name || m.seen) return;
      m.seen = true;
      this.server.to(s.id).emit('seen', { id: s.id, messageId: m.id });
    });

    socket.on('leave', (id: unknown) => {
      const s = member(id);
      if (s && staff) this.leave(s);
    });

    socket.on('close:chat', (id: unknown) => {
      const s = member(id);
      if (!s) return;
      for (const timer of s.timers.values()) clearTimeout(timer);
      this.server.to(s.id).emit('closed', s.id);
      this.server.in(s.id).socketsLeave(s.id);
      this.sessions.delete(s.id);
      this.list();
    });
  }
  onModuleDestroy() {
    for (const s of this.sessions.values())
      for (const t of s.timers.values()) clearTimeout(t);
  }
}
