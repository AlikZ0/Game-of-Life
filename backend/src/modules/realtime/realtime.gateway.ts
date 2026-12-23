import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { AccessTokenPayload } from '../auth/infrastructure/token.service';

/**
 * Real-time gateway (Socket.IO, namespace `/realtime`). Pushes live gameplay
 * events — level-ups, boss defeats, guild chat and leaderboard changes — to
 * connected clients. Clients are authenticated on connection with their access
 * JWT and auto-joined to their character and guild rooms.
 */
// CORS comes from the socket adapter, which reads CORS_ORIGINS like the REST API.
@WebSocketGateway({ namespace: '/realtime' })
export class RealtimeGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Authenticate the handshake by validating the access token, then join the
   * socket to its `character:{id}` room and (if any) its `guild:{id}` room so
   * targeted emits reach the right clients.
   */
  async handleConnection(client: Socket): Promise<void> {
    try {
      const token = this.extractToken(client);
      if (!token) throw new Error('missing token');

      // Validates the same access token issued by the auth module.
      const payload = await this.jwt.verifyAsync<
        AccessTokenPayload & { exp?: number }
      >(token, {
        algorithms: ['HS256'],
        secret: this.config.get<string>('jwt.accessSecret'),
      });

      // The character and guild come from the database, not from the token: a
      // token outlives character creation and guild changes.
      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: {
          isActive: true,
          character: {
            select: {
              id: true,
              guildMembership: { select: { guildId: true } },
            },
          },
        },
      });
      if (!user?.isActive) throw new Error('user is not active');

      client.data.userId = payload.sub;
      await client.join(`user:${payload.sub}`);
      if (user.character) {
        client.data.characterId = user.character.id;
        await client.join(`character:${user.character.id}`);
        const guildId = user.character.guildMembership?.guildId;
        if (guildId) await client.join(`guild:${guildId}`);
      }

      // A socket lives as long as its token; clients reconnect with a new one.
      const left = (payload.exp ?? 0) * 1000 - Date.now();
      client.data.expiry = setTimeout(
        () => client.disconnect(true),
        Math.max(left, 0),
      );

      this.logger.debug(`Socket connected: ${client.id} (user ${payload.sub})`);
    } catch (err) {
      this.logger.warn(`Rejecting socket ${client.id}: ${String(err)}`);
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket): void {
    clearTimeout(client.data.expiry);
    this.logger.debug(`Socket disconnected: ${client.id}`);
  }

  // ── Inbound messages ─────────────────────────────────────
  // Chat messages are sent with POST /guilds/:id/messages, which checks,
  // limits and stores them; sockets only deliver.
  @SubscribeMessage('presence:ping')
  handlePresencePing(@ConnectedSocket() client: Socket) {
    return { type: 'presence:pong', at: Date.now(), id: client.id };
  }

  // ── Rooms ────────────────────────────────────────────────
  /** Move the character's open sockets, on every replica, into a guild room. */
  joinGuildRoom(characterId: string, guildId: string): void {
    this.server?.in(`character:${characterId}`).socketsJoin(`guild:${guildId}`);
  }

  leaveGuildRoom(characterId: string, guildId: string): void {
    this.server
      ?.in(`character:${characterId}`)
      .socketsLeave(`guild:${guildId}`);
  }

  /** Drop the user's sockets, e.g. after a password reset. */
  disconnectUser(userId: string): void {
    this.server?.in(`user:${userId}`).disconnectSockets(true);
  }

  // ── Outbound emits (called by services) ──────────────────
  // `server` is only bound once the HTTP server is listening; guard so service
  // callers are safe during tests / before any client has connected.
  emitLevelUp(characterId: string, payload: unknown): void {
    this.server?.to(`character:${characterId}`).emit('level-up', payload);
  }

  emitBossDefeated(characterId: string, payload: unknown): void {
    this.server?.to(`character:${characterId}`).emit('boss-defeated', payload);
  }

  /**
   * Local on purpose: every replica hears about the unlock over Redis pub/sub
   * and serves its own sockets, so each device gets it once.
   */
  emitAchievementUnlocked(characterId: string, payload: unknown): void {
    this.server?.local
      .to(`character:${characterId}`)
      .emit('achievement-unlocked', payload);
  }

  emitGuildMessage(guildId: string, payload: unknown): void {
    this.server?.to(`guild:${guildId}`).emit('guild:message', payload);
  }

  emitLeaderboardUpdate(guildId: string, payload: unknown): void {
    this.server?.to(`guild:${guildId}`).emit('leaderboard:update', payload);
  }

  /** The access token from the socket auth payload or header, never the URL. */
  private extractToken(client: Socket): string | null {
    const auth = client.handshake.auth?.token as unknown;
    const raw =
      typeof auth === 'string' ? auth : client.handshake.headers?.authorization;
    return raw?.replace(/^Bearer\s+/i, '') || null;
  }
}
