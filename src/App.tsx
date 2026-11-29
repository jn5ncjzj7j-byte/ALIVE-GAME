import React, { useCallback, useEffect, useRef, useState } from 'react';
import { serverApiUrl, serverWebSocketUrl } from './lib/server';
import {
  Backpack,
  BookOpen,
  Cloud,
  CloudRain,
  Compass,
  Droplets,
  Eye,
  EyeOff,
  Flame,
  Gamepad2,
  Heart,
  Lock,
  LogOut,
  MessageSquare,
  Monitor,
  Sailboat,
  Send,
  Settings,
  Shield,
  ShieldCheck,
  Smartphone,
  Sun,
  User,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AdminModal } from './components/AdminModal';
import { AlliesModal } from './components/AlliesModal';
import { BackpackModal } from './components/BackpackModal';
import { ItemIcon } from './components/ItemIcon';
import { MobileControls } from './components/MobileControls';
import { NotebookModal } from './components/NotebookModal';
import { SettingsModal } from './components/SettingsModal';
import { SurvivalEngine, TargetPrompt } from './game/SurvivalEngine';
import {
  AdminUserSummary,
  AllyInvite,
  BUILD_BLUEPRINTS,
  ChatMessage,
  ClientMessage,
  CraftRecipe,
  GameSettings,
  ITEMS,
  ItemId,
  PlayerVitals,
  RemotePlayerState,
  ServerMessage,
  StructureKind,
  WATER_LEVEL,
  WeatherHistoryEntry,
  WeatherType,
  WildlifeKind,
  WorldBoat,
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

const DEFAULT_SETTINGS: GameSettings = {
  quality: 'balanced',
  shadows: true,
  lookSensitivity: 1.0,
  showFps: false,
};

function loadSavedSettings(): GameSettings {
  try {
    const raw = localStorage.getItem('cz_settings');
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    const quality =
      parsed.quality === 'performance' || parsed.quality === 'balanced' || parsed.quality === 'ultra'
        ? parsed.quality
        : 'balanced';
    return {
      quality,
      shadows: typeof parsed.shadows === 'boolean' ? parsed.shadows : quality !== 'performance',
      lookSensitivity:
        typeof parsed.lookSensitivity === 'number' && Number.isFinite(parsed.lookSensitivity)
          ? Math.max(0.4, Math.min(2.0, parsed.lookSensitivity))
          : 1.0,
      showFps: typeof parsed.showFps === 'boolean' ? parsed.showFps : false,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const miniMapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<SurvivalEngine | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const [joined, setJoined] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [username, setUsername] = useState(() => localStorage.getItem('cz_name') || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authHint, setAuthHint] = useState<string | null>(null);
  const [roomId, setRoomId] = useState('amazonia');
  const [playerColor, setPlayerColor] = useState(SURVIVOR_COLORS[0]);
  const [liveRooms, setLiveRooms] = useState<RoomSummary[]>([]);
  const [localPlayerId, setLocalPlayerId] = useState('');
  const [userId, setUserId] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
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
  const [adminOpen, setAdminOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<GameSettings>(() => loadSavedSettings());
  const [godMode, setGodMode] = useState(false);
  const [flyMode, setFlyMode] = useState(false);
  const [timeFrozen, setTimeFrozen] = useState(false);
  const [adminUsers, setAdminUsers] = useState<AdminUserSummary[]>([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');

  const [worldTime, setWorldTime] = useState(9.0);
  const [weather, setWeather] = useState<WeatherType>('clear');
  const [weatherHistory, setWeatherHistory] = useState<WeatherHistoryEntry[]>([]);
  const [fps, setFps] = useState(60);
  const [players, setPlayers] = useState<RemotePlayerState[]>([]);
  const [structures, setStructures] = useState<WorldStructure[]>([]);
  const [boats, setBoats] = useState<WorldBoat[]>([]);
  const [boatSeatRole, setBoatSeatRole] = useState<'driver' | 'passenger' | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [playerPos, setPlayerPos] = useState({ x: 0, y: 2, z: 0, yaw: 0, inWater: false });
  const [pendingInvite, setPendingInvite] = useState<AllyInvite | null>(null);

  const [vitals, setVitals] = useState<PlayerVitals>(INITIAL_VITALS);
  const [inventory, setInventory] = useState<Partial<Record<ItemId, number>>>({});
  const [protectedCounts, setProtectedCounts] = useState<Partial<Record<ItemId, number>>>({});
  const [hotbarItems, setHotbarItems] = useState<Array<ItemId | null>>([
    null,
    null,
    null,
    null,
    null,
  ]);
  const [hotbarIndex, setHotbarIndex] = useState(0);
  const [buildPreview, setBuildPreview] = useState<StructureKind | null>(null);
  const [target, setTarget] = useState<TargetPrompt | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [deathCause, setDeathCause] = useState<string | null>(null);

  const authTokenRef = useRef<string>('');
  const inventoryRef = useRef(inventory);
  inventoryRef.current = inventory;
  const protectedCountsRef = useRef(protectedCounts);
  protectedCountsRef.current = protectedCounts;
  const hotbarItemsRef = useRef(hotbarItems);
  hotbarItemsRef.current = hotbarItems;
  const vitalsRef = useRef(vitals);
  vitalsRef.current = vitals;
  const godModeRef = useRef(godMode);
  godModeRef.current = godMode;
  const toastTimerRef = useRef<number | null>(null);
  const joinedRef = useRef(joined);
  joinedRef.current = joined;
  const isAdminRef = useRef(isAdmin);
  isAdminRef.current = isAdmin;
  const playerPosRef = useRef(playerPos);
  playerPosRef.current = playerPos;
  const miniTerrainCacheRef = useRef<{
    canvas: HTMLCanvasElement;
    x: number;
    z: number;
    seed: number;
  } | null>(null);
  const logoutTimerRef = useRef<number | null>(null);
  const lastRecordedWeatherRef = useRef<WeatherType | null>(null);
  const deathHandledRef = useRef(false);
  const useConsumableRef = useRef<(itemId: ItemId) => void>(() => {});
  const triggerDeathRef = useRef<(cause: string) => void>(() => {});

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
      if (ITEMS[itemId].equippable) {
        setHotbarItems((prev) => {
          if (prev.includes(itemId)) return prev;
          const emptyIdx = prev.findIndex(
            (id, idx) => idx > 0 && (!id || (inventoryRef.current[id] ?? 0) <= 0),
          );
          if (emptyIdx < 0) return prev;
          const next = [...prev];
          next[emptyIdx] = itemId;
          return next;
        });
      }
      showToast(`+${count} ${ITEMS[itemId].name}`);
    },
    [showToast],
  );

  const consumeItem = useCallback(
    (itemId: ItemId, count: number): boolean => {
      const have = inventoryRef.current[itemId] ?? 0;
      if (have < count) return false;
      const nextVal = have - count;
      setInventory((prev) => {
        const copy = { ...prev };
        if (nextVal <= 0) delete copy[itemId];
        else copy[itemId] = nextVal;
        return copy;
      });
      const prot = protectedCountsRef.current[itemId] ?? 0;
      if (nextVal < prot) {
        const diff = prot - nextVal;
        setProtectedCounts((prev) => {
          const copy = { ...prev };
          const rem = (copy[itemId] ?? 0) - diff;
          if (rem <= 0) delete copy[itemId];
          else copy[itemId] = rem;
          return copy;
        });
        sendWs({ type: 'player:consume_or_drop_protected', itemId, count: diff });
      }
      return true;
    },
    [sendWs],
  );

  const handleLocalDeath = useCallback(
    (cause: string) => {
      if (deathHandledRef.current) return;
      deathHandledRef.current = true;
      const curInv = inventoryRef.current;
      const curProt = protectedCountsRef.current;
      const pos = playerPosRef.current;
      const keptInv: Partial<Record<ItemId, number>> = {};

      (Object.entries(curInv) as Array<[ItemId, number]>).forEach(([itemId, count]) => {
        if (!count || count <= 0) return;
        const keep = Math.min(count, curProt[itemId] ?? 0);
        const dropAmt = count - keep;
        if (dropAmt > 0) {
          const angle = Math.random() * Math.PI * 2;
          sendWs({
            type: 'item:drop',
            itemId,
            count: dropAmt,
            x: pos.x + Math.cos(angle) * 0.9,
            y: pos.y,
            z: pos.z + Math.sin(angle) * 0.9,
          });
        }
        if (keep > 0) {
          keptInv[itemId] = keep;
        }
      });

      setInventory(keptInv);
      setHotbarItems((prev) =>
        prev.map((id, idx) => (idx === 0 || !id || (keptInv[id] ?? 0) <= 0 ? null : id)),
      );
      setBagOpen(false);
      setNotebookOpen(false);
      setAlliesOpen(false);
      setAdminOpen(false);
      setBoatSeatRole(null);
      setBuildPreview(null);
      engineRef.current?.setBuildPreview(null);
      engineRef.current?.setDead(true);
      setDeathCause(cause);
    },
    [sendWs],
  );
  triggerDeathRef.current = handleLocalDeath;

  const hasItem = useCallback((itemId: ItemId, count: number): boolean => {
    return (inventoryRef.current[itemId] ?? 0) >= count;
  }, []);

  const resolvedHotbarItems: Array<ItemId | null> = hotbarItems.map((id, idx) =>
    idx === 0 || !id || (inventory[id] ?? 0) <= 0 ? null : id,
  );

  const equippedItem = resolvedHotbarItems[hotbarIndex] ?? null;

  useEffect(() => {
    engineRef.current?.setHeldItem(equippedItem);
  }, [equippedItem]);

  useEffect(() => {
    const blocked =
      bagOpen ||
      notebookOpen ||
      alliesOpen ||
      adminOpen ||
      settingsOpen ||
      chatOpen ||
      Boolean(deathCause);
    engineRef.current?.setUiBlocked(blocked);
  }, [bagOpen, notebookOpen, alliesOpen, adminOpen, settingsOpen, chatOpen, deathCause]);

  useEffect(() => {
    try {
      localStorage.setItem('cz_settings', JSON.stringify(settings));
    } catch {
      // Ignore storage quota issues
    }
    engineRef.current?.applySettings(settings);
  }, [settings]);

  useEffect(() => {
    if (joined) return;
    const trimmed = username.trim();
    if (trimmed.length < 3) {
      setAuthHint(null);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(serverApiUrl(`/api/auth/status?username=${encodeURIComponent(trimmed)}`));
        if (!res.ok) return;
        const data = (await res.json()) as {
          valid: boolean;
          exists: boolean;
          claimed: boolean;
          isBootstrapAdmin: boolean;
        };
        if (!data.valid) {
          setAuthHint('Username must be 3–18 characters using letters, numbers, _ or -.');
        } else if (data.isBootstrapAdmin && !data.claimed) {
          setAuthHint(
            'Primary Admin (misg2733) — enter a password to claim and lock this Admin account on first login.',
          );
        } else if (data.exists) {
          setAuthHint('Registered account — enter your password to sign in.');
        } else {
          setAuthHint('New username — enter a password to create your unique Survivor ID.');
        }
      } catch {
        // Ignore transient status lookup errors
      }
    }, 240);
    return () => clearTimeout(timer);
  }, [joined, username]);

  useEffect(() => {
    if (joined) return;
    const loadRooms = async () => {
      try {
        const res = await fetch(serverApiUrl('/api/rooms'));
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

  // Update compact HUD Minimap periodically (cache static terrain layer to keep FPS high)
  useEffect(() => {
    if (!joined) return;
    const drawMini = () => {
      const canvas = miniMapCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const size = 96;
      const span = 220;
      const step = 4;
      const pos = playerPosRef.current;
      const me = players.find((p) => p.id === localPlayerId);
      const myAllies = new Set(me?.allyIds ?? []);

      let cache = miniTerrainCacheRef.current;
      const needsTerrainRedraw =
        !cache ||
        cache.seed !== seed ||
        Math.hypot(pos.x - cache.x, pos.z - cache.z) >= 4;

      if (needsTerrainRedraw) {
        const off = cache?.canvas ?? document.createElement('canvas');
        off.width = size;
        off.height = size;
        const octx = off.getContext('2d');
        if (octx) {
          octx.fillStyle = '#0c1610';
          octx.fillRect(0, 0, size, size);
          for (let py = 0; py < size; py += step) {
            for (let px = 0; px < size; px += step) {
              const wx = pos.x + ((px - size / 2) / size) * span;
              const wz = pos.z + ((py - size / 2) / size) * span;
              const h = getTerrainHeight(wx, wz, seed);
              octx.fillStyle =
                h < WATER_LEVEL - 0.55
                  ? '#14535c'
                  : h < WATER_LEVEL + 0.06
                    ? '#257d7b'
                    : h < WATER_LEVEL + 0.65
                      ? '#c9b785'
                      : h > 7.5
                        ? '#5f6957'
                        : '#335d2c';
              octx.fillRect(px, py, step, step);
            }
          }
          cache = { canvas: off, x: pos.x, z: pos.z, seed };
          miniTerrainCacheRef.current = cache;
        }
      }

      if (cache) {
        const offsetPxX = ((cache.x - pos.x) / span) * size;
        const offsetPxY = ((cache.z - pos.z) / span) * size;
        ctx.fillStyle = '#0c1610';
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(cache.canvas, offsetPxX, offsetPxY);
      }

      for (const st of structures) {
        const sx = size / 2 + ((st.x - pos.x) / span) * size;
        const sy = size / 2 + ((st.z - pos.z) / span) * size;
        if (sx < 0 || sx > size || sy < 0 || sy > size) continue;
        ctx.fillStyle = st.kind === 'campfire' ? '#ff922b' : '#ffd166';
        ctx.fillRect(sx - 2, sy - 2, 4, 4);
      }

      for (const boat of boats) {
        const sx = size / 2 + ((boat.x - pos.x) / span) * size;
        const sy = size / 2 + ((boat.z - pos.z) / span) * size;
        if (sx < 0 || sx > size || sy < 0 || sy > size) continue;
        ctx.fillStyle = '#d4a373';
        ctx.fillRect(sx - 2.5, sy - 2.5, 5, 5);
      }

      for (const p of players) {
        if (p.id === localPlayerId) continue;
        const sx = size / 2 + ((p.x - pos.x) / span) * size;
        const sy = size / 2 + ((p.z - pos.z) / span) * size;
        if (sx < 0 || sx > size || sy < 0 || sy > size) continue;
        ctx.fillStyle = p.isSleeping ? '#74c0fc' : myAllies.has(p.id) ? '#51cf66' : '#e09f3e';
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
    const t = window.setInterval(drawMini, 450);
    return () => clearInterval(t);
  }, [joined, seed, structures, boats, players, localPlayerId]);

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
        if (godModeRef.current) return true;
        if (vitalsRef.current.stamina < amount) return false;
        setVitals((v) => ({ ...v, stamina: Math.max(0, v.stamina - amount) }));
        return true;
      },
      onFallDamage: (damage) => {
        if (godModeRef.current) return;
        engineRef.current?.sound.playHurt();
        const nextHp = Math.max(0, vitalsRef.current.hp - damage);
        setVitals((v) => ({
          ...v,
          hp: Math.max(0, v.hp - damage),
          laceration: v.laceration + (damage > 15 ? 1 : 0),
        }));
        if (nextHp <= 0) {
          triggerDeathRef.current('Fell from high canopy ridge');
        }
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
      onEmitBoatPlace: (x, z, yaw) => {
        sendWs({ type: 'boat:place', x, z, yaw });
      },
      onEmitBoatBoard: (boatId) => {
        sendWs({ type: 'boat:board', boatId });
      },
      onEmitBoatDrive: (boatId, x, z, yaw, speed) => {
        sendWs({ type: 'boat:drive', boatId, x, z, yaw, speed });
      },
      onEmitBoatExit: (boatId) => {
        sendWs({ type: 'boat:exit', boatId });
      },
      onBoatSeatChange: (role) => {
        setBoatSeatRole(role);
      },
      onUseConsumable: (itemId) => {
        useConsumableRef.current(itemId);
      },
      onStatusToast: showToast,
      onFpsUpdate: (nextFps) => setFps(nextFps),
    });

    engine.applySettings(settings);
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
        if (godModeRef.current) {
          return {
            ...v,
            hp: 100,
            hydration: 100,
            protein: 100,
            carbs: 100,
            energy: 100,
            stamina: 100,
            laceration: 0,
            poisoning: 0,
            muddy: false,
          };
        }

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
          const cause =
            v.laceration > 0
              ? 'Succumbed to untreated bleeding'
              : v.poisoning > 0
                ? 'Overcome by tropical parasites'
                : 'Dehydration & exhaustion in the canopy';
          window.setTimeout(() => triggerDeathRef.current(cause), 0);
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

  // Periodically sync survivor vitals & backpack to server so even unexpected disconnects keep sleeper state
  useEffect(() => {
    if (!joined) return;
    const syncTimer = window.setInterval(() => {
      sendWs({
        type: 'player:sync_state',
        vitals: vitalsRef.current,
        inventory: inventoryRef.current,
        hotbarItems: hotbarItemsRef.current,
      });
    }, 4000);
    return () => clearInterval(syncTimer);
  }, [joined, sendWs]);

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
        setAdminOpen(false);
        setSettingsOpen(false);
        setBagOpen((o) => !o);
      } else if (e.code === 'KeyN') {
        e.preventDefault();
        setBagOpen(false);
        setAlliesOpen(false);
        setAdminOpen(false);
        setSettingsOpen(false);
        setNotebookTab('build');
        setNotebookOpen((o) => !o);
      } else if (e.code === 'KeyG') {
        e.preventDefault();
        setBagOpen(false);
        setNotebookOpen(false);
        setAdminOpen(false);
        setSettingsOpen(false);
        setAlliesOpen((o) => !o);
      } else if (e.code === 'F9' && isAdminRef.current) {
        e.preventDefault();
        setBagOpen(false);
        setNotebookOpen(false);
        setAlliesOpen(false);
        setSettingsOpen(false);
        setAdminOpen((o) => {
          const next = !o;
          if (next) sendWs({ type: 'admin:list_users' });
          return next;
        });
      } else if (e.code === 'KeyT') {
        if (!bagOpen && !notebookOpen && !alliesOpen && !adminOpen && !settingsOpen) {
          e.preventDefault();
          setChatOpen(true);
        }
      } else if (e.code === 'Escape') {
        setBagOpen(false);
        setNotebookOpen(false);
        setAlliesOpen(false);
        setAdminOpen(false);
        setSettingsOpen(false);
        if (buildPreview) {
          setBuildPreview(null);
          engineRef.current?.setBuildPreview(null);
        }
      } else if (
        e.code === 'KeyF' &&
        !bagOpen &&
        !notebookOpen &&
        !alliesOpen &&
        !adminOpen &&
        !settingsOpen
      ) {
        if (equippedItem && ITEMS[equippedItem]?.consumable) {
          useConsumableRef.current(equippedItem);
        }
      } else if (
        e.code >= 'Digit1' &&
        e.code <= 'Digit5' &&
        !bagOpen &&
        !notebookOpen &&
        !alliesOpen &&
        !adminOpen &&
        !settingsOpen
      ) {
        const idx = Number(e.code.replace('Digit', '')) - 1;
        setHotbarIndex(idx);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    bagOpen,
    notebookOpen,
    alliesOpen,
    adminOpen,
    settingsOpen,
    chatOpen,
    buildPreview,
    equippedItem,
    sendWs,
  ]);

  const connectToRoom = useCallback(async () => {
    if (connecting) return;
    const cleanUser = username.trim();
    if (cleanUser.length < 3) {
      setAuthError('Enter a username (3–18 characters).');
      return;
    }
    if (password.length < 4) {
      setAuthError('Password must be at least 4 characters.');
      return;
    }

    setAuthError(null);
    setConnecting(true);

    let loginData: {
      token: string;
      userId: string;
      username: string;
      isAdmin: boolean;
      isNewOrClaimed: boolean;
    };

    try {
      const res = await fetch(serverApiUrl('/api/auth/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanUser, password }),
      });
      const body = (await res.json()) as {
        error?: string;
        token?: string;
        userId?: string;
        username?: string;
        isAdmin?: boolean;
        isNewOrClaimed?: boolean;
      };
      if (!res.ok || !body.token || !body.userId || !body.username) {
        setAuthError(body.error || 'Authentication failed.');
        setConnecting(false);
        return;
      }
      loginData = {
        token: body.token,
        userId: body.userId,
        username: body.username,
        isAdmin: Boolean(body.isAdmin),
        isNewOrClaimed: Boolean(body.isNewOrClaimed),
      };
    } catch {
      setAuthError('Unable to reach game server.');
      setConnecting(false);
      return;
    }

    authTokenRef.current = loginData.token;
    localStorage.setItem('cz_name', loginData.username);
    setUsername(loginData.username);
    setUserId(loginData.userId);
    setIsAdmin(loginData.isAdmin);
    setPassword('');

    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }

    const ws = new WebSocket(serverWebSocketUrl('/ws'));
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'join',
          token: authTokenRef.current,
          roomId: roomId.trim() || 'amazonia',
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

      if (msg.type === 'auth:error') {
        setAuthError(msg.message);
        setJoined(false);
        setConnecting(false);
        ws.close();
        return;
      }

      if (msg.type === 'world:init') {
        deathHandledRef.current = false;
        setDeathCause(null);
        setLocalPlayerId(msg.playerId);
        setUserId(msg.userId);
        setUsername(msg.username);
        setIsAdmin(msg.isAdmin);
        setRoomId(msg.roomId);
        setSeed(msg.seed);
        setWorldTime(msg.worldTime);
        setTimeFrozen(Boolean(msg.timeFrozen));
        setWeather(msg.weather);
        lastRecordedWeatherRef.current = msg.weather;
        setWeatherHistory([
          { weather: msg.weather, worldTime: msg.worldTime, timestamp: Date.now() },
        ]);
        setStructures(msg.structures);
        setBoats(msg.boats);
        setBoatSeatRole(null);
        setPlayers(msg.players);
        setChatMessages(msg.chatHistory);

        const nextProt: Partial<Record<ItemId, number>> = { ...msg.protectedCounts };
        const nextInv: Partial<Record<ItemId, number>> =
          msg.restoredFromSleeper && msg.savedInventory
            ? { ...msg.savedInventory }
            : { ...msg.protectedCounts };
        for (const [k, cnt] of Object.entries(nextProt) as Array<[ItemId, number]>) {
          if (cnt > 0) {
            nextInv[k] = Math.max(nextInv[k] ?? 0, cnt);
          }
        }
        for (const gift of msg.pendingGifts) {
          nextInv[gift.itemId] = Math.min(
            ITEMS[gift.itemId].maxStack,
            (nextInv[gift.itemId] ?? 0) + gift.count,
          );
          if (gift.keepOnDeath) {
            nextProt[gift.itemId] = (nextProt[gift.itemId] ?? 0) + gift.count;
          }
        }

        const nextHotbar: Array<ItemId | null> =
          msg.restoredFromSleeper && msg.savedHotbar
            ? msg.savedHotbar.map((id, idx) =>
                idx === 0 || !id || (nextInv[id] ?? 0) <= 0 ? null : id,
              )
            : [null, null, null, null, null];
        for (const [id, cnt] of Object.entries(nextInv) as Array<[ItemId, number]>) {
          if (cnt > 0 && ITEMS[id]?.equippable && !nextHotbar.includes(id)) {
            const freeIdx = nextHotbar.findIndex((slot, i) => i > 0 && slot === null);
            if (freeIdx > 0) nextHotbar[freeIdx] = id;
          }
        }

        setVitals(
          msg.restoredFromSleeper && msg.savedVitals ? msg.savedVitals : INITIAL_VITALS,
        );
        setGodMode(Boolean(msg.savedGodMode));
        setFlyMode(false);
        setProtectedCounts(nextProt);
        setInventory(nextInv);
        setHotbarItems(nextHotbar);
        setHotbarIndex(0);

        setJoined(true);
        setConnecting(false);
        engine?.initWorld(msg);
        if (msg.isAdmin) {
          ws.send(JSON.stringify({ type: 'admin:list_users' }));
        }
        if (msg.pendingGifts.length > 0) {
          showToast(`Delivered ${msg.pendingGifts.length} Admin gift(s) to your backpack!`);
        } else if (msg.restoredFromSleeper) {
          showToast('Woke up right where you logged off!');
        }
      } else if (msg.type === 'world:tick') {
        setWorldTime(msg.worldTime);
        setTimeFrozen(Boolean(msg.timeFrozen));
        setWeather(msg.weather);
        if (lastRecordedWeatherRef.current !== msg.weather) {
          lastRecordedWeatherRef.current = msg.weather;
          setWeatherHistory((prev) => [
            ...prev.slice(-7),
            { weather: msg.weather, worldTime: msg.worldTime, timestamp: Date.now() },
          ]);
        }
        setPlayers(msg.players);
        setBoats(msg.boats);
        engine?.syncTick(msg);
      } else if (msg.type === 'player:respawned') {
        deathHandledRef.current = false;
        setDeathCause(null);
        setBoatSeatRole(null);
        setVitals(INITIAL_VITALS);
        const keptInv: Partial<Record<ItemId, number>> = { ...msg.protectedCounts };
        setProtectedCounts(keptInv);
        setInventory(keptInv);
        setHotbarItems((prev) =>
          prev.map((id, idx) => (idx === 0 || !id || (keptInv[id] ?? 0) <= 0 ? null : id)),
        );
        setHotbarIndex(0);
        engine?.respawnAtPosition(msg.x, msg.y, msg.z);
        const hasKept = Object.values(keptInv).some((n) => (n ?? 0) > 0);
        showToast(
          hasKept
            ? 'Respawned on random mainland shore · Protected Admin gear kept!'
            : 'Respawned on random mainland shore with empty hands',
        );
      } else if (msg.type === 'player:teleported') {
        setBoatSeatRole(null);
        engine?.teleportTo(msg.x, msg.y, msg.z);
        showToast(msg.reason);
      } else if (msg.type === 'player:healed') {
        deathHandledRef.current = false;
        setDeathCause(null);
        engine?.setDead(false);
        setVitals({
          hp: 100,
          hydration: 100,
          protein: 100,
          carbs: 100,
          energy: 100,
          stamina: 100,
          muddy: false,
          laceration: 0,
          poisoning: 0,
        });
        showToast(`Fully healed by Admin ${msg.byAdmin}`);
      } else if (msg.type === 'player:godmode') {
        setGodMode(msg.enabled);
        engine?.setGodMode(msg.enabled);
        if (msg.enabled) {
          deathHandledRef.current = false;
          setDeathCause(null);
          engine?.setDead(false);
          setVitals({
            hp: 100,
            hydration: 100,
            protein: 100,
            carbs: 100,
            energy: 100,
            stamina: 100,
            muddy: false,
            laceration: 0,
            poisoning: 0,
          });
        }
        showToast(
          msg.enabled
            ? `Godmode enabled by ${msg.byAdmin}`
            : `Godmode disabled by ${msg.byAdmin}`,
        );
      } else if (msg.type === 'player:logged_out') {
        if (logoutTimerRef.current) {
          clearTimeout(logoutTimerRef.current);
          logoutTimerRef.current = null;
        }
        setJoined(false);
        setBoatSeatRole(null);
        setBagOpen(false);
        setNotebookOpen(false);
        setAlliesOpen(false);
        setAdminOpen(false);
        setSettingsOpen(false);
        setGodMode(false);
        setFlyMode(false);
        engine?.leaveWorld();
        showToast(msg.message);
        ws.close();
      } else if (msg.type === 'player:kicked') {
        setJoined(false);
        setBoatSeatRole(null);
        setAdminOpen(false);
        setSettingsOpen(false);
        setGodMode(false);
        setFlyMode(false);
        engine?.leaveWorld();
        setAuthError(msg.reason);
        ws.close();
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
      } else if (msg.type === 'boat:added') {
        setBoats((prev) => (prev.some((b) => b.id === msg.boat.id) ? prev : [...prev, msg.boat]));
        engine?.addOrUpdateBoat(msg.boat);
      } else if (msg.type === 'boat:updated') {
        setBoats((prev) => prev.map((b) => (b.id === msg.boat.id ? msg.boat : b)));
        engine?.addOrUpdateBoat(msg.boat);
      } else if (msg.type === 'boat:removed') {
        setBoats((prev) => prev.filter((b) => b.id !== msg.boatId));
        engine?.removeBoat(msg.boatId);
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
        if (godModeRef.current) return;
        engine?.sound.playHurt();
        const nextHp = Math.max(0, vitalsRef.current.hp - msg.damage);
        setVitals((v) => ({
          ...v,
          hp: Math.max(0, v.hp - msg.damage),
          laceration: Math.min(3, v.laceration + 1),
        }));
        if (nextHp <= 0) {
          triggerDeathRef.current(msg.cause);
        }
        showToast(`${msg.cause}! (-${msg.damage} HP · Bleeding)`);
      } else if (msg.type === 'chat:message') {
        setChatMessages((prev) =>
          prev.some((m) => m.id === msg.message.id) ? prev : [...prev.slice(-24), msg.message],
        );
      } else if (msg.type === 'admin:users') {
        setAdminUsers(msg.users);
      } else if (msg.type === 'admin:gift_received') {
        setInventory((prev) => ({
          ...prev,
          [msg.itemId]: Math.min(ITEMS[msg.itemId].maxStack, (prev[msg.itemId] ?? 0) + msg.count),
        }));
        if (msg.keepOnDeath) {
          setProtectedCounts((prev) => ({
            ...prev,
            [msg.itemId]: (prev[msg.itemId] ?? 0) + msg.count,
          }));
        }
        if (ITEMS[msg.itemId].equippable) {
          setHotbarItems((prev) => {
            if (prev.includes(msg.itemId)) return prev;
            const emptyIdx = prev.findIndex(
              (id, idx) => idx > 0 && (!id || (inventoryRef.current[id] ?? 0) <= 0),
            );
            if (emptyIdx < 0) return prev;
            const next = [...prev];
            next[emptyIdx] = msg.itemId;
            return next;
          });
        }
        showToast(
          `Admin ${msg.fromAdmin} granted ${msg.count}× ${ITEMS[msg.itemId].name}${
            msg.keepOnDeath ? ' (Keep on Death)' : ''
          }`,
        );
      } else if (msg.type === 'admin:role_updated') {
        setIsAdmin(msg.isAdmin);
        if (!msg.isAdmin) {
          setAdminOpen(false);
        } else {
          ws.send(JSON.stringify({ type: 'admin:list_users' }));
        }
        showToast(msg.message);
      } else if (msg.type === 'admin:notice') {
        showToast(msg.text);
      }
    };

    ws.onclose = () => {
      setConnecting(false);
    };
  }, [connecting, password, playerColor, roomId, showToast, username]);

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
  useConsumableRef.current = handleConsumeOrApply;

  const handleAssignSlot = (itemId: ItemId, slotIdx: number) => {
    setHotbarItems((prev) => {
      const next = [...prev];
      const existing = next.indexOf(itemId);
      if (existing > 0) next[existing] = null;
      next[slotIdx] = itemId;
      return next;
    });
    setHotbarIndex(slotIdx);
    showToast(`${ITEMS[itemId].name} pinned to Slot ${slotIdx + 1}`);
  };

  const cycleHotbarItem = () => {
    for (let step = 1; step <= 5; step++) {
      const nextIdx = (hotbarIndex + step) % 5;
      if (nextIdx === 0 || resolvedHotbarItems[nextIdx] !== null) {
        setHotbarIndex(nextIdx);
        const id = resolvedHotbarItems[nextIdx];
        showToast(id ? `Equipped ${ITEMS[id].name}` : 'Bare Hands');
        return;
      }
    }
    setHotbarIndex(0);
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

  const handleDeployBoatFromBag = () => {
    if ((inventory.wooden_boat ?? 0) <= 0) return;
    setBagOpen(false);
    const existingIdx = resolvedHotbarItems.indexOf('wooden_boat');
    if (existingIdx > 0) {
      setHotbarIndex(existingIdx);
    } else {
      const targetSlot =
        [1, 2, 3, 4].find((idx) => resolvedHotbarItems[idx] === null) ?? 1;
      handleAssignSlot('wooden_boat', targetSlot);
    }
    engineRef.current?.setBoatPreview(true);
    showToast('Aim at river or sea water & Click/Tap to launch Outrigger Canoe');
  };

  const handleAdminSpawnBoat = () => {
    const dirX = -Math.sin(playerPos.yaw);
    const dirZ = -Math.cos(playerPos.yaw);
    let sx = playerPos.x + dirX * 4.5;
    let sz = playerPos.z + dirZ * 4.5;
    for (let dist = 3; dist <= 18; dist += 1.5) {
      const tx = playerPos.x + dirX * dist;
      const tz = playerPos.z + dirZ * dist;
      if (getTerrainHeight(tx, tz, seed) <= WATER_LEVEL + 0.35) {
        sx = tx;
        sz = tz;
        break;
      }
    }
    sendWs({ type: 'admin:spawn_boat', x: sx, z: sz, yaw: playerPos.yaw });
  };

  const handleRespawn = () => {
    sendWs({ type: 'player:respawn' });
  };

  const handleLogout = () => {
    setSettingsOpen(false);
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      sendWs({
        type: 'player:logout',
        vitals: vitalsRef.current,
        inventory: inventoryRef.current,
        hotbarItems: hotbarItemsRef.current,
      });
      if (logoutTimerRef.current) clearTimeout(logoutTimerRef.current);
      logoutTimerRef.current = window.setTimeout(() => {
        setJoined(false);
        setBoatSeatRole(null);
        setAdminOpen(false);
        setGodMode(false);
        setFlyMode(false);
        engineRef.current?.leaveWorld();
        wsRef.current?.close();
      }, 900);
    } else {
      setJoined(false);
      setBoatSeatRole(null);
      setAdminOpen(false);
      setGodMode(false);
      setFlyMode(false);
      engineRef.current?.leaveWorld();
    }
  };

  const handleAdminSpawnWildlife = (kind: WildlifeKind) => {
    const dirX = -Math.sin(playerPos.yaw);
    const dirZ = -Math.cos(playerPos.yaw);
    sendWs({
      type: 'admin:spawn_wildlife',
      kind,
      x: playerPos.x + dirX * 7,
      z: playerPos.z + dirZ * 7,
    });
  };

  const handleToggleFly = () => {
    const next = !flyMode;
    setFlyMode(next);
    engineRef.current?.setFlyMode(next);
    showToast(next ? 'Admin Fly Mode ON (Space Up · C Down)' : 'Admin Fly Mode OFF');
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
                Explore an infinite tropical mainland continent online. Craft 2-player outrigger
                canoes to navigate rivers and coastlines, team up into Ally Tribes, build shelters &
                campfires, and survive together.
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void connectToRoom();
              }}
              className="space-y-4"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[#cad2c5]">
                    <User className="h-3.5 w-3.5 text-[#a3b18a]" />
                    <span>Survivor Username</span>
                  </label>
                  <input
                    type="text"
                    maxLength={18}
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value);
                      setAuthError(null);
                    }}
                    placeholder="misg2733 or username"
                    className="h-11 w-full rounded-xl border border-white/15 bg-[#132118] px-3.5 text-sm text-white outline-none focus:border-[#84a98c]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[#cad2c5]">
                    <Lock className="h-3.5 w-3.5 text-[#a3b18a]" />
                    <span>Account Password</span>
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      maxLength={64}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setAuthError(null);
                      }}
                      placeholder="Enter password"
                      className="h-11 w-full rounded-xl border border-white/15 bg-[#132118] pr-10 pl-3.5 text-sm text-white outline-none focus:border-[#84a98c]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute top-1/2 right-2.5 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[#9aa89b] hover:text-white"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </div>

              {authHint && !authError && (
                <div className="rounded-xl border border-[#84a98c]/35 bg-[#122218] px-3.5 py-2 text-xs text-[#b5c2b6]">
                  {authHint}
                </div>
              )}

              {authError && (
                <div className="rounded-xl border border-red-400/40 bg-red-500/15 px-3.5 py-2 text-xs font-medium text-red-200">
                  {authError}
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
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

                <div className="flex flex-col justify-end">
                  <span className="mb-1.5 text-xs font-medium text-[#cad2c5]">
                    Explorer Gear Color
                  </span>
                  <div className="flex h-11 items-center gap-2.5">
                    {SURVIVOR_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setPlayerColor(c)}
                        aria-label={`Select color ${c}`}
                        className={`h-7 w-7 rounded-full border-2 transition-transform ${
                          playerColor === c
                            ? 'scale-110 border-white'
                            : 'border-transparent opacity-75'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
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
                type="submit"
                disabled={connecting}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#e09f3e] text-sm font-bold text-[#0c140e] shadow-lg transition-colors hover:bg-[#f0b24f] disabled:opacity-60"
              >
                <Compass className="h-4 w-4" />
                <span>{connecting ? 'Authenticating & Entering...' : 'Sign In & Enter Jungle'}</span>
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
            </form>
          </div>
        </div>
      )}

      {/* IN-GAME HUD */}
      {joined && (
        <>
          {/* Top-Left: Wristwatch Vitals & Weather History */}
          <div className="pointer-events-none fixed top-3 left-3 z-20 flex flex-col gap-2">
            <div className="w-52 rounded-xl border border-white/15 bg-[#0a140e]/85 p-3 shadow-lg sm:w-64">
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setBagOpen(false);
                    setAlliesOpen(false);
                    setAdminOpen(false);
                    setSettingsOpen(false);
                    setNotebookTab('map');
                    setNotebookOpen(true);
                  }}
                  title="Open Radar Map & Weather Log"
                  className="pointer-events-auto font-mono-tabular flex items-center gap-1.5 rounded-md px-1 py-0.5 font-semibold text-[#eceae2] transition-colors hover:bg-white/10"
                >
                  {weather === 'rain' ? (
                    <CloudRain className="h-3.5 w-3.5 text-[#4cc9f0]" />
                  ) : weather === 'overcast' ? (
                    <Cloud className="h-3.5 w-3.5 text-[#a5b4b8]" />
                  ) : (
                    <Sun className="h-3.5 w-3.5 text-[#ffd166]" />
                  )}
                  <span>{formatClock(worldTime)}</span>
                  <span className="text-[#8a998c]">·</span>
                  <span className="capitalize text-[#b5c2b6]">{weather}</span>
                </button>
                <span className="font-mono-tabular text-[11px] text-[#9aa89b]">
                  HP {Math.round(vitals.hp)}
                </span>
              </div>

              {weatherHistory.length > 1 && (
                <div className="font-mono-tabular mb-2 flex items-center gap-1 truncate text-[10px] text-[#8fa193]">
                  <span className="text-[#6e8072]">Log:</span>
                  {weatherHistory.slice(-3).map((entry, idx, arr) => (
                    <span key={`${entry.timestamp}_${idx}`} className="capitalize">
                      {entry.weather} {formatClock(entry.worldTime)}
                      {idx < arr.length - 1 ? ' → ' : ''}
                    </span>
                  ))}
                </div>
              )}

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

          {/* Top-Right: User ID, Compass, Minimap & Toolbar */}
          <div className="pointer-events-auto fixed top-3 right-3 z-20 flex flex-col items-end gap-2">
            <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-[#0a140e]/85 px-3 py-2 text-xs shadow-lg">
              {userId && (
                <>
                  <span className="font-mono-tabular font-bold text-[#ffd166]">{userId}</span>
                  {isAdmin && (
                    <span className="rounded bg-[#e09f3e]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#ffd166]">
                      ADMIN
                    </span>
                  )}
                  {godMode && (
                    <span className="rounded bg-[#51cf66]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#8ce99a]">
                      GOD
                    </span>
                  )}
                  {flyMode && (
                    <span className="rounded bg-[#4cc9f0]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#a5f3fc]">
                      FLY
                    </span>
                  )}
                  <span className="text-[#8a998c]">·</span>
                </>
              )}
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
              {settings.showFps && (
                <>
                  <span className="text-[#8a998c]">·</span>
                  <span className="font-mono-tabular font-bold text-[#69db7c]">{fps} FPS</span>
                </>
              )}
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

              <button
                type="button"
                onClick={() => {
                  setBagOpen(false);
                  setNotebookOpen(false);
                  setAlliesOpen(false);
                  setAdminOpen(false);
                  setSettingsOpen(true);
                }}
                aria-label="Open Settings"
                title="Settings & Log Out"
                className="flex min-h-[40px] min-w-[40px] items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-[#0a140e]/85 px-2.5 text-xs font-medium text-[#eceae2] hover:bg-[#15241b]"
              >
                <Settings className="h-4 w-4 text-[#a3b18a]" />
                <span className="hidden sm:inline">Settings</span>
              </button>

              {!touchMode && (
                <>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setBagOpen(false);
                        setNotebookOpen(false);
                        setAlliesOpen(false);
                        setSettingsOpen(false);
                        sendWs({ type: 'admin:list_users' });
                        setAdminOpen(true);
                      }}
                      className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#e09f3e]/50 bg-[#1a2415]/90 px-3 text-xs font-bold text-[#ffd166] hover:bg-[#24331d]"
                    >
                      <Shield className="h-4 w-4" />
                      <span>Admin [F9]</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setBagOpen(false);
                      setNotebookOpen(false);
                      setAdminOpen(false);
                      setSettingsOpen(false);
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
                      setAdminOpen(false);
                      setSettingsOpen(false);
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
                      setAdminOpen(false);
                      setSettingsOpen(false);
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
              title="Click to open Full Mainland Radar"
              className="hidden overflow-hidden rounded-xl border border-white/20 shadow-lg sm:block"
            >
              <canvas ref={miniMapCanvasRef} width={96} height={96} className="block" />
            </button>
          </div>

          {/* Boat Riding Status Banner */}
          {boatSeatRole && !bagOpen && !notebookOpen && !alliesOpen && !adminOpen && !deathCause && (
            <div className="pointer-events-auto fixed top-16 left-1/2 z-20 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-[#d4a373]/60 bg-[#1a150e]/92 px-3.5 py-2 text-xs shadow-xl">
              <Sailboat className="h-4 w-4 shrink-0 text-[#d4a373]" />
              <span className="font-semibold text-[#f3e8d8]">
                {boatSeatRole === 'driver'
                  ? 'Helm Seat · W/S Paddle · A/D Steer · E Exit'
                  : 'Passenger Seat · Riding Along · E Exit'}
              </span>
              <button
                type="button"
                onClick={() => engineRef.current?.exitBoat()}
                className="flex min-h-[30px] items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 text-[11px] font-bold text-white hover:bg-white/20"
              >
                <LogOut className="h-3 w-3" />
                <span>Exit</span>
              </button>
            </div>
          )}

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
          {!bagOpen && !notebookOpen && !alliesOpen && !adminOpen && !settingsOpen && !deathCause && (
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

          {/* Team Chat — positioned safely below Vitals on Touch/iPad so it never overlaps Sprint or Joystick */}
          {touchMode ? (
            <>
              {chatMessages.length > 0 && !chatOpen && (
                <div className="pointer-events-none fixed top-[210px] left-3 z-20 w-56 space-y-1 rounded-xl border border-white/10 bg-[#0a140e]/75 p-2 text-[11px] sm:w-64">
                  {chatMessages.slice(-3).map((m) => (
                    <div key={m.id} className="leading-snug text-[#dad7cd]">
                      <span className="font-semibold" style={{ color: m.senderColor }}>
                        {m.senderName}:{' '}
                      </span>
                      <span>{m.text}</span>
                    </div>
                  ))}
                </div>
              )}
              {chatOpen && (
                <form
                  onSubmit={handleSendChat}
                  className="pointer-events-auto fixed top-16 left-1/2 z-40 flex w-[min(92vw,26rem)] -translate-x-1/2 items-center gap-1.5 rounded-xl border border-white/20 bg-[#0c1610]/95 p-2 shadow-2xl"
                >
                  <input
                    autoFocus
                    type="text"
                    maxLength={180}
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Message survivors..."
                    className="h-10 flex-1 rounded-lg border border-white/15 bg-[#132118] px-3 text-sm text-white outline-none focus:border-[#84a98c]"
                  />
                  <button
                    type="submit"
                    aria-label="Send Chat"
                    className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#588157] text-white"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setChatOpen(false)}
                    aria-label="Close Chat"
                    className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-[#dad7cd]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </form>
              )}
            </>
          ) : (
            <div className="pointer-events-auto fixed bottom-24 left-3 z-20 flex w-72 flex-col gap-1.5">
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
          )}

          {/* Bottom-Center Hotbar (z-30 so always clickable/tappable above MobileControls look-pad) */}
          <div className="pointer-events-auto fixed bottom-2.5 left-1/2 z-30 flex -translate-x-1/2 flex-col items-center gap-1.5">
            {!touchMode &&
              !pointerLocked &&
              !bagOpen &&
              !notebookOpen &&
              !alliesOpen &&
              !adminOpen &&
              !settingsOpen && (
              <div className="rounded-lg border border-white/10 bg-[#0a140e]/85 px-3 py-1 text-[11px] text-[#b5c2b6]">
                Click jungle to aim · WASD Move · E Use/Invite · F Consume · G Allies · B Bag · N Build/Map
                {isAdmin ? ' · F9 Admin' : ''}
              </div>
            )}
            {equippedItem && ITEMS[equippedItem]?.consumable && (
              <button
                type="button"
                onClick={() => handleConsumeOrApply(equippedItem)}
                className="rounded-lg border border-[#69db7c]/60 bg-[#1a3c25]/95 px-3.5 py-1 text-xs font-bold text-[#b2f2bb] shadow-md hover:bg-[#245233]"
              >
                Tap / Click / [F] to {ITEMS[equippedItem].category === 'medicine' ? 'Apply' : 'Consume'}{' '}
                {ITEMS[equippedItem].name}
              </button>
            )}
            <div className="flex items-center gap-1.5 rounded-2xl border border-white/15 bg-[#0a140e]/92 p-1.5 shadow-2xl">
              {resolvedHotbarItems.map((itemId, idx) => {
                const active = hotbarIndex === idx;
                const count = itemId ? inventory[itemId] ?? 0 : null;
                const label = idx === 0 ? 'Hands' : itemId ? ITEMS[itemId].name.split(' ').pop() : 'Empty';
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setHotbarIndex(idx);
                      if (active && itemId && ITEMS[itemId]?.consumable) {
                        handleConsumeOrApply(itemId);
                      }
                    }}
                    className={`flex min-h-[52px] min-w-[58px] flex-col items-center justify-center gap-0.5 rounded-xl border px-2 py-1 text-[11px] transition-colors active:scale-95 sm:min-w-[74px] sm:px-2.5 ${
                      active
                        ? 'border-[#e09f3e] bg-[#e09f3e]/25 text-[#ffd166]'
                        : 'border-white/10 bg-white/5 text-[#cad2c5] hover:bg-white/10'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between px-0.5">
                      <span className="font-mono-tabular text-[10px] opacity-70">{idx + 1}</span>
                      {count !== null && count > 0 && (
                        <span className="font-mono-tabular text-[10px] font-bold text-[#a3b18a]">
                          {count}
                        </span>
                      )}
                    </div>
                    <ItemIcon itemId={itemId} className="h-4 w-4" />
                    <span className="max-w-[58px] truncate text-[10px] font-semibold">
                      {label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mobile Touch Controls */}
          {touchMode &&
            !bagOpen &&
            !notebookOpen &&
            !alliesOpen &&
            !adminOpen &&
            !settingsOpen &&
            !deathCause && (
              <MobileControls
                target={target}
                equippedItem={equippedItem}
                hasBuildPreview={Boolean(buildPreview)}
                boatSeatRole={boatSeatRole}
                isAdmin={isAdmin}
                onMoveVector={(x, y, s) => engineRef.current?.setTouchMove(x, y, s)}
                onLookDelta={(dx, dy) => engineRef.current?.addLookDelta(dx, dy)}
                onPrimaryAction={() => engineRef.current?.triggerPrimaryAction()}
                onInteract={() => engineRef.current?.triggerInteract()}
                onExitBoat={() => engineRef.current?.exitBoat()}
                onCycleItem={cycleHotbarItem}
                onJump={() => engineRef.current?.triggerJump()}
                onOpenChat={() => setChatOpen(true)}
                onOpenSettings={() => {
                  setBagOpen(false);
                  setNotebookOpen(false);
                  setAlliesOpen(false);
                  setAdminOpen(false);
                  setSettingsOpen(true);
                }}
                onOpenBag={() => {
                  setNotebookOpen(false);
                  setAlliesOpen(false);
                  setAdminOpen(false);
                  setSettingsOpen(false);
                  setBagOpen(true);
                }}
                onOpenNotebook={() => {
                  setBagOpen(false);
                  setAlliesOpen(false);
                  setAdminOpen(false);
                  setSettingsOpen(false);
                  setNotebookTab('build');
                  setNotebookOpen(true);
                }}
                onOpenAllies={() => {
                  setBagOpen(false);
                  setNotebookOpen(false);
                  setAdminOpen(false);
                  setSettingsOpen(false);
                  setAlliesOpen(true);
                }}
                onOpenAdmin={() => {
                  setBagOpen(false);
                  setNotebookOpen(false);
                  setAlliesOpen(false);
                  setSettingsOpen(false);
                  sendWs({ type: 'admin:list_users' });
                  setAdminOpen(true);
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
              protectedCounts={protectedCounts}
              vitals={vitals}
              hotbarItems={resolvedHotbarItems}
              activeHotbarIndex={hotbarIndex}
              onClose={() => setBagOpen(false)}
              onUseOrConsume={handleConsumeOrApply}
              onAssignSlot={handleAssignSlot}
              onDropItem={handleDropItem}
              onCraft={handleCraft}
              onDeployBoat={handleDeployBoatFromBag}
            />
          )}

          {notebookOpen && (
            <NotebookModal
              seed={seed}
              playerPos={playerPos}
              inventory={inventory}
              vitals={vitals}
              structures={structures}
              boats={boats}
              players={players}
              localPlayerId={localPlayerId}
              weather={weather}
              worldTime={worldTime}
              weatherHistory={weatherHistory}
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

          {settingsOpen && (
            <SettingsModal
              username={username}
              userId={userId}
              roomId={roomId}
              settings={settings}
              touchMode={touchMode}
              muted={muted}
              onChangeSettings={setSettings}
              onToggleTouchMode={() => setTouchMode((v) => !v)}
              onToggleMute={toggleMute}
              onLogout={handleLogout}
              onClose={() => setSettingsOpen(false)}
            />
          )}

          {isAdmin && adminOpen && (
            <AdminModal
              currentUserId={userId}
              currentUsername={username}
              users={adminUsers}
              worldTime={worldTime}
              timeFrozen={timeFrozen}
              weather={weather}
              godModeEnabled={godMode}
              flyModeEnabled={flyMode}
              playerPos={playerPos}
              onClose={() => setAdminOpen(false)}
              onRefreshUsers={() => sendWs({ type: 'admin:list_users' })}
              onSetRole={(targetUserId, nextAdmin) =>
                sendWs({ type: 'admin:set_role', targetUserId, isAdmin: nextAdmin })
              }
              onGiveItem={(targetUserId, itemId, count, keepOnDeath) =>
                sendWs({ type: 'admin:give_item', targetUserId, itemId, count, keepOnDeath })
              }
              onSetTime={(hour) => sendWs({ type: 'admin:set_time', hour })}
              onFreezeTime={(locked) => sendWs({ type: 'admin:freeze_time', locked })}
              onSetWeather={(nextWeather) =>
                sendWs({ type: 'admin:set_weather', weather: nextWeather })
              }
              onBroadcast={(text) => sendWs({ type: 'admin:broadcast', text })}
              onHealUser={(targetUserId) => sendWs({ type: 'admin:heal_user', targetUserId })}
              onHealAll={() => sendWs({ type: 'admin:heal_all' })}
              onToggleGodmode={(targetUserId, enabled) =>
                sendWs({ type: 'admin:toggle_godmode', targetUserId, enabled })
              }
              onToggleFly={handleToggleFly}
              onKillUser={(targetUserId) => sendWs({ type: 'admin:kill_user', targetUserId })}
              onTeleport={(mode, targetUserId) =>
                sendWs({ type: 'admin:teleport', mode, targetUserId })
              }
              onTeleportCoords={(x, z) => sendWs({ type: 'admin:teleport_coords', x, z })}
              onSpawnBoat={handleAdminSpawnBoat}
              onClearBoats={() => sendWs({ type: 'admin:clear_boats' })}
              onSpawnWildlife={handleAdminSpawnWildlife}
              onClearWildlife={() => sendWs({ type: 'admin:clear_wildlife' })}
              onKickUser={(targetUserId) => sendWs({ type: 'admin:kick_user', targetUserId })}
            />
          )}

          {/* Death / Respawn Modal */}
          {deathCause && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
              <div className="w-full max-w-md rounded-2xl border border-red-400/30 bg-[#140d0d] p-6 text-center shadow-2xl">
                <Flame className="mx-auto h-10 w-10 text-[#e07a5f]" />
                <h2 className="font-display mt-3 text-2xl font-bold text-white">You Perished</h2>
                <p className="mt-1 text-sm text-[#cfa9a5]">{deathCause}</p>
                <p className="mt-2 text-xs text-[#9e8280]">
                  Unprotected gear was dropped at your death site. You will respawn on a random
                  mainland shore.
                </p>
                <button
                  type="button"
                  onClick={handleRespawn}
                  className="mt-5 h-12 w-full rounded-xl bg-[#e09f3e] text-sm font-bold text-[#0c140e] hover:bg-[#f0b24f]"
                >
                  Respawn on Mainland Shore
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
