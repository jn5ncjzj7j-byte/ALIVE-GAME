import React, { useEffect, useRef, useState } from 'react';
import { Cloud, CloudRain, Compass, Flame, HeartPulse, Map as MapIcon, Sun, X } from 'lucide-react';
import {
  BUILD_BLUEPRINTS,
  ITEMS,
  ItemId,
  PlayerVitals,
  RemotePlayerState,
  StructureBlueprint,
  StructureKind,
  WATER_LEVEL,
  WeatherHistoryEntry,
  WeatherType,
  WorldBoat,
  WorldStructure,
  getTerrainHeight,
} from '../shared/survivalTypes';

interface NotebookModalProps {
  seed: number;
  playerPos: { x: number; z: number; yaw: number };
  inventory: Partial<Record<ItemId, number>>;
  vitals: PlayerVitals;
  structures: WorldStructure[];
  boats?: WorldBoat[];
  players: RemotePlayerState[];
  localPlayerId: string;
  weather: WeatherType;
  worldTime: number;
  weatherHistory: WeatherHistoryEntry[];
  initialTab?: 'build' | 'map' | 'body';
  onClose: () => void;
  onSelectBlueprint: (kind: StructureKind) => void;
  onTreatWound: () => void;
  onTreatPoison: () => void;
}

function formatWeatherClock(hours: number): string {
  const h = Math.floor(hours) % 24;
  const m = Math.floor((hours - Math.floor(hours)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function WeatherGlyph({ weather }: { weather: WeatherType }) {
  if (weather === 'rain') return <CloudRain className="h-3.5 w-3.5 text-[#4cc9f0]" />;
  if (weather === 'overcast') return <Cloud className="h-3.5 w-3.5 text-[#a5b4b8]" />;
  return <Sun className="h-3.5 w-3.5 text-[#ffd166]" />;
}

export const NotebookModal: React.FC<NotebookModalProps> = ({
  seed,
  playerPos,
  inventory,
  vitals,
  structures,
  boats = [],
  players,
  localPlayerId,
  weather,
  worldTime,
  weatherHistory,
  initialTab = 'build',
  onClose,
  onSelectBlueprint,
  onTreatWound,
  onTreatPoison,
}) => {
  const [tab, setTab] = useState<'build' | 'map' | 'body'>(initialTab);
  const mapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const terrainCacheRef = useRef<{
    canvas: HTMLCanvasElement;
    x: number;
    z: number;
    seed: number;
  } | null>(null);

  const canBuild = (bp: StructureBlueprint): boolean => {
    return bp.ingredients.every((ing) => (inventory[ing.itemId] ?? 0) >= ing.count);
  };

  useEffect(() => {
    if (tab !== 'map') return;
    const canvas = mapCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 360;
    const span = 420; // Wide 420m x 420m mainland & coast explorer radar
    const step = 3;

    const me = players.find((p) => p.id === localPlayerId);
    const myAllies = new Set(me?.allyIds ?? []);

    let cache = terrainCacheRef.current;
    const needsTerrainRedraw =
      !cache || cache.seed !== seed || Math.hypot(playerPos.x - cache.x, playerPos.z - cache.z) >= 6;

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
            const wx = playerPos.x + ((px - size / 2) / size) * span;
            const wz = playerPos.z + ((py - size / 2) / size) * span;
            const h = getTerrainHeight(wx, wz, seed);
            if (h < WATER_LEVEL - 0.55) {
              octx.fillStyle = '#14535c';
            } else if (h < WATER_LEVEL + 0.06) {
              octx.fillStyle = '#257d7b';
            } else if (h < WATER_LEVEL + 0.65) {
              octx.fillStyle = '#c9b785';
            } else if (h < 2.2) {
              octx.fillStyle = '#335d2c';
            } else if (h < 7.8) {
              octx.fillStyle = '#417034';
            } else {
              octx.fillStyle = '#5f6957';
            }
            octx.fillRect(px, py, step, step);
          }
        }
        cache = { canvas: off, x: playerPos.x, z: playerPos.z, seed };
        terrainCacheRef.current = cache;
      }
    }

    ctx.fillStyle = '#0c1610';
    ctx.fillRect(0, 0, size, size);
    if (cache) {
      const offsetPxX = ((cache.x - playerPos.x) / span) * size;
      const offsetPxY = ((cache.z - playerPos.z) / span) * size;
      ctx.drawImage(cache.canvas, offsetPxX, offsetPxY);
    }

    const toScreen = (wx: number, wz: number) => ({
      sx: size / 2 + ((wx - playerPos.x) / span) * size,
      sy: size / 2 + ((wz - playerPos.z) / span) * size,
    });

    for (const st of structures) {
      const { sx, sy } = toScreen(st.x, st.z);
      if (sx < 0 || sx > size || sy < 0 || sy > size) continue;
      ctx.fillStyle = st.kind === 'campfire' ? '#ff922b' : st.kind === 'shelter' ? '#ffd166' : '#4cc9f0';
      ctx.beginPath();
      ctx.arc(sx, sy, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const boat of boats) {
      const { sx, sy } = toScreen(boat.x, boat.z);
      if (sx < 0 || sx > size || sy < 0 || sy > size) continue;
      ctx.fillStyle = '#d4a373';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.fillRect(sx - 4, sy - 4, 8, 8);
      ctx.strokeRect(sx - 4, sy - 4, 8, 8);
    }

    for (const p of players) {
      if (p.id === localPlayerId) continue;
      const { sx, sy } = toScreen(p.x, p.z);
      if (sx < 0 || sx > size || sy < 0 || sy > size) continue;
      const isAlly = myAllies.has(p.id);
      ctx.fillStyle = isAlly ? '#51cf66' : '#e09f3e';
      ctx.beginPath();
      ctx.arc(sx, sy, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isAlly ? '#b2f2bb' : '#ffffff';
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText(isAlly ? `[ALLY] ${p.name}` : p.name, sx + 7, sy + 4);
    }

    ctx.save();
    ctx.translate(size / 2, size / 2);
    ctx.rotate(-playerPos.yaw);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6, 7);
    ctx.lineTo(-6, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }, [tab, seed, playerPos, structures, boats, players, localPlayerId]);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0e1712] text-[#eceae2] shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-3">
            <Compass className="h-5 w-5 text-[#e09f3e]" />
            <div>
              <h2 className="font-display text-lg font-bold tracking-tight">Survivor Field Notebook</h2>
              <p className="text-xs text-[#9aa89b]">
                Camp blueprints, mainland & coast radar, and body inspection.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-[#14221a] p-1">
            <button
              type="button"
              onClick={() => setTab('build')}
              className={`flex min-h-[36px] items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                tab === 'build' ? 'bg-[#588157] text-white' : 'text-[#b5c2b6] hover:text-white'
              }`}
            >
              <Flame className="h-3.5 w-3.5" />
              <span>Structures</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('map')}
              className={`flex min-h-[36px] items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                tab === 'map' ? 'bg-[#588157] text-white' : 'text-[#b5c2b6] hover:text-white'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" />
              <span>Radar Map</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('body')}
              className={`flex min-h-[36px] items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                tab === 'body' ? 'bg-[#588157] text-white' : 'text-[#b5c2b6] hover:text-white'
              }`}
            >
              <HeartPulse className="h-3.5 w-3.5" />
              <span>Body Check</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-white/15 bg-white/5 text-[#dad7cd] hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="survival-scroll flex-1 overflow-y-auto p-5">
          {tab === 'build' && (
            <div className="space-y-3">
              {BUILD_BLUEPRINTS.map((bp) => {
                const ok = canBuild(bp);
                return (
                  <div
                    key={bp.kind}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-white/10 bg-[#14221a] p-4 sm:flex-row sm:items-center"
                  >
                    <div>
                      <h3 className="font-semibold text-[#f1efe7]">{bp.name}</h3>
                      <p className="mt-0.5 text-xs text-[#9aa89b]">{bp.description}</p>
                      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                        {bp.ingredients.map((ing) => {
                          const have = inventory[ing.itemId] ?? 0;
                          return (
                            <span
                              key={ing.itemId}
                              className={`font-mono-tabular ${have >= ing.count ? 'text-[#a3b18a]' : 'text-[#e07a5f]'}`}
                            >
                              {ITEMS[ing.itemId].name} {have}/{ing.count}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!ok}
                      onClick={() => onSelectBlueprint(bp.kind)}
                      className={`min-h-[42px] shrink-0 rounded-lg px-4 py-2 text-xs font-semibold ${
                        ok
                          ? 'bg-[#e09f3e] text-[#0c140e] hover:bg-[#f0b24f]'
                          : 'cursor-not-allowed border border-white/10 bg-white/5 text-[#6b786c]'
                      }`}
                    >
                      Place Blueprint
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'map' && (
            <div className="grid gap-5 md:grid-cols-[auto_1fr] md:items-start">
              <div className="flex flex-col items-center gap-3">
                <canvas
                  ref={mapCanvasRef}
                  width={360}
                  height={360}
                  className="max-w-full rounded-xl border border-white/15"
                />
                <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-[#b5c2b6]">
                  <span>White Arrow: You</span>
                  <span>·</span>
                  <span className="text-[#51cf66]">Green: Allies</span>
                  <span>·</span>
                  <span className="text-[#d4a373]">Square: Canoes</span>
                  <span>·</span>
                  <span className="text-[#ff922b]">Orange: Campfires</span>
                  <span>·</span>
                  <span className="text-[#4cc9f0]">Cyan: Collectors</span>
                </div>
                <div className="font-mono-tabular text-xs text-[#9aa89b]">
                  Position X: {Math.round(playerPos.x)} · Z: {Math.round(playerPos.z)}
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#14221a] p-4">
                <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-[#eceae2]">
                      Weather Log
                    </div>
                    <div className="text-[11px] text-[#9aa89b]">
                      Recent canopy &amp; coastal shifts
                    </div>
                  </div>
                  <div className="font-mono-tabular flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0d1611] px-2.5 py-1 text-xs font-semibold text-[#eceae2]">
                    <WeatherGlyph weather={weather} />
                    <span className="capitalize">{weather}</span>
                    <span className="text-[#7c8c7f]">·</span>
                    <span className="text-[#b5c2b6]">{formatWeatherClock(worldTime)}</span>
                  </div>
                </div>

                <div className="mt-3 space-y-2">
                  {weatherHistory.length === 0 ? (
                    <div className="rounded-lg border border-white/5 bg-[#0e1913] px-3 py-2 text-xs text-[#8a998c]">
                      Observing initial sky conditions...
                    </div>
                  ) : (
                    [...weatherHistory].reverse().map((entry, idx) => (
                      <div
                        key={`${entry.timestamp}_${idx}`}
                        className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                          idx === 0
                            ? 'border-[#84a98c]/35 bg-[#192c21] text-[#f1efe7]'
                            : 'border-white/5 bg-[#0e1913] text-[#b5c2b6]'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <WeatherGlyph weather={entry.weather} />
                          <span className="font-semibold capitalize">{entry.weather}</span>
                          {idx === 0 && (
                            <span className="rounded bg-[#588157]/40 px-1.5 py-0.5 text-[10px] font-bold text-[#d8f3dc]">
                              Now
                            </span>
                          )}
                        </div>
                        <span className="font-mono-tabular text-[11px] text-[#9aa89b]">
                          {formatWeatherClock(entry.worldTime)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'body' && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-white/10 bg-[#14221a] p-4">
                  <div className="text-xs text-[#9aa89b]">Skin Hygiene</div>
                  <div className="mt-1 font-semibold text-[#f1efe7]">
                    {vitals.muddy ? 'Covered in Mud' : 'Clean'}
                  </div>
                  <p className="mt-1 text-xs text-[#8a998c]">
                    {vitals.muddy
                      ? 'Wash in any river or wait for tropical rain to avoid wound infection.'
                      : 'No contamination detected.'}
                  </p>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#14221a] p-4">
                  <div className="text-xs text-[#9aa89b]">Lacerations</div>
                  <div className={`mt-1 font-semibold ${vitals.laceration > 0 ? 'text-[#e07a5f]' : 'text-[#a3b18a]'}`}>
                    {vitals.laceration > 0 ? `Bleeding (Severity ${Math.ceil(vitals.laceration)})` : 'No Wounds'}
                  </div>
                  {vitals.laceration > 0 && (
                    <button
                      type="button"
                      disabled={(inventory.leaf_bandage ?? 0) < 1}
                      onClick={onTreatWound}
                      className="mt-2 min-h-[36px] w-full rounded-lg bg-[#588157] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
                    >
                      Apply Leaf Bandage ({inventory.leaf_bandage ?? 0})
                    </button>
                  )}
                </div>

                <div className="rounded-xl border border-white/10 bg-[#14221a] p-4">
                  <div className="text-xs text-[#9aa89b]">Stomach / Parasites</div>
                  <div className={`mt-1 font-semibold ${vitals.poisoning > 0 ? 'text-[#e09f3e]' : 'text-[#a3b18a]'}`}>
                    {vitals.poisoning > 0 ? `Infected (Severity ${Math.ceil(vitals.poisoning)})` : 'Healthy'}
                  </div>
                  {vitals.poisoning > 0 && (
                    <button
                      type="button"
                      disabled={(inventory.charcoal ?? 0) < 1 && (inventory.herbal_brew ?? 0) < 1}
                      onClick={onTreatPoison}
                      className="mt-2 min-h-[36px] w-full rounded-lg bg-[#e09f3e] px-3 py-1.5 text-xs font-semibold text-[#0c140e] disabled:opacity-40"
                    >
                      Take Charcoal / Herbal Brew
                    </button>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#14221a] p-4 text-xs leading-relaxed text-[#b5c2b6]">
                <div className="mb-1 font-semibold text-[#eceae2]">Field Survival Manual</div>
                Look at any survivor and press <strong className="text-[#eceae2]">E</strong> (or open{' '}
                <strong className="text-[#eceae2]">Allies [G]</strong>) to form an alliance — allies
                cannot injure each other. Watch riverbanks for{' '}
                <strong className="text-[#eceae2]">River Caimans</strong> and search mossy ruins for
                Expedition Supply Crates.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
