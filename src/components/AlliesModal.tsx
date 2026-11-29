import React from 'react';
import { ShieldCheck, UserMinus, UserPlus, Users, X } from 'lucide-react';
import { RemotePlayerState } from '../shared/survivalTypes';

interface AlliesModalProps {
  players: RemotePlayerState[];
  localPlayerId: string;
  localPos: { x: number; z: number };
  onClose: () => void;
  onInvite: (targetId: string) => void;
  onLeaveAlly: (targetId: string) => void;
}

export const AlliesModal: React.FC<AlliesModalProps> = ({
  players,
  localPlayerId,
  localPos,
  onClose,
  onInvite,
  onLeaveAlly,
}) => {
  const me = players.find((p) => p.id === localPlayerId);
  const myAllies = new Set(me?.allyIds ?? []);
  const others = players.filter((p) => p.id !== localPlayerId);

  const getBearing = (tx: number, tz: number) => {
    const dx = tx - localPos.x;
    const dz = tz - localPos.z;
    const dist = Math.round(Math.hypot(dx, dz));
    const deg = (((Math.atan2(dx, -dz) * 180) / Math.PI) % 360 + 360) % 360;
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const dir = dirs[Math.round(deg / 45) % 8];
    return `${dist}m ${dir}`;
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4">
      <div className="flex max-h-[84vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0e1712] text-[#eceae2] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-3">
            <Users className="h-5 w-5 text-[#51cf66]" />
            <div>
              <h2 className="font-display text-lg font-bold tracking-tight">Tribe & Allies</h2>
              <p className="text-xs text-[#9aa89b]">
                Allied survivors cannot hurt each other and share live radar beacons.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-white/15 bg-white/5 text-[#dad7cd] hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="survival-scroll flex-1 space-y-2.5 overflow-y-auto p-5">
          {others.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-[#14221a] p-6 text-center text-sm text-[#9aa89b]">
              No other explorers in this room yet. Share your room code so friends can drop in and
              team up.
            </div>
          ) : (
            others.map((p) => {
              const isAlly = myAllies.has(p.id);
              return (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#14221a] p-3.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className="h-9 w-9 shrink-0 rounded-full border-2 border-white/20"
                      style={{ backgroundColor: p.color }}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate font-semibold text-[#f1efe7]">{p.name}</span>
                        <span className="font-mono-tabular rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-[#cad2c5]">
                          {p.userId}
                        </span>
                        {p.isAdmin && (
                          <span className="rounded bg-[#e09f3e]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#ffd166]">
                            Admin
                          </span>
                        )}
                        {isAlly && (
                          <span className="flex items-center gap-1 text-xs font-semibold text-[#51cf66]">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            <span>Ally</span>
                          </span>
                        )}
                      </div>
                      <div className="font-mono-tabular text-xs text-[#9aa89b]">
                        HP {Math.round(p.hp)} · {getBearing(p.x, p.z)}
                      </div>
                    </div>
                  </div>

                  {isAlly ? (
                    <button
                      type="button"
                      onClick={() => onLeaveAlly(p.id)}
                      className="flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-200 hover:bg-red-500/20"
                    >
                      <UserMinus className="h-3.5 w-3.5" />
                      <span>Leave Ally</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onInvite(p.id)}
                      className="flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg bg-[#588157] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#6a9968]"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      <span>Invite Ally</span>
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
