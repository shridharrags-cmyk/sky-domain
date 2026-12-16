import React, { useEffect, useMemo, useState } from 'react';
import { Check, Plane, Plus, Rocket, Trash2, Users, X } from 'lucide-react';
import {
  AIRCRAFT_CATALOG,
  getAircraftSpec,
  SQUADRON_CALLSIGNS,
  SQUADRON_PRESETS,
} from '../sim/aircraftCatalog';
import type { AircraftId, AircraftRole, HudSnapshot } from '../sim/types';

interface AircraftHangarModalProps {
  open: boolean;
  hud: HudSnapshot;
  currentRoster: AircraftId[];
  onClose: () => void;
  onSelectAircraft: (id: AircraftId) => void;
  onDeploySquadron: (roster: AircraftId[], activateSquadronMode: boolean) => void;
}

const ROLE_FILTERS: Array<{ id: 'all' | AircraftRole; label: string }> = [
  { id: 'all', label: 'ALL (10)' },
  { id: 'fighter', label: 'FIGHTERS' },
  { id: 'interceptor', label: 'INTERCEPTORS' },
  { id: 'stealth', label: 'STEALTH' },
  { id: 'attacker', label: 'ATTACK' },
  { id: 'bomber', label: 'BOMBERS' },
];

export const AircraftHangarModal: React.FC<AircraftHangarModalProps> = ({
  open,
  hud,
  currentRoster,
  onClose,
  onSelectAircraft,
  onDeploySquadron,
}) => {
  const [roleFilter, setRoleFilter] = useState<'all' | AircraftRole>('all');
  const [draftRoster, setDraftRoster] = useState<AircraftId[]>(
    currentRoster.length > 0 ? currentRoster : [...SQUADRON_PRESETS[0].roster],
  );

  useEffect(() => {
    if (open && currentRoster.length > 0) {
      setDraftRoster([...currentRoster]);
    }
  }, [open, currentRoster]);

  const filteredAircraft = useMemo(() => {
    if (roleFilter === 'all') return AIRCRAFT_CATALOG;
    return AIRCRAFT_CATALOG.filter((a) => a.role === roleFilter);
  }, [roleFilter]);

  if (!open) return null;

  const addToSquadron = (id: AircraftId) => {
    setDraftRoster((prev) => (prev.length < 6 ? [...prev, id] : prev));
  };

  const removeFromSquadron = (idx: number) => {
    setDraftRoster((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  };

  const applyPreset = (roster: AircraftId[]) => {
    setDraftRoster([...roster]);
  };

  const handleFlySingle = (id: AircraftId) => {
    onSelectAircraft(id);
    onClose();
  };

  const handleLaunchSquadron = () => {
    onDeploySquadron(draftRoster, true);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-zinc-950/90 flex items-center justify-center p-3 sm:p-5 pointer-events-auto">
      <div className="w-full max-w-6xl max-h-[92dvh] bg-zinc-950 border border-stone-200/25 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-stone-200/15 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Plane className="w-5 h-5 text-amber-300 shrink-0" />
            <div className="min-w-0">
              <div className="font-mono-tech text-[10px] tracking-[0.22em] text-amber-300 uppercase">
                10-AIRCRAFT TACTICAL CATALOGUE &amp; SQUADRON BUILDER
              </div>
              <h2 className="font-display text-lg sm:text-xl font-bold text-stone-50 tracking-wide truncate">
                AIRCRAFT HANGAR · ACTIVE: {hud.activeAircraftName.toUpperCase()}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Aircraft Hangar"
            className="min-h-[36px] px-3 bg-zinc-900 hover:bg-zinc-800 border border-stone-200/25 text-stone-100 font-mono-tech text-[11px] flex items-center gap-1.5 shrink-0 whitespace-nowrap"
          >
            <span>CLOSE</span>
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Role Filter Strip */}
        <div className="px-4 sm:px-6 py-2.5 border-b border-stone-200/15 flex flex-wrap items-center justify-between gap-2 shrink-0 bg-zinc-900/50">
          <div className="flex flex-wrap items-center gap-1.5">
            {ROLE_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setRoleFilter(f.id)}
                className={`px-2.5 py-1 border font-mono-tech text-[10px] tracking-[0.12em] uppercase transition whitespace-nowrap ${
                  roleFilter === f.id
                    ? 'bg-amber-500/25 border-amber-300 text-amber-100 font-bold'
                    : 'bg-zinc-950 border-stone-200/15 text-stone-300 hover:border-stone-200/40'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="font-mono-tech text-[10px] text-stone-400">
            CLICK ANY JET TO FLY IMMEDIATELY · OR BUILD A 6-SHIP SQUADRON BELOW
          </div>
        </div>

        {/* Scrollable 10-Plane Catalogue Grid */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredAircraft.map((plane) => {
              const isSelected = hud.activeAircraftId === plane.id;
              const inDraftCount = draftRoster.filter((id) => id === plane.id).length;

              return (
                <div
                  key={plane.id}
                  className={`border p-3.5 flex flex-col justify-between gap-2.5 transition ${
                    isSelected
                      ? 'bg-amber-500/10 border-amber-300'
                      : 'bg-zinc-900/80 border-stone-200/15 hover:border-stone-200/40'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="w-2 h-2 shrink-0"
                            style={{ backgroundColor: plane.accentHex }}
                          />
                          <h3 className="font-display text-sm font-bold text-stone-50 tracking-wide truncate">
                            {plane.name}
                          </h3>
                        </div>
                        <div className="font-mono-tech text-[9px] text-stone-400 uppercase tracking-wider mt-0.5">
                          {plane.origin} · {plane.roleLabel}
                        </div>
                      </div>
                      <span className="px-1.5 py-0.5 border border-stone-200/20 bg-zinc-950 font-mono-tech text-[8px] text-sky-200 uppercase whitespace-nowrap shrink-0">
                        3D PBR GLB
                      </span>
                    </div>

                    <p className="mt-2 text-[11px] text-stone-300 leading-snug">
                      {plane.tagline}
                    </p>

                    <div className="mt-2 flex flex-col gap-0.5 font-mono-tech text-[9px] text-stone-400">
                      <div className="truncate">
                        <span className="text-stone-500">PROP:</span>{' '}
                        <span className="text-stone-200">{plane.engineName}</span>
                      </div>
                      <div className="truncate">
                        <span className="text-stone-500">GUN:</span>{' '}
                        <span className="text-amber-200/90">{plane.cannonName}</span>
                      </div>
                    </div>

                    {/* Compact 4-bar Aerospace Performance Specs */}
                    <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 font-mono-tech text-[9px]">
                      {[
                        { label: 'SPD', val: plane.statSpeed, col: 'bg-sky-400' },
                        { label: 'AGI', val: plane.statAgility, col: 'bg-emerald-400' },
                        { label: 'ARM', val: plane.statArmor, col: 'bg-amber-400' },
                        { label: 'PWR', val: plane.statFirepower, col: 'bg-rose-400' },
                      ].map((stat) => (
                        <div key={stat.label} className="flex items-center gap-1.5">
                          <span className="text-stone-400 w-6">{stat.label}</span>
                          <div className="flex-1 h-1.5 bg-zinc-950 border border-stone-200/10">
                            <div
                              className={`h-full ${stat.col}`}
                              style={{ width: `${stat.val}%` }}
                            />
                          </div>
                          <span className="text-stone-200 tabular-nums w-5 text-right">
                            {stat.val}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="mt-2 flex items-center justify-between font-mono-tech text-[9px] text-stone-400 border-t border-stone-200/10 pt-1.5">
                      <span>MAX M {plane.maxMach.toFixed(2)}</span>
                      <span>{plane.engineCount}× ENG</span>
                      <span>
                        {plane.maxMissiles}× {plane.irMissileLabel} / {plane.maxBvrMissiles}× {plane.bvrMissileLabel}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => handleFlySingle(plane.id)}
                      className={`flex-1 min-h-[34px] px-2.5 font-display text-[11px] font-bold tracking-[0.1em] uppercase flex items-center justify-center gap-1.5 transition ${
                        isSelected
                          ? 'bg-emerald-400 text-zinc-950'
                          : 'bg-amber-500 hover:bg-amber-400 text-zinc-950'
                      }`}
                    >
                      {isSelected ? <Check className="w-3.5 h-3.5" /> : <Plane className="w-3.5 h-3.5" />}
                      <span>{isSelected ? 'ACTIVE' : 'FLY NOW'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={draftRoster.length >= 6}
                      onClick={() => addToSquadron(plane.id)}
                      title="Add aircraft to your Squadron Flight (max 6)"
                      className="min-h-[34px] px-2.5 bg-zinc-950 hover:bg-zinc-800 disabled:opacity-40 border border-stone-200/25 text-sky-200 font-mono-tech text-[10px] tracking-wider uppercase flex items-center gap-1 whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>SQUAD{inDraftCount > 0 ? ` (${inDraftCount})` : ''}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Squadron Builder Dock */}
        <div className="px-4 sm:px-6 py-3.5 border-t border-stone-200/20 bg-zinc-900/90 shrink-0 flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-mono-tech text-[11px] text-sky-200 font-bold tracking-[0.14em] uppercase">
              <Users className="w-4 h-4 text-sky-300" />
              <span>YOUR SQUADRON FLIGHT ({draftRoster.length}/6 AIRCRAFT)</span>
              <span className="hidden md:inline text-[10px] font-normal text-stone-400">
                · SWITCH PLANES ANYTIME WITH [TAB] OR [SHIFT+1..6]
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1">
              {SQUADRON_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset.roster)}
                  title={preset.description}
                  className="px-2 py-1 border border-stone-200/20 bg-zinc-950 hover:border-sky-300/70 text-stone-200 font-mono-tech text-[9px] uppercase tracking-wider whitespace-nowrap"
                >
                  {preset.name}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="flex-1 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5">
              {Array.from({ length: 6 }).map((_, idx) => {
                const planeId = draftRoster[idx];
                const spec = planeId ? getAircraftSpec(planeId) : null;
                return (
                  <div
                    key={idx}
                    className={`px-2 py-1.5 border font-mono-tech flex items-center justify-between gap-1 ${
                      spec
                        ? idx === 0
                          ? 'bg-amber-500/15 border-amber-300/70 text-amber-100'
                          : 'bg-zinc-950 border-sky-400/40 text-stone-100'
                        : 'bg-zinc-950/50 border-stone-200/10 text-stone-500 border-dashed'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-[8px] text-stone-400 truncate">
                        {idx + 1} · {SQUADRON_CALLSIGNS[idx]}
                      </div>
                      <div className="text-[10px] font-bold truncate">
                        {spec ? spec.shortName : 'EMPTY SLOT'}
                      </div>
                    </div>
                    {spec && draftRoster.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeFromSquadron(idx)}
                        aria-label={`Remove slot ${idx + 1}`}
                        className="p-0.5 text-stone-400 hover:text-rose-300 shrink-0"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleLaunchSquadron}
              className="min-h-[42px] px-4 bg-sky-400 hover:bg-sky-300 active:scale-[0.98] text-zinc-950 font-display text-xs font-bold tracking-[0.14em] uppercase flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap"
            >
              <Rocket className="w-4 h-4" />
              <span>DEPLOY SQUADRON</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
