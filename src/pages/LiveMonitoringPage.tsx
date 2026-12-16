import React from 'react';
import { Activity } from 'lucide-react';
import { WorkflowTelemetry } from '../components/WorkflowTelemetry.tsx';
import { useMachine } from '../context/MachineContext.tsx';

export const LiveMonitoringPage: React.FC = () => {
  const { telemetry, telemetryHistory } = useMachine();
  return (
    <main className="mx-auto max-w-7xl space-y-5 p-4 md:p-7">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-[#17382F] dark:text-white"><Activity /> Live machine monitoring</h1>
        <p className="mt-1 text-sm text-[#73827B] dark:text-[#A3B3AC]">Live values parsed from the ESP32 workflow DATA frame.</p>
      </header>
      <WorkflowTelemetry telemetry={telemetry} />
      <section className="rounded-xl border border-[#DDE7E1] bg-white p-4 dark:border-[#263B34] dark:bg-[#10241E]">
        <h2 className="font-bold text-[#17382F] dark:text-white">Recent samples</h2>
        <div className="mt-3 max-h-72 overflow-auto">
          <table className="w-full text-left text-sm"><thead className="text-xs uppercase text-[#73827B]"><tr><th className="p-2">Time</th><th className="p-2">Scrap g</th><th className="p-2">Milk g</th><th className="p-2">RPM</th><th className="p-2">Cycle</th></tr></thead>
            <tbody>{telemetryHistory.slice().reverse().map((point, i) => <tr key={`${point.time}-${i}`} className="border-t border-[#E4ECE7] dark:border-[#263B34]"><td className="p-2">{point.time}</td><td className="p-2">{(point.scrapWeightG ?? 0).toFixed(1)}</td><td className="p-2">{point.weightG.toFixed(1)}</td><td className="p-2">{point.rpm.toFixed(0)}</td><td className="p-2">{point.progressPct.toFixed(0)}%</td></tr>)}</tbody>
          </table>
        </div>
      </section>
    </main>
  );
};
