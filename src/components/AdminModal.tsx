import React, { useMemo, useState } from 'react';
import {
  Cloud,
  CloudRain,
  Clock,
  Feather,
  Gift,
  Globe,
  HeartPulse,
  Lock,
  MapPin,
  Megaphone,
  Moon,
  Navigation,
  PackagePlus,
  RefreshCw,
  Sailboat,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Skull,
  Sparkles,
  Sun,
  Trash2,
  Unlock,
  UserCog,
  UserMinus,
  UserPlus,
  X,
  Zap,
} from 'lucide-react';
import {
  AdminUserSummary,
  ITEMS,
  ItemId,
  WeatherType,
  WildlifeKind,
} from '../shared/survivalTypes';
import { ItemIcon } from './ItemIcon';

interface AdminModalProps {
  currentUserId: string;
  currentUsername: string;
  users: AdminUserSummary[];
  worldTime: number;
  timeFrozen: boolean;
  weather: WeatherType;
  godModeEnabled: boolean;
  flyModeEnabled: boolean;
  playerPos: { x: number; z: number };
  onClose: () => void;
  onRefreshUsers: () => void;
  onSetRole: (targetUserId: string, isAdmin: boolean) => void;
  onGiveItem: (
    targetUserId: string,
    itemId: ItemId,
    count: number,
    keepOnDeath: boolean,
  ) => void;
  onSetTime: (hour: number) => void;
  onFreezeTime: (locked: boolean) => void;
  onSetWeather: (weather: WeatherType) => void;
  onBroadcast: (text: string) => void;
  onHealUser: (targetUserId: string) => void;
  onHealAll: () => void;
  onToggleGodmode: (targetUserId: string, enabled: boolean) => void;
  onToggleFly: () => void;
  onKillUser: (targetUserId: string) => void;
  onTeleport: (mode: 'to_user' | 'summon_user', targetUserId: string) => void;
  onTeleportCoords: (x: number, z: number) => void;
  onSpawnBoat: () => void;
  onClearBoats: () => void;
  onSpawnWildlife: (kind: WildlifeKind) => void;
  onClearWildlife: () => void;
  onKickUser: (targetUserId: string) => void;
}

const ALL_ITEMS = Object.values(ITEMS);

function formatClock(hours: number): string {
  const h = Math.floor(hours) % 24;
  const m = Math.floor((hours - Math.floor(hours)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export const AdminModal: React.FC<AdminModalProps> = ({
  currentUserId,
  currentUsername,
  users,
  worldTime,
  timeFrozen,
  weather,
  godModeEnabled,
  flyModeEnabled,
  playerPos,
  onClose,
  onRefreshUsers,
  onSetRole,
  onGiveItem,
  onSetTime,
  onFreezeTime,
  onSetWeather,
  onBroadcast,
  onHealUser,
  onHealAll,
  onToggleGodmode,
  onToggleFly,
  onKillUser,
  onTeleport,
  onTeleportCoords,
  onSpawnBoat,
  onClearBoats,
  onSpawnWildlife,
  onClearWildlife,
  onKickUser,
}) => {
  const [tab, setTab] = useState<'users' | 'give' | 'powers' | 'world'>('users');
  const [search, setSearch] = useState('');
  const [roleTargetInput, setRoleTargetInput] = useState('');
  const [targetInput, setTargetInput] = useState(currentUserId);
  const [selectedItem, setSelectedItem] = useState<ItemId>('stone_axe');
  const [quantity, setQuantity] = useState<number>(1);
  const [keepOnDeath, setKeepOnDeath] = useState<boolean>(true);
  const [broadcastText, setBroadcastText] = useState('');
  const [tpX, setTpX] = useState<string>(String(Math.round(playerPos.x)));
  const [tpZ, setTpZ] = useState<string>(String(Math.round(playerPos.z)));

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) => u.userId.toLowerCase().includes(q) || u.username.toLowerCase().includes(q),
    );
  }, [users, search]);

  const handleOpenGiveForUser = (userId: string) => {
    setTargetInput(userId);
    setTab('give');
  };

  const handleSendItem = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedTarget = targetInput.trim();
    if (!cleanedTarget) return;
    const clampedQty = Math.max(1, Math.min(99, Math.floor(quantity) || 1));
    onGiveItem(cleanedTarget, selectedItem, clampedQty, keepOnDeath);
  };

  const handleSendBroadcast = (e: React.FormEvent) => {
    e.preventDefault();
    const msg = broadcastText.trim();
    if (!msg) return;
    onBroadcast(msg);
    setBroadcastText('');
  };

  const handleTeleportCoordsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nx = Number(tpX);
    const nz = Number(tpZ);
    if (!Number.isFinite(nx) || !Number.isFinite(nz)) return;
    onTeleportCoords(nx, nz);
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-3 sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#e09f3e]/35 bg-[#0c1510] text-[#eceae2] shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#101c15] px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#e09f3e]/40 bg-[#1c281b] text-[#ffd166]">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-bold tracking-tight text-white">
                  Admin Command Console
                </h2>
                <span className="font-mono-tabular rounded bg-[#e09f3e]/20 px-2 py-0.5 text-[11px] font-bold text-[#ffd166]">
                  {currentUserId}
                </span>
                {godModeEnabled && (
                  <span className="rounded bg-[#51cf66]/20 px-2 py-0.5 text-[10px] font-bold text-[#8ce99a]">
                    GODMODE
                  </span>
                )}
                {flyModeEnabled && (
                  <span className="rounded bg-[#4cc9f0]/20 px-2 py-0.5 text-[10px] font-bold text-[#99e9f2]">
                    FLY
                  </span>
                )}
              </div>
              <p className="text-xs text-[#9aa89b]">
                Signed in as <strong className="text-[#eceae2]">{currentUsername}</strong> · Manage
                admins, godmode, flight, items, wildlife &amp; world
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRefreshUsers}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-[#dad7cd] hover:bg-white/10"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Admin Console"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-white/15 bg-white/5 text-[#dad7cd] hover:bg-white/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-[#0a120d] px-4 py-2.5 sm:px-5">
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 text-xs font-bold transition-colors ${
              tab === 'users'
                ? 'bg-[#e09f3e] text-[#0c140e]'
                : 'border border-white/10 bg-[#132018] text-[#cad2c5] hover:bg-[#1a2b21]'
            }`}
          >
            <UserCog className="h-4 w-4" />
            <span>Players &amp; Admins ({users.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('give')}
            className={`flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 text-xs font-bold transition-colors ${
              tab === 'give'
                ? 'bg-[#e09f3e] text-[#0c140e]'
                : 'border border-white/10 bg-[#132018] text-[#cad2c5] hover:bg-[#1a2b21]'
            }`}
          >
            <PackagePlus className="h-4 w-4" />
            <span>Give Item</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('powers')}
            className={`flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 text-xs font-bold transition-colors ${
              tab === 'powers'
                ? 'bg-[#e09f3e] text-[#0c140e]'
                : 'border border-white/10 bg-[#132018] text-[#cad2c5] hover:bg-[#1a2b21]'
            }`}
          >
            <Sparkles className="h-4 w-4" />
            <span>Admin Powers</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('world')}
            className={`flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 text-xs font-bold transition-colors ${
              tab === 'world'
                ? 'bg-[#e09f3e] text-[#0c140e]'
                : 'border border-white/10 bg-[#132018] text-[#cad2c5] hover:bg-[#1a2b21]'
            }`}
          >
            <Globe className="h-4 w-4" />
            <span>World &amp; Server</span>
          </button>
        </div>

        {/* Body */}
        <div className="survival-scroll flex-1 overflow-y-auto p-4 sm:p-5">
          {tab === 'users' && (
            <div className="space-y-3">
              {/* Quick Grant / Revoke Admin by Username or ID */}
              <div className="rounded-xl border border-[#e09f3e]/30 bg-[#121e17] p-3.5">
                <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#ffd166]">
                  <ShieldCheck className="h-4 w-4" />
                  <span>Quick Grant or Revoke Admin</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={roleTargetInput}
                    onChange={(e) => setRoleTargetInput(e.target.value)}
                    placeholder="Type User ID (CZ-1002) or Username..."
                    className="h-10 min-w-[200px] flex-1 rounded-xl border border-white/15 bg-[#0c1510] px-3 text-xs text-white outline-none focus:border-[#e09f3e]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const t = roleTargetInput.trim();
                      if (t) onSetRole(t, true);
                    }}
                    className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#588157] px-3.5 text-xs font-bold text-white hover:bg-[#6a9968]"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    <span>Give Admin</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const t = roleTargetInput.trim();
                      if (t) onSetRole(t, false);
                    }}
                    className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-red-400/35 bg-red-500/15 px-3.5 text-xs font-bold text-red-200 hover:bg-red-500/25"
                  >
                    <ShieldAlert className="h-4 w-4" />
                    <span>Remove Admin</span>
                  </button>
                </div>
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#8a998c]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by User ID (e.g. CZ-1002) or Username..."
                  className="h-11 w-full rounded-xl border border-white/15 bg-[#132018] pr-3.5 pl-10 text-sm text-white outline-none focus:border-[#e09f3e]"
                />
              </div>

              {filteredUsers.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-[#121e17] p-6 text-center text-sm text-[#8a998c]">
                  No accounts match your search.
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredUsers.map((u) => {
                    const isPrimary = u.username.toLowerCase() === 'misg2733';
                    const isSelf = u.userId === currentUserId;
                    return (
                      <div
                        key={u.userId}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#121e17] p-3.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono-tabular rounded bg-white/10 px-2 py-0.5 text-xs font-bold text-[#ffd166]">
                              {u.userId}
                            </span>
                            <span className="truncate font-semibold text-white">{u.username}</span>
                            {u.isAdmin ? (
                              <span className="flex items-center gap-1 rounded bg-[#e09f3e]/20 px-2 py-0.5 text-[11px] font-bold text-[#ffd166]">
                                <ShieldCheck className="h-3.5 w-3.5" />
                                <span>{isPrimary ? 'Primary Admin' : 'Admin'}</span>
                              </span>
                            ) : (
                              <span className="rounded bg-white/5 px-2 py-0.5 text-[11px] text-[#9aa89b]">
                                Survivor
                              </span>
                            )}
                            {u.godMode && (
                              <span className="flex items-center gap-1 rounded bg-[#51cf66]/20 px-2 py-0.5 text-[11px] font-bold text-[#8ce99a]">
                                <Zap className="h-3 w-3" />
                                <span>GOD</span>
                              </span>
                            )}
                            <span
                              className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                                u.online
                                  ? 'bg-[#51cf66]/15 text-[#8ce99a]'
                                  : u.isSleeping
                                    ? 'bg-[#4cc9f0]/15 text-[#99e9f2]'
                                    : 'bg-white/5 text-[#7a877b]'
                              }`}
                            >
                              {u.online
                                ? `Online · ${u.roomId || 'amazonia'}`
                                : u.isSleeping
                                  ? `Sleeping · ${u.roomId || 'amazonia'}`
                                  : 'Offline'}
                            </span>
                          </div>
                          {(u.online || u.isSleeping) && u.hp !== undefined && (
                            <div className="font-mono-tabular mt-1 text-[11px] text-[#9aa89b]">
                              HP {u.hp}% · Coords ({u.x}, {u.z})
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenGiveForUser(u.userId)}
                            className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 text-xs font-semibold text-[#eceae2] hover:bg-white/10"
                          >
                            <Gift className="h-3.5 w-3.5 text-[#ffd166]" />
                            <span>Give</span>
                          </button>

                          {u.online && (
                            <>
                              <button
                                type="button"
                                onClick={() => onHealUser(u.userId)}
                                className="flex min-h-[36px] items-center gap-1 rounded-lg border border-[#51cf66]/35 bg-[#51cf66]/15 px-2.5 text-xs font-semibold text-[#b2f2bb] hover:bg-[#51cf66]/25"
                              >
                                <HeartPulse className="h-3.5 w-3.5" />
                                <span>Heal</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => onToggleGodmode(u.userId, !u.godMode)}
                                className={`flex min-h-[36px] items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold ${
                                  u.godMode
                                    ? 'border-[#ffd166]/60 bg-[#ffd166]/20 text-[#ffe8a3]'
                                    : 'border-white/15 bg-white/5 text-[#dad7cd] hover:bg-white/10'
                                }`}
                              >
                                <Zap className="h-3.5 w-3.5" />
                                <span>{u.godMode ? 'God Off' : 'God On'}</span>
                              </button>

                              {!isSelf && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => onTeleport('to_user', u.userId)}
                                    className="flex min-h-[36px] items-center gap-1 rounded-lg border border-[#4cc9f0]/35 bg-[#4cc9f0]/15 px-2.5 text-xs font-semibold text-[#a5f3fc] hover:bg-[#4cc9f0]/25"
                                  >
                                    <Navigation className="h-3.5 w-3.5" />
                                    <span>TP To</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => onTeleport('summon_user', u.userId)}
                                    className="flex min-h-[36px] items-center gap-1 rounded-lg border border-[#ffd166]/35 bg-[#ffd166]/15 px-2.5 text-xs font-semibold text-[#ffe8a3] hover:bg-[#ffd166]/25"
                                  >
                                    <UserPlus className="h-3.5 w-3.5" />
                                    <span>Summon</span>
                                  </button>

                                  {!isPrimary && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => onKillUser(u.userId)}
                                        className="flex min-h-[36px] items-center gap-1 rounded-lg border border-red-400/35 bg-red-500/15 px-2.5 text-xs font-semibold text-red-200 hover:bg-red-500/25"
                                      >
                                        <Skull className="h-3.5 w-3.5" />
                                        <span>Slay</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => onKickUser(u.userId)}
                                        className="flex min-h-[36px] items-center gap-1 rounded-lg border border-red-400/35 bg-red-500/15 px-2.5 text-xs font-semibold text-red-200 hover:bg-red-500/25"
                                      >
                                        <UserMinus className="h-3.5 w-3.5" />
                                        <span>Kick</span>
                                      </button>
                                    </>
                                  )}
                                </>
                              )}
                            </>
                          )}

                          {isPrimary ? (
                            <span className="flex min-h-[36px] items-center rounded-lg border border-white/10 bg-white/5 px-2.5 text-[11px] font-semibold text-[#8a998c]">
                              Protected
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onSetRole(u.userId, !u.isAdmin)}
                              className={`flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-bold transition-colors ${
                                u.isAdmin
                                  ? 'border border-red-400/35 bg-red-500/15 text-red-200 hover:bg-red-500/25'
                                  : 'bg-[#588157] text-white hover:bg-[#6a9968]'
                              }`}
                            >
                              {u.isAdmin ? (
                                <>
                                  <ShieldAlert className="h-3.5 w-3.5" />
                                  <span>Revoke</span>
                                </>
                              ) : (
                                <>
                                  <ShieldCheck className="h-3.5 w-3.5" />
                                  <span>Make Admin</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'give' && (
            <form onSubmit={handleSendItem} className="space-y-4">
              <div className="grid gap-3 rounded-xl border border-white/10 bg-[#121e17] p-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#cad2c5]">
                    Select Survivor
                  </label>
                  <select
                    value={users.some((u) => u.userId === targetInput) ? targetInput : ''}
                    onChange={(e) => {
                      if (e.target.value) setTargetInput(e.target.value);
                    }}
                    className="h-11 w-full rounded-xl border border-white/15 bg-[#0c1510] px-3 text-sm text-white outline-none focus:border-[#e09f3e]"
                  >
                    <option value="">Choose from account list...</option>
                    {users.map((u) => (
                      <option key={u.userId} value={u.userId}>
                        {u.userId} · {u.username} ({u.online ? 'Online' : u.isSleeping ? 'Sleeping' : 'Offline'})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#cad2c5]">
                    Or Type User ID / Username
                  </label>
                  <input
                    type="text"
                    value={targetInput}
                    onChange={(e) => setTargetInput(e.target.value)}
                    placeholder="CZ-1001 or username"
                    className="font-mono-tabular h-11 w-full rounded-xl border border-white/15 bg-[#0c1510] px-3.5 text-sm text-white outline-none focus:border-[#e09f3e]"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#121e17] p-4">
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#9aa89b]">
                    Select Item to Grant
                  </span>
                  <span className="text-xs font-bold text-[#ffd166]">
                    {ITEMS[selectedItem].name}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-6">
                  {ALL_ITEMS.map((item) => {
                    const active = selectedItem === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedItem(item.id)}
                        className={`flex min-h-[68px] flex-col items-center justify-center gap-1.5 rounded-xl border p-2 text-center transition-colors ${
                          active
                            ? 'border-[#e09f3e] bg-[#e09f3e]/20 text-white'
                            : 'border-white/10 bg-[#0c1510] text-[#b5c2b6] hover:border-white/25'
                        }`}
                      >
                        <ItemIcon itemId={item.id} className="h-5 w-5" />
                        <span className="line-clamp-1 w-full text-[11px] font-medium">
                          {item.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid gap-3 rounded-xl border border-white/10 bg-[#121e17] p-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#cad2c5]">
                    Quantity
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={quantity}
                      onChange={(e) => setQuantity(Number(e.target.value))}
                      className="font-mono-tabular h-11 w-24 rounded-xl border border-white/15 bg-[#0c1510] px-3 text-sm font-bold text-white outline-none focus:border-[#e09f3e]"
                    />
                    {[1, 5, 10, 25].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setQuantity(preset)}
                        className={`font-mono-tabular h-11 min-w-[44px] rounded-xl border px-2.5 text-xs font-bold ${
                          quantity === preset
                            ? 'border-[#e09f3e] bg-[#e09f3e] text-[#0c140e]'
                            : 'border-white/15 bg-[#0c1510] text-[#dad7cd] hover:bg-white/10'
                        }`}
                      >
                        ×{preset}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#cad2c5]">
                    Keep on Death (No Drop When Die)
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setKeepOnDeath(true)}
                      className={`flex h-11 items-center justify-center gap-1.5 rounded-xl border text-xs font-bold transition-colors ${
                        keepOnDeath
                          ? 'border-[#51cf66] bg-[#51cf66]/20 text-[#b2f2bb]'
                          : 'border-white/15 bg-[#0c1510] text-[#9aa89b] hover:bg-white/5'
                      }`}
                    >
                      <ShieldCheck className="h-4 w-4" />
                      <span>TRUE · Keep</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setKeepOnDeath(false)}
                      className={`flex h-11 items-center justify-center gap-1.5 rounded-xl border text-xs font-bold transition-colors ${
                        !keepOnDeath
                          ? 'border-[#e07a5f] bg-[#e07a5f]/20 text-[#ffc9c9]'
                          : 'border-white/15 bg-[#0c1510] text-[#9aa89b] hover:bg-white/5'
                      }`}
                    >
                      <ShieldAlert className="h-4 w-4" />
                      <span>FALSE · Drops</span>
                    </button>
                  </div>
                  <p className="mt-1.5 text-[11px] text-[#9aa89b]">
                    {keepOnDeath
                      ? 'Soulbound gift: recipient keeps this item even if killed.'
                      : 'Standard gift: drops at death site if recipient dies.'}
                  </p>
                </div>
              </div>

              <button
                type="submit"
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#e09f3e] text-sm font-bold text-[#0c140e] shadow-lg hover:bg-[#f0b24f]"
              >
                <Gift className="h-4 w-4" />
                <span>
                  Send {Math.max(1, Math.min(99, Math.floor(quantity) || 1))}×{' '}
                  {ITEMS[selectedItem].name} to {targetInput || 'User'}
                </span>
              </button>
            </form>
          )}

          {tab === 'powers' && (
            <div className="space-y-4">
              {/* Self Survival Superpowers */}
              <div className="rounded-xl border border-[#e09f3e]/25 bg-[#121e17] p-4">
                <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#ffd166]">
                  <Sparkles className="h-4 w-4" />
                  <span>Personal Admin Powers</span>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  <button
                    type="button"
                    onClick={() => onToggleGodmode(currentUserId, !godModeEnabled)}
                    className={`flex min-h-[54px] flex-col items-start justify-center rounded-xl border px-3.5 py-2 text-left transition-colors ${
                      godModeEnabled
                        ? 'border-[#51cf66] bg-[#51cf66]/20 text-[#b2f2bb]'
                        : 'border-white/15 bg-[#0c1510] text-[#dad7cd] hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <Zap className="h-4 w-4" />
                      <span>Godmode: {godModeEnabled ? 'ON' : 'OFF'}</span>
                    </div>
                    <span className="text-[10px] opacity-80">Invulnerable · Inf Stamina</span>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleFly}
                    className={`flex min-h-[54px] flex-col items-start justify-center rounded-xl border px-3.5 py-2 text-left transition-colors ${
                      flyModeEnabled
                        ? 'border-[#4cc9f0] bg-[#4cc9f0]/20 text-[#a5f3fc]'
                        : 'border-white/15 bg-[#0c1510] text-[#dad7cd] hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <Feather className="h-4 w-4" />
                      <span>Fly Mode: {flyModeEnabled ? 'ON' : 'OFF'}</span>
                    </div>
                    <span className="text-[10px] opacity-80">Space Up · C Down · Shift Fast</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onHealUser(currentUserId)}
                    className="flex min-h-[54px] flex-col items-start justify-center rounded-xl border border-[#51cf66]/35 bg-[#51cf66]/10 px-3.5 py-2 text-left text-[#b2f2bb] hover:bg-[#51cf66]/20"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <HeartPulse className="h-4 w-4" />
                      <span>Full Heal Self</span>
                    </div>
                    <span className="text-[10px] opacity-80">Restore HP, Water &amp; Hunger</span>
                  </button>

                  <button
                    type="button"
                    onClick={onHealAll}
                    className="flex min-h-[54px] flex-col items-start justify-center rounded-xl border border-[#84a98c]/40 bg-[#3a5a40]/25 px-3.5 py-2 text-left text-[#d8f3dc] hover:bg-[#3a5a40]/40"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <HeartPulse className="h-4 w-4" />
                      <span>Heal All Online</span>
                    </div>
                    <span className="text-[10px] opacity-80">Restore all room survivors</span>
                  </button>
                </div>
              </div>

              {/* Teleport to Coordinates */}
              <form
                onSubmit={handleTeleportCoordsSubmit}
                className="rounded-xl border border-white/10 bg-[#121e17] p-4"
              >
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#eceae2]">
                    <MapPin className="h-4 w-4 text-[#4cc9f0]" />
                    <span>Teleport to Mainland Coordinates</span>
                  </div>
                  <span className="font-mono-tabular text-[11px] text-[#9aa89b]">
                    Current: ({Math.round(playerPos.x)}, {Math.round(playerPos.z)})
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1.5 text-xs text-[#cad2c5]">
                    <span>X</span>
                    <input
                      type="number"
                      value={tpX}
                      onChange={(e) => setTpX(e.target.value)}
                      className="font-mono-tabular h-10 w-24 rounded-xl border border-white/15 bg-[#0c1510] px-3 text-sm text-white outline-none focus:border-[#4cc9f0]"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 text-xs text-[#cad2c5]">
                    <span>Z</span>
                    <input
                      type="number"
                      value={tpZ}
                      onChange={(e) => setTpZ(e.target.value)}
                      className="font-mono-tabular h-10 w-24 rounded-xl border border-white/15 bg-[#0c1510] px-3 text-sm text-white outline-none focus:border-[#4cc9f0]"
                    />
                  </label>
                  <button
                    type="submit"
                    className="flex h-10 items-center gap-1.5 rounded-xl bg-[#4cc9f0] px-4 text-xs font-bold text-[#07161c] hover:bg-[#72d6f5]"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    <span>Teleport Now</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onTeleportCoords(0, 0)}
                    className="h-10 rounded-xl border border-white/15 bg-[#0c1510] px-3 text-xs font-semibold text-[#dad7cd] hover:bg-white/10"
                  >
                    Origin (0, 0)
                  </button>
                </div>
              </form>

              {/* Wildlife & Canoe Spawners */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-white/10 bg-[#121e17] p-4">
                  <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#eceae2]">
                    <Skull className="h-4 w-4 text-[#e07a5f]" />
                    <span>Spawn Jungle Wildlife Nearby</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => onSpawnWildlife('boar')}
                      className="min-h-[42px] rounded-xl border border-white/15 bg-[#0c1510] text-xs font-bold text-[#eceae2] hover:border-[#e09f3e]"
                    >
                      + Boar
                    </button>
                    <button
                      type="button"
                      onClick={() => onSpawnWildlife('jaguar')}
                      className="min-h-[42px] rounded-xl border border-white/15 bg-[#0c1510] text-xs font-bold text-[#ffd166] hover:border-[#e09f3e]"
                    >
                      + Jaguar
                    </button>
                    <button
                      type="button"
                      onClick={() => onSpawnWildlife('caiman')}
                      className="min-h-[42px] rounded-xl border border-white/15 bg-[#0c1510] text-xs font-bold text-[#8ce99a] hover:border-[#51cf66]"
                    >
                      + Caiman
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#121e17] p-4">
                  <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#eceae2]">
                    <Sailboat className="h-4 w-4 text-[#d4a373]" />
                    <span>Boats &amp; Cleanup</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={onSpawnBoat}
                      className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#d4a373]/40 bg-[#d4a373]/15 px-3 text-xs font-bold text-[#f3d5b5] hover:bg-[#d4a373]/25"
                    >
                      <Sailboat className="h-4 w-4" />
                      <span>Spawn Canoe</span>
                    </button>
                    <button
                      type="button"
                      onClick={onClearBoats}
                      className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-red-400/35 bg-red-500/15 px-3 text-xs font-bold text-red-200 hover:bg-red-500/25"
                    >
                      <Trash2 className="h-4 w-4" />
                      <span>Clear Boats</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'world' && (
            <div className="space-y-4">
              {/* Time of Day */}
              <div className="rounded-xl border border-white/10 bg-[#121e17] p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#eceae2]">
                    <Clock className="h-4 w-4 text-[#ffd166]" />
                    <span>Time of Day (Sun, Moon &amp; Stars)</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onFreezeTime(!timeFrozen)}
                      className={`flex min-h-[32px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold ${
                        timeFrozen
                          ? 'border-[#4cc9f0] bg-[#4cc9f0]/20 text-[#a5f3fc]'
                          : 'border-white/15 bg-[#0c1510] text-[#cad2c5] hover:bg-white/5'
                      }`}
                    >
                      {timeFrozen ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                      <span>{timeFrozen ? 'Clock Locked' : 'Lock Clock'}</span>
                    </button>
                    <span className="font-mono-tabular rounded bg-[#0c1510] px-2.5 py-1 text-xs font-bold text-[#ffd166]">
                      {formatClock(worldTime)}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[
                    { label: 'Dawn 06:00', hour: 6, icon: <Sun className="h-3.5 w-3.5" /> },
                    { label: 'Noon 12:00', hour: 12, icon: <Sun className="h-3.5 w-3.5" /> },
                    { label: 'Sunset 18:15', hour: 18.25, icon: <Sun className="h-3.5 w-3.5" /> },
                    { label: 'Midnight 00:00', hour: 0, icon: <Moon className="h-3.5 w-3.5" /> },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => onSetTime(preset.hour)}
                      className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#0c1510] px-3 text-xs font-semibold text-[#eceae2] hover:border-[#e09f3e] hover:bg-[#1a291f]"
                    >
                      {preset.icon}
                      <span>{preset.label}</span>
                    </button>
                  ))}
                </div>

                <div className="mt-3 flex items-center gap-3">
                  <input
                    type="range"
                    min={0}
                    max={23.5}
                    step={0.25}
                    value={Math.round(worldTime * 4) / 4}
                    onChange={(e) => onSetTime(Number(e.target.value))}
                    className="h-2 flex-1 cursor-pointer accent-[#e09f3e]"
                  />
                </div>
              </div>

              {/* Weather + Quick Actions */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-white/10 bg-[#121e17] p-4">
                  <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#eceae2]">
                    <Cloud className="h-4 w-4 text-[#4cc9f0]" />
                    <span>Tropical Weather</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'clear', label: 'Clear', icon: <Sun className="h-4 w-4" /> },
                        { id: 'overcast', label: 'Overcast', icon: <Cloud className="h-4 w-4" /> },
                        { id: 'rain', label: 'Rainstorm', icon: <CloudRain className="h-4 w-4" /> },
                      ] as const
                    ).map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => onSetWeather(w.id)}
                        className={`flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-xs font-bold transition-colors ${
                          weather === w.id
                            ? 'border-[#4cc9f0] bg-[#4cc9f0]/20 text-white'
                            : 'border-white/15 bg-[#0c1510] text-[#b5c2b6] hover:bg-white/5'
                        }`}
                      >
                        {w.icon}
                        <span>{w.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#121e17] p-4">
                  <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#eceae2]">
                    <Sailboat className="h-4 w-4 text-[#d4a373]" />
                    <span>Room Quick Actions</span>
                  </div>
                  <div className="grid gap-2">
                    <button
                      type="button"
                      onClick={onSpawnBoat}
                      className="flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-[#d4a373]/40 bg-[#d4a373]/15 px-3 text-xs font-bold text-[#f3d5b5] hover:bg-[#d4a373]/25"
                    >
                      <Sailboat className="h-4 w-4" />
                      <span>Spawn 2-Player Outrigger Canoe Here</span>
                    </button>
                    <button
                      type="button"
                      onClick={onClearWildlife}
                      className="flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-red-400/35 bg-red-500/15 px-3 text-xs font-bold text-red-200 hover:bg-red-500/25"
                    >
                      <Skull className="h-4 w-4" />
                      <span>Clear Active Wildlife in Room</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Global Announcement */}
              <form
                onSubmit={handleSendBroadcast}
                className="rounded-xl border border-white/10 bg-[#121e17] p-4"
              >
                <div className="mb-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#eceae2]">
                  <Megaphone className="h-4 w-4 text-[#e09f3e]" />
                  <span>Global Server Announcement</span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={180}
                    value={broadcastText}
                    onChange={(e) => setBroadcastText(e.target.value)}
                    placeholder="Broadcast announcement to all players in this room..."
                    className="h-11 flex-1 rounded-xl border border-white/15 bg-[#0c1510] px-3.5 text-sm text-white outline-none focus:border-[#e09f3e]"
                  />
                  <button
                    type="submit"
                    className="flex h-11 items-center gap-2 rounded-xl bg-[#e09f3e] px-5 text-xs font-bold text-[#0c140e] hover:bg-[#f0b24f]"
                  >
                    <Megaphone className="h-4 w-4" />
                    <span>Announce</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
