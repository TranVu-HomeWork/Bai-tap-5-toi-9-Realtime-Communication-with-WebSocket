import { WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import type { Namespace, Socket } from 'socket.io';
import { socketOptions } from '../socket-options.js';
import { E, type Actor } from './events.js';
import { DispatchService } from './dispatch.service.js';
import { randomBytes } from 'node:crypto';

@WebSocketGateway({ ...socketOptions, namespace: '/dispatch' })
export class DispatchGateway {
  @WebSocketServer() server: Namespace;
  private sessions = new Map<string, Actor>();
  constructor(private readonly service: DispatchService) {
    const users: Actor[] = [
      { role: 'operator', id: 'OP' },
      { role: 'customer', id: 'C1' },
      { role: 'customer', id: 'C2' },
      ...service.drivers.map((id) => ({ role: 'driver' as const, id })),
    ];
    for (const actor of users) {
      const token = randomBytes(24).toString('hex');
      this.sessions.set(token, actor);
      if (process.env.DISPATCH_DEMO === '1')
        console.log(
          actor.id +
            ' → http://localhost:' +
            (process.env.PORT || 3000) +
            '/dispatch#' +
            token,
        );
    }
  }
  afterInit(ns: Namespace) {
    ns.use((socket, next) => {
      const actor = this.sessions.get(socket.handshake.auth?.token);
      if (!actor) return next(new Error('Token không hợp lệ hoặc đã hết hạn.'));
      socket.data.actor = actor;
      next();
    });
  }
  private online = (id: string) => this.server.adapter.rooms.has('actor:' + id);
  private refresh() {
    this.server.to('actor:OP').emit(E.board, this.service.board(this.online));
    for (const id of this.service.drivers)
      this.server.to('actor:' + id).emit(E.jobs, this.service.jobs(id));
    for (const id of ['C1', 'C2'])
      this.server.to('actor:' + id).emit(E.orders, this.service.orders(id));
  }
  handleConnection(socket: Socket) {
    const actor: Actor = socket.data.actor;
    socket.join('actor:' + actor.id);
    socket.emit(E.session, actor);
    for (const name of [E.assign, E.block, E.progress]) {
      socket.on(name, (payload: unknown) => {
        const error = this.service.apply(actor, name, payload, this.online);
        if (error) socket.emit(E.error, error);
        else this.refresh();
      });
    }
    this.refresh();
  }
  handleDisconnect(socket: Socket) {
    if (socket.data.actor?.role === 'driver')
      this.server.to('actor:OP').emit(E.board, this.service.board(this.online));
  }
}
