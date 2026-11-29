import React, { useRef, useState } from 'react';
import {
  ArrowUp,
  Backpack,
  BookOpen,
  Hand,
  HeartPulse,
  LogOut,
  MessageSquare,
  Pickaxe,
  Repeat2,
  Settings,
  Shield,
  Users,
  Zap,
} from 'lucide-react';
import { TargetPrompt } from '../game/SurvivalEngine';
import { ITEMS, ItemId } from '../shared/survivalTypes';

interface MobileControlsProps {
  target: TargetPrompt | null;
  equippedItem: ItemId | null;
  hasBuildPreview: boolean;
  boatSeatRole?: 'driver' | 'passenger' | null;
  isAdmin?: boolean;
  onMoveVector: (x: number, y: number, sprint: boolean) => void;
  onLookDelta: (dx: number, dy: number) => void;
  onPrimaryAction: () => void;
  onInteract: () => void;
  onExitBoat?: () => void;
  onCycleItem: () => void;
  onJump: () => void;
  onOpenChat: () => void;
  onOpenSettings: () => void;
  onOpenBag: () => void;
  onOpenNotebook: () => void;
  onOpenAllies: () => void;
  onOpenAdmin?: () => void;
  onCancelBuild: () => void;
}

export const MobileControls: React.FC<MobileControlsProps> = ({
  target,
  equippedItem,
  hasBuildPreview,
  boatSeatRole = null,
  isAdmin = false,
  onMoveVector,
  onLookDelta,
  onPrimaryAction,
  onInteract,
  onExitBoat,
  onCycleItem,
  onJump,
  onOpenChat,
  onOpenSettings,
  onOpenBag,
  onOpenNotebook,
  onOpenAllies,
  onOpenAdmin,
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

  const holdingConsumable = Boolean(equippedItem && ITEMS[equippedItem]?.consumable);
  const strikeDisabled = Boolean(!holdingConsumable && target?.type === 'player' && target.isAlly);

  return (
    <div className="pointer-events-none fixed inset-0 z-20">
      {/* Camera drag zone strictly above the bottom hotbar so hotbar taps are never blocked */}
      <div
        className="pointer-events-auto absolute top-16 right-0 bottom-24 left-[36%] z-10"
        onTouchStart={handleLookStart}
        onTouchMove={handleLookMove}
        onTouchEnd={handleLookEnd}
        onTouchCancel={handleLookEnd}
      />

      {/* Left Thumb: Sprint placed cleanly ABOVE Virtual Joystick + Chat button beside it */}
      <div className="pointer-events-auto absolute bottom-24 left-4 z-20 flex flex-col items-start gap-2.5 sm:left-5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSprintLocked((v) => !v)}
            className={`flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold shadow ${
              sprintLocked
                ? 'border-[#e09f3e] bg-[#e09f3e]/30 text-[#ffd166]'
                : 'border-white/20 bg-[#0a140e]/85 text-[#dad7cd]'
            }`}
          >
            <Zap className="h-3.5 w-3.5" />
            <span>{sprintLocked ? 'Sprint On' : 'Sprint'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenChat}
            aria-label="Open Chat"
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/20 bg-[#0a140e]/85 px-3 py-1.5 text-xs font-semibold text-[#eceae2] shadow active:scale-95"
          >
            <MessageSquare className="h-3.5 w-3.5 text-[#a3b18a]" />
            <span>Chat</span>
          </button>
        </div>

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
      </div>

      {/* Right Thumb: Menu Shortcuts + Switch Item + Action Cluster */}
      <div className="pointer-events-auto absolute right-4 bottom-24 z-20 flex flex-col items-end gap-2.5 sm:right-5">
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          {isAdmin && onOpenAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              aria-label="Open Admin Console"
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#e09f3e]/60 bg-[#0a140e]/90 text-[#ffd166] active:scale-95"
            >
              <Shield className="h-5 w-5" />
            </button>
          )}
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open Settings"
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/20 bg-[#0a140e]/85 text-[#eceae2] active:scale-95"
          >
            <Settings className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onOpenAllies}
            aria-label="Open Allies"
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/20 bg-[#0a140e]/85 text-[#51cf66] active:scale-95"
          >
            <Users className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onOpenBag}
            aria-label="Open Backpack"
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/20 bg-[#0a140e]/85 text-[#eceae2] active:scale-95"
          >
            <Backpack className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onOpenNotebook}
            aria-label="Open Notebook and Map"
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/20 bg-[#0a140e]/85 text-[#eceae2] active:scale-95"
          >
            <BookOpen className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onCycleItem}
            aria-label="Switch Held Item"
            title="Switch Held Item"
            className="flex h-11 items-center gap-1 rounded-xl border border-[#e09f3e]/50 bg-[#0a140e]/90 px-2.5 text-xs font-bold text-[#ffd166] active:scale-95"
          >
            <Repeat2 className="h-4 w-4" />
            <span>Swap</span>
          </button>
          <button
            type="button"
            onClick={onJump}
            aria-label="Jump"
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/20 bg-[#0a140e]/85 text-[#eceae2] active:scale-95"
          >
            <ArrowUp className="h-5 w-5" />
          </button>
        </div>

        <div className="flex items-center gap-2.5">
          {boatSeatRole && onExitBoat && (
            <button
              type="button"
              onClick={onExitBoat}
              className="flex h-12 items-center gap-1.5 rounded-xl border border-[#d4a373]/70 bg-[#281e12]/90 px-3.5 text-xs font-bold text-[#ffe8a3] active:scale-95"
            >
              <LogOut className="h-4 w-4" />
              <span>Exit Canoe</span>
            </button>
          )}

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
                : 'border-white/20 bg-[#0a140e]/85 text-[#b7c0b3]'
            }`}
          >
            <Hand className="h-5 w-5" />
            <span>{target?.type === 'player' && !target.isAlly ? 'Ally' : 'Interact'}</span>
          </button>

          <button
            type="button"
            onClick={onPrimaryAction}
            aria-label="Primary Action"
            className={`flex h-16 w-16 flex-col items-center justify-center rounded-2xl border text-xs font-bold shadow-lg active:scale-95 ${
              holdingConsumable
                ? 'border-[#69db7c]/80 bg-[#2b6b3f]/90 text-white'
                : strikeDisabled
                  ? 'border-[#51cf66]/50 bg-[#14301f]/90 text-[#8ce99a]'
                  : 'border-[#e09f3e]/80 bg-[#b5651d]/90 text-white'
            }`}
          >
            {holdingConsumable ? (
              <>
                <HeartPulse className="h-6 w-6" />
                <span>{ITEMS[equippedItem!].category === 'medicine' ? 'Heal' : 'Consume'}</span>
              </>
            ) : (
              <>
                <Pickaxe className="h-6 w-6" />
                <span>{hasBuildPreview ? 'Build' : strikeDisabled ? 'Ally' : 'Strike'}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
