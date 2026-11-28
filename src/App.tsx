import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Backpack,
  BookOpen,
  CloudRain,
  Compass,
  Droplets,
  Flame,
  Gamepad2,
  Heart,
  MessageSquare,
  Monitor,
  Send,
  ShieldCheck,
  Smartphone,
  Sun,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AlliesModal } from './components/AlliesModal';
import { BackpackModal } from './components/BackpackModal';
import { MobileControls } from './components/MobileControls';
import { NotebookModal } from './components/NotebookModal';
import { SurvivalEngine, TargetPrompt } from './game/SurvivalEngine';
import {
  AllyInvite,
  BUILD_BLUEPRINTS,
  ChatMessage,
  ClientMessage,
  CraftRecipe,
  ITEMS,
  ItemId,
  PlayerVitals,
  RemotePlayerState,
  ServerMessage,
  StructureKind,
  WATER_LEVEL,
  WeatherType,
  WorldStructure,
  getTerrainHeight,
} from './shared/survivalTypes';

interface RoomSummary {
  id: string;
  players: number;
  weather: WeatherType;
  worldTime: number;
}

const SURVIVOR_COLORS = ['#e09f3e', '#588157', '#4cc9f0', '#e07a5f', '#d4a373'];

const INITIAL_VITALS: PlayerVitals = {
  hp: 100,
  hydration: 92,
  protein: 88,
  carbs: 88,
  energy: 95,
  stamina: 100,
  muddy: false,
  laceration: 0,
  poisoning: 0,
};

function formatClock(hours: number): string {
  const h = Math.floor(hours) % 24;
  const m = Math.floor((hours - Math.floor(hours)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function getCompassLabel(yaw: number): string {
  const deg = (((-yaw * 180) / Math.PI) % 360 + 360) % 360;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return `${dirs[Math.round(deg / 45) % 8]} ${String(Math.round(deg)).padStart(3, '0')}°`;
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const miniMapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<SurvivalEngine | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const [joined, setJoined] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [callsign, setCallsign] = useState(() => localStorage.getItem('cz_name') || 'Nomad');
  const [roomId, setRoomId] = useState('amazonia');
  const [playerColor, setPlayerColor] = useState(SURVIVOR_COLORS[0]);
  const [liveRooms, setLiveRooms] = useState<RoomSummary[]>([]);
  const [localPlayerId, setLocalPlayerId] = useState('');
  const [seed, setSeed] = useState(482719);

  const [touchMode, setTouchMode] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window
      : false,
  );
  const [pointerLocked, setPointerLocked] = useState(false);
  const [muted, setMuted] = useState(false);
  const [bagOpen, setBagOpen] = useState(false);
  const [notebookOpen, setNotebookOpen] = useState(false);
  const [notebookTab, setNotebookTab] = useState<'build' | 'map' | 'body'>('build');
  const [alliesOpen, setAlliesOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');

  const [worldTime, setWorldTime] = useState(9.0);
  const [weather, setWeather] = useState<WeatherType>('clear');
  const [players, setPlayers] = useState<RemotePlayerState[]>([]);
  const [structures, setStructures] = useState<WorldStructure[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [playerPos, setPlayerPos] = useState({ x: 0, y: 2, z: 0, yaw: 0, inWater: false });
  const [pendingInvite, setPendingInvite] = useState<AllyInvite | null>(null);

  const [vitals, setVitals] = useState<PlayerVitals>(INITIAL_VITALS);
  const [inventory, setInventory] = useState<Partial<Record<ItemId, number>>>({
    stick: 2,
    stone: 2,
    leaf_bandage: 1,
    banana: 1,
  });
  const [hotbarIndex, setHotbarIndex] = useState(0);
  const [buildPreview, setBuildPreview] = useState<StructureKind | null>(null);
  const [target, setTarget] = useState<TargetPrompt | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [deathCause, setDeathCause] = useState<string | null>(null);

  const inventoryRef = useRef(inventory);
  inventoryRef.current = inventory;
  const vitalsRef = useRef(vitals);
  vitalsRef.current = vitals;
  const toastTimerRef = useRef<number | null>(null);
  const joinedRef = useRef(joined);
  joinedRef.current = joined;
  const playerPosRef = useRef(playerPos);
  playerPosRef.current = playerPos;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  const sendWs = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  const gainItem = useCallback(
    (itemId: ItemId, count: number) => {
      setInventory((prev) => ({
        ...prev,
        [itemId]: Math.min(ITEMS[itemId].maxStack, (prev[itemId] ?? 0) + count),
      }));
      showToast(`+${count} ${ITEMS[itemId].name}`);
    },
    [showToast],
  );

  const consumeItem = useCallback((itemId: ItemId, count: number): boolean => {
    const have = inventoryRef.current[itemId] ?? 0;
    if (have < count) return false;
    setInventory((prev) => {
      const nextVal = (prev[itemId] ?? 0) - count;
      const copy = { ...prev };
      if (nextVal <= 0) delete copy[itemId];
      else copy[itemId] = nextVal;
      return copy;
    });
    return true;
  }, []);

  const hasItem = useCallback((itemId: ItemId, count: number): boolean => {
    return (inventoryRef.current[itemId] ?? 0) >= count;
  }, []);

  const hotbarSlots: Array<{ label: string; itemId: ItemId | null }> = [
    { label: 'Hands', itemId: null },
    {
      label: (inventory.stone_axe ?? 0) > 0 ? 'Axe' : 'Blade',
      itemId:
        (inventory.stone_axe ?? 0) > 0
          ? 'stone_axe'
          : (inventory.stone_blade ?? 0) > 0
            ? 'stone_blade'
            : null,
    },
    { label: 'Spear', itemId: (inventory.wooden_spear ?? 0) > 0 ? 'wooden_spear' : null },
    { label: 'Torch', itemId: (inventory.torch ?? 0) > 0 ? 'torch' : null },
    {
      label: (inventory.leaf_bandage ?? 0) > 0 ? 'Bandage' : 'Bidon',
      itemId:
        (inventory.leaf_bandage ?? 0) > 0
          ? 'leaf_bandage'
          : (inventory.coconut_bidon ?? 0) > 0
            ? 'coconut_bidon'
            : null,
    },
  ];

  const equippedItem = hotbarSlots[hotbarIndex]?.itemId ?? null;

  useEffect(() => {
    engineRef.current?.setHeldItem(equippedItem);
  }, [equippedItem]);

  useEffect(() => {
    const blocked = bagOpen || notebookOpen || alliesOpen || chatOpen || Boolean(deathCause);
    engineRef.current?.setUiBlocked(blocked);
  }, [bagOpen, notebookOpen, alliesOpen, chatOpen, deathCause]);

  useEffect(() => {
    if (joined) return;
    const loadRooms = async () => {
      try {
        const res = await fetch('/api/rooms');
        if (res.ok) {
          const data = (await res.json()) as { rooms: RoomSummary[] };
          setLiveRooms(data.rooms);
        }
      } catch {
        // Ignore transient network errors
      }
    };
    void loadRooms();
    const t = window.setInterval(loadRooms, 4000);
    return () => clearInterval(t);
  }, [joined]);

  // Update compact HUD Minimap periodically
  useEffect(() => {
    if (!joined) return;
    const drawMini = () => {
      const canvas = miniMapCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const size = 92;
      const span = 120;
      const step = 4;
      const pos = playerPosRef.current;
      const me = players.find((p) => p.id === localPlayerId);
      const myAllies = new Set(me?.allyIds ?? []);

      ctx.fillStyle = '#0c1610';
      ctx.fillRect(0, 0, size, size);

      for (let py = 0; py < size; py += step) {
        for (let px = 0; px < size; px += step) {
          const wx = pos.x + ((px - size / 2) / size) * span;
          const wz = pos.z + ((py - size / 2) / size) * span;
          const h = getTerrainHeight(wx, wz, seed);
          ctx.fillStyle = h < WATER_LEVEL ? '#1f5e5b' : h > 7.5 ? '#556647' : '#31582b';
          ctx.fillRect(px, py, step, step);
        }
      }

      for (const st of structures) {
        const sx = size / 2 + ((st.x - pos.x) / span) * size;
        const sy = size / 2 + ((st.z - pos.z) / span) * size;
        if (sx < 0 || sx > size || sy < 0 || sy > size) continue;
        ctx.fillStyle = st.kind === 'campfire' ? '#ff922b' : '#ffd166';
        ctx.fillRect(sx - 2, sy - 2, 4, 4);
      }

      for (const p of players) {
        if (p.id === localPlayerId) continue;
        const sx = size / 2 + ((p.x - pos.x) / span) * size;
        const sy = size / 2 + ((p.z - pos.z) / span) * size;
        if (sx < 0 || sx > size || sy < 0 || sy > size) continue;
        ctx.fillStyle = myAllies.has(p.id) ? '#51cf66' : '#e09f3e';
        ctx.beginPath();
        ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.save();
      ctx.translate(size / 2, size / 2);
      ctx.rotate(-pos.yaw);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(0, -5);
      ctx.lineTo(4, 4);
      ctx.lineTo(-4, 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    drawMini();
    const t = window.setInterval(drawMini, 350);
    return () => clearInterval(t);
  }, [joined, seed, structures, players, localPlayerId]);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new SurvivalEngine(mount, {
      onTargetChange: (t) => setTarget(t),
      onGainItem: gainItem,
      onConsumeItem: consumeItem,
      onHasItem: hasItem,
      onDrinkRiver: () => {
        const risk = Math.random() < 0.45;
        setVitals((v) => ({
          ...v,
          hydration: Math.min(100, v.hydration + 24),
          poisoning: risk ? Math.min(3, v.poisoning + 1) : v.poisoning,
        }));
        showToast(
          risk ? 'Drank river water (Parasite contracted!)' : 'Drank river water (+24 Hydration)',
        );
      },
      onWashMud: () => {
        setVitals((v) => (v.muddy ? { ...v, muddy: false } : v));
      },
      onRestAtShelter: () => {
        setVitals((v) => ({
          ...v,
          energy: Math.min(100, v.energy + 45),
          stamina: 100,
          hp: Math.min(100, v.hp + 15),
        }));
        showToast('Rested in Leaf Shelter (+Energy & +HP)');
      },
      onStaminaUse: (amount) => {
        if (vitalsRef.current.stamina < amount) return false;
        setVitals((v) => ({ ...v, stamina: Math.max(0, v.stamina - amount) }));
        return true;
      },
      onFallDamage: (damage) => {
        engineRef.current?.sound.playHurt();
        setVitals((v) => {
          const nextHp = Math.max(0, v.hp - damage);
          if (nextHp <= 0) setDeathCause('Fell from high canopy ridge');
          return {
            ...v,
            hp: nextHp,
            laceration: v.laceration + (damage > 15 ? 1 : 0),
          };
        });
        showToast(`Hard fall (-${damage} HP)`);
      },
      onPointerLockChange: (locked) => setPointerLocked(locked),
      onPositionUpdate: (x, y, z, yaw, inWater) => {
        setPlayerPos({ x, y, z, yaw, inWater });
        if (inWater) {
          setVitals((v) => (v.muddy ? { ...v, muddy: false } : v));
        }
      },
      onEmitMove: (payload) => {
        sendWs({
          type: 'player:move',
          ...payload,
          hp: vitalsRef.current.hp,
          isDead: vitalsRef.current.hp <= 0,
        });
      },
      onEmitNodeHit: (nodeId, damage) => {
        sendWs({ type: 'node:hit', nodeId, damage });
      },
      onEmitPlaceStructure: (kind, x, y, z, rotY) => {
        const bp = BUILD_BLUEPRINTS.find((b) => b.kind === kind);
        if (!bp) return;
        const canAfford = bp.ingredients.every(
          (ing) => (inventoryRef.current[ing.itemId] ?? 0) >= ing.count,
        );
        if (!canAfford) {
          showToast('Missing ingredients for structure.');
          return;
        }
        for (const ing of bp.ingredients) {
          consumeItem(ing.itemId, ing.count);
        }
        sendWs({ type: 'structure:place', kind, x, y, z, rotY });
        setBuildPreview(null);
      },
      onEmitStructureInteract: (structureId, action) => {
        sendWs({ type: 'structure:interact', structureId, action });
      },
      onEmitPickupDrop: (dropId) => {
        sendWs({ type: 'item:pickup', dropId });
      },
      onEmitWildlifeHit: (entityId, damage) => {
        sendWs({
          type: 'wildlife:hit',
          entityId,
          damage,
          px: playerPosRef.current.x,
          pz: playerPosRef.current.z,
        });
      },
      onEmitPlayerHit: (targetPlayerId, damage) => {
        sendWs({ type: 'player:hit', targetPlayerId, damage });
      },
      onEmitAllyInvite: (targetPlayerId) => {
        sendWs({ type: 'ally:invite', targetPlayerId });
      },
      onStatusToast: showToast,
    });

    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!joined || deathCause) return;
    const interval = window.setInterval(() => {
      setVitals((v) => {
        const hydration = Math.max(0, v.hydration - 0.22 - v.poisoning * 0.25);
        const protein = Math.max(0, v.protein - 0.14);
        const carbs = Math.max(0, v.carbs - 0.18);
        const energy = Math.max(
          0,
          v.energy - (hydration < 15 || carbs < 15 ? 0.35 : 0.08) - v.poisoning * 0.2,
        );
        const stamina = Math.min(100, v.stamina + (energy > 25 ? 7.5 : 3.0));

        let hpDelta = 0;
        if (v.laceration > 0) hpDelta -= 0.9 * v.laceration;
        if (v.poisoning > 0) hpDelta -= 0.45 * v.poisoning;
        if (hydration <= 0) hpDelta -= 1.2;
        if (protein <= 0 && carbs <= 0) hpDelta -= 0.9;
        if (v.laceration === 0 && v.poisoning === 0 && hydration > 45 && protein > 35 && carbs > 35) {
          hpDelta += 0.5;
        }

        const nextHp = Math.max(0, Math.min(100, v.hp + hpDelta));
        if (nextHp <= 0) {
          setDeathCause(
            v.laceration > 0
              ? 'Succumbed to untreated bleeding'
              : v.poisoning > 0
                ? 'Overcome by tropical parasites'
                : 'Dehydration & exhaustion in the canopy',
          );
          engineRef.current?.setDead(true);
        }

        const washedByRain = weather === 'rain' ? false : v.muddy;
        return {
          ...v,
          hp: nextHp,
          hydration,
          protein,
          carbs,
          energy,
          stamina,
          muddy: washedByRain,
        };
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [joined, deathCause, weather]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!joinedRef.current) return;

      if (chatOpen) {
        if (e.code === 'Escape') setChatOpen(false);
        return;
      }

      if (e.code === 'Tab' || e.code === 'KeyB') {
        e.preventDefault();
        setNotebookOpen(false);
        setAlliesOpen(false);
        setBagOpen((o) => !o);
      } else if (e.code === 'KeyN') {
        e.preventDefault();
        setBagOpen(false);
        setAlliesOpen(false);
        setNotebookTab('build');
        setNotebookOpen((o) => !o);
      } else if (e.code === 'KeyG') {
        e.preventDefault();
        setBagOpen(false);
        setNotebookOpen(false);
        setAlliesOpen((o) => !o);
      } else if (e.code === 'KeyT') {
        if (!bagOpen && !notebookOpen && !alliesOpen) {
          e.preventDefault();
          setChatOpen(true);
        }
      } else if (e.code === 'Escape') {
        setBagOpen(false);
        setNotebookOpen(false);
        setAlliesOpen(false);
        if (buildPreview) {
          setBuildPreview(null);
          engineRef.current?.setBuildPreview(null);
        }
      } else if (e.code >= 'Digit1' && e.code <= 'Digit5' && !bagOpen && !notebookOpen && !alliesOpen) {
        const idx = Number(e.code.replace('Digit', '')) - 1;
        setHotbarIndex(idx);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [bagOpen, notebookOpen, alliesOpen, chatOpen, buildPreview]);

  const connectToRoom = useCallback(() => {
    if (connecting) return;
    setConnecting(true);
    localStorage.setItem('cz_name', callsign.trim() || 'Nomad');

    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'join',
          roomId: roomId.trim() || 'amazonia',
          name: callsign.trim() || 'Nomad',
          color: playerColor,
        }),
      );
    };

    ws.onmessage = (ev) => {
      let msg: ServerMessage;
      try {
        msg = JSON.parse(String(ev.data)) as ServerMessage;
      } catch {
        return;
      }

      const engine = engineRef.current;

      if (msg.type === 'world:init') {
        setLocalPlayerId(msg.playerId);
        setRoomId(msg.roomId);
        setSeed(msg.seed);
        setWorldTime(msg.worldTime);
        setWeather(msg.weather);
        setStructures(msg.structures);
        setPlayers(msg.players);
        setChatMessages(msg.chatHistory);
        setJoined(true);
        setConnecting(false);
        engine?.initWorld(msg);
      } else if (msg.type === 'world:tick') {
        setWorldTime(msg.worldTime);
        setWeather(msg.weather);
        setPlayers(msg.players);
        engine?.syncTick(msg);
      } else if (msg.type === 'node:depleted') {
        engine?.markNodeDepleted(msg.nodeId);
      } else if (msg.type === 'node:respawned') {
        engine?.markNodeRespawned(msg.nodeId);
      } else if (msg.type === 'structure:added') {
        setStructures((prev) =>
          prev.some((s) => s.id === msg.structure.id) ? prev : [...prev, msg.structure],
        );
        engine?.addOrUpdateStructure(msg.structure);
      } else if (msg.type === 'structure:updated') {
        setStructures((prev) => prev.map((s) => (s.id === msg.structure.id ? msg.structure : s)));
        engine?.addOrUpdateStructure(msg.structure);
      } else if (msg.type === 'drop:added') {
        engine?.addDrop(msg.drop);
      } else if (msg.type === 'drop:removed') {
        engine?.removeDrop(msg.dropId);
      } else if (msg.type === 'player:left') {
        engine?.removeRemotePlayer(msg.playerId);
      } else if (msg.type === 'ally:invited') {
        setPendingInvite({
          fromId: msg.fromId,
          fromName: msg.fromName,
          fromColor: msg.fromColor,
        });
      } else if (msg.type === 'ally:notice') {
        showToast(msg.text);
      } else if (msg.type === 'player:attacked') {
        engine?.sound.playHurt();
        setVitals((v) => {
          const nextHp = Math.max(0, v.hp - msg.damage);
          if (nextHp <= 0) {
            setDeathCause(msg.cause);
            engine?.setDead(true);
          }
          return {
            ...v,
            hp: nextHp,
            laceration: Math.min(3, v.laceration + 1),
          };
        });
        showToast(`${msg.cause}! (-${msg.damage} HP · Bleeding)`);
      } else if (msg.type === 'chat:message') {
        setChatMessages((prev) =>
          prev.some((m) => m.id === msg.message.id) ? prev : [...prev.slice(-24), msg.message],
        );
      }
    };

    ws.onclose = () => {
      setConnecting(false);
    };
  }, [callsign, connecting, playerColor, roomId, showToast]);

  const handleConsumeOrApply = (itemId: ItemId) => {
    const def = ITEMS[itemId];
    if (!def.consumable || !consumeItem(itemId, 1)) return;

    engineRef.current?.sound.playCraft();
    const gotPoison = def.poisonRisk ? Math.random() < def.poisonRisk : false;

    setVitals((v) => ({
      ...v,
      hp: Math.min(100, v.hp + (def.hp ?? 0)),
      hydration: Math.min(100, Math.max(0, v.hydration + (def.hydration ?? 0))),
      protein: Math.min(100, v.protein + (def.hungerProtein ?? 0)),
      carbs: Math.min(100, v.carbs + (def.hungerCarbs ?? 0)),
      energy: Math.min(100, v.energy + (def.energy ?? 0)),
      laceration: def.curesLaceration ? Math.max(0, v.laceration - 1) : v.laceration,
      poisoning: def.curesPoison ? 0 : gotPoison ? Math.min(3, v.poisoning + 1) : v.poisoning,
    }));

    showToast(
      gotPoison
        ? `Ate ${def.name} (Food poisoning!)`
        : def.curesLaceration
          ? 'Applied Leaf Bandage (Wound treated)'
          : def.curesPoison
            ? `${def.name} cured parasites`
            : `Used ${def.name}`,
    );
  };

  const handleCraft = (recipe: CraftRecipe) => {
    const canAfford = recipe.ingredients.every((ing) => (inventory[ing.itemId] ?? 0) >= ing.count);
    if (!canAfford) return;
    for (const ing of recipe.ingredients) {
      consumeItem(ing.itemId, ing.count);
    }
    gainItem(recipe.output, recipe.outputCount);
    engineRef.current?.sound.playCraft();
  };

  const handleDropItem = (itemId: ItemId) => {
    if (!consumeItem(itemId, 1)) return;
    sendWs({
      type: 'item:drop',
      itemId,
      count: 1,
      x: playerPos.x - Math.sin(playerPos.yaw) * 1.4,
      y: playerPos.y,
      z: playerPos.z - Math.cos(playerPos.yaw) * 1.4,
    });
    showToast(`Dropped 1 ${ITEMS[itemId].name}`);
  };

  const handleSelectBlueprint = (kind: StructureKind) => {
    setNotebookOpen(false);
    setBuildPreview(kind);
    engineRef.current?.setBuildPreview(kind);
    showToast(`Aim & Click/Tap to place ${kind.replace('_', ' ')}`);
  };

  const handleRespawn = () => {
    setDeathCause(null);
    setVitals(INITIAL_VITALS);
    engineRef.current?.respawnAtCamp();
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    sendWs({ type: 'chat:send', text: chatInput.trim() });
    setChatInput('');
    setChatOpen(false);
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    engineRef.current?.sound.setMuted(next);
  };

  const respondToInvite = (accept: boolean) => {
    if (!pendingInvite) return;
    sendWs({ type: 'ally:respond', fromPlayerId: pendingInvite.fromId, accept });
    setPendingInvite(null);
  };

  const me = players.find((p) => p.id === localPlayerId);
  const allyCount = me?.allyIds?.length ?? 0;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#08100c]">
      <div ref={canvasMountRef} className="fixed inset-0 z-0" />

      {/* LOBBY OVERLAY */}
      {!joined && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#0c1610]/95 p-6 text-[#eceae2] shadow-2xl sm:p-8">
            <div className="mb-6">
              <div className="text-xs font-semibold tracking-wider text-[#a3b18a]">
                Infinite Rainforest Co-Op & Tribe Survival
              </div>
              <h1 className="font-display mt-1 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                Canopy Zero
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-[#b5c2b6]">
                Explore a vast procedural Amazonian island online. Team up into Ally Tribes with
                friendly-fire protection, build shelters & campfires, hunt wildlife, and survive
                together.
              </p>
            </div>

            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#cad2c5]">
                    Explorer Callsign
                  </label>
                  <input
                    type="text"
                    maxLength={18}
                    value={callsign}
                    onChange={(e) => setCallsign(e.target.value)}
                    placeholder="Nomad"
                    className="h-11 w-full rounded-xl border border-white/15 bg-[#132118] px-3.5 text-sm text-white outline-none focus:border-[#84a98c]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#cad2c5]">
                    Expedition Room
                  </label>
                  <input
                    type="text"
                    maxLength={24}
                    value={roomId}
                    onChange={(e) => setRoomId(e.target.value)}
                    placeholder="amazonia"
                    className="font-mono-tabular h-11 w-full rounded-xl border border-white/15 bg-[#132118] px-3.5 text-sm text-white outline-none focus:border-[#84a98c]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#cad2c5]">Explorer Gear Color</span>
                <div className="flex items-center gap-2">
                  {SURVIVOR_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setPlayerColor(c)}
                      aria-label={`Select color ${c}`}
                      className={`h-7 w-7 rounded-full border-2 transition-transform ${
                        playerColor === c ? 'scale-110 border-white' : 'border-transparent opacity-75'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              {liveRooms.length > 0 && (
                <div>
                  <div className="mb-1.5 text-xs font-medium text-[#9aa89b]">Active Worlds</div>
                  <div className="flex flex-wrap gap-2">
                    {liveRooms.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setRoomId(r.id)}
                        className={`flex min-h-[36px] items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition-colors ${
                          roomId === r.id
                            ? 'border-[#84a98c] bg-[#3a5a40]/60 text-white'
                            : 'border-white/10 bg-[#132118] text-[#b5c2b6] hover:bg-[#1a2b20]'
                        }`}
                      >
                        <span className="font-mono-tabular font-semibold">{r.id}</span>
                        <span className="text-[#9aa89b]">·</span>
                        <span>{r.players} online</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={connecting}
                onClick={connectToRoom}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#e09f3e] text-sm font-bold text-[#0c140e] shadow-lg transition-colors hover:bg-[#f0b24f] disabled:opacity-60"
              >
                <Compass className="h-4 w-4" />
                <span>{connecting ? 'Entering Rainforest...' : 'Enter Jungle'}</span>
              </button>

              <div className="grid grid-cols-2 gap-3 pt-1 text-xs text-[#9aa89b]">
                <div className="flex items-center gap-2">
                  <Monitor className="h-4 w-4 shrink-0 text-[#a3b18a]" />
                  <span>PC: WASD, Mouse, E, B, N, G</span>
                </div>
                <div className="flex items-center gap-2">
                  <Smartphone className="h-4 w-4 shrink-0 text-[#a3b18a]" />
                  <span>Mobile: Dual Touch Pad</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* IN-GAME HUD */}
      {joined && (
        <>
          {/* Top-Left: Wristwatch Vitals */}
          <div className="pointer-events-none fixed top-3 left-3 z-20 flex flex-col gap-2">
            <div className="w-52 rounded-xl border border-white/15 bg-[#0a140e]/85 p-3 shadow-lg sm:w-64">
              <div className="mb-2 flex items-center justify-between text-xs">
                <div className="font-mono-tabular flex items-center gap-1.5 font-semibold text-[#eceae2]">
                  {weather === 'rain' ? (
                    <CloudRain className="h-3.5 w-3.5 text-[#4cc9f0]" />
                  ) : (
                    <Sun className="h-3.5 w-3.5 text-[#ffd166]" />
                  )}
                  <span>{formatClock(worldTime)}</span>
                  <span className="text-[#8a998c]">·</span>
                  <span className="capitalize text-[#b5c2b6]">{weather}</span>
                </div>
                <span className="font-mono-tabular text-[11px] text-[#9aa89b]">
                  HP {Math.round(vitals.hp)}
                </span>
              </div>

              <div className="space-y-1.5">
                <VitalBar
                  label="Health"
                  value={vitals.hp}
                  color="#e05252"
                  icon={<Heart className="h-3 w-3 text-[#e05252]" />}
                />
                <VitalBar
                  label="Water"
                  value={vitals.hydration}
                  color="#3bc9db"
                  icon={<Droplets className="h-3 w-3 text-[#3bc9db]" />}
                />
                <div className="grid grid-cols-2 gap-2">
                  <VitalBar label="Protein" value={vitals.protein} color="#e07a5f" />
                  <VitalBar label="Carbs" value={vitals.carbs} color="#e09f3e" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <VitalBar label="Energy" value={vitals.energy} color="#84a98c" />
                  <VitalBar label="Stamina" value={vitals.stamina} color="#ffd166" />
                </div>
              </div>

              {(vitals.muddy || vitals.laceration > 0 || vitals.poisoning > 0) && (
                <div className="mt-2 flex flex-wrap gap-2 border-t border-white/10 pt-2 text-[11px] font-semibold">
                  {vitals.muddy && <span className="text-[#d4a373]">Muddy (Wash in river)</span>}
                  {vitals.laceration > 0 && <span className="text-[#ff6b6b]">Bleeding (Need Bandage)</span>}
                  {vitals.poisoning > 0 && <span className="text-[#ffd166]">Parasites (Charcoal/Brew)</span>}
                </div>
              )}
            </div>
          </div>

          {/* Top-Right: Compass, Minimap & Toolbar */}
          <div className="pointer-events-auto fixed top-3 right-3 z-20 flex flex-col items-end gap-2">
            <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-[#0a140e]/85 px-3 py-2 text-xs shadow-lg">
              <span className="font-mono-tabular font-semibold text-[#eceae2]">
                {getCompassLabel(playerPos.yaw)}
              </span>
              <span className="hidden text-[#8a998c] sm:inline">·</span>
              <span className="font-mono-tabular hidden text-[#b5c2b6] sm:inline">
                {Math.round(playerPos.x)}, {Math.round(playerPos.z)}
              </span>
              <span className="text-[#8a998c]">·</span>
              <span className="flex items-center gap-1 text-[#a3b18a]">
                <Users className="h-3.5 w-3.5" />
                <span className="font-mono-tabular">{players.length}</span>
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setTouchMode((v) => !v)}
                title="Switch PC / Mobile Touch Controls"
                className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#0a140e]/85 px-2.5 text-xs font-medium text-[#eceae2] hover:bg-[#15241b]"
              >
                <Gamepad2 className="h-4 w-4 text-[#a3b18a]" />
                <span className="hidden sm:inline">{touchMode ? 'Touch' : 'PC'}</span>
              </button>

              <button
                type="button"
                onClick={toggleMute}
                aria-label="Toggle Sound"
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-white/15 bg-[#0a140e]/85 text-[#eceae2] hover:bg-[#15241b]"
              >
                {muted ? <VolumeX className="h-4 w-4 text-[#e07a5f]" /> : <Volume2 className="h-4 w-4" />}
              </button>

              {!touchMode && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setBagOpen(false);
                      setNotebookOpen(false);
                      setAlliesOpen(true);
                    }}
                    className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#0a140e]/85 px-3 text-xs font-semibold text-[#eceae2] hover:bg-[#15241b]"
                  >
                    <ShieldCheck className="h-4 w-4 text-[#51cf66]" />
                    <span>Allies{allyCount > 0 ? ` (${allyCount})` : ''} [G]</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNotebookOpen(false);
                      setAlliesOpen(false);
                      setBagOpen(true);
                    }}
                    className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#0a140e]/85 px-3 text-xs font-semibold text-[#eceae2] hover:bg-[#15241b]"
                  >
                    <Backpack className="h-4 w-4 text-[#e09f3e]" />
                    <span>Bag [B]</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBagOpen(false);
                      setAlliesOpen(false);
                      setNotebookTab('build');
                      setNotebookOpen(true);
                    }}
                    className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#0a140e]/85 px-3 text-xs font-semibold text-[#eceae2] hover:bg-[#15241b]"
                  >
                    <BookOpen className="h-4 w-4 text-[#a3b18a]" />
                    <span>Build / Map [N]</span>
                  </button>
                </>
              )}
            </div>

            {/* Compact Live Minimap (Click to expand Radar) */}
            <button
              type="button"
              onClick={() => {
                setBagOpen(false);
                setAlliesOpen(false);
                setNotebookTab('map');
                setNotebookOpen(true);
              }}
              title="Click to open Full Island Radar"
              className="hidden overflow-hidden rounded-xl border border-white/20 shadow-lg sm:block"
            >
              <canvas ref={miniMapCanvasRef} width={92} height={92} className="block" />
            </button>
          </div>

          {/* Incoming Ally Invite Banner */}
          {pendingInvite && (
            <div className="pointer-events-auto fixed top-16 left-1/2 z-30 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-[#51cf66]/60 bg-[#0d1f15]/95 px-4 py-2.5 text-xs shadow-2xl">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#51cf66]" />
              <span className="font-medium text-[#eceae2]">
                <strong style={{ color: pendingInvite.fromColor }}>{pendingInvite.fromName}</strong>{' '}
                wants to team up as Allies
              </span>
              <button
                type="button"
                onClick={() => respondToInvite(true)}
                className="min-h-[34px] rounded-lg bg-[#51cf66] px-3 py-1 font-bold text-[#08150d] hover:bg-[#69db7c]"
              >
                Accept
              </button>
              <button
                type="button"
                onClick={() => respondToInvite(false)}
                className="min-h-[34px] rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[#b5c2b6] hover:bg-white/10"
              >
                Decline
              </button>
            </div>
          )}

          {/* Toast Feedback */}
          {toast && (
            <div className="pointer-events-none fixed top-28 left-1/2 z-30 -translate-x-1/2 rounded-lg border border-[#84a98c]/50 bg-[#0c1610]/90 px-4 py-2 text-xs font-semibold text-[#eceae2] shadow-lg">
              {toast}
            </div>
          )}

          {/* Center Crosshair & Contextual Prompt */}
          {!bagOpen && !notebookOpen && !alliesOpen && !deathCause && (
            <div className="pointer-events-none fixed inset-0 z-10 flex flex-col items-center justify-center">
              <div
                className={`h-1.5 w-1.5 rounded-full shadow ${
                  target?.isAlly ? 'bg-[#51cf66]' : 'bg-white/90'
                }`}
              />
              {target && (
                <div
                  className={`mt-5 rounded-xl border bg-[#0a140e]/85 px-4 py-2 text-center shadow-lg ${
                    target.isAlly ? 'border-[#51cf66]/50' : 'border-white/15'
                  }`}
                >
                  <div className="text-xs font-bold text-white">{target.title}</div>
                  <div
                    className={`text-[11px] ${target.isAlly ? 'text-[#8ce99a]' : 'text-[#a3b18a]'}`}
                  >
                    {target.subtitle}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Bottom-Left Team Chat */}
          <div className="pointer-events-auto fixed bottom-20 left-3 z-20 hidden w-72 flex-col gap-1.5 md:flex">
            {chatMessages.length > 0 && (
              <div className="max-h-32 space-y-1 overflow-hidden rounded-xl border border-white/10 bg-[#0a140e]/75 p-2.5 text-xs">
                {chatMessages.slice(-4).map((m) => (
                  <div key={m.id} className="leading-snug text-[#dad7cd]">
                    <span className="font-semibold" style={{ color: m.senderColor }}>
                      {m.senderName}:{' '}
                    </span>
                    <span>{m.text}</span>
                  </div>
                ))}
              </div>
            )}
            {chatOpen ? (
              <form onSubmit={handleSendChat} className="flex gap-1.5">
                <input
                  autoFocus
                  type="text"
                  maxLength={180}
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Message survivors..."
                  className="h-9 flex-1 rounded-lg border border-white/20 bg-[#0c1610] px-3 text-xs text-white outline-none focus:border-[#84a98c]"
                />
                <button
                  type="submit"
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#588157] text-white"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setChatOpen(true)}
                className="flex w-fit items-center gap-1.5 rounded-lg border border-white/15 bg-[#0a140e]/80 px-3 py-1.5 text-xs text-[#b5c2b6] hover:text-white"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                <span>Chat [T]</span>
              </button>
            )}
          </div>

          {/* Bottom-Center Hotbar */}
          <div className="pointer-events-auto fixed bottom-3 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-1.5">
            {!touchMode && !pointerLocked && !bagOpen && !notebookOpen && !alliesOpen && (
              <div className="rounded-lg border border-white/10 bg-[#0a140e]/85 px-3 py-1 text-[11px] text-[#b5c2b6]">
                Click jungle to aim · WASD Move · E Use/Invite · G Allies · B Bag · N Build/Map
              </div>
            )}
            <div className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#0a140e]/90 p-1.5 shadow-xl">
              {hotbarSlots.map((slot, idx) => {
                const active = hotbarIndex === idx;
                const count = slot.itemId ? inventory[slot.itemId] ?? 0 : null;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setHotbarIndex(idx);
                      if (
                        active &&
                        (slot.itemId === 'leaf_bandage' || slot.itemId === 'coconut_bidon')
                      ) {
                        handleConsumeOrApply(slot.itemId);
                      }
                    }}
                    className={`flex min-h-[44px] min-w-[56px] flex-col items-center justify-center rounded-lg border px-2.5 py-1 text-xs transition-colors sm:min-w-[68px] ${
                      active
                        ? 'border-[#e09f3e] bg-[#e09f3e]/20 text-[#ffd166]'
                        : 'border-white/10 bg-white/5 text-[#cad2c5] hover:bg-white/10'
                    }`}
                  >
                    <span className="font-mono-tabular text-[10px] opacity-70">{idx + 1}</span>
                    <span className="font-semibold whitespace-nowrap">
                      {slot.itemId ? slot.label : idx === 0 ? 'Hands' : 'Empty'}
                      {count !== null && count > 0 ? ` (${count})` : ''}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mobile Touch Controls */}
          {touchMode && !bagOpen && !notebookOpen && !alliesOpen && !deathCause && (
            <MobileControls
              target={target}
              hasBuildPreview={Boolean(buildPreview)}
              onMoveVector={(x, y, s) => engineRef.current?.setTouchMove(x, y, s)}
              onLookDelta={(dx, dy) => engineRef.current?.addLookDelta(dx, dy)}
              onPrimaryAction={() => engineRef.current?.triggerPrimaryAction()}
              onInteract={() => engineRef.current?.triggerInteract()}
              onJump={() => engineRef.current?.triggerJump()}
              onOpenBag={() => {
                setNotebookOpen(false);
                setAlliesOpen(false);
                setBagOpen(true);
              }}
              onOpenNotebook={() => {
                setBagOpen(false);
                setAlliesOpen(false);
                setNotebookTab('build');
                setNotebookOpen(true);
              }}
              onOpenAllies={() => {
                setBagOpen(false);
                setNotebookOpen(false);
                setAlliesOpen(true);
              }}
              onCancelBuild={() => {
                setBuildPreview(null);
                engineRef.current?.setBuildPreview(null);
              }}
            />
          )}

          {/* Modals */}
          {bagOpen && (
            <BackpackModal
              inventory={inventory}
              equippedItem={equippedItem}
              onClose={() => setBagOpen(false)}
              onUseOrConsume={handleConsumeOrApply}
              onEquip={(id) => {
                const slotIdx = hotbarSlots.findIndex((s) => s.itemId === id);
                if (slotIdx >= 0) setHotbarIndex(slotIdx);
                setBagOpen(false);
              }}
              onDropItem={handleDropItem}
              onCraft={handleCraft}
            />
          )}

          {notebookOpen && (
            <NotebookModal
              seed={seed}
              playerPos={playerPos}
              inventory={inventory}
              vitals={vitals}
              structures={structures}
              players={players}
              localPlayerId={localPlayerId}
              initialTab={notebookTab}
              onClose={() => setNotebookOpen(false)}
              onSelectBlueprint={handleSelectBlueprint}
              onTreatWound={() => handleConsumeOrApply('leaf_bandage')}
              onTreatPoison={() => {
                if ((inventory.herbal_brew ?? 0) > 0) handleConsumeOrApply('herbal_brew');
                else if ((inventory.charcoal ?? 0) > 0) handleConsumeOrApply('charcoal');
              }}
            />
          )}

          {alliesOpen && (
            <AlliesModal
              players={players}
              localPlayerId={localPlayerId}
              localPos={playerPos}
              onClose={() => setAlliesOpen(false)}
              onInvite={(targetId) => sendWs({ type: 'ally:invite', targetPlayerId: targetId })}
              onLeaveAlly={(targetId) => sendWs({ type: 'ally:leave', targetPlayerId: targetId })}
            />
          )}

          {/* Death / Respawn Modal */}
          {deathCause && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
              <div className="w-full max-w-md rounded-2xl border border-red-400/30 bg-[#140d0d] p-6 text-center shadow-2xl">
                <Flame className="mx-auto h-10 w-10 text-[#e07a5f]" />
                <h2 className="font-display mt-3 text-2xl font-bold text-white">You Perished</h2>
                <p className="mt-1 text-sm text-[#cfa9a5]">{deathCause}</p>
                <button
                  type="button"
                  onClick={handleRespawn}
                  className="mt-5 h-12 w-full rounded-xl bg-[#e09f3e] text-sm font-bold text-[#0c140e] hover:bg-[#f0b24f]"
                >
                  Respawn at Base Clearing
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

interface VitalBarProps {
  label: string;
  value: number;
  color: string;
  icon?: React.ReactNode;
}

const VitalBar: React.FC<VitalBarProps> = ({ label, value, color, icon }) => {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div>
      <div className="mb-0.5 flex items-center justify-between text-[10px] text-[#b5c2b6]">
        <span className="flex items-center gap-1">
          {icon}
          <span>{label}</span>
        </span>
        <span className="font-mono-tabular">{Math.round(pct)}%</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full rounded-full transition-all duration-200"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
};
