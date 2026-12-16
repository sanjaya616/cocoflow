import React, { useState } from 'react';
import { CircleStop, Clock3, Droplets, Play, RotateCw } from 'lucide-react';
import { useMachine } from '../context/MachineContext.tsx';

type Recipe = {
  id: string;
  name: string;
  description: string;
  motorSec: number;
  pumpSec: number;
  doorDelaySec: number;
  doorHoldSec: number;
  accent: string;
};

const RECIPES: Recipe[] = [
  { id: 'quick', name: 'Quick Extract', description: 'Short test or small batch', motorSec: 10, pumpSec: 10, doorDelaySec: 3, doorHoldSec: 3, accent: '#DCEDE2' },
  { id: 'standard', name: 'Standard Extract', description: 'Balanced short extraction', motorSec: 15, pumpSec: 15, doorDelaySec: 5, doorHoldSec: 5, accent: '#D9EAEF' },
  { id: 'extended', name: 'Extended Extract', description: 'Longer mixing cycle', motorSec: 30, pumpSec: 30, doorDelaySec: 6, doorHoldSec: 10, accent: '#F1E6D5' },
];

export const RecipesPage: React.FC = () => {
  const { telemetry, serialConnected, sendCommand } = useMachine();
  const [busyRecipe, setBusyRecipe] = useState<string | null>(null);
  const [notice, setNotice] = useState('Choose a recipe to send its timed sequence to the ESP32.');

  const runRecipe = async (recipe: Recipe) => {
    if (!serialConnected || busyRecipe) return;
    setBusyRecipe(recipe.id);
    setNotice('');
    try {
      const result = await sendCommand({
        type: 'START_RECIPE',
        payload: {
          motorSec: recipe.motorSec,
          pumpSec: recipe.pumpSec,
          doorDelaySec: recipe.doorDelaySec,
          doorHoldSec: recipe.doorHoldSec,
        },
      });
      setNotice(result.ok ? `${recipe.name} sent to ESP32.` : (result.error ?? 'Could not start recipe.'));
    } finally {
      setBusyRecipe(null);
    }
  };

  const stop = async () => {
    const result = await sendCommand({ type: 'STOP' });
    setNotice(result.ok ? 'STOP ALL sent.' : (result.error ?? 'Could not send STOP ALL.'));
  };

  const running = telemetry?.state === 'Extracting' || telemetry?.actuators.motorRelayOn || telemetry?.actuators.waterPumpActive;

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 md:p-7">
      <header className="rounded-2xl bg-[#12382D] p-6 text-white shadow-lg">
        <p className="text-sm font-semibold text-[#B9DCCB]">TIMED MACHINE RECIPES</p>
        <h1 className="mt-2 text-2xl font-bold">Choose an extraction cycle</h1>
        <p className="mt-2 max-w-3xl text-sm text-[#D2E6DB]">Each recipe starts the motor and water pump together. The dispensing stepper closes at the start if its position is open or unknown, opens after the listed delay, then closes after its hold time.</p>
      </header>

      <section className="grid gap-4 md:grid-cols-3" aria-label="Available recipes">
        {RECIPES.map((recipe) => (
          <article key={recipe.id} className="rounded-2xl border border-[#DDE7E1] bg-white p-5 shadow-sm dark:border-[#263B34] dark:bg-[#10241E]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="rounded-full px-3 py-1 text-xs font-bold text-[#17382F]" style={{ backgroundColor: recipe.accent }}>RECIPE</span>
                <h2 className="mt-4 text-lg font-bold text-[#17382F] dark:text-white">{recipe.name}</h2>
                <p className="mt-1 text-sm text-[#73827B] dark:text-[#A3B3AC]">{recipe.description}</p>
              </div>
              <Clock3 className="mt-1 text-[#4E9B85]" size={22} />
            </div>

            <dl className="mt-5 space-y-3 text-sm">
              <div className="flex justify-between rounded-lg bg-[#F1F6F2] px-3 py-2 dark:bg-[#172D26]"><dt>Motor</dt><dd className="font-bold">{recipe.motorSec} sec</dd></div>
              <div className="flex justify-between rounded-lg bg-[#F1F6F2] px-3 py-2 dark:bg-[#172D26]"><dt className="flex items-center gap-2"><Droplets size={15} />Pump</dt><dd className="font-bold">{recipe.pumpSec} sec</dd></div>
              <div className="flex justify-between rounded-lg bg-[#F1F6F2] px-3 py-2 dark:bg-[#172D26]"><dt className="flex items-center gap-2"><RotateCw size={15} />Door opens after</dt><dd className="font-bold">{recipe.doorDelaySec} sec</dd></div>
              <div className="flex justify-between rounded-lg bg-[#F1F6F2] px-3 py-2 dark:bg-[#172D26]"><dt>Door stays open</dt><dd className="font-bold">{recipe.doorHoldSec} sec</dd></div>
            </dl>

            <button type="button" disabled={!serialConnected || Boolean(busyRecipe) || running} onClick={() => void runRecipe(recipe)} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#A9D9B9] px-4 py-3 font-bold text-[#12382D] disabled:cursor-not-allowed disabled:opacity-45">
              <Play size={17} />{busyRecipe === recipe.id ? 'Sending…' : 'Run recipe'}
            </button>
          </article>
        ))}
      </section>

      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#DDE7E1] bg-white p-4 dark:border-[#263B34] dark:bg-[#10241E]">
        <div>
          <h2 className="font-bold text-[#17382F] dark:text-white">Machine status</h2>
          <p className="mt-1 text-sm text-[#73827B] dark:text-[#A3B3AC]">{serialConnected ? `USB connected · ${telemetry?.state ?? 'Waiting for ESP32 status'}` : 'Connect the ESP32 by USB from Machine Control before running a recipe.'}</p>
          <p className="mt-1 text-xs text-[#73827B] dark:text-[#A3B3AC]" role="status">{notice}</p>
        </div>
        <button type="button" disabled={!serialConnected} onClick={() => void stop()} className="flex items-center gap-2 rounded-xl bg-[#F2C5C2] px-5 py-3 font-bold text-[#6B1E1E] disabled:opacity-45"><CircleStop size={17} />STOP ALL</button>
      </section>

      <p className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">Recipe runs intentionally skip automatic sensor preconditions. Use the physical STOP control or STOP ALL if you need to halt a run. Door position is estimated by step count because this setup has no stepper limit switch.</p>
    </div>
  );
};
