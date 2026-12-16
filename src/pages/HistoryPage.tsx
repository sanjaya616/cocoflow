import React, { useEffect, useState } from 'react';
import { Calendar, Download, Search } from 'lucide-react';
import { useMachine } from '../context/MachineContext.tsx';
import type { SessionRecord } from '../types/machine.ts';

export const HistoryPage: React.FC = () => {
  const { telemetry } = useMachine();
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Completed' | 'Stopped' | 'Error'>('All');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (statusFilter !== 'All') params.set('status', statusFilter);
    if (fromDate) params.set('from', fromDate);
    if (toDate) params.set('to', toDate);

    fetch(`/api/history?${params.toString()}`)
      .then((r) => r.json())
      .then((d) => {
        if (active) {
          setSessions(d.sessions ?? []);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [search, statusFilter, fromDate, toDate, telemetry?.totalCycles]);

  const handleExportCsv = () => {
    window.location.href = '/api/history/export';
  };

  return (
    <div className="space-y-6">
      {/* Filter & Export Toolbar */}
      <section className="cf-card p-4 sm:p-5">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="flex flex-1 flex-wrap items-center gap-3">
            <div className="relative w-full min-w-0 sm:min-w-[220px] sm:flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#77827C]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by Session ID, recipe, or source..."
                className="w-full rounded-2xl border border-[#102D27]/15 bg-[#F5F2EB]/60 py-2 pl-9 pr-3 text-sm text-[#102D27] outline-none focus:border-[#4E9B85] focus:bg-white dark:border-[#DDEBE1]/15 dark:bg-[#0B1915] dark:text-white"
              />
            </div>

            <div className="flex w-full items-center gap-1 overflow-x-auto rounded-2xl bg-[#F5F2EB] p-1 dark:bg-[#0B1915] sm:w-auto">
              {(['All', 'Completed', 'Stopped', 'Error'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`flex-1 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap sm:flex-initial ${
                    statusFilter === st
                      ? 'bg-white text-[#102D27] shadow-sm dark:bg-[#183F35] dark:text-white'
                      : 'text-[#77827C] hover:text-[#102D27] dark:text-[#93A69D]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex w-full flex-wrap items-center gap-2 text-xs text-[#77827C] sm:w-auto">
              <Calendar className="h-3.5 w-3.5 shrink-0" />
              <input
                type="date"
                aria-label="From date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="min-w-0 flex-1 rounded-xl border border-[#102D27]/15 bg-[#F5F2EB]/60 px-2.5 py-1.5 font-mono text-xs text-[#102D27] dark:border-[#DDEBE1]/15 dark:bg-[#0B1915] dark:text-white sm:flex-initial"
              />
              <span>to</span>
              <input
                type="date"
                aria-label="To date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="min-w-0 flex-1 rounded-xl border border-[#102D27]/15 bg-[#F5F2EB]/60 px-2.5 py-1.5 font-mono text-xs text-[#102D27] dark:border-[#DDEBE1]/15 dark:bg-[#0B1915] dark:text-white sm:flex-initial"
              />
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex min-h-[38px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-2xl bg-[#183F35] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#102D27] dark:bg-[#4E9B85] sm:w-auto"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          </div>
        </div>
      </section>

      {/* Sessions Table */}
      <section className="cf-card p-4 sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-[#102D27] dark:text-[#F2F5F3]">
            Extraction &amp; Dispensing Session Log
          </h2>
          <span className="font-mono text-xs text-[#77827C] tabular-nums">
            {sessions.length} records
          </span>
        </div>

        {loading ? (
          <div className="space-y-2">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-11 animate-pulse rounded bg-[#F5F7F6] dark:bg-[#0B1915]" />
            ))}
          </div>
        ) : sessions.length === 0 ? (
          <div className="py-12 text-center text-sm text-[#77827C]">
            No dispensing sessions match your current search or date filters.
          </div>
        ) : (
          <>
            {/* Mobile Compact Session Cards */}
            <div className="space-y-3 md:hidden">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className="rounded-2xl border border-[#102D27]/8 bg-[#F5F7F6]/70 p-3.5 dark:border-[#DDEBE1]/10 dark:bg-[#0B1915]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[#102D27] tabular-nums dark:text-white">
                      {s.id}
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        s.status === 'Completed'
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : s.status === 'Stopped'
                          ? 'text-amber-700 dark:text-amber-300'
                          : 'text-red-700 dark:text-red-300'
                      }`}
                    >
                      {s.status}
                    </span>
                  </div>
                  <div className="mt-1 text-xs font-medium text-[#183F35] dark:text-[#DDEBE1]">
                    {s.recipeName}
                    <span className="ml-1.5 font-normal text-[#77827C]">· {s.milkThickness}</span>
                  </div>
                  <div className="mt-1.5 font-mono text-[11px] text-[#77827C] tabular-nums">
                    {new Date(s.timestamp).toLocaleString([], {
                      month: 'short',
                      day: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                    {' · '}
                    {s.source}
                  </div>
                  <div className="mt-2 flex items-center justify-between border-t border-[#102D27]/8 pt-2 font-mono text-[11px] text-[#102D27] tabular-nums dark:border-[#DDEBE1]/10 dark:text-[#DDEBE1]">
                    <span>Target {s.targetVolumeMl} mL</span>
                    <span>{s.actualWeightG.toFixed(1)} g</span>
                    <span>{s.durationSec}s</span>
                  </div>
                </div>
              ))}
            </div>

            {/* Tablet & Desktop Engineering Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#102D27]/10 text-xs font-medium text-[#77827C] dark:border-[#DDEBE1]/12 dark:text-[#93A69D]">
                    <th className="py-2.5 pr-4">Session ID</th>
                    <th className="py-2.5 pr-4">Date &amp; Time</th>
                    <th className="py-2.5 pr-4">Selected Recipe</th>
                    <th className="py-2.5 pr-4 text-right">Target Vol</th>
                    <th className="py-2.5 pr-4 text-right">Actual Weight</th>
                    <th className="py-2.5 pr-4">Thickness</th>
                    <th className="py-2.5 pr-4 text-right">Duration</th>
                    <th className="py-2.5 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#102D27]/8 dark:divide-[#DDEBE1]/10">
                  {sessions.map((s) => (
                    <tr key={s.id} className="hover:bg-[#F5F7F6]/50 dark:hover:bg-[#0B1915]/50">
                      <td className="py-3 pr-4 font-mono text-xs font-semibold text-[#102D27] tabular-nums dark:text-white">
                        {s.id}
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs text-[#77827C] tabular-nums">
                        {new Date(s.timestamp).toLocaleString([], {
                          year: 'numeric',
                          month: 'short',
                          day: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="py-3 pr-4 text-xs font-medium text-[#183F35] dark:text-[#DDEBE1]">
                        {s.recipeName}
                        <span className="ml-2 font-normal text-[#77827C]">· {s.source}</span>
                      </td>
                      <td className="py-3 pr-4 text-right font-mono text-xs tabular-nums">
                        {s.targetVolumeMl} mL
                      </td>
                      <td className="py-3 pr-4 text-right font-mono text-xs font-medium tabular-nums">
                        {s.actualWeightG.toFixed(1)} g
                      </td>
                      <td className="py-3 pr-4 text-xs text-[#77827C] dark:text-[#93A69D]">
                        {s.milkThickness}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono text-xs tabular-nums">
                        {s.durationSec}s
                      </td>
                      <td className="py-3 text-right text-xs font-semibold">
                        <span
                          className={
                            s.status === 'Completed'
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : s.status === 'Stopped'
                              ? 'text-amber-700 dark:text-amber-300'
                              : 'text-red-700 dark:text-red-300'
                          }
                        >
                          {s.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
};
