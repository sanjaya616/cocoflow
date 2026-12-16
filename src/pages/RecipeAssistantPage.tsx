import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ChefHat,
  Database,
  ExternalLink,
  Globe,
  Minus,
  Plus,
  Search,
  Sliders,
  Sparkles,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog.tsx';
import { useMachine } from '../context/MachineContext.tsx';
import type {
  MilkThickness,
  PredictionMode,
  RecipePredictionResult,
  RecipePreset,
} from '../types/machine.ts';

export const RecipeAssistantPage: React.FC = () => {
  const { setPendingTransfer, setActivePage, showToast } = useMachine();

  const [presets, setPresets] = useState<RecipePreset[]>([]);
  const [dishName, setDishName] = useState('Dhal Curry');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [servings, setServings] = useState(5);
  const [milkThickness, setMilkThickness] = useState<MilkThickness>('Medium');
  const [predictionMode, setPredictionMode] = useState<PredictionMode>('real_world');
  const [predicting, setPredicting] = useState(false);
  const [predictionError, setPredictionError] = useState<string | null>(null);
  const [result, setResult] = useState<RecipePredictionResult | null>(null);
  const [adjustedMl, setAdjustedMl] = useState<number>(250);
  const [confirmTransferOpen, setConfirmTransferOpen] = useState(false);

  useEffect(() => {
    fetch('/api/recipes')
      .then((r) => r.json())
      .then((d) => setPresets(d.recipes ?? []))
      .catch(() => {});
  }, []);

  const filteredPresets = presets.filter((p) =>
    p.dishName.toLowerCase().includes(dishName.trim().toLowerCase())
  );

  const runPrediction = async (overrideMode?: PredictionMode) => {
    const activeMode = overrideMode ?? predictionMode;
    if (!dishName.trim()) {
      showToast('Enter or select a dish name first', 'error');
      return;
    }
    if (overrideMode) {
      setPredictionMode(overrideMode);
    }
    setPredicting(true);
    setPredictionError(null);
    try {
      const res = await fetch('/api/recipes/predict', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dishName,
          servings,
          milkThickness,
          mode: activeMode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || 'Prediction failed';
        setPredictionError(msg);
        showToast(msg, 'error');
      } else {
        setResult(data);
        setAdjustedMl(data.predictedVolumeMl);
      }
    } catch {
      const msg = 'Unable to reach prediction service';
      setPredictionError(msg);
      showToast(msg, 'error');
    } finally {
      setPredicting(false);
    }
  };

  const handlePredict = (e: React.FormEvent) => {
    e.preventDefault();
    void runPrediction();
  };

  const handleConfirmTransfer = () => {
    if (!result) return;
    setConfirmTransferOpen(false);
    setPendingTransfer({
      recipeName: `${result.dishName} (${result.servings} servings)`,
      targetVolumeMl: adjustedMl,
      milkThickness: result.milkThickness,
      waterVolumeMl: Math.round((adjustedMl / Math.max(1, result.predictedVolumeMl)) * result.recommendedWaterMl),
      durationSec: result.recommendedDurationSec,
      targetRpm: result.recommendedRpm,
      source: 'AI Assistant',
    });
    setActivePage('control');
    showToast(`Transferred ${adjustedMl} mL target to Machine Control for confirmation`, 'info');
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Culinary Parameters Form (5 cols) */}
        <section className="cf-card p-4 sm:p-6 lg:col-span-5">
          <div className="flex items-center gap-3 border-b border-[#102D27]/8 pb-4 dark:border-[#DDEBE1]/10">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#DDEBE1] text-[#183F35] dark:bg-[#183F35] dark:text-[#5CB89E]">
              <ChefHat className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-[#102D27] dark:text-[#F2F5F3]">
                Culinary Portion Estimator
              </h2>
              <p className="text-xs text-[#77827C] dark:text-[#93A69D]">
                Predict exact coconut milk volume from real-world recipes &amp; machine history
              </p>
            </div>
          </div>

          <form onSubmit={handlePredict} className="mt-5 space-y-5">
            {/* Searchable Dish Input & Dropdown */}
            <div className="relative">
              <label className="mb-1.5 block text-xs font-medium text-[#183F35] dark:text-[#DDEBE1]">
                Dish Name
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#77827C]" />
                <input
                  type="text"
                  value={dishName}
                  onFocus={() => setDropdownOpen(true)}
                  onChange={(e) => {
                    setDishName(e.target.value);
                    setDropdownOpen(true);
                  }}
                  placeholder="Enter any dish (e.g. Thai Green Curry, Dhal Curry)..."
                  className="w-full rounded-lg border border-[#102D27]/15 bg-[#F5F7F6]/50 py-2.5 pl-9 pr-3 text-sm text-[#102D27] outline-none focus:border-[#4E9B85] focus:bg-white dark:border-[#DDEBE1]/15 dark:bg-[#0B1915] dark:text-white"
                />
              </div>

              {dropdownOpen && (
                <div className="absolute z-20 mt-1.5 max-h-56 w-full overflow-y-auto rounded-xl border border-[#102D27]/15 bg-white p-1.5 shadow-lg dark:border-[#DDEBE1]/15 dark:bg-[#10241E]">
                  {(filteredPresets.length > 0 ? filteredPresets : presets).map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setDishName(preset.dishName);
                        setMilkThickness(preset.defaultThickness);
                        setDropdownOpen(false);
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition-colors hover:bg-[#F5F7F6] dark:hover:bg-[#183F35]"
                    >
                      <span className="font-medium text-[#102D27] dark:text-[#F2F5F3]">{preset.dishName}</span>
                      <span className="font-mono text-[11px] text-[#77827C]">
                        {preset.baseVolumeMl} mL / {preset.baseServings}p
                      </span>
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setDropdownOpen(false)}
                    className="mt-1 w-full border-t border-[#102D27]/8 pt-1.5 text-center text-[11px] font-medium text-[#4E9B85]"
                  >
                    Close list
                  </button>
                </div>
              )}
            </div>

            {/* Number of People / Servings */}
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#183F35] dark:text-[#DDEBE1]">
                Number of People / Servings
              </label>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setServings((s) => Math.max(1, s - 1))}
                  className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#102D27]/15 bg-[#F5F7F6]/60 text-[#102D27] hover:bg-[#DDEBE1] dark:border-[#DDEBE1]/15 dark:bg-[#0B1915] dark:text-white"
                  aria-label="Decrease servings"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={servings}
                  onChange={(e) => setServings(Math.max(1, Math.min(30, Number(e.target.value))))}
                  className="h-10 w-24 rounded-lg border border-[#102D27]/15 bg-white text-center font-mono text-base font-bold text-[#102D27] tabular-nums dark:border-[#DDEBE1]/15 dark:bg-[#0B1915] dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => setServings((s) => Math.min(30, s + 1))}
                  className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#102D27]/15 bg-[#F5F7F6]/60 text-[#102D27] hover:bg-[#DDEBE1] dark:border-[#DDEBE1]/15 dark:bg-[#0B1915] dark:text-white"
                  aria-label="Increase servings"
                >
                  <Plus className="h-4 w-4" />
                </button>
                <span className="text-xs text-[#77827C]">servings</span>
              </div>
            </div>

            {/* Milk Thickness Preference */}
            <div>
              <label className="mb-2 block text-xs font-medium text-[#183F35] dark:text-[#DDEBE1]">
                Milk Thickness Preference
              </label>
              <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#F5F7F6] p-1.5 dark:bg-[#0B1915]">
                {(['Thin', 'Medium', 'Thick'] as MilkThickness[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setMilkThickness(t)}
                    className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
                      milkThickness === t
                        ? 'bg-white text-[#102D27] shadow-sm dark:bg-[#183F35] dark:text-white'
                        : 'text-[#77827C] hover:text-[#102D27] dark:text-[#93A69D]'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {/* Data Grounding Source Mode */}
            <div>
              <label className="mb-2 block text-xs font-medium text-[#183F35] dark:text-[#DDEBE1]">
                Prediction Data Source
              </label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setPredictionMode('real_world')}
                  className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-all ${
                    predictionMode === 'real_world'
                      ? 'border-[#4E9B85] bg-[#DDEBE1]/45 text-[#102D27] dark:bg-[#183F35]/60 dark:text-white'
                      : 'border-[#102D27]/12 bg-[#F5F7F6]/45 text-[#77827C] hover:border-[#102D27]/25 dark:border-[#DDEBE1]/10 dark:bg-[#0B1915] dark:text-[#93A69D]'
                  }`}
                >
                  <Globe className="mt-0.5 h-4 w-4 shrink-0 text-[#4E9B85]" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold">Real-World AI + Web</div>
                    <div className="mt-0.5 text-[11px] leading-snug opacity-85">
                      Live culinary search + unit calibration
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setPredictionMode('local')}
                  className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-all ${
                    predictionMode === 'local'
                      ? 'border-[#4E9B85] bg-[#DDEBE1]/45 text-[#102D27] dark:bg-[#183F35]/60 dark:text-white'
                      : 'border-[#102D27]/12 bg-[#F5F7F6]/45 text-[#77827C] hover:border-[#102D27]/25 dark:border-[#DDEBE1]/10 dark:bg-[#0B1915] dark:text-[#93A69D]'
                  }`}
                >
                  <Database className="mt-0.5 h-4 w-4 shrink-0 text-[#4E9B85]" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold">Offline Machine Model</div>
                    <div className="mt-0.5 text-[11px] leading-snug opacity-85">
                      Local regression + logged runs
                    </div>
                  </div>
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={predicting}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#183F35] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#102D27] disabled:opacity-60 dark:bg-[#4E9B85] dark:hover:bg-[#3f8672]"
            >
              {predictionMode === 'real_world' ? (
                <Globe className="h-4 w-4" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              {predicting
                ? predictionMode === 'real_world'
                  ? 'Searching Real-World Data...'
                  : 'Calculating Quantity...'
                : predictionMode === 'real_world'
                ? 'Predict with Real-World Data'
                : 'Predict Required Quantity'}
            </button>
          </form>
        </section>

        {/* Right: Prediction Result Panel & Machine Transfer (7 cols) */}
        <section className="cf-card flex flex-col justify-between p-4 sm:p-6 lg:col-span-7">
          {predictionError && (
            <div className="mb-4 rounded-xl border border-amber-500/35 bg-amber-50/90 p-4 text-xs text-amber-950 dark:border-amber-400/30 dark:bg-amber-950/35 dark:text-amber-100">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <div className="min-w-0 flex-1 space-y-2">
                  <p className="leading-relaxed font-medium">{predictionError}</p>
                  <button
                    type="button"
                    disabled={predicting}
                    onClick={() => void runPrediction('local')}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#183F35] px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#102D27] dark:bg-[#4E9B85]"
                  >
                    <Database className="h-3.5 w-3.5" />
                    Run Offline Machine Model Instead
                  </button>
                </div>
              </div>
            </div>
          )}

          {!result ? (
            <div className="flex flex-1 flex-col items-center justify-center py-12 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#DDEBE1]/70 text-[#183F35] dark:bg-[#183F35] dark:text-[#5CB89E]">
                <Sliders className="h-6 w-6" />
              </div>
              <h3 className="mt-4 font-display text-base font-semibold text-[#102D27] dark:text-[#F2F5F3]">
                Ready for Real-World &amp; Calibrated Prediction
              </h3>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#77827C] dark:text-[#93A69D]">
                Enter any Sri Lankan or international dish such as{' '}
                <span className="font-semibold text-[#183F35] dark:text-[#DDEBE1]">Thai Green Curry</span>,{' '}
                <span className="font-semibold text-[#183F35] dark:text-[#DDEBE1]">Beef Rendang</span>, or{' '}
                <span className="font-semibold text-[#183F35] dark:text-[#DDEBE1]">Dhal Curry</span> to fuse live web culinary data with this machine&apos;s extraction history.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDishName('Dhal Curry');
                    setServings(5);
                    setMilkThickness('Medium');
                  }}
                  className="rounded-lg border border-[#102D27]/15 px-3.5 py-2 text-xs font-medium text-[#183F35] hover:bg-[#F5F7F6] dark:border-[#DDEBE1]/15 dark:text-[#DDEBE1] dark:hover:bg-[#183F35]"
                >
                  Dhal Curry · 5p · Medium
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDishName('Thai Green Curry');
                    setServings(4);
                    setMilkThickness('Thick');
                  }}
                  className="rounded-lg border border-[#102D27]/15 px-3.5 py-2 text-xs font-medium text-[#183F35] hover:bg-[#F5F7F6] dark:border-[#DDEBE1]/15 dark:text-[#DDEBE1] dark:hover:bg-[#183F35]"
                >
                  Thai Green Curry · 4p · Thick
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#102D27]/8 pb-4 dark:border-[#DDEBE1]/10">
                <div>
                  <div className="text-xs text-[#77827C] dark:text-[#93A69D]">
                    {result.dishName} · {result.servings} Servings · {result.milkThickness} Milk
                  </div>
                  <h3 className="mt-1 font-display text-3xl font-bold text-[#102D27] tabular-nums dark:text-white">
                    {result.predictedVolumeMl} mL
                    <span className="ml-2 text-base font-normal text-[#77827C]">predicted coconut milk</span>
                  </h3>
                </div>
                <div className="text-right font-mono text-[11px] text-[#4E9B85]">{result.modelSource}</div>
              </div>

              <div className="space-y-2.5">
                <p className="rounded-lg bg-[#F5F7F6]/80 px-4 py-3 text-xs leading-relaxed text-[#183F35] dark:bg-[#0B1915] dark:text-[#DDEBE1]">
                  {result.culinaryNote}
                </p>

                {result.realWorldInsight && (
                  <div className="rounded-lg border border-[#4E9B85]/25 bg-[#DDEBE1]/30 px-4 py-3 text-xs leading-relaxed text-[#102D27] dark:bg-[#183F35]/35 dark:text-[#DDEBE1]">
                    <span className="font-semibold text-[#183F35] dark:text-[#5CB89E]">
                      Real-World &amp; Unit Calibration:{' '}
                    </span>
                    {result.realWorldInsight}
                  </div>
                )}
              </div>

              {/* Density & Extraction Breakdown */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-[#102D27]/8 p-3 dark:border-[#DDEBE1]/10">
                  <div className="text-[11px] text-[#77827C]">Cutoff Mass</div>
                  <div className="mt-1 font-mono text-lg font-bold text-[#102D27] tabular-nums dark:text-white">
                    {result.estimatedWeightG} g
                  </div>
                </div>
                <div className="rounded-lg border border-[#102D27]/8 p-3 dark:border-[#DDEBE1]/10">
                  <div className="text-[11px] text-[#77827C]">Density Factor</div>
                  <div className="mt-1 font-mono text-lg font-bold text-[#102D27] tabular-nums dark:text-white">
                    {result.densityUsed.toFixed(3)}
                  </div>
                </div>
                <div className="rounded-lg border border-[#102D27]/8 p-3 dark:border-[#DDEBE1]/10">
                  <div className="text-[11px] text-[#77827C]">Water Addition</div>
                  <div className="mt-1 font-mono text-lg font-bold text-[#102D27] tabular-nums dark:text-white">
                    {result.recommendedWaterMl} mL
                  </div>
                </div>
                <div className="rounded-lg border border-[#102D27]/8 p-3 dark:border-[#DDEBE1]/10">
                  <div className="text-[11px] text-[#77827C]">Motor Profile</div>
                  <div className="mt-1 font-mono text-lg font-bold text-[#102D27] tabular-nums dark:text-white">
                    {result.recommendedRpm} <span className="text-xs font-normal">RPM</span>
                  </div>
                </div>
              </div>

              {/* Empirical Machine Telemetry Context */}
              {result.empiricalCalibration && result.empiricalCalibration.avgYieldAccuracyPct !== null && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#102D27]/8 bg-[#F5F7F6]/50 px-3.5 py-2.5 text-[11px] text-[#77827C] dark:border-[#DDEBE1]/10 dark:bg-[#0B1915]/70 dark:text-[#93A69D]">
                  <span>
                    Historical Match:{' '}
                    <strong className="text-[#102D27] dark:text-[#F2F5F3]">
                      {result.empiricalCalibration.matchedSessionsCount > 0
                        ? `${result.empiricalCalibration.matchedSessionsCount} dish runs`
                        : `${result.empiricalCalibration.thicknessSessionsCount} ${result.milkThickness.toLowerCase()} runs`}
                    </strong>
                  </span>
                  <span className="font-mono">
                    Avg Yield Accuracy: {result.empiricalCalibration.avgYieldAccuracyPct}% ·{' '}
                    {result.recommendedDurationSec}s cycle
                  </span>
                </div>
              )}

              {/* Real-World Google Search Citations */}
              {result.groundingSources && result.groundingSources.length > 0 && (
                <div className="rounded-xl border border-[#102D27]/10 bg-white/70 p-3.5 dark:border-[#DDEBE1]/10 dark:bg-[#0B1915]/70">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#183F35] dark:text-[#5CB89E]">
                    <Globe className="h-3.5 w-3.5 shrink-0" />
                    <span>Real-World Culinary References ({result.groundingSources.length})</span>
                  </div>
                  <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {result.groundingSources.slice(0, 6).map((src, idx) => (
                      <a
                        key={`${src.uri}-${idx}`}
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex min-h-[38px] items-center justify-between gap-2 rounded-lg border border-[#102D27]/10 bg-[#F5F7F6]/70 px-3 py-2 text-xs text-[#102D27] transition-colors hover:border-[#4E9B85] hover:bg-[#DDEBE1]/40 dark:border-[#DDEBE1]/10 dark:bg-[#10241E] dark:text-[#F2F5F3] dark:hover:bg-[#183F35]"
                      >
                        <span className="truncate font-medium">{src.title}</span>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#4E9B85]" />
                      </a>
                    ))}
                  </div>
                  {result.searchQueries && result.searchQueries.length > 0 && (
                    <div className="mt-2 truncate text-[11px] text-[#77827C] dark:text-[#93A69D]">
                      Search query: {result.searchQueries.join(' · ')}
                    </div>
                  )}
                </div>
              )}

              {/* Fine-tune & Send to Machine Control */}
              <div className="rounded-xl border border-[#4E9B85]/35 bg-[#DDEBE1]/35 p-4 dark:bg-[#183F35]/50">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div>
                    <label className="block text-xs font-semibold text-[#102D27] dark:text-white">
                      Fine-Tune Target Volume before Transfer (mL)
                    </label>
                    <p className="text-[11px] text-[#77827C] dark:text-[#A8BFA8]">
                      You will confirm this quantity on Machine Control before the motor starts.
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <input
                      type="number"
                      min={20}
                      max={1500}
                      step={5}
                      value={adjustedMl}
                      onChange={(e) => setAdjustedMl(Math.max(20, Math.min(1500, Number(e.target.value))))}
                      className="w-24 rounded-lg border border-[#102D27]/20 bg-white px-3 py-2 text-right font-mono text-sm font-bold text-[#102D27] tabular-nums dark:border-[#DDEBE1]/20 dark:bg-[#0B1915] dark:text-white"
                    />
                    <span className="font-mono text-xs text-[#77827C]">mL</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setConfirmTransferOpen(true)}
                  className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#183F35] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#102D27] dark:bg-[#4E9B85] dark:hover:bg-[#3f8672]"
                >
                  Send Predicted Quantity to Machine Control
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Quick Recipe Presets Grid */}
      <section className="cf-card p-4 sm:p-6">
        <h3 className="text-sm font-semibold text-[#102D27] dark:text-[#F2F5F3]">
          Standard Sri Lankan Recipe Catalog ({presets.length} calibrated dishes)
        </h3>
        <p className="mt-0.5 text-xs text-[#77827C] dark:text-[#93A69D]">
          Click any dish preset to populate parameters for immediate volume estimation or direct transfer
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {presets.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setDishName(p.dishName);
                setServings(p.baseServings);
                setMilkThickness(p.defaultThickness);
              }}
              className="rounded-xl border border-[#102D27]/10 bg-[#F5F7F6]/45 p-3.5 text-left transition-colors hover:border-[#4E9B85] hover:bg-[#DDEBE1]/35 dark:border-[#DDEBE1]/10 dark:bg-[#0B1915] dark:hover:bg-[#183F35]/60"
            >
              <div className="text-xs font-semibold text-[#102D27] dark:text-[#F2F5F3]">{p.dishName}</div>
              <div className="mt-1 flex items-center justify-between text-[11px] text-[#77827C] dark:text-[#93A69D]">
                <span>{p.category} · {p.defaultThickness}</span>
                <span className="font-mono font-semibold text-[#183F35] tabular-nums dark:text-[#5CB89E]">
                  {p.baseVolumeMl} mL / {p.baseServings}p
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>

      <ConfirmDialog
        open={confirmTransferOpen}
        title="Send Target Volume to Machine Control?"
        description="This loads the predicted coconut milk quantity and extraction profile into Machine Control. You will still verify safety interlocks and confirm start."
        details={[
          { label: 'Dish', value: result ? `${result.dishName} (${result.servings} servings)` : '' },
          { label: 'Confirmed Volume', value: `${adjustedMl} mL` },
          { label: 'Milk Thickness', value: result?.milkThickness ?? 'Medium' },
        ]}
        confirmLabel="Transfer to Machine Control"
        onConfirm={handleConfirmTransfer}
        onCancel={() => setConfirmTransferOpen(false)}
      />
    </div>
  );
};
