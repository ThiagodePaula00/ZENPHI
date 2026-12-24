import { InjectDataSource } from '@nestjs/typeorm';
import {
  WebSocketGateway,
  WebSocketServer,
  type OnGatewayConnection,
  type OnGatewayDisconnect,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { DataSource } from 'typeorm';

import { TokenService } from '../auth/token.service.js';
import type { OrderStatus, UserRole } from '../database/enums.js';
import type { OrderMessageView } from './orders.types.js';

function socketOrigins(): string[] | false {
  const raw = `${process.env.CORS_WHITELIST ?? ''},${process.env.FRONTEND_URL ?? ''}`;
  const origins = [
    ...new Set(
      raw
        .split(',')
        .map((origin) => origin.trim().replace(/\/+$/, ''))
        .filter(Boolean),
    ),
  ];

  return origins.length > 0 ? origins : false;
}

type SocketAuth = { userId: string; role: UserRole };

@WebSocketGateway({
  cors: { origin: socketOrigins(), credentials: false },
})
export class OrdersGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly tokens: TokenService,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    const raw = client.handshake.auth?.token;
    const token = typeof raw === 'string' ? raw.trim() : '';
    const payload = token ? await this.tokens.verifyAccessToken(token) : null;

    if (!payload) {
      client.disconnect(true);
      return;
    }

    const rows = (await this.dataSource.query(
      `SELECT role, token_version AS "tokenVersion" FROM users WHERE id = $1`,
      [payload.sub],
    )) as { role: UserRole; tokenVersion: number }[];
    const user = rows[0];

    if (
      !user ||
      user.tokenVersion !== payload.ver ||
      user.role !== payload.role
    ) {
      client.disconnect(true);
      return;
    }

    const auth: SocketAuth = { userId: payload.sub, role: payload.role };
    client.data.auth = auth;
    await client.join(`user:${auth.userId}`);

    if (auth.role === 'admin') await client.join('admins');
  }

  handleDisconnect(_client: Socket): void {
    // Rooms are cleaned up by Socket.IO on disconnect.
  }

  /** Sends a new chat message to the order owner and to admin sessions. */
  emitOrderMessage(
    orderId: string,
    userId: string,
    message: OrderMessageView,
  ): void {
    this.server
      ?.to(`user:${userId}`)
      .to('admins')
      .emit('order:message', { orderId, userId, message });
  }

  /** Tells admin sessions that a new order was created. */
  emitOrderNew(orderId: string, userId: string): void {
    this.server?.to('admins').emit('order:new', { orderId, userId });
  }

  /** Tells the order owner and admin sessions that the order changed. */
  emitOrderUpdated(
    orderId: string,
    userId: string,
    status?: OrderStatus,
    reviewTarget?: { id: string; productSlug: string } | null,
  ): void {
    if (!this.server) return;

    // The full event (with the review target) goes only to the order owner.
    this.server.to(`user:${userId}`).emit('order:updated', {
      orderId,
      userId,
      ...(status ? { status } : {}),
      ...(status === 'delivered' ? { reviewTarget: reviewTarget ?? null } : {}),
    });

    // Admin sessions only need a reload signal, never the review target.
    this.server
      .to('admins')
      .except(`user:${userId}`)
      .emit('order:updated', {
        orderId,
        userId,
        ...(status ? { status } : {}),
      });
  }

  /** Tells admin sessions to reload the persistent notification list. */
  emitAdminNotifications(): void {
    this.server?.to('admins').emit('admin:notifications');
  }
}
