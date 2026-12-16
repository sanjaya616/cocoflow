import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Droplets, Filter, PlusCircle, ShieldCheck, Wrench } from 'lucide-react';
import { useMachine } from '../context/MachineContext.tsx';
import type { MaintenanceRecord } from '../types/machine.ts';

export const MaintenancePage: React.FC = () => {
  const { telemetry, authToken, setAuthModalOpen, showToast } = useMachine();
  const [records, setRecords] = useState<MaintenanceRecord[]>([]);
  const [counters, setCounters] = useState<{
    totalMotorHours: number;
    totalCycles: number;
    cyclesSinceFilterClean: number;
    lastReservoirClean: string;
  } | null>(null);
  const [filterInterval, setFilterInterval] = useState(10);
  const [activityType, setActivityType] = useState('Stainless-Steel Mesh Filter Sanitization');
  const [notes, setNotes] = useState('');
  const [resetTarget, setResetTarget] = useState<'none' | 'filter' | 'reservoir'>('filter');
  const [saving, setSaving] = useState(false);

  const loadMaintenance = async () => {
    try {
      const res = await fetch('/api/maintenance');
      if (res.ok) {
        const data = await res.json();
        setRecords(data.records ?? []);
        setCounters(data.counters ?? null);
        if (data.settings?.filterCleanIntervalCycles) {
          setFilterInterval(data.settings.filterCleanIntervalCycles);
        }
      }
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    loadMaintenance();
  }, [telemetry?.totalCycles]);

  const handleLogMaintenance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) {
      setAuthModalOpen(true);
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/maintenance', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          activityType,
          notes,
          resetTarget: resetTarget === 'none' ? undefined : resetTarget,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Failed to log maintenance', 'error');
      } else {
        setNotes('');
        await loadMaintenance();
        showToast('Maintenance procedure logged', 'success');
      }
    } catch {
      showToast('Network error while logging maintenance', 'error');
    } finally {
      setSaving(false);
    }
  };

  const cyclesSinceClean = counters?.cyclesSinceFilterClean ?? telemetry?.cyclesSinceFilterClean ?? 0;
  const filterDuePct = Math.min(100, Math.round((cyclesSinceClean / Math.max(1, filterInterval)) * 100));
  const filterDueSoon = cyclesSinceClean >= filterInterval;

  const daysSinceReservoir = counters?.lastReservoirClean
    ? Math.floor((Date.now() - new Date(counters.lastReservoirClean).getTime()) / (86400 * 1000))
    : 0;

  return (
    <div className="space-y-6">
      {/* Top Maintenance Indicators */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="cf-card p-5">
          <div className="flex items-center justify-between text-xs text-[#77827C]">
            <span>Total Motor Operating Hours</span>
            <Clock className="h-4 w-4 text-[#4E9B85]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#102D27] tabular-nums dark:text-white">
            {(counters?.totalMotorHours ?? telemetry?.totalMotorHours ?? 0).toFixed(2)}
            <span className="ml-1 text-xs font-normal text-[#77827C]">hrs</span>
          </div>
          <div className="mt-2 text-xs text-[#77827C]">12V High-Torque DC Motor</div>
        </div>

        <div className="cf-card p-5">
          <div className="flex items-center justify-between text-xs text-[#77827C]">
            <span>Completed Extraction Cycles</span>
            <Wrench className="h-4 w-4 text-[#4E9B85]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#102D27] tabular-nums dark:text-white">
            {counters?.totalCycles ?? telemetry?.totalCycles ?? 0}
            <span className="ml-1 text-xs font-normal text-[#77827C]">cycles</span>
          </div>
          <div className="mt-2 text-xs text-[#77827C]">Sealed ball bearings &amp; shaft</div>
        </div>

        <div className="cf-card p-5">
          <div className="flex items-center justify-between text-xs text-[#77827C]">
            <span>Mesh Filter Cleaning Status</span>
            <Filter className={`h-4 w-4 ${filterDueSoon ? 'text-amber-600' : 'text-[#4E9B85]'}`} />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#102D27] tabular-nums dark:text-white">
            {cyclesSinceClean} / {filterInterval}
            <span className="ml-1 text-xs font-normal text-[#77827C]">cycles</span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#F5F7F6] dark:bg-[#0B1915]">
            <div
              className="h-full transition-all"
              style={{ width: `${filterDuePct}%`, backgroundColor: filterDueSoon ? '#D97706' : '#4E9B85' }}
            />
          </div>
        </div>

        <div className="cf-card p-5">
          <div className="flex items-center justify-between text-xs text-[#77827C]">
            <span>Water Reservoir Maintenance</span>
            <Droplets className="h-4 w-4 text-[#4E9B85]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#102D27] tabular-nums dark:text-white">
            {daysSinceReservoir}
            <span className="ml-1 text-xs font-normal text-[#77827C]">days ago</span>
          </div>
          <div className="mt-2 text-xs text-[#77827C]">
            {daysSinceReservoir >= 7 ? 'Flush & descaling recommended' : 'Sanitary interval nominal'}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Log Maintenance & Upcoming Recommendations (5 cols) */}
        <div className="space-y-6 lg:col-span-5">
          <section className="cf-card p-4 sm:p-6">
            <h2 className="font-display text-base font-semibold text-[#102D27] dark:text-[#F2F5F3]">
              Record Maintenance Activity
            </h2>
            <p className="mt-0.5 text-xs text-[#77827C] dark:text-[#93A69D]">
              Log food-contact sanitization, sensor calibration, or mechanical inspections
            </p>

            <form onSubmit={handleLogMaintenance} className="mt-4 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#183F35] dark:text-[#DDEBE1]">
                  Procedure Type
                </label>
                <select
                  value={activityType}
                  onChange={(e) => {
                    const val = e.target.value;
                    setActivityType(val);
                    if (val.includes('Filter')) setResetTarget('filter');
                    else if (val.includes('Reservoir')) setResetTarget('reservoir');
                    else setResetTarget('none');
                  }}
                  className="w-full rounded-lg border border-[#102D27]/15 bg-[#F5F7F6]/50 px-3 py-2 text-sm text-[#102D27] dark:border-[#DDEBE1]/15 dark:bg-[#0B1915] dark:text-white"
                >
                  <option>Stainless-Steel Mesh Filter Sanitization</option>
                  <option>Water Reservoir Flush &amp; Float Switch Inspection</option>
                  <option>HX711 Load Cell 500 g Calibration Check</option>
                  <option>TCRT5000 Optical Sensor Lens Cleaning</option>
                  <option>Chamber Door Seal &amp; Bearing Inspection</option>
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#183F35] dark:text-[#DDEBE1]">
                  Technician Notes
                </label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Describe observations, reference weights, or parts cleaned..."
                  className="w-full rounded-lg border border-[#102D27]/15 bg-[#F5F7F6]/50 p-3 text-xs text-[#102D27] outline-none focus:border-[#4E9B85] focus:bg-white dark:border-[#DDEBE1]/15 dark:bg-[#0B1915] dark:text-white"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-[#183F35] px-4 py-2 text-sm font-semibold text-white hover:bg-[#102D27] disabled:opacity-60 dark:bg-[#4E9B85]"
              >
                <PlusCircle className="h-4 w-4" />
                {saving ? 'Saving Log...' : 'Log Maintenance Entry'}
              </button>
            </form>
          </section>

          <section className="cf-card p-4 sm:p-6">
            <h3 className="text-sm font-semibold text-[#102D27] dark:text-[#F2F5F3]">
              Upcoming Recommendations &amp; Sensor Health
            </h3>
            <div className="mt-4 space-y-3">
              {[
                {
                  title: 'Removable Fine-Mesh Filter Basket',
                  desc: filterDueSoon
                    ? 'Cleaning threshold reached — remove tool-free mesh basket and sanitize.'
                    : `${filterInterval - cyclesSinceClean} extraction cycles remaining before scheduled rinse.`,
                  ok: !filterDueSoon,
                },
                {
                  title: 'Sensor Diagnostics Summary',
                  desc: telemetry?.safetyOk
                    ? 'TCRT5000, HX711, Container IR, Float Switch, and Door Interlock all nominal.'
                    : `Attention needed: ${telemetry?.activeFaults[0] ?? 'Check sensors'}`,
                  ok: Boolean(telemetry?.safetyOk),
                },
                {
                  title: 'Food-Grade Silicone Tubing & Reservoir',
                  desc: 'Inspect tubing for coconut fat buildup every 7 days and flush reservoir.',
                  ok: daysSinceReservoir < 7,
                },
              ].map((rec) => (
                <div
                  key={rec.title}
                  className="flex items-start gap-3 rounded-lg border border-[#102D27]/8 p-3 dark:border-[#DDEBE1]/10"
                >
                  {rec.ok ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#4E9B85]" />
                  ) : (
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  )}
                  <div>
                    <div className="text-xs font-semibold text-[#102D27] dark:text-white">{rec.title}</div>
                    <div className="mt-0.5 text-xs text-[#77827C] dark:text-[#93A69D]">{rec.desc}</div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Right: Maintenance History Table (7 cols) */}
        <section className="cf-card p-4 sm:p-6 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-[#102D27] dark:text-[#F2F5F3]">
              Maintenance &amp; Calibration History
            </h2>
            <span className="font-mono text-xs text-[#77827C] tabular-nums">{records.length} entries</span>
          </div>

          <div className="divide-y divide-[#102D27]/8 dark:divide-[#DDEBE1]/10">
            {records.map((r) => (
              <div key={r.id} className="py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[#102D27] dark:text-white">{r.activityType}</span>
                  <span className="font-mono text-xs text-[#77827C] tabular-nums">
                    {new Date(r.timestamp).toLocaleDateString()} · {r.performedBy}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#77827C] dark:text-[#93A69D]">{r.notes}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
