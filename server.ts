import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  ChatMessage,
  ClientMessage,
  DroppedItem,
  RemotePlayerState,
  ServerMessage,
  WATER_LEVEL,
  WeatherType,
  WildlifeEntity,
  WildlifeKind,
  WorldStructure,
  getTerrainHeight,
  hashRoomSeed,
} from './src/shared/survivalTypes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;

interface ConnectedClient {
  ws: WebSocket;
  player: RemotePlayerState;
  roomId: string;
  lastHitAt: number;
  lastPvpAt: number;
}

interface RoomState {
  id: string;
  seed: number;
  worldTime: number;
  weather: WeatherType;
  weatherTimer: number;
  depletedNodes: Map<string, number>;
  nodeHp: Map<string, number>;
  structures: Map<string, WorldStructure>;
  droppedItems: Map<string, DroppedItem>;
  wildlife: Map<string, WildlifeEntity>;
  clients: Map<string, ConnectedClient>;
  chatHistory: ChatMessage[];
  lastEmptyAt: number;
}

const rooms = new Map<string, RoomState>();

let idCounter = 1;
function nextId(prefix: string): string {
  idCounter = (idCounter + 1) % 1000000000;
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}`;
}

function sanitizeRoomId(raw: unknown): string {
  if (typeof raw !== 'string') return 'amazonia';
  const cleaned = raw.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '').slice(0, 24);
  return cleaned || 'amazonia';
}

function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Explorer';
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 18);
  return cleaned || 'Explorer';
}

function sanitizeColor(raw: unknown): string {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw)) {
    return raw;
  }
  return '#e09f3e';
}

function getOrCreateRoom(roomId: string): RoomState {
  let room = rooms.get(roomId);
  if (!room) {
    room = {
      id: roomId,
      seed: hashRoomSeed(roomId),
      worldTime: 9.0,
      weather: 'clear',
      weatherTimer: 95,
      depletedNodes: new Map(),
      nodeHp: new Map(),
      structures: new Map(),
      droppedItems: new Map(),
      wildlife: new Map(),
      clients: new Map(),
      chatHistory: [],
      lastEmptyAt: Date.now(),
    };
    const originY = getTerrainHeight(3.5, 3.5, room.seed);
    if (originY > WATER_LEVEL + 0.3) {
      const starterFire: WorldStructure = {
        id: 'starter_campfire',
        kind: 'campfire',
        x: 3.5,
        y: originY,
        z: 3.5,
        rotY: 0,
        ownerName: 'Expedition',
        fuel: 80,
        cookingMeat: 0,
        hasRawMeat: false,
        hasCookedMeat: false,
        waterLevel: 0,
        charcoalCount: 1,
      };
      room.structures.set(starterFire.id, starterFire);
    }
    rooms.set(roomId, room);
  }
  return room;
}

function sendToClient(ws: WebSocket, msg: ServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function broadcastRoom(room: RoomState, msg: ServerMessage, excludePlayerId?: string): void {
  const raw = JSON.stringify(msg);
  for (const [pid, client] of room.clients) {
    if (pid === excludePlayerId) continue;
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(raw);
    }
  }
}

function spawnWildlifeNearPlayers(room: RoomState): void {
  const activeClients = Array.from(room.clients.values()).filter((c) => !c.player.isDead);
  if (activeClients.length === 0) return;

  const targetCap = Math.min(22, activeClients.length * 5 + 3);
  if (room.wildlife.size >= targetCap) return;

  const anchor = activeClients[Math.floor(Math.random() * activeClients.length)].player;
  const angle = Math.random() * Math.PI * 2;
  const dist = 24 + Math.random() * 34;
  const x = anchor.x + Math.cos(angle) * dist;
  const z = anchor.z + Math.sin(angle) * dist;
  const y = getTerrainHeight(x, z, room.seed);

  let kind: WildlifeKind = 'boar';
  let maxHp = 45;

  if (y < WATER_LEVEL + 0.9 && y > WATER_LEVEL - 1.1) {
    kind = 'caiman';
    maxHp = 55;
  } else if (y > WATER_LEVEL + 0.25) {
    const isNight = room.worldTime < 6.0 || room.worldTime > 19.0;
    const isJaguar = Math.random() < (isNight ? 0.45 : 0.22);
    kind = isJaguar ? 'jaguar' : 'boar';
    maxHp = isJaguar ? 65 : 45;
  } else {
    return;
  }

  const entity: WildlifeEntity = {
    id: nextId(kind),
    kind,
    x,
    y: Math.max(WATER_LEVEL - 0.15, y),
    z,
    yaw: Math.random() * Math.PI * 2,
    hp: maxHp,
    maxHp,
    state: 'wander',
  };
  room.wildlife.set(entity.id, entity);
}

// Authoritative 10Hz Server World Loop
setInterval(() => {
  const now = Date.now();
  const dt = 0.1;

  for (const [roomId, room] of rooms) {
    if (room.clients.size === 0) {
      if (roomId !== 'amazonia' && now - room.lastEmptyAt > 600000) {
        rooms.delete(roomId);
      }
      continue;
    }

    room.worldTime = (room.worldTime + dt * 0.022) % 24;

    room.weatherTimer -= dt;
    if (room.weatherTimer <= 0) {
      if (room.weather === 'clear') {
        room.weather = 'overcast';
        room.weatherTimer = 28 + Math.random() * 25;
      } else if (room.weather === 'overcast') {
        room.weather = Math.random() < 0.72 ? 'rain' : 'clear';
        room.weatherTimer = 35 + Math.random() * 45;
      } else {
        room.weather = 'clear';
        room.weatherTimer = 75 + Math.random() * 75;
      }
    }

    for (const [nodeId, respawnAt] of room.depletedNodes) {
      if (now >= respawnAt) {
        room.depletedNodes.delete(nodeId);
        room.nodeHp.delete(nodeId);
        broadcastRoom(room, { type: 'node:respawned', nodeId });
      }
    }

    const shelters = Array.from(room.structures.values()).filter((s) => s.kind === 'shelter');

    for (const structure of room.structures.values()) {
      let dirty = false;

      if (structure.kind === 'campfire' && structure.fuel > 0) {
        const sheltered = shelters.some(
          (sh) => Math.hypot(sh.x - structure.x, sh.z - structure.z) < 6.0,
        );
        const burnRate = room.weather === 'rain' && !sheltered ? 2.8 : 0.42;
        const prevFuel = structure.fuel;
        structure.fuel = Math.max(0, structure.fuel - burnRate * dt);
        if (
          Math.floor(prevFuel / 5) !== Math.floor(structure.fuel / 5) ||
          (prevFuel > 0 && structure.fuel === 0)
        ) {
          dirty = true;
        }

        if (structure.hasRawMeat && !structure.hasCookedMeat) {
          structure.cookingMeat = Math.min(100, structure.cookingMeat + dt * 11);
          if (structure.cookingMeat >= 100) {
            structure.hasRawMeat = false;
            structure.hasCookedMeat = true;
            structure.charcoalCount = Math.min(4, structure.charcoalCount + 1);
            dirty = true;
          } else if (Math.floor(structure.cookingMeat) % 20 === 0) {
            dirty = true;
          }
        }
      }

      if (structure.kind === 'water_collector') {
        const prevWater = structure.waterLevel;
        const fillRate = room.weather === 'rain' ? 5.5 : 0.45;
        structure.waterLevel = Math.min(100, structure.waterLevel + fillRate * dt);
        if (Math.floor(prevWater / 10) !== Math.floor(structure.waterLevel / 10)) {
          dirty = true;
        }
      }

      if (dirty) {
        broadcastRoom(room, { type: 'structure:updated', structure });
      }
    }

    if (Math.random() < 0.1) {
      spawnWildlifeNearPlayers(room);
    }

    const activePlayers = Array.from(room.clients.values());
    for (const [entityId, animal] of room.wildlife) {
      if (animal.state === 'dead') continue;

      let nearestClient: ConnectedClient | null = null;
      let nearestDist = Infinity;
      for (const c of activePlayers) {
        if (c.player.isDead) continue;
        const d = Math.hypot(c.player.x - animal.x, c.player.z - animal.z);
        if (d < nearestDist) {
          nearestDist = d;
          nearestClient = c;
        }
      }

      if (!nearestClient || nearestDist > 105) {
        room.wildlife.delete(entityId);
        continue;
      }

      if (animal.kind === 'jaguar' || animal.kind === 'caiman') {
        const isCaiman = animal.kind === 'caiman';
        const hasTorch = nearestClient.player.heldItem === 'torch';
        const aggroRadius = isCaiman ? 9.5 : hasTorch ? 6.5 : 18.5;

        if (nearestDist < aggroRadius && !(animal.kind === 'jaguar' && hasTorch)) {
          animal.state = 'chase';
          animal.yaw = Math.atan2(
            nearestClient.player.x - animal.x,
            nearestClient.player.z - animal.z,
          );
          const speed = isCaiman ? 3.8 : 5.4;
          const nx = animal.x + Math.sin(animal.yaw) * speed * dt;
          const nz = animal.z + Math.cos(animal.yaw) * speed * dt;
          const ny = getTerrainHeight(nx, nz, room.seed);
          if (ny > WATER_LEVEL - (isCaiman ? 1.2 : 0.1)) {
            animal.x = nx;
            animal.z = nz;
            animal.y = Math.max(WATER_LEVEL - 0.25, ny);
          }

          if (nearestDist < 2.25 && now - nearestClient.lastHitAt > 1800) {
            nearestClient.lastHitAt = now;
            sendToClient(nearestClient.ws, {
              type: 'player:attacked',
              targetPlayerId: nearestClient.player.id,
              damage: isCaiman ? 14 : 16,
              cause: isCaiman ? 'River Caiman bite' : 'Jaguar ambush',
            });
          }
        } else {
          animal.state = 'wander';
          if (Math.random() < 0.04) {
            animal.yaw += (Math.random() - 0.5) * 1.4;
          }
          const speed = isCaiman ? 1.0 : 1.8;
          const nx = animal.x + Math.sin(animal.yaw) * speed * dt;
          const nz = animal.z + Math.cos(animal.yaw) * speed * dt;
          const ny = getTerrainHeight(nx, nz, room.seed);
          const validTerrain = isCaiman
            ? ny < WATER_LEVEL + 1.2 && ny > WATER_LEVEL - 1.2
            : ny > WATER_LEVEL + 0.15;
          if (validTerrain) {
            animal.x = nx;
            animal.z = nz;
            animal.y = Math.max(WATER_LEVEL - 0.25, ny);
          } else {
            animal.yaw += Math.PI * 0.7;
          }
        }
      } else {
        // Boar behavior
        if (animal.state === 'flee' || nearestDist < 5.5) {
          animal.state = 'flee';
          animal.yaw = Math.atan2(
            animal.x - nearestClient.player.x,
            animal.z - nearestClient.player.z,
          );
          const speed = 4.6;
          const nx = animal.x + Math.sin(animal.yaw) * speed * dt;
          const nz = animal.z + Math.cos(animal.yaw) * speed * dt;
          const ny = getTerrainHeight(nx, nz, room.seed);
          if (ny > WATER_LEVEL - 0.1) {
            animal.x = nx;
            animal.z = nz;
            animal.y = ny;
          }
          if (nearestDist > 18) animal.state = 'wander';
        } else {
          if (Math.random() < 0.05) {
            animal.yaw += (Math.random() - 0.5) * 1.3;
          }
          const speed = 1.2;
          const nx = animal.x + Math.sin(animal.yaw) * speed * dt;
          const nz = animal.z + Math.cos(animal.yaw) * speed * dt;
          const ny = getTerrainHeight(nx, nz, room.seed);
          if (ny > WATER_LEVEL + 0.15) {
            animal.x = nx;
            animal.z = nz;
            animal.y = ny;
          } else {
            animal.yaw += Math.PI * 0.65;
          }
        }
      }
    }

    broadcastRoom(room, {
      type: 'world:tick',
      worldTime: room.worldTime,
      weather: room.weather,
      players: activePlayers.map((c) => c.player),
      wildlife: Array.from(room.wildlife.values()),
    });
  }
}, 100);

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/rooms', (_req, res) => {
    const list = Array.from(rooms.values())
      .filter((r) => r.clients.size > 0 || r.id === 'amazonia')
      .map((r) => ({
        id: r.id,
        players: r.clients.size,
        weather: r.weather,
        worldTime: r.worldTime,
      }));
    if (list.length === 0) {
      list.push({ id: 'amazonia', players: 0, weather: 'clear', worldTime: 9.0 });
    }
    res.json({ rooms: list });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const urlPath = (request.url || '').split('?')[0];
    if (urlPath === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on('connection', (ws) => {
    let clientRef: ConnectedClient | null = null;

    ws.on('message', (rawData) => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(String(rawData)) as ClientMessage;
      } catch {
        return;
      }

      if (!msg || typeof msg.type !== 'string') return;

      if (msg.type === 'join') {
        const roomId = sanitizeRoomId(msg.roomId);
        const room = getOrCreateRoom(roomId);
        const playerId = nextId('plr');
        const spawnY = getTerrainHeight(0, 0, room.seed);

        const player: RemotePlayerState = {
          id: playerId,
          name: sanitizeName(msg.name),
          color: sanitizeColor(msg.color),
          x: 0,
          y: spawnY,
          z: 0,
          yaw: 0,
          pitch: 0,
          heldItem: null,
          actionState: 'idle',
          hp: 100,
          isDead: false,
          allyIds: [],
        };

        clientRef = { ws, player, roomId, lastHitAt: 0, lastPvpAt: 0 };
        room.clients.set(playerId, clientRef);

        sendToClient(ws, {
          type: 'world:init',
          playerId,
          roomId,
          seed: room.seed,
          worldTime: room.worldTime,
          weather: room.weather,
          depletedNodes: Array.from(room.depletedNodes.keys()),
          structures: Array.from(room.structures.values()),
          droppedItems: Array.from(room.droppedItems.values()),
          wildlife: Array.from(room.wildlife.values()),
          players: Array.from(room.clients.values()).map((c) => c.player),
          chatHistory: room.chatHistory,
        });

        const joinNote: ChatMessage = {
          id: nextId('msg'),
          senderId: 'system',
          senderName: 'Expedition',
          senderColor: '#84a98c',
          text: `${player.name} dropped into the canopy.`,
          timestamp: Date.now(),
        };
        room.chatHistory = [...room.chatHistory.slice(-29), joinNote];
        broadcastRoom(room, { type: 'chat:message', message: joinNote });
        return;
      }

      if (!clientRef) return;
      const room = rooms.get(clientRef.roomId);
      if (!room) return;

      if (msg.type === 'player:move') {
        if (
          Number.isFinite(msg.x) &&
          Number.isFinite(msg.y) &&
          Number.isFinite(msg.z) &&
          Number.isFinite(msg.yaw) &&
          Number.isFinite(msg.pitch)
        ) {
          clientRef.player.x = msg.x;
          clientRef.player.y = msg.y;
          clientRef.player.z = msg.z;
          clientRef.player.yaw = msg.yaw;
          clientRef.player.pitch = msg.pitch;
          clientRef.player.heldItem = msg.heldItem;
          clientRef.player.actionState = msg.actionState;
          clientRef.player.hp = Math.max(0, Math.min(100, Number(msg.hp) || 0));
          clientRef.player.isDead = Boolean(msg.isDead);
        }
        return;
      }

      if (msg.type === 'ally:invite') {
        const target = room.clients.get(msg.targetPlayerId);
        if (!target || target.player.id === clientRef.player.id) return;
        if (clientRef.player.allyIds.includes(target.player.id)) return;
        sendToClient(target.ws, {
          type: 'ally:invited',
          fromId: clientRef.player.id,
          fromName: clientRef.player.name,
          fromColor: clientRef.player.color,
        });
        sendToClient(clientRef.ws, {
          type: 'ally:notice',
          text: `Ally invite sent to ${target.player.name}.`,
        });
        return;
      }

      if (msg.type === 'ally:respond') {
        const sender = room.clients.get(msg.fromPlayerId);
        if (!sender) return;
        if (msg.accept) {
          if (!clientRef.player.allyIds.includes(sender.player.id)) {
            clientRef.player.allyIds.push(sender.player.id);
          }
          if (!sender.player.allyIds.includes(clientRef.player.id)) {
            sender.player.allyIds.push(clientRef.player.id);
          }
          sendToClient(sender.ws, {
            type: 'ally:notice',
            text: `${clientRef.player.name} accepted! Friendly fire disabled.`,
          });
          sendToClient(clientRef.ws, {
            type: 'ally:notice',
            text: `Allied with ${sender.player.name}! Friendly fire disabled.`,
          });
        } else {
          sendToClient(sender.ws, {
            type: 'ally:notice',
            text: `${clientRef.player.name} declined your ally invite.`,
          });
        }
        return;
      }

      if (msg.type === 'ally:leave') {
        const selfId = clientRef.player.id;
        const target = room.clients.get(msg.targetPlayerId);
        clientRef.player.allyIds = clientRef.player.allyIds.filter((id) => id !== msg.targetPlayerId);
        if (target) {
          target.player.allyIds = target.player.allyIds.filter((id) => id !== selfId);
          sendToClient(target.ws, {
            type: 'ally:notice',
            text: `${clientRef.player.name} dissolved the alliance.`,
          });
        }
        sendToClient(clientRef.ws, {
          type: 'ally:notice',
          text: 'Alliance ended.',
        });
        return;
      }

      if (msg.type === 'player:hit') {
        const target = room.clients.get(msg.targetPlayerId);
        if (!target || target.player.id === clientRef.player.id || target.player.isDead) return;
        // Strict server-side friendly-fire protection!
        if (clientRef.player.allyIds.includes(target.player.id)) {
          sendToClient(clientRef.ws, {
            type: 'ally:notice',
            text: `Cannot hit ally ${target.player.name}.`,
          });
          return;
        }
        const now = Date.now();
        if (now - clientRef.lastPvpAt < 400) return;
        const dist = Math.hypot(
          clientRef.player.x - target.player.x,
          clientRef.player.z - target.player.z,
        );
        if (dist > 5.0) return;
        clientRef.lastPvpAt = now;
        const dmg = Math.max(5, Math.min(35, Number(msg.damage) || 12));
        sendToClient(target.ws, {
          type: 'player:attacked',
          targetPlayerId: target.player.id,
          damage: dmg,
          cause: `Attacked by ${clientRef.player.name}`,
        });
        return;
      }

      if (msg.type === 'node:hit') {
        if (typeof msg.nodeId !== 'string' || room.depletedNodes.has(msg.nodeId)) return;
        const dmg = Math.max(1, Math.min(4, Number(msg.damage) || 1));
        const currentHp = room.nodeHp.get(msg.nodeId) ?? 4;
        const nextHp = currentHp - dmg;
        if (nextHp <= 0) {
          room.nodeHp.delete(msg.nodeId);
          room.depletedNodes.set(msg.nodeId, Date.now() + 90000);
          broadcastRoom(room, { type: 'node:depleted', nodeId: msg.nodeId });
        } else {
          room.nodeHp.set(msg.nodeId, nextHp);
        }
        return;
      }

      if (msg.type === 'structure:place') {
        if (
          (msg.kind !== 'campfire' && msg.kind !== 'shelter' && msg.kind !== 'water_collector') ||
          !Number.isFinite(msg.x) ||
          !Number.isFinite(msg.z)
        ) {
          return;
        }
        const groundY = getTerrainHeight(msg.x, msg.z, room.seed);
        if (groundY < WATER_LEVEL + 0.1) return;

        const structure: WorldStructure = {
          id: nextId(msg.kind),
          kind: msg.kind,
          x: msg.x,
          y: groundY,
          z: msg.z,
          rotY: Number.isFinite(msg.rotY) ? msg.rotY : 0,
          ownerName: clientRef.player.name,
          fuel: msg.kind === 'campfire' ? 85 : 0,
          cookingMeat: 0,
          hasRawMeat: false,
          hasCookedMeat: false,
          waterLevel: 0,
          charcoalCount: 0,
        };
        room.structures.set(structure.id, structure);
        broadcastRoom(room, { type: 'structure:added', structure });
        return;
      }

      if (msg.type === 'structure:interact') {
        const structure = room.structures.get(msg.structureId);
        if (!structure) return;

        if (msg.action === 'add_fuel' && structure.kind === 'campfire') {
          structure.fuel = Math.min(100, structure.fuel + 45);
          broadcastRoom(room, { type: 'structure:updated', structure });
        } else if (
          msg.action === 'place_meat' &&
          structure.kind === 'campfire' &&
          !structure.hasRawMeat &&
          !structure.hasCookedMeat
        ) {
          structure.hasRawMeat = true;
          structure.cookingMeat = 0;
          broadcastRoom(room, { type: 'structure:updated', structure });
        } else if (msg.action === 'take_meat' && structure.kind === 'campfire' && structure.hasCookedMeat) {
          structure.hasCookedMeat = false;
          structure.cookingMeat = 0;
          broadcastRoom(room, { type: 'structure:updated', structure });
        } else if (msg.action === 'take_charcoal' && structure.kind === 'campfire' && structure.charcoalCount > 0) {
          structure.charcoalCount -= 1;
          broadcastRoom(room, { type: 'structure:updated', structure });
        } else if (msg.action === 'take_water' && structure.kind === 'water_collector' && structure.waterLevel >= 20) {
          structure.waterLevel = Math.max(0, structure.waterLevel - 40);
          broadcastRoom(room, { type: 'structure:updated', structure });
        }
        return;
      }

      if (msg.type === 'item:drop') {
        if (!Number.isFinite(msg.x) || !Number.isFinite(msg.z)) return;
        const drop: DroppedItem = {
          id: nextId('drop'),
          itemId: msg.itemId,
          count: Math.max(1, Math.min(20, Math.floor(msg.count) || 1)),
          x: msg.x,
          y: getTerrainHeight(msg.x, msg.z, room.seed),
          z: msg.z,
        };
        room.droppedItems.set(drop.id, drop);
        broadcastRoom(room, { type: 'drop:added', drop });
        return;
      }

      if (msg.type === 'item:pickup') {
        if (room.droppedItems.has(msg.dropId)) {
          room.droppedItems.delete(msg.dropId);
          broadcastRoom(room, { type: 'drop:removed', dropId: msg.dropId });
        }
        return;
      }

      if (msg.type === 'wildlife:hit') {
        const animal = room.wildlife.get(msg.entityId);
        if (!animal || animal.state === 'dead') return;
        const dmg = Math.max(5, Math.min(40, Number(msg.damage) || 15));
        animal.hp -= dmg;
        if (animal.kind === 'boar') {
          animal.state = 'flee';
        }
        if (animal.hp <= 0) {
          animal.state = 'dead';
          room.wildlife.delete(animal.id);
          const meatDrop: DroppedItem = {
            id: nextId('drop'),
            itemId: 'raw_meat',
            count: animal.kind === 'jaguar' ? 3 : 2,
            x: animal.x,
            y: animal.y,
            z: animal.z,
          };
          room.droppedItems.set(meatDrop.id, meatDrop);
          broadcastRoom(room, { type: 'drop:added', drop: meatDrop });
        }
        return;
      }

      if (msg.type === 'chat:send') {
        if (typeof msg.text !== 'string') return;
        const text = msg.text.trim().slice(0, 180);
        if (!text) return;
        const chatMsg: ChatMessage = {
          id: nextId('chat'),
          senderId: clientRef.player.id,
          senderName: clientRef.player.name,
          senderColor: clientRef.player.color,
          text,
          timestamp: Date.now(),
        };
        room.chatHistory = [...room.chatHistory.slice(-29), chatMsg];
        broadcastRoom(room, { type: 'chat:message', message: chatMsg });
      }
    });

    ws.on('close', () => {
      if (!clientRef) return;
      const room = rooms.get(clientRef.roomId);
      if (room) {
        const leftId = clientRef.player.id;
        room.clients.delete(leftId);
        for (const c of room.clients.values()) {
          c.player.allyIds = c.player.allyIds.filter((id) => id !== leftId);
        }
        room.lastEmptyAt = Date.now();
        broadcastRoom(room, { type: 'player:left', playerId: leftId });
      }
    });
  });

  const distDir = path.resolve(__dirname, 'dist');
  const isDev = process.env.NODE_ENV === 'development' || !fs.existsSync(path.join(distDir, 'index.html'));

  if (isDev) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Canopy Zero server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
