import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  isComPersonalityName,
  type ComPersonalityName,
  type PlayerContract,
  type PlayerLeftPayload,
} from '@contracts/game';
import {
  isComStrength,
  type ComPersonalityChoices,
  type ComStrength,
  type GameMode,
  type RoomContract,
  type RoomPlayerJoinedPayload,
  type RoomSyncPayload,
} from '@contracts/room';
import type { CreateRoomPayload, RoomOptionsPayload } from '@contracts/socket';
import { useSocket } from './useSocket';
import {
  Room,
  RoomPlayer,
  fromRoomContract,
  fromRoomContracts,
  fromRoomSyncPayload,
} from '../types/room.types';
import { useAuth } from '../contexts/AuthContext';
import { ConnectionUser, Team } from '../types/game.types';
import { clearPlayerProfileCache } from '../lib/utils/profileUtils';
import { resolveSelfSeatId } from '../lib/utils/playerIdentity';
import { asSeatId } from '@contracts/ids';
import { trackEvent } from '../lib/analytics';

interface UseRoomOptions {
  users?: ConnectionUser[];
  currentSeatId?: string | null;
}

interface ProfileUpdatedPayload {
  userId: string;
}

export const useRoom = (options: UseRoomOptions = {}) => {
  const [currentRoom, setCurrentRoom] = useState<Room | null>(null);
  const [availableRooms, setAvailableRooms] = useState<Room[]>([]);
  // A server without the room-options event offers ふつう only.
  const [comStrengths, setComStrengths] = useState<ComStrength[]>(['normal']);
  const [comPersonalities, setComPersonalities] = useState<ComPersonalityName[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [playerReadyStatus, setPlayerReadyStatus] = useState<Record<string, boolean>>({});
  const [isClient, setIsClient] = useState(false);
  const {
    socket,
    isConnected: socketConnected,
    isConnecting: socketConnecting,
  } = useSocket();
  const { user } = useAuth();

  const users = useMemo(() => options.users ?? [], [options.users]);
  const currentSeatId = options.currentSeatId ?? null;

  const resolveSelfRoomPlayer = useCallback(
    (room: Room | null | undefined): RoomPlayer | null => {
      if (!room) {
        return null;
      }
      const seatId = resolveSelfSeatId(room.players, {
        userId: user?.id,
        serverSeatId: currentSeatId,
      });
      return (
        room.players.find((player) => player.seatId === seatId) ?? null
      );
    },
    [currentSeatId, user?.id],
  );

  const currentRoomRef = useRef<Room | null>(null);
  useEffect(() => {
    currentRoomRef.current = currentRoom;
  }, [currentRoom]);

  const clearStoredRoomState = useCallback(() => {
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem('roomId');
    }
    setCurrentRoom(null);
  }, []);

  // ルーム一覧の取得
  const fetchRooms = useCallback(() => {
    if (socket) {
      socket.emit('list-rooms');
    }
  }, [socket]);

  useEffect(() => {
    fetchRooms();
  }, [fetchRooms, users.length]);

  useEffect(() => {
    setIsClient(true);
    if (!socket) return;

    // Named handlers so cleanup only removes THIS hook's listeners (not useGame.ts's).
    // All handlers read currentRoomRef.current (ref, always fresh) so currentRoom is
    // NOT needed in the dependency array — removing it prevents unnecessary re-runs.

    // ルーム一覧の更新
    const handleRoomsList = (rooms: RoomContract[]) => {
      const nextRooms = fromRoomContracts(rooms);
      setAvailableRooms(nextRooms);
      setError(null);
      const storedRoomId =
        typeof window !== 'undefined' ? sessionStorage.getItem('roomId') : null;
      const targetRoomId = currentRoomRef.current?.id ?? storedRoomId;
      if (targetRoomId) {
        const updatedRoom = nextRooms.find(r => r.id === targetRoomId);
        if (updatedRoom) {
          setCurrentRoom(updatedRoom);
        }
      }
    };

    const handleRoomSync = (payload: RoomSyncPayload) => {
      const { room: nextRoom } = fromRoomSyncPayload(payload);

      setAvailableRooms(prevRooms =>
        prevRooms.map((currentRoom) =>
          currentRoom.id === nextRoom.id ? nextRoom : currentRoom,
        ),
      );

      const storedRoomId =
        typeof window !== 'undefined' ? sessionStorage.getItem('roomId') : null;
      if (
        currentRoomRef.current?.id === nextRoom.id ||
        storedRoomId === nextRoom.id
      ) {
        setCurrentRoom(nextRoom);
      }
    };

    // プレイヤー参加（ルーム関連）
    const handleRoomPlayerJoined = ({
      seatId,
      roomId,
      isHost,
    }: RoomPlayerJoinedPayload) => {
      const joinedSeatId = seatId;
      setAvailableRooms(prevRooms => {
        const updatedRooms = prevRooms.map(room => {
          if (room.id !== roomId) return room;

          const existingPlayers = room.players.map((p, index) => {
            if (typeof p === 'string') {
              return {
                socketId: '',
                seatId: asSeatId(p),
                name: p,
                handCount: 0,
                team: (index % 2) as Team,
                isReady: false,
                isHost: room.hostSeatId === p,
                joinedAt: new Date()
              } as RoomPlayer;
            }
            return p;
          });

          // 既存プレイヤーチェック（重複防止）
          const alreadyInRoom = existingPlayers.some(
            (player) => player.seatId === joinedSeatId,
          );
          if (alreadyInRoom) return room;

          const newPlayer: RoomPlayer = {
            socketId: '',
            seatId: joinedSeatId,
            name: joinedSeatId,
            handCount: 0,
            team: (existingPlayers.length % 2) as Team,
            isReady: false,
            isHost,
            joinedAt: new Date()
          };

          const updatedPlayers = [...existingPlayers, newPlayer];

          const updatedRoom = {
            ...room,
            players: updatedPlayers
          };

          if (currentRoomRef.current?.id === roomId) {
            setCurrentRoom(updatedRoom);
          }

          return updatedRoom;
        });

        return updatedRooms;
      });

      setPlayerReadyStatus(prev => ({
        ...prev,
        [joinedSeatId]: false
      }));
    };

    // プレイヤー退出
    const handlePlayerLeft = ({ seatId, roomId }: PlayerLeftPayload) => {
      if (currentRoomRef.current?.id !== roomId) {
        return;
      }

      if (currentSeatId && currentSeatId === seatId) {
        setCurrentRoom(null);
      } else {
        setCurrentRoom(prev => {
          if (!prev) return null;

          const updatedPlayers = prev.players.map(p =>
            p.seatId === seatId
              ? {
                  ...p,
                  socketId: '',
                  name: 'COM',
                  handCount: 0,
                  team: (p.team ?? 0) as Team,
                  isReady: false,
                  isHost: false,
                  isCOM: true,
                  joinedAt: p.joinedAt,
                  isPasser: true,
                  hasBroken: false,
                }
              : p
          );

          if (prev.hostSeatId === seatId) {
            const newHost = updatedPlayers.find(p => !p.isCOM);
            if (newHost) {
              return {
                ...prev,
                players: updatedPlayers.map(p =>
                  p.seatId === newHost.seatId ? { ...p, isHost: true } : p
                ),
                hostSeatId: newHost.seatId,
              };
            }
          }
          return {
            ...prev,
            players: updatedPlayers,
          };
        });
      }

      setPlayerReadyStatus(prev => {
        const newStatus = { ...prev };
        delete newStatus[seatId];
        return newStatus;
      });
    };

    // プレイヤー情報の更新（currentRoom の team 等を同期する）
    const handleUpdatePlayers = (players: PlayerContract[]) => {
      if (currentRoomRef.current) {
        const updatedRoom = {
          ...currentRoomRef.current,
          players: currentRoomRef.current.players.map(roomPlayer => {
            const updatedPlayer = players.find(
              (player) => player.seatId === roomPlayer.seatId,
            );
            if (updatedPlayer) {
              return {
                ...roomPlayer,
                socketId: updatedPlayer.socketId,
                team: updatedPlayer.team,
                name: updatedPlayer.name,
                userId: updatedPlayer.userId,
                isAuthenticated: updatedPlayer.isAuthenticated
              };
            }
            return roomPlayer;
          })
        };

        setCurrentRoom(updatedRoom);
        setAvailableRooms(prevRooms =>
          prevRooms.map(room =>
            room.id === currentRoomRef.current!.id ? updatedRoom : room
          )
        );
      }
    };

    const applyProfileRevision = (
      room: Room,
      userId: string,
      profileRevision: number,
    ): Room => ({
      ...room,
      players: room.players.map((player) =>
        player.userId === userId || player.seatId === userId
          ? { ...player, profileRevision }
          : player,
      ),
    });

    const handleProfileUpdated = ({ userId }: ProfileUpdatedPayload) => {
      if (!userId) {
        return;
      }

      clearPlayerProfileCache(userId);
      const profileRevision = Date.now();

      setCurrentRoom((prevRoom) =>
        prevRoom
          ? applyProfileRevision(prevRoom, userId, profileRevision)
          : prevRoom,
      );
      setAvailableRooms((prevRooms) =>
        prevRooms.map((room) =>
          room.players.some(
            (player) => player.userId === userId || player.seatId === userId,
          )
            ? applyProfileRevision(room, userId, profileRevision)
            : room,
        ),
      );
    };

    // エラーメッセージ
    const handleErrorMessage = (message: string) => {
      console.warn('[useRoom] error-message received:', {
        message,
        socketId: socket.id,
        currentRoomId: currentRoomRef.current?.id ?? null,
        storedRoomId:
          typeof window !== 'undefined'
            ? sessionStorage.getItem('roomId')
            : null,
      });

      setError(message);
    };

    const handleSetRoomId = (roomId: string) => {
      console.log('[useRoom] set-room-id received:', {
        roomId,
        socketId: socket.id,
      });
      sessionStorage.setItem('roomId', roomId);
    };

    // 退出後にcurrentRoomをクリアしてJoinボタンを再表示する
    const handleBackToLobby = () => {
      console.warn('[useRoom] back-to-lobby received:', {
        socketId: socket.id,
        currentRoomId: currentRoomRef.current?.id ?? null,
        storedRoomId:
          typeof window !== 'undefined'
            ? sessionStorage.getItem('roomId')
            : null,
      });
      setError(null);
      clearStoredRoomState();
    };

    const handleRoomOptions = (payload: RoomOptionsPayload) => {
      const offered = payload.comStrengths.filter(isComStrength);
      setComStrengths(offered.length > 0 ? offered : ['normal']);
      setComPersonalities((payload.comPersonalities ?? []).filter(isComPersonalityName));
    };

    socket.on('rooms-list', handleRoomsList);
    socket.on('room-options', handleRoomOptions);
    socket.on('room-sync', handleRoomSync);
    socket.on('room-player-joined', handleRoomPlayerJoined);
    socket.on('player-left', handlePlayerLeft);
    socket.on('update-players', handleUpdatePlayers);
    socket.on('profile-updated', handleProfileUpdated);
    socket.on('error-message', handleErrorMessage);
    socket.on('set-room-id', handleSetRoomId);
    socket.on('back-to-lobby', handleBackToLobby);

    return () => {
      socket.off('rooms-list', handleRoomsList);
      socket.off('room-options', handleRoomOptions);
      socket.off('room-sync', handleRoomSync);
      socket.off('room-player-joined', handleRoomPlayerJoined);
      socket.off('player-left', handlePlayerLeft);
      socket.off('update-players', handleUpdatePlayers);
      socket.off('profile-updated', handleProfileUpdated);
      socket.off('error-message', handleErrorMessage);
      socket.off('set-room-id', handleSetRoomId);
      socket.off('back-to-lobby', handleBackToLobby);
    };
  }, [
    socket,
    currentSeatId,
    clearStoredRoomState,
  ]);

  // ルーム作成
  const createRoom = useCallback((name: string, pointsToWin: number, gameMode: GameMode = 'normal', comStrength: ComStrength = 'normal', personalityChoices: ComPersonalityChoices = []): Promise<boolean> => {
    const trimmedName = name.trim();

    if (!trimmedName) {
      setError('Room name is required');
      return Promise.resolve(false);
    }

    if (!socket?.connected) {
      console.warn('[useRoom] Cannot create room: socket not connected', {
        socketPresent: !!socket,
        socketId: socket?.id ?? null,
        storedRoomId:
          typeof window !== 'undefined'
            ? sessionStorage.getItem('roomId')
            : null,
      });
      setError('Socket not connected');
      return Promise.resolve(false);
    }

    console.log('[useRoom] Creating room:', {
      name: trimmedName,
      pointsToWin,
      comStrength,
      socketConnected: socket.connected,
      socketId: socket.id,
      storedRoomId:
        typeof window !== 'undefined'
          ? sessionStorage.getItem('roomId')
          : null,
    });

    return new Promise((resolve) => {
      socket.timeout(15_000).emit(
        'create-room',
        {
          name: trimmedName,
          pointsToWin,
          gameMode,
          comStrength,
          ...(personalityChoices.some(Boolean) && { comPersonalities: personalityChoices }),
        } satisfies CreateRoomPayload,
        (ackError: Error | null, response?: { success: boolean; room?: RoomContract; error?: string }) => {
          if (ackError || !response) {
            setError('Room creation timed out');
            resolve(false);
            return;
          }
          console.log('[useRoom] create-room ack:', {
            success: response.success,
            roomId: response.room?.id ?? null,
            error: response.error ?? null,
            socketId: socket.id,
          });
          if (response.success && response.room) {
            const nextRoom = fromRoomContract(response.room);
            if (typeof window !== 'undefined') {
              sessionStorage.setItem('roomId', nextRoom.id);
            }
            setCurrentRoom(nextRoom);
            trackEvent({
              name: 'room_create',
              params: { game_mode: gameMode, com_strength: comStrength },
            });
            resolve(true);
            return;
          }

          setError(response.error || 'Failed to create room');
          resolve(false);
        },
      );
    });
  }, [socket]);

  // ルーム参加
  const joinRoom = useCallback((roomId: string) => {
    if (!socket?.connected) {
      setError('Socket not connected');
      return;
    }

    // 認証済みユーザー情報を使用（socket.id に依存しない）
    if (!user) {
      setError('Authentication required to join a room');
      return;
    }

    const displayName = user.profile?.displayName || user.email || 'User';
    const userToJoin = {
      socketId: socket.id ?? '',
      name: displayName,
      userId: user.id,
      isAuthenticated: true
    };

    console.log('[useRoom] Joining room:', {
      roomId,
      displayName,
      userId: user.id
    });

    socket.emit(
      'join-room',
      { roomId, user: userToJoin },
      (response: { success: boolean; room?: RoomContract }) => {
      if (response.success && response.room) {
        const nextRoom = fromRoomContract(response.room);
        if (typeof window !== 'undefined') {
          sessionStorage.setItem('roomId', nextRoom.id);
        }
        setCurrentRoom(nextRoom);
        trackEvent({ name: 'room_join' });
      }
      },
    );
  }, [socket, user]);

  const watchRoom = useCallback((roomId: string) => {
    if (!socket?.connected) {
      setError('Socket not connected');
      return;
    }

    socket.emit(
      'watch-room',
      { roomId },
      (response: { success: boolean; room?: RoomContract; error?: string }) => {
        if (response.success && response.room) {
          const nextRoom = fromRoomContract(response.room);
          setCurrentRoom(nextRoom);
          return;
        }

        setError(response.error || 'Failed to watch room');
      },
    );
  }, [socket]);

  // ルーム退出
  const leaveRoom = useCallback((roomId: string) => {
    if (!socket) return;

    const room = availableRooms.find(r => r.id === roomId) || currentRoom;
    // userId でマッチング（socket.id は再接続で変わるため使わない）
    const player = resolveSelfRoomPlayer(room);

    if (!player?.seatId) {
      console.error('[useRoom] Cannot leave room: player not found');
      setError('Player not found in room');
      return;
    }

    socket.emit('leave-room', { roomId }, (response: { success: boolean; error?: string }) => {
      if (response.success) {
        if (typeof window !== 'undefined') {
          sessionStorage.removeItem('roomId');
          console.log('[useRoom] Cleared room data');
        }
      } else {
        setError(response.error || 'Failed to leave room');
      }
    });
  }, [socket, currentRoom, availableRooms, resolveSelfRoomPlayer]);

  // 準備状態の切り替え
  const togglePlayerReady = useCallback(() => {
    if (!socket?.connected) {
      setError('Socket is not connected');
      return;
    }

    if (!currentRoom) {
      setError('No room selected');
      return;
    }

    // userId でマッチング（socket.id は再接続で変わるため使わない）
    const player = resolveSelfRoomPlayer(currentRoom);
    if (!player) {
      setError('Player not found in room');
      return;
    }
    if (!player.seatId) {
      setError('Player ID is not set');
      return;
    }

    // ローカルの準備状態を即時更新
    setPlayerReadyStatus(prev => ({
      ...prev,
      [player.seatId]: !prev[player.seatId]
    }));

    socket.emit('toggle-player-ready', {
      roomId: currentRoom.id
    });
  }, [socket, currentRoom, resolveSelfRoomPlayer]);

  // ゲーム開始
  const startGameRoom = useCallback(() => {
    if (!socket || !currentRoom) {
      setError('Socket not connected or no room selected');
      return;
    }

    // userId でマッチング（socket.id は再接続で変わるため使わない）
    const player = resolveSelfRoomPlayer(currentRoom);
    if (!player) {
      setError('Player not found in room');
      return;
    }

    socket.emit('start-game', {
      roomId: currentRoom.id
    });
  }, [socket, currentRoom, resolveSelfRoomPlayer]);

  // COM追加（残席をCOMで埋める）
  const fillWithCOM = useCallback((roomId: string) => {
    if (!socket) return;
    const room = availableRooms.find(r => r.id === roomId) || currentRoom;
    const player = resolveSelfRoomPlayer(room);
    if (!player?.seatId) {
      console.error('[useRoom] Cannot fill with COM: player not found');
      return;
    }
    socket.emit('fill-with-com', { roomId });
  }, [socket, currentRoom, availableRooms, resolveSelfRoomPlayer]);

  // プレイヤーのチーム変更
  const changePlayerTeam = useCallback((roomId: string, teamChanges: { [key: string]: number }): Promise<boolean> => {
    if (!socket) return Promise.resolve(false);

    const room = availableRooms.find(r => r.id === roomId) || currentRoom;
    // userId でマッチング（socket.id は再接続で変わるため使わない）
    const player = resolveSelfRoomPlayer(room);

    if (!player?.seatId) {
      console.error('[useRoom] Cannot change team: player not found');
      return Promise.resolve(false);
    }

    return new Promise((resolve) => {
      socket.emit('change-player-team', { roomId, teamChanges }, (response: { success: boolean }) => {
        resolve(response.success);
      });
    });
  }, [socket, currentRoom, availableRooms, resolveSelfRoomPlayer]);

  if (!isClient) {
    return {
      currentRoom: null,
      availableRooms: [],
      comStrengths: ['normal'] as ComStrength[],
      comPersonalities: [] as ComPersonalityName[],
      error: null,
      createRoom: async () => false,
      joinRoom: () => {},
      watchRoom: () => {},
      leaveRoom: () => {},
      togglePlayerReady: () => {},
      startGameRoom: () => {},
      fetchRooms: () => {},
      playerReadyStatus: {},
      changePlayerTeam: () => {},
      fillWithCOM: () => {},
      isConnected: false,
      isConnecting: false,
    };
  }

  return {
    currentRoom,
    availableRooms,
    comStrengths,
    comPersonalities,
    error,
    createRoom,
    joinRoom,
    watchRoom,
    leaveRoom,
    togglePlayerReady,
    startGameRoom,
    fetchRooms,
    playerReadyStatus,
    changePlayerTeam,
    fillWithCOM,
    isConnected: socketConnected,
    isConnecting: socketConnecting,
  };
};
