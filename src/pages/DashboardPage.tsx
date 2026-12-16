import React from 'react';
import { Activity, ArrowRight, ShieldCheck, Usb } from 'lucide-react';
import { WorkflowTelemetry } from '../components/WorkflowTelemetry.tsx';
import { useMachine } from '../context/MachineContext.tsx';

export const DashboardPage: React.FC = () => {
  const { telemetry, serialConnected, serialPortLabel, setActivePage } = useMachine();
  const linkStatus = serialConnected
    ? `USB connected · ${serialPortLabel}`
    : 'Controller disconnected · connect USB to view live readings';

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-7">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#12382D] p-6 text-white shadow-lg">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-[#B9DCCB]"><Activity size={16} /> COCONUT MILK DISPENSER</div>
          <h1 className="mt-2 text-2xl font-bold md:text-3xl">Workflow dashboard</h1>
          <p className="mt-1 text-sm text-[#D2E6DB]">{linkStatus} · Stage: {telemetry?.workflowStage ?? telemetry?.state ?? 'Waiting for data'}</p>
        </div>
        <button onClick={() => setActivePage('control')} className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-3 font-bold text-[#12382D] hover:bg-[#E7F4EC]">
          <Usb size={17} /> Connect &amp; control <ArrowRight size={16} />
        </button>
      </header>

      <section className="grid gap-3 md:grid-cols-3">
        {[
          ['LOW mode', 'Motor 30 s · Pump 15 s'],
          ['HIGH mode', 'Motor 60 s · Pump 20 s'],
          ['Dispense cutoff', `${telemetry?.milkTargetWeightG ?? 200} g · door opens after 10 s`],
        ].map(([title, detail]) => <div key={title} className="rounded-xl border border-[#DDE7E1] bg-white p-4 dark:border-[#263B34] dark:bg-[#10241E]"><div className="font-bold text-[#17382F] dark:text-white">{title}</div><div className="mt-1 text-sm text-[#73827B] dark:text-[#A3B3AC]">{detail}</div></div>)}
      </section>

      <div className="flex items-center gap-2 text-lg font-bold text-[#17382F] dark:text-white"><ShieldCheck size={19} /> Live machine readings</div>
      <WorkflowTelemetry telemetry={telemetry} />

      <section className="rounded-2xl border border-[#DDE7E1] bg-white p-5 dark:border-[#263B34] dark:bg-[#10241E]">
        <h2 className="font-bold text-[#17382F] dark:text-white">Automatic cycle</h2>
        <ol className="mt-3 grid gap-3 text-sm text-[#5F7169] dark:text-[#C0CEC7] md:grid-cols-3">
          <li className="rounded-lg bg-[#F1F6F2] p-3 dark:bg-[#172D26]">1. Check safety lid, water, coconut IR, ≥50 g scrap, load cells, and closed dispensing door.</li>
          <li className="rounded-lg bg-[#F1F6F2] p-3 dark:bg-[#172D26]">2. Start motor and pump together. Pump stops at its mode timer; motor stops at its mode timer.</li>
          <li className="rounded-lg bg-[#F1F6F2] p-3 dark:bg-[#172D26]">3. Stepper opens after 10 s and closes the milk door at 200 g; cycle ends only when all outputs are off and door is closed.</li>
        </ol>
      </section>
    </div>
  );
};
