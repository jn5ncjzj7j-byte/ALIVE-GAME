import React from 'react';
import {
  Activity,
  Gamepad2,
  Gauge,
  LogOut,
  Monitor,
  Settings,
  Smartphone,
  Sun,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { GameSettings, GraphicsQuality } from '../shared/survivalTypes';

interface SettingsModalProps {
  username: string;
  userId: string;
  roomId: string;
  settings: GameSettings;
  touchMode: boolean;
  muted: boolean;
  onChangeSettings: (next: GameSettings) => void;
  onToggleTouchMode: () => void;
  onToggleMute: () => void;
  onLogout: () => void;
  onClose: () => void;
}

const PRESETS: Array<{ id: GraphicsQuality; label: string; desc: string }> = [
  {
    id: 'performance',
    label: 'Performance',
    desc: 'Fastest FPS · Lower resolution, fewer grass tufts, shadows off',
  },
  {
    id: 'balanced',
    label: 'Balanced',
    desc: 'Recommended · Crisp 3D canopy & soft shadows at smooth FPS',
  },
  {
    id: 'ultra',
    label: 'Ultra',
    desc: 'Full Retina clarity, high-res 2K shadows & dense jungle grass',
  },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  username,
  userId,
  roomId,
  settings,
  touchMode,
  muted,
  onChangeSettings,
  onToggleTouchMode,
  onToggleMute,
  onLogout,
  onClose,
}) => {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-3 sm:p-4">
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0c1610] text-[#eceae2] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 bg-[#101c15] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-[#19281f] text-[#a3b18a]">
              <Settings className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-white">Game Settings</h2>
              <p className="text-xs text-[#9aa89b]">Performance, controls, audio & survivor session</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Settings"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-white/15 bg-white/5 text-[#dad7cd] hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="survival-scroll flex-1 space-y-4 overflow-y-auto p-5">
          {/* Graphics Quality */}
          <div className="rounded-xl border border-white/10 bg-[#121e17] p-4">
            <div className="mb-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#eceae2]">
              <Gauge className="h-4 w-4 text-[#e09f3e]" />
              <span>Graphics & Performance</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {PRESETS.map((preset) => {
                const active = settings.quality === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      onChangeSettings({
                        ...settings,
                        quality: preset.id,
                        shadows: preset.id === 'performance' ? false : settings.shadows,
                      })
                    }
                    className={`flex min-h-[44px] items-center justify-center rounded-xl border px-3 text-xs font-bold transition-colors ${
                      active
                        ? 'border-[#e09f3e] bg-[#e09f3e]/20 text-[#ffd166]'
                        : 'border-white/15 bg-[#0c1510] text-[#b5c2b6] hover:bg-white/5'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-[11px] text-[#9aa89b]">
              {PRESETS.find((p) => p.id === settings.quality)?.desc}
            </p>

            {/* Shadows + Show FPS + Sensitivity */}
            <div className="mt-4 grid gap-3 border-t border-white/10 pt-3.5 sm:grid-cols-2">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#dad7cd]">
                  <Sun className="h-4 w-4 text-[#ffd166]" />
                  <span>Sun Shadows</span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onChangeSettings({
                      ...settings,
                      quality:
                        !settings.shadows && settings.quality === 'performance'
                          ? 'balanced'
                          : settings.quality,
                      shadows: !settings.shadows,
                    })
                  }
                  className={`min-h-[36px] rounded-lg border px-3 text-xs font-bold ${
                    settings.shadows && settings.quality !== 'performance'
                      ? 'border-[#51cf66]/60 bg-[#51cf66]/20 text-[#b2f2bb]'
                      : 'border-white/15 bg-[#0c1510] text-[#9aa89b]'
                  }`}
                >
                  {settings.shadows && settings.quality !== 'performance' ? 'On' : 'Off'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#dad7cd]">
                  <Activity className="h-4 w-4 text-[#51cf66]" />
                  <span>Show FPS</span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onChangeSettings({
                      ...settings,
                      showFps: !settings.showFps,
                    })
                  }
                  className={`min-h-[36px] rounded-lg border px-3 text-xs font-bold ${
                    settings.showFps
                      ? 'border-[#51cf66]/60 bg-[#51cf66]/20 text-[#b2f2bb]'
                      : 'border-white/15 bg-[#0c1510] text-[#9aa89b]'
                  }`}
                >
                  {settings.showFps ? 'On' : 'Off'}
                </button>
              </div>

              <div className="sm:col-span-2">
                <div className="mb-1 flex items-center justify-between text-xs font-semibold text-[#dad7cd]">
                  <span>Look Sensitivity</span>
                  <span className="font-mono-tabular text-[#ffd166]">
                    {settings.lookSensitivity.toFixed(1)}×
                  </span>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={2.0}
                  step={0.1}
                  value={settings.lookSensitivity}
                  onChange={(e) =>
                    onChangeSettings({ ...settings, lookSensitivity: Number(e.target.value) })
                  }
                  className="h-2 w-full cursor-pointer accent-[#e09f3e]"
                />
              </div>
            </div>
          </div>

          {/* Controls & Audio */}
          <div className="grid gap-3 rounded-xl border border-white/10 bg-[#121e17] p-4 sm:grid-cols-2">
            <button
              type="button"
              onClick={onToggleTouchMode}
              className="flex min-h-[48px] items-center justify-between rounded-xl border border-white/15 bg-[#0c1510] px-3.5 text-xs font-semibold text-[#eceae2] hover:border-white/25"
            >
              <span className="flex items-center gap-2">
                {touchMode ? (
                  <Smartphone className="h-4 w-4 text-[#a3b18a]" />
                ) : (
                  <Monitor className="h-4 w-4 text-[#a3b18a]" />
                )}
                <span>Control Layout</span>
              </span>
              <span className="flex items-center gap-1 rounded bg-white/10 px-2 py-0.5 text-[11px] font-bold text-[#ffd166]">
                <Gamepad2 className="h-3.5 w-3.5" />
                {touchMode ? 'Touch' : 'PC'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              className="flex min-h-[48px] items-center justify-between rounded-xl border border-white/15 bg-[#0c1510] px-3.5 text-xs font-semibold text-[#eceae2] hover:border-white/25"
            >
              <span className="flex items-center gap-2">
                {muted ? (
                  <VolumeX className="h-4 w-4 text-[#e07a5f]" />
                ) : (
                  <Volume2 className="h-4 w-4 text-[#51cf66]" />
                )}
                <span>Jungle Audio</span>
              </span>
              <span className="rounded bg-white/10 px-2 py-0.5 text-[11px] font-bold">
                {muted ? 'Muted' : 'Active'}
              </span>
            </button>
          </div>

          {/* Session & Logout Keeping Sleeper Body */}
          <div className="rounded-xl border border-[#e07a5f]/30 bg-[#191212] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <User className="h-4 w-4 text-[#ffd166]" />
                <div className="text-xs">
                  <div className="font-bold text-white">
                    {username}{' '}
                    <span className="font-mono-tabular text-[#ffd166]">({userId})</span>
                  </div>
                  <div className="text-[#9aa89b]">World: {roomId}</div>
                </div>
              </div>

              <button
                type="button"
                onClick={onLogout}
                className="flex min-h-[42px] items-center gap-2 rounded-xl bg-[#e07a5f] px-4 text-xs font-bold text-[#140a09] shadow hover:bg-[#eb8f77]"
              >
                <LogOut className="h-4 w-4" />
                <span>Log Out (Keep Body)</span>
              </button>
            </div>
            <p className="mt-2.5 text-[11px] leading-relaxed text-[#cfa9a5]">
              When you log out, your survivor goes to sleep right at this exact location with your
              backpack &amp; vitals saved. Sign back in anytime to wake up in the exact same spot.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
