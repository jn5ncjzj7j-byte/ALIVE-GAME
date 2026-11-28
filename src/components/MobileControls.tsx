import React, { useRef, useState } from 'react';
import { ArrowUp, Backpack, BookOpen, Hand, Pickaxe, Users, Zap } from 'lucide-react';
import { TargetPrompt } from '../game/SurvivalEngine';

interface MobileControlsProps {
  target: TargetPrompt | null;
  hasBuildPreview: boolean;
  onMoveVector: (x: number, y: number, sprint: boolean) => void;
  onLookDelta: (dx: number, dy: number) => void;
  onPrimaryAction: () => void;
  onInteract: () => void;
  onJump: () => void;
  onOpenBag: () => void;
  onOpenNotebook: () => void;
  onOpenAllies: () => void;
  onCancelBuild: () => void;
}

export const MobileControls: React.FC<MobileControlsProps> = ({
  target,
  hasBuildPreview,
  onMoveVector,
  onLookDelta,
  onPrimaryAction,
  onInteract,
  onJump,
  onOpenBag,
  onOpenNotebook,
  onOpenAllies,
  onCancelBuild,
}) => {
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const [sprintLocked, setSprintLocked] = useState(false);

  const joyTouchId = useRef<number | null>(null);
  const joyOrigin = useRef({ x: 0, y: 0 });

  const lookTouchId = useRef<number | null>(null);
  const lastLook = useRef({ x: 0, y: 0 });

  const maxRadius = 42;

  const handleJoyStart = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const touch = e.changedTouches[0];
    if (!touch) return;
    joyTouchId.current = touch.identifier;
    const rect = e.currentTarget.getBoundingClientRect();
    joyOrigin.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
    updateJoystick(touch.clientX, touch.clientY);
  };

  const handleJoyMove = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === joyTouchId.current) {
        updateJoystick(t.clientX, t.clientY);
        break;
      }
    }
  };

  const handleJoyEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === joyTouchId.current) {
        joyTouchId.current = null;
        setKnobOffset({ x: 0, y: 0 });
        onMoveVector(0, 0, false);
        break;
      }
    }
  };

  const updateJoystick = (clientX: number, clientY: number) => {
    const dx = clientX - joyOrigin.current.x;
    const dy = clientY - joyOrigin.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxRadius);
    const angle = Math.atan2(dy, dx);
    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;
    setKnobOffset({ x: kx, y: ky });

    const normX = kx / maxRadius;
    const normY = ky / maxRadius;
    const edgeSprint = dist > maxRadius * 0.84;
    onMoveVector(normX, normY, sprintLocked || edgeSprint);
  };

  const handleLookStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const touch = e.changedTouches[0];
    if (!touch) return;
    lookTouchId.current = touch.identifier;
    lastLook.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleLookMove = (e: React.TouchEvent<HTMLDivElement>) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === lookTouchId.current) {
        const dx = t.clientX - lastLook.current.x;
        const dy = t.clientY - lastLook.current.y;
        lastLook.current = { x: t.clientX, y: t.clientY };
        onLookDelta(dx * 1.4, dy * 1.4);
        break;
      }
    }
  };

  const handleLookEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === lookTouchId.current) {
        lookTouchId.current = null;
        break;
      }
    }
  };

  const strikeDisabled = Boolean(target?.type === 'player' && target.isAlly);

  return (
    <div className="pointer-events-none fixed inset-0 z-20">
      <div
        className="pointer-events-auto absolute top-16 right-0 bottom-0 left-[40%]"
        onTouchStart={handleLookStart}
        onTouchMove={handleLookMove}
        onTouchEnd={handleLookEnd}
        onTouchCancel={handleLookEnd}
      />

      <div className="pointer-events-auto absolute bottom-20 left-5 flex flex-col items-center gap-2">
        <div
          onTouchStart={handleJoyStart}
          onTouchMove={handleJoyMove}
          onTouchEnd={handleJoyEnd}
          onTouchCancel={handleJoyEnd}
          className="relative flex h-28 w-28 items-center justify-center rounded-full border border-white/25 bg-[#0a140e]/70"
        >
          <div
            className="h-11 w-11 rounded-full border border-[#a3b18a]/70 bg-[#588157]/85 shadow-md"
            style={{
              transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
            }}
          />
        </div>
        <button
          type="button"
          onClick={() => setSprintLocked((v) => !v)}
          className={`flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
            sprintLocked
              ? 'border-[#e09f3e] bg-[#e09f3e]/25 text-[#ffd166]'
              : 'border-white/20 bg-[#0a140e]/80 text-[#dad7cd]'
          }`}
        >
          <Zap className="h-3.5 w-3.5" />
          <span>{sprintLocked ? 'Sprint On' : 'Sprint'}</span>
        </button>
      </div>

      <div className="pointer-events-auto absolute right-5 bottom-20 flex flex-col items-end gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenAllies}
            aria-label="Open Allies"
            className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/20 bg-[#0a140e]/85 text-[#51cf66] active:scale-95"
          >
            <Users className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onOpenBag}
            aria-label="Open Backpack"
            className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/20 bg-[#0a140e]/85 text-[#eceae2] active:scale-95"
          >
            <Backpack className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onOpenNotebook}
            aria-label="Open Notebook and Map"
            className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/20 bg-[#0a140e]/85 text-[#eceae2] active:scale-95"
          >
            <BookOpen className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onJump}
            aria-label="Jump"
            className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/20 bg-[#0a140e]/85 text-[#eceae2] active:scale-95"
          >
            <ArrowUp className="h-5 w-5" />
          </button>
        </div>

        <div className="flex items-center gap-3">
          {hasBuildPreview && (
            <button
              type="button"
              onClick={onCancelBuild}
              className="flex h-12 items-center justify-center rounded-xl border border-red-400/50 bg-[#2a1212]/90 px-4 text-xs font-semibold text-red-200 active:scale-95"
            >
              Cancel
            </button>
          )}

          <button
            type="button"
            onClick={onInteract}
            aria-label="Interact"
            className={`flex h-14 w-14 flex-col items-center justify-center rounded-2xl border text-[11px] font-semibold active:scale-95 ${
              target?.canInteract
                ? 'border-[#84a98c] bg-[#3a5a40]/90 text-white'
                : 'border-white/20 bg-[#0a140e]/80 text-[#b7c0b3]'
            }`}
          >
            <Hand className="h-5 w-5" />
            <span>{target?.type === 'player' && !target.isAlly ? 'Ally' : 'Use'}</span>
          </button>

          <button
            type="button"
            onClick={onPrimaryAction}
            aria-label="Chop or Attack"
            className={`flex h-16 w-16 flex-col items-center justify-center rounded-2xl border text-xs font-bold shadow-lg active:scale-95 ${
              strikeDisabled
                ? 'border-[#51cf66]/50 bg-[#14301f]/90 text-[#8ce99a]'
                : 'border-[#e09f3e]/80 bg-[#b5651d]/90 text-white'
            }`}
          >
            <Pickaxe className="h-6 w-6" />
            <span>{hasBuildPreview ? 'Build' : strikeDisabled ? 'Ally' : 'Strike'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
