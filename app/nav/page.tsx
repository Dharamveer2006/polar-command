'use client';

import React from 'react';
import Link from 'next/link';
import { useStation } from '@/context/StationContext';
import { StationMode } from '@/types';
import {
  Compass,
  Layers,
  CloudSun,
  Zap,
  Wrench,
  Package,
  SlidersHorizontal,
  Bell,
  FileText,
  Shield,
  ArrowRight,
  Thermometer,
  AlertOctagon,
  RotateCcw,
  Activity,
  LayoutGrid,
} from 'lucide-react';

interface NavModuleCard {
  href: string;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'Core Operations' | 'Station Subsystems' | 'Analysis & Security';
  statLabel: string;
  statValue: string;
  tone?: 'normal' | 'warning' | 'critical' | 'positive';
}

export default function NavHubPage() {
  const {
    currentStationId,
    setCurrentStationId,
    stationState,
    derived,
    stationMode,
    setStationMode,
    activeInjectedEvents,
    toggleInjectedEvent,
    triggerFullCascade,
    resetAllEvents,
    currentUser,
  } = useStation();

  const { metadata, environment, infrastructure, activeAlerts } = stationState;
  const criticalCount = activeAlerts.filter((a) => a.severity === 'critical').length;
  const warningCount = activeAlerts.filter((a) => a.severity === 'warning').length;
  const isPowerDeficit = derived.powerSurplusDeficitKw < 0;
  const isLogisticsCritical = derived.fuelRunwayDays < 14 || activeInjectedEvents.resupplyDelay;

  const modules: NavModuleCard[] = [
    {
      href: '/dashboard',
      title: 'Command Home',
      description: 'Streamlined overview of station health, net power, fuel autonomy, and active risk.',
      icon: Compass,
      group: 'Core Operations',
      statLabel: 'Station Health',
      statValue: `${derived.overallHealthScore}%`,
      tone: derived.overallHealthScore >= 80 ? 'positive' : derived.overallHealthScore >= 60 ? 'warning' : 'critical',
    },
    {
      href: '/digital-twin',
      title: 'Spatial Digital Twin',
      description: 'Interactive 2D & 3D station blueprint with connected asset topology and fault paths.',
      icon: Layers,
      group: 'Core Operations',
      statLabel: 'Active Station',
      statValue: metadata.stationId.toUpperCase(),
      tone: 'normal',
    },
    {
      href: '/alerts',
      title: 'Alerts & Incidents',
      description: 'Triage active warnings, critical incidents, acknowledgements, and mitigation SOPs.',
      icon: Bell,
      group: 'Core Operations',
      statLabel: 'Active Queue',
      statValue: `${criticalCount} CRIT · ${warningCount} WARN`,
      tone: criticalCount > 0 ? 'critical' : warningCount > 0 ? 'warning' : 'positive',
    },
    {
      href: '/environment',
      title: 'Polar Weather Monitor',
      description: 'Live NCPOR weather observations, katabatic wind tracking, and forecast horizons.',
      icon: CloudSun,
      group: 'Station Subsystems',
      statLabel: 'Ambient / Wind',
      statValue: `${environment.temperatureC.toFixed(1)}°C · ${environment.windKmh} km/h`,
      tone: activeInjectedEvents.extremeCold || activeInjectedEvents.highWind ? 'warning' : 'normal',
    },
    {
      href: '/energy',
      title: 'Power & Microgrid',
      description: 'Generator capacity, heating demand, BESS battery state-of-charge, and load balance.',
      icon: Zap,
      group: 'Station Subsystems',
      statLabel: 'Net Balance',
      statValue: isPowerDeficit ? `${derived.powerSurplusDeficitKw} kW` : `+${derived.powerSurplusDeficitKw} kW`,
      tone: isPowerDeficit ? 'critical' : 'positive',
    },
    {
      href: '/infrastructure',
      title: 'Infrastructure & Hardware',
      description: '27 field devices, edge gateways, ISO 10816 vibration health, and actuator controls.',
      icon: Wrench,
      group: 'Station Subsystems',
      statLabel: 'Infra Health',
      statValue: `${infrastructure.waterPumpHealth}% Water`,
      tone: infrastructure.waterPumpHealth < 75 ? 'warning' : 'positive',
    },
    {
      href: '/logistics',
      title: 'Predictive Logistics',
      description: 'Fuel autonomy runway, rations, medical reserves, and supply requisition workflow.',
      icon: Package,
      group: 'Station Subsystems',
      statLabel: 'Fuel Runway',
      statValue: `${derived.fuelRunwayDays.toFixed(1)} days`,
      tone: isLogisticsCritical ? 'critical' : 'positive',
    },
    {
      href: '/simulator',
      title: 'What-If Simulator',
      description: 'Run multi-day stress scenarios across weather, generators, and resupply delays.',
      icon: SlidersHorizontal,
      group: 'Analysis & Security',
      statLabel: 'Active Faults',
      statValue: `${Object.values(activeInjectedEvents).filter(Boolean).length} active`,
      tone: Object.values(activeInjectedEvents).some(Boolean) ? 'warning' : 'normal',
    },
    {
      href: '/reports',
      title: 'Situation Reports',
      description: 'Generate and export NCPOR operational SITREPs and telemetry audit summaries.',
      icon: FileText,
      group: 'Analysis & Security',
      statLabel: 'Format',
      statValue: 'JSON / Print',
      tone: 'normal',
    },
    {
      href: '/login',
      title: 'Access & Account',
      description: 'Sign in, register operator accounts, Google OAuth gateway, and session controls.',
      icon: Shield,
      group: 'Analysis & Security',
      statLabel: 'Signed Role',
      statValue: currentUser.role,
      tone: 'normal',
    },
  ];

  const groups: NavModuleCard['group'][] = [
    'Core Operations',
    'Station Subsystems',
    'Analysis & Security',
  ];

  const toneBadge: Record<NonNullable<NavModuleCard['tone']>, string> = {
    normal: 'bg-slate-100 text-[#0F2740] border-slate-200',
    positive: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    warning: 'bg-amber-50 text-amber-800 border-amber-200',
    critical: 'bg-rose-50 text-rose-800 border-rose-200',
  };

  return (
    <div className="flex-1 p-4 md:p-6 max-w-7xl mx-auto w-full space-y-6 font-sans text-[#0F2740]">
      {/* Header Banner */}
      <div className="polar-glass p-5 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <LayoutGrid className="w-4 h-4 text-[#007A9E]" />
            <span className="text-[11px] font-mono uppercase tracking-wider font-bold text-[#007A9E]">
              Navigation Hub
            </span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F2740]">
            Polar Command Modules
          </h1>
          <p className="text-sm text-[#36546D] mt-0.5">
            Jump directly to any subsystem for <strong>{metadata.name}</strong>, or manage station mode and stress scenarios below.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setCurrentStationId('maitri')}
            className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold border transition-all ${
              currentStationId === 'maitri'
                ? 'bg-cyan-500/20 border-cyan-400 text-[#005B77]'
                : 'bg-white/80 border-slate-300 text-[#36546D] hover:text-[#0F2740]'
            }`}
          >
            MAITRI
          </button>
          <button
            type="button"
            onClick={() => setCurrentStationId('bharati')}
            className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold border transition-all ${
              currentStationId === 'bharati'
                ? 'bg-cyan-500/20 border-cyan-400 text-[#005B77]'
                : 'bg-white/80 border-slate-300 text-[#36546D] hover:text-[#0F2740]'
            }`}
          >
            BHARATI
          </button>
          <Link
            href="/dashboard"
            className="px-3.5 py-1.5 rounded-xl bg-[#0F2740] hover:bg-[#1A3D60] text-white text-xs font-mono font-bold flex items-center gap-1.5 transition-all"
          >
            Home <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Grouped Navigation Grid */}
      {groups.map((group) => (
        <section key={group} className="space-y-3">
          <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-[#36546D] px-1">
            {group}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {modules
              .filter((m) => m.group === group)
              .map((mod) => {
                const Icon = mod.icon;
                return (
                  <Link
                    key={mod.href}
                    href={mod.href}
                    className="group polar-glass p-4 rounded-2xl border border-slate-200/90 hover:border-cyan-400 hover:shadow-md transition-all flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center text-[#007A9E] group-hover:scale-105 transition-transform">
                          <Icon className="w-4 h-4" />
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold border ${
                            toneBadge[mod.tone || 'normal']
                          }`}
                        >
                          {mod.statValue}
                        </span>
                      </div>

                      <div>
                        <h3 className="font-bold text-[#0F2740] text-sm group-hover:text-[#006A8C] transition-colors">
                          {mod.title}
                        </h3>
                        <p className="text-xs text-[#36546D] mt-1 leading-relaxed">
                          {mod.description}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-200/70 text-[11px] font-mono">
                      <span className="text-slate-500">{mod.statLabel}</span>
                      <span className="text-[#007A9E] font-bold flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                        Open <ArrowRight className="w-3 h-3" />
                      </span>
                    </div>
                  </Link>
                );
              })}
          </div>
        </section>
      ))}

      {/* Compact Station Controls & Stress Injector (moved off Home page to reduce clutter) */}
      <section className="polar-glass p-5 rounded-2xl space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-200 pb-2.5">
          <Activity className="w-4 h-4 text-[#007A9E]" />
          <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-[#0F2740]">
            Station Operational Controls &amp; Test Scenarios
          </h2>
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-[#36546D] mr-1">Operational Stance:</span>
            {(
              [
                'NORMAL',
                'SCIENCE OPERATIONS',
                'WEATHER ALERT',
                'POWER CONSERVATION',
                'EMERGENCY',
              ] as StationMode[]
            ).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setStationMode(mode)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold border transition-all ${
                  stationMode === mode
                    ? mode === 'EMERGENCY'
                      ? 'bg-rose-600 text-white border-rose-600'
                      : mode === 'POWER CONSERVATION'
                        ? 'bg-amber-500 text-slate-950 border-amber-500'
                        : 'bg-[#0F2740] text-white border-[#0F2740]'
                    : 'bg-white/80 text-[#36546D] border-slate-300 hover:text-[#0F2740]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-[#36546D] mr-1">Stress Scenarios:</span>
            <button
              type="button"
              onClick={() => toggleInjectedEvent('generator2Failure')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-all ${
                activeInjectedEvents.generator2Failure
                  ? 'bg-rose-600 text-white border-rose-600'
                  : 'bg-white/80 border-slate-300 text-[#36546D] hover:text-[#0F2740]'
              }`}
            >
              <Zap className="w-3.5 h-3.5" /> Trip Gen #2
            </button>
            <button
              type="button"
              onClick={() => toggleInjectedEvent('extremeCold')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-all ${
                activeInjectedEvents.extremeCold
                  ? 'bg-cyan-600 text-white border-cyan-600'
                  : 'bg-white/80 border-slate-300 text-[#36546D] hover:text-[#0F2740]'
              }`}
            >
              <Thermometer className="w-3.5 h-3.5" /> Cold Snap (-12°C)
            </button>
            <button
              type="button"
              onClick={() => toggleInjectedEvent('resupplyDelay')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-all ${
                activeInjectedEvents.resupplyDelay
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'bg-white/80 border-slate-300 text-[#36546D] hover:text-[#0F2740]'
              }`}
            >
              <Package className="w-3.5 h-3.5" /> Resupply Delay (+12d)
            </button>
            <button
              type="button"
              onClick={triggerFullCascade}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-100 border border-rose-300 text-rose-800 hover:bg-rose-200 flex items-center gap-1.5 transition-all"
            >
              <AlertOctagon className="w-3.5 h-3.5" /> Full Crisis
            </button>
            <button
              type="button"
              onClick={resetAllEvents}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/80 border border-slate-300 text-[#36546D] hover:text-[#0F2740] flex items-center gap-1.5 transition-all"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset Baseline
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
