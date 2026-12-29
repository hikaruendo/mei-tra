import { Injectable } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import type { BackToLobbyPayload, GameStatePayload } from '@contracts/game';

type BuildSpectatorSnapshot = () => Promise<GameStatePayload | null>;

@Injectable()
export class SpectatorGatewayEffectsService {
  private readonly spectatorRooms = new Map<string, string>();
  private readonly takingSeat = new Set<string>();
  private readonly snapshotTimers = new Map<string, NodeJS.Timeout>();

  isSpectatorSocket(socketId: string): boolean {
    return this.spectatorRooms.has(socketId);
  }

  isWatchingRoom(socketId: string, roomId: string): boolean {
    return this.spectatorRooms.get(socketId) === roomId;
  }

  /**
   * Runs a join for a spectator. Leaving is refused meanwhile, so nobody ends up
   * in a seat after they left. A failed join keeps them watching.
   */
  async takeSeat<T extends { success: boolean }>(
    client: Socket,
    join: () => Promise<T>,
  ): Promise<T> {
    this.takingSeat.add(client.id);
    try {
      const result = await join();
      if (result.success) {
        await this.leaveCurrentRoom(client);
      }
      return result;
    } finally {
      this.takingSeat.delete(client.id);
    }
  }

  rejectAction(client: Socket, actionName: string): boolean {
    if (!this.isSpectatorSocket(client.id)) {
      return false;
    }

    client.emit('error-message', `Spectators cannot ${actionName}`);
    return true;
  }

  async watchRoom(
    client: Socket,
    roomId: string,
    gameState: GameStatePayload,
  ): Promise<void> {
    const currentRoomId = this.spectatorRooms.get(client.id);
    if (currentRoomId && currentRoomId !== roomId) {
      await client.leave(this.getRoomName(currentRoomId));
    }

    this.spectatorRooms.set(client.id, roomId);
    await client.join(this.getRoomName(roomId));
    client.emit('game-state', gameState);
  }

  async leaveCurrentRoom(client: Socket): Promise<void> {
    const roomId = this.spectatorRooms.get(client.id);
    if (!roomId) {
      return;
    }

    this.spectatorRooms.delete(client.id);
    await client.leave(this.getRoomName(roomId));
  }

  async leaveRoom(client: Socket, roomId: string): Promise<boolean> {
    const currentRoomId = this.spectatorRooms.get(client.id);
    if (currentRoomId !== roomId || this.takingSeat.has(client.id)) {
      return false;
    }

    await this.leaveCurrentRoom(client);
    client.emit('back-to-lobby');
    return true;
  }

  async handleDisconnect(client: Socket): Promise<boolean> {
    if (!this.isSpectatorSocket(client.id)) {
      return false;
    }

    await this.leaveCurrentRoom(client);
    return true;
  }

  async sendRoomBackToLobby(
    server: Server,
    roomId: string,
    payload?: BackToLobbyPayload,
  ): Promise<void> {
    const roomName = this.getRoomName(roomId);
    const socketIds = Array.from(
      server.sockets.adapter.rooms.get(roomName) ?? [],
    );

    for (const socketId of socketIds) {
      const socket = server.sockets.sockets.get(socketId);
      this.spectatorRooms.delete(socketId);

      if (socket) {
        await socket.leave(roomName);
        if (payload) server.to(socketId).emit('back-to-lobby', payload);
        else server.to(socketId).emit('back-to-lobby');
      }
    }
  }

  queueSnapshot(
    server: Server,
    roomId: string,
    buildSnapshot: BuildSpectatorSnapshot,
  ): void {
    if (this.snapshotTimers.has(roomId)) {
      return;
    }

    const timer = setTimeout(() => {
      this.snapshotTimers.delete(roomId);
      void this.emitSnapshot(server, roomId, buildSnapshot);
    }, 0);
    this.snapshotTimers.set(roomId, timer);
  }

  private getRoomName(roomId: string): string {
    return `spectators:${roomId}`;
  }

  private async emitSnapshot(
    server: Server,
    roomId: string,
    buildSnapshot: BuildSpectatorSnapshot,
  ): Promise<void> {
    const roomName = this.getRoomName(roomId);
    const socketIds = server.sockets.adapter.rooms.get(roomName);
    if (!socketIds || socketIds.size === 0) {
      return;
    }

    const snapshot = await buildSnapshot();
    if (!snapshot) {
      return;
    }

    server.to(roomName).emit('game-state', snapshot);
  }
}
