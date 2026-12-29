'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useStation } from '@/context/StationContext';
import {
  Activity,
  AlertOctagon,
  ArrowRight,
  Bell,
  ChevronDown,
  ChevronUp,
  CloudSun,
  LayoutGrid,
  Layers,
  Package,
  ShieldAlert,
  SlidersHorizontal,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import StationTwin2D from '@/components/twin/StationTwin2D';
import HardwareStatus from '@/components/hardware/HardwareStatus';

export default function DashboardPage() {
  const {
    stationState,
    currentStationId,
    activeInjectedEvents,
    derived,
    stationMode,
  } = useStation();

  const [selectedAssetId, setSelectedAssetId] = useState<string>('bhr-gen-2');
  const [showExplainModal, setShowExplainModal] = useState<boolean>(false);
  const [showAdvanced, setShowAdvanced] = useState<boolean>(false);
  const [stationTime, setStationTime] = useState<string | null>(null);

  useEffect(() => {
    const updateTime = () => {
      setStationTime(
        new Date().toLocaleTimeString('en-GB', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  const { metadata, environment, infrastructure, activeAlerts } = stationState;
  const criticalCount = activeAlerts.filter((a) => a.severity === 'critical').length;
  const warningCount = activeAlerts.filter((a) => a.severity === 'warning').length;

  const isPowerDeficit = derived.powerSurplusDeficitKw < 0;
  const isLogisticsCritical =
    derived.fuelRunwayDays < 14 || activeInjectedEvents.resupplyDelay;
  const isHealthReduced = derived.overallHealthScore < 85;
  const activeWeatherEvents = environment.activeWeatherEvents || [];
  const hasWeatherCritical = activeWeatherEvents.some((e) => e.severity === 'critical');
  const hasWeatherWarning = activeWeatherEvents.some((e) => e.severity === 'warning');

  const operationalStatus: 'NOMINAL' | 'WATCH' | 'WARNING' | 'CRITICAL' =
    criticalCount > 0 || isPowerDeficit || hasWeatherCritical
      ? 'CRITICAL'
      : warningCount > 0 || isHealthReduced || isLogisticsCritical || hasWeatherWarning
        ? 'WARNING'
        : activeInjectedEvents.extremeCold || activeInjectedEvents.highWind
          ? 'WATCH'
          : 'NOMINAL';

  const statusPillMap = {
    CRITICAL: 'bg-rose-100 text-rose-800 border-rose-300',
    WARNING: 'bg-amber-100 text-amber-800 border-amber-300',
    WATCH: 'bg-sky-100 text-sky-800 border-sky-300',
    NOMINAL: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  };

  const primaryDriver = activeInjectedEvents.generator2Failure
    ? 'Generator #2 lockout & microgrid deficit'
    : isLogisticsCritical
      ? 'Fuel runway below 14-day safety buffer'
      : activeInjectedEvents.extremeCold
        ? 'Sub-zero HVAC thermal overdrive'
        : 'All subsystems within polar thresholds';

  const riskEventTitle =
    activeInjectedEvents.generator2Failure && activeInjectedEvents.extremeCold
      ? 'Microgrid Deficit During Severe Cold Snap'
      : activeInjectedEvents.generator2Failure
        ? 'Generator #2 Lockout (-190 kW)'
        : activeInjectedEvents.extremeCold
          ? 'Extreme Polar Cold Snap (-12°C Offset)'
          : activeInjectedEvents.resupplyDelay
            ? 'Pack-Ice Resupply Delay (+12 Days)'
            : isLogisticsCritical
              ? `Fuel Runway Constrained (${derived.fuelRunwayDays.toFixed(1)}d)`
              : 'Nominal Watchkeeping: Station Balanced';

  const riskWhy = activeInjectedEvents.generator2Failure
    ? `Emergency trip removed 190 kW capacity while station demand is ${derived.totalDemandKw} kW.`
    : activeInjectedEvents.extremeCold
      ? `Ambient temperature dropped to ${derived.effectiveTempC.toFixed(1)}°C, raising HVAC load to ${derived.heatingLoadKw} kW.`
      : activeInjectedEvents.resupplyDelay
        ? 'Multi-year pack ice pushed vessel arrival +12 days beyond the winter buffer.'
        : isLogisticsCritical
          ? `Daily burn (${derived.dailyFuelBurnLitres} L/d) projects shortage before resupply.`
          : 'Telemetry streams are reporting within nominal operating limits.';

  const riskAction = activeInjectedEvents.generator2Failure
    ? 'Start cold-reserve Genset #3 and shed Tier-3 research lab load (-45 kW).'
    : activeInjectedEvents.extremeCold
      ? 'Deploy storm shutters and engage secondary glycol heat recovery.'
      : activeInjectedEvents.resupplyDelay
        ? 'Enact Tier-2 conservation and submit ski-plane fuel requisition.'
        : 'Continue routine watchkeeping and monitor synoptic weather updates.';

  const quickLinks = [
    {
      href: '/digital-twin',
      label: 'Spatial Digital Twin',
      meta: '2D / 3D topology',
      icon: Layers,
    },
    {
      href: '/environment',
      label: 'Weather Monitor',
      meta: `${environment.temperatureC.toFixed(1)}°C · ${environment.windKmh} km/h`,
      icon: CloudSun,
    },
    {
      href: '/energy',
      label: 'Power & Microgrid',
      meta: `${derived.generationCapacityKw} kW gen · ${derived.batterySocPercent}% BESS`,
      icon: Zap,
    },
    {
      href: '/infrastructure',
      label: 'Infrastructure & Hardware',
      meta: `Water health ${infrastructure.waterPumpHealth}%`,
      icon: Wrench,
    },
    {
      href: '/logistics',
      label: 'Logistics & Fuel',
      meta: `${derived.fuelRunwayDays.toFixed(1)}d fuel runway`,
      icon: Package,
    },
    {
      href: '/simulator',
      label: 'What-If Simulator',
      meta: 'Stress-test scenarios',
      icon: SlidersHorizontal,
    },
  ];

  return (
    <div className="flex-1 p-4 md:p-6 max-w-6xl mx-auto w-full space-y-5 font-sans text-[#0F2740]">
      {/* Compact Station Header */}
      <div className="polar-glass p-4 sm:p-5 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-cyan-500/15 text-[#007A9E] border border-cyan-400/40 flex items-center justify-center font-mono font-bold text-sm shrink-0">
            {metadata.stationId === 'maitri' ? 'MTR' : 'BHR'}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-[#0F2740]">
                {metadata.name}
              </h1>
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold uppercase border ${statusPillMap[operationalStatus]}`}
              >
                {operationalStatus}
              </span>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-slate-100 text-[#36546D] border border-slate-200">
                {stationMode}
              </span>
            </div>
            <p className="text-xs text-[#36546D] mt-1 font-mono flex flex-wrap items-center gap-x-2">
              <span>{metadata.coordinates.lat}°S, {metadata.coordinates.lng}°E</span>
              <span>•</span>
              <span>{metadata.currentPersonnel} personnel</span>
              <span>•</span>
              <span suppressHydrationWarning>
                {stationTime ?? '--:--:--'} UTC+5
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            href="/environment"
            className="px-3 py-1.5 rounded-xl bg-white/85 hover:bg-white border border-slate-300/80 text-xs font-mono text-[#0F2740] flex items-center gap-2 transition-all"
          >
            <CloudSun className="w-3.5 h-3.5 text-[#007A9E]" />
            <span className="font-bold">{environment.temperatureC.toFixed(1)}°C</span>
            <span className="text-slate-500">{environment.windKmh} km/h</span>
          </Link>
          <Link
            href="/nav"
            className="px-3.5 py-1.5 rounded-xl bg-[#0F2740] hover:bg-[#1A3D60] text-white text-xs font-mono font-bold flex items-center gap-1.5 transition-all shadow-sm"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>All Pages</span>
          </Link>
        </div>
      </div>

      {/* 4 Clean Hero KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="polar-glass p-4 rounded-2xl flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs text-[#36546D] font-semibold">
            <span>Station Health</span>
            <Activity className="w-4 h-4 text-[#007A9E]" />
          </div>
          <div
            className={`text-3xl font-black font-mono ${
              derived.overallHealthScore >= 80
                ? 'text-emerald-700'
                : derived.overallHealthScore >= 60
                  ? 'text-amber-700'
                  : 'text-rose-700'
            }`}
          >
            {derived.overallHealthScore}%
          </div>
          <p className="text-[11px] text-[#36546D] truncate">{primaryDriver}</p>
        </div>

        <Link
          href="/energy"
          className="polar-glass p-4 rounded-2xl flex flex-col justify-between gap-2 hover:border-cyan-400 transition-all"
        >
          <div className="flex items-center justify-between text-xs text-[#36546D] font-semibold">
            <span>Net Power</span>
            <Zap className={`w-4 h-4 ${isPowerDeficit ? 'text-rose-600' : 'text-emerald-600'}`} />
          </div>
          <div
            className={`text-3xl font-black font-mono ${
              isPowerDeficit ? 'text-rose-700' : 'text-emerald-700'
            }`}
          >
            {isPowerDeficit
              ? `${derived.powerSurplusDeficitKw} kW`
              : `+${derived.powerSurplusDeficitKw} kW`}
          </div>
          <p className="text-[11px] font-mono text-[#36546D]">
            Demand {derived.totalDemandKw} kW · BESS {derived.batterySocPercent}%
          </p>
        </Link>

        <Link
          href="/logistics"
          className="polar-glass p-4 rounded-2xl flex flex-col justify-between gap-2 hover:border-cyan-400 transition-all"
        >
          <div className="flex items-center justify-between text-xs text-[#36546D] font-semibold">
            <span>Fuel Runway</span>
            <Package className={`w-4 h-4 ${isLogisticsCritical ? 'text-rose-600' : 'text-amber-600'}`} />
          </div>
          <div
            className={`text-3xl font-black font-mono ${
              isLogisticsCritical ? 'text-rose-700' : 'text-[#0F2740]'
            }`}
          >
            {derived.fuelRunwayDays.toFixed(1)}d
          </div>
          <p className="text-[11px] text-[#36546D]">
            {isLogisticsCritical ? 'Below 14-day polar buffer' : 'Above 14-day safety buffer'}
          </p>
        </Link>

        <Link
          href="/alerts"
          className="polar-glass p-4 rounded-2xl flex flex-col justify-between gap-2 hover:border-cyan-400 transition-all"
        >
          <div className="flex items-center justify-between text-xs text-[#36546D] font-semibold">
            <span>Active Alerts</span>
            <Bell className={`w-4 h-4 ${criticalCount > 0 ? 'text-rose-600' : 'text-amber-600'}`} />
          </div>
          <div className="flex items-baseline gap-3 font-mono">
            <span className={`text-3xl font-black ${criticalCount > 0 ? 'text-rose-700' : 'text-[#0F2740]'}`}>
              {activeAlerts.length}
            </span>
            <span className="text-xs text-[#36546D]">
              {criticalCount} crit · {warningCount} warn
            </span>
          </div>
          <p className="text-[11px] text-[#007A9E] font-semibold flex items-center gap-1">
            Review alerts <ArrowRight className="w-3 h-3" />
          </p>
        </Link>
      </div>

      {/* Focused 2-Column Main Area */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Primary Operational Summary */}
        <section className="lg:col-span-7 polar-glass p-5 rounded-2xl space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2">
              <AlertOctagon
                className={`w-4 h-4 ${
                  operationalStatus === 'CRITICAL'
                    ? 'text-rose-600'
                    : operationalStatus === 'WARNING'
                      ? 'text-amber-600'
                      : 'text-emerald-600'
                }`}
              />
              <h2 className="text-sm font-bold uppercase tracking-wider text-[#0F2740]">
                Active Situation Summary
              </h2>
            </div>
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase border ${statusPillMap[operationalStatus]}`}
            >
              {operationalStatus}
            </span>
          </div>

          <div className="space-y-3 text-sm">
            <div>
              <span className="text-[11px] font-mono uppercase text-[#36546D] font-bold">
                Current Focus
              </span>
              <p className="font-bold text-[#0F2740] text-base mt-0.5">{riskEventTitle}</p>
            </div>

            <div className="p-3.5 rounded-xl bg-white/85 border border-slate-200/90 text-xs text-[#36546D] leading-relaxed">
              <strong className="text-[#0F2740]">Why: </strong>
              {riskWhy}
            </div>

            <div className="p-3.5 rounded-xl bg-cyan-50/90 border border-cyan-200 text-xs text-[#0F2740] leading-relaxed">
              <strong className="text-[#006685]">Recommended Action: </strong>
              {riskAction}
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setShowExplainModal(true)}
              className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-mono font-bold transition-all"
            >
              Explain Causal Chain
            </button>
            <Link
              href="/simulator"
              className="px-4 py-2 rounded-xl bg-[#0F2740] hover:bg-[#1A3D60] text-white text-xs font-mono font-bold transition-all"
            >
              Simulate Impact
            </Link>
            <Link
              href="/nav"
              className="px-4 py-2 rounded-xl bg-white/85 hover:bg-white border border-slate-300 text-[#0F2740] text-xs font-mono font-bold transition-all"
            >
              Scenario Controls
            </Link>
          </div>
        </section>

        {/* Right: Quick Module Navigation */}
        <section className="lg:col-span-5 polar-glass p-5 rounded-2xl space-y-3">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h2 className="text-sm font-bold uppercase tracking-wider text-[#0F2740]">
              Quick Navigation
            </h2>
            <Link
              href="/nav"
              className="text-xs font-mono font-bold text-[#007A9E] hover:underline flex items-center gap-1"
            >
              Full Hub <ArrowRight className="w-3 h-3" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {quickLinks.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="group p-3 rounded-xl bg-white/80 hover:bg-white border border-slate-200/90 hover:border-cyan-400 transition-all flex items-start gap-2.5"
                >
                  <div className="w-8 h-8 rounded-lg bg-cyan-500/10 text-[#007A9E] flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#0F2740] group-hover:text-[#006A8C] truncate">
                      {item.label}
                    </div>
                    <div className="text-[10.5px] text-[#36546D] font-mono truncate mt-0.5">
                      {item.meta}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      </div>

      {/* On-Demand Detailed View (collapsed by default to keep Home lightweight) */}
      <div className="space-y-3">
        <button
          type="button"
          onClick={() => setShowAdvanced((prev) => !prev)}
          className="w-full polar-glass px-4 py-3 rounded-xl flex items-center justify-between text-xs font-mono font-bold text-[#36546D] hover:text-[#0F2740] transition-all"
        >
          <span>
            {showAdvanced
              ? 'Hide Live Hardware Status & 2D Spatial Preview'
              : 'Show Live Hardware Status & 2D Spatial Preview'}
          </span>
          {showAdvanced ? (
            <ChevronUp className="w-4 h-4 text-[#007A9E]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#007A9E]" />
          )}
        </button>

        {showAdvanced && (
          <div className="space-y-4">
            <HardwareStatus />
            <div className="polar-glass p-4 rounded-2xl space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0F2740]">
                  2D Station Topology Preview
                </h3>
                <Link
                  href="/digital-twin"
                  className="text-xs font-mono font-bold text-[#007A9E] hover:underline flex items-center gap-1"
                >
                  Open Full Twin <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
              <div className="rounded-xl overflow-hidden border border-slate-300/80 bg-polar-950">
                <StationTwin2D
                  stationId={currentStationId}
                  assets={infrastructure.assets}
                  selectedAssetId={selectedAssetId}
                  onSelectAsset={(id) => setSelectedAssetId(id)}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Explain Risk Modal */}
      {showExplainModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="polar-glass border border-white/80 rounded-2xl p-6 max-w-xl w-full space-y-4 shadow-2xl text-[#0F2740]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-rose-600" />
                <h3 className="text-base font-bold">Deterministic Causal Chain</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowExplainModal(false)}
                className="p-1 rounded-lg hover:bg-slate-200 text-[#36546D]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {derived.causalChain.map((step, idx) => (
                <div
                  key={idx}
                  className="p-2.5 rounded-lg bg-white/90 border border-slate-200 flex items-start gap-2.5 text-xs"
                >
                  <span className="w-5 h-5 rounded-full bg-cyan-100 text-[#006A8C] border border-cyan-300 font-mono font-bold flex items-center justify-center shrink-0 text-[10px]">
                    {idx + 1}
                  </span>
                  <span className="text-[#36546D] leading-snug pt-0.5">{step}</span>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setShowExplainModal(false)}
                className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#36546D] text-xs font-semibold"
              >
                Close
              </button>
              <Link
                href="/simulator"
                onClick={() => setShowExplainModal(false)}
                className="px-4 py-2 rounded-lg bg-[#0F2740] hover:bg-[#1A3D60] text-white text-xs font-bold"
              >
                Open Simulator
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
