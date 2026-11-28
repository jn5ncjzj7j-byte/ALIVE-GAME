import React, { useEffect, useRef, useState } from 'react';
import { Compass, Flame, HeartPulse, Map as MapIcon, X } from 'lucide-react';
import {
  BUILD_BLUEPRINTS,
  ITEMS,
  ItemId,
  PlayerVitals,
  RemotePlayerState,
  StructureBlueprint,
  StructureKind,
  WATER_LEVEL,
  WorldStructure,
  getTerrainHeight,
} from '../shared/survivalTypes';

interface NotebookModalProps {
  seed: number;
  playerPos: { x: number; z: number; yaw: number };
  inventory: Partial<Record<ItemId, number>>;
  vitals: PlayerVitals;
  structures: WorldStructure[];
  players: RemotePlayerState[];
  localPlayerId: string;
  initialTab?: 'build' | 'map' | 'body';
  onClose: () => void;
  onSelectBlueprint: (kind: StructureKind) => void;
  onTreatWound: () => void;
  onTreatPoison: () => void;
}

export const NotebookModal: React.FC<NotebookModalProps> = ({
  seed,
  playerPos,
  inventory,
  vitals,
  structures,
  players,
  localPlayerId,
  initialTab = 'build',
  onClose,
  onSelectBlueprint,
  onTreatWound,
  onTreatPoison,
}) => {
  const [tab, setTab] = useState<'build' | 'map' | 'body'>(initialTab);
  const mapCanvasRef = useRef<HTMLCanvasElement | null>(null);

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
    const span = 280; // Wider 280m x 280m tactical explorer map
    const step = 3;

    const me = players.find((p) => p.id === localPlayerId);
    const myAllies = new Set(me?.allyIds ?? []);

    ctx.fillStyle = '#0c1610';
    ctx.fillRect(0, 0, size, size);

    for (let py = 0; py < size; py += step) {
      for (let px = 0; px < size; px += step) {
        const wx = playerPos.x + ((px - size / 2) / size) * span;
        const wz = playerPos.z + ((py - size / 2) / size) * span;
        const h = getTerrainHeight(wx, wz, seed);
        if (h < WATER_LEVEL) {
          ctx.fillStyle = '#1f5e5b';
        } else if (h < 0.42) {
          ctx.fillStyle = '#756b49';
        } else if (h < 2.2) {
          ctx.fillStyle = '#2d4f2b';
        } else if (h < 7.5) {
          ctx.fillStyle = '#3b6434';
        } else {
          ctx.fillStyle = '#556647';
        }
        ctx.fillRect(px, py, step, step);
      }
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
  }, [tab, seed, playerPos, structures, players, localPlayerId]);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0e1712] text-[#eceae2] shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-3">
            <Compass className="h-5 w-5 text-[#e09f3e]" />
            <div>
              <h2 className="font-display text-lg font-bold tracking-tight">Survivor Field Notebook</h2>
              <p className="text-xs text-[#9aa89b]">
                Camp blueprints, wide island radar, and body inspection.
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
            <div className="flex flex-col items-center gap-4">
              <canvas
                ref={mapCanvasRef}
                width={360}
                height={360}
                className="rounded-xl border border-white/15"
              />
              <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-[#b5c2b6]">
                <span>White Arrow: You</span>
                <span>·</span>
                <span className="text-[#51cf66]">Green: Allies</span>
                <span>·</span>
                <span className="text-[#ff922b]">Orange: Campfires</span>
                <span>·</span>
                <span className="text-[#4cc9f0]">Cyan: Water Collectors</span>
              </div>
              <div className="font-mono-tabular text-xs text-[#9aa89b]">
                Position X: {Math.round(playerPos.x)} · Z: {Math.round(playerPos.z)} (Infinite Exploration)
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
