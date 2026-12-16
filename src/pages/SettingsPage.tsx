import React, { useEffect, useState } from 'react';
import { Lock, Moon, Save, ShieldAlert, Sun, UserPlus } from 'lucide-react';
import { useMachine } from '../context/MachineContext.tsx';
import type { AuthUser, MachineSettings } from '../types/machine.ts';

export const SettingsPage: React.FC = () => {
  const { settings, updateMachineSettings, user, authToken, setAuthModalOpen, showToast } = useMachine();
  const [form, setForm] = useState<MachineSettings | null>(null);
  const [saving, setSaving] = useState(false);

  const [operators, setOperators] = useState<AuthUser[]>([]);
  const [newUsername, setNewUsername] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<'operator' | 'admin'>('operator');
  const [creatingUser, setCreatingUser] = useState(false);

  useEffect(() => {
    if (settings) setForm(settings);
  }, [settings]);

  useEffect(() => {
    if (user?.role === 'admin' && authToken) {
      fetch('/api/auth/users', { headers: { Authorization: `Bearer ${authToken}` } })
        .then((r) => (r.ok ? r.json() : { users: [] }))
        .then((d) => setOperators(d.users ?? []))
        .catch(() => {});
    } else {
      setOperators([]);
    }
  }, [user, authToken]);

  if (!form) {
    return <div className="h-96 animate-pulse rounded-xl bg-white/70 dark:bg-[#10241E]" />;
  }

  const isAdmin = user?.role === 'admin';

  const handleSaveGeneralAndPrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
    setSaving(true);
    const payload: Partial<MachineSettings> = {
      machineName: form.machineName,
      defaultDurationSec: form.defaultDurationSec,
      defaultTargetRpm: form.defaultTargetRpm,
      notifyCycleComplete: form.notifyCycleComplete,
      notifyLowWater: form.notifyLowWater,
      notifyFilterReminder: form.notifyFilterReminder,
      notifySafetyFault: form.notifySafetyFault,
      theme: form.theme,
    };
    if (isAdmin) {
      payload.minRpmLimit = form.minRpmLimit;
      payload.maxRpmLimit = form.maxRpmLimit;
      payload.densityThin = form.densityThin;
      payload.densityMedium = form.densityMedium;
      payload.densityThick = form.densityThick;
      payload.servoTransitOffsetG = form.servoTransitOffsetG;
      payload.filterCleanIntervalCycles = form.filterCleanIntervalCycles;
      payload.reservoirCleanIntervalDays = form.reservoirCleanIntervalDays;
    }
    const res = await updateMachineSettings(payload);
    setSaving(false);
    if (!res.ok && res.error) showToast(res.error, 'error');
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    setCreatingUser(true);
    try {
      const res = await fetch('/api/auth/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          username: newUsername,
          fullName: newFullName,
          role: newRole,
          password: newPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Could not create user', 'error');
      } else {
        setOperators((prev) => [...prev, data.user]);
        setNewUsername('');
        setNewFullName('');
        setNewPassword('');
        showToast(`Created ${data.user.role} account for ${data.user.username}`, 'success');
      }
    } catch {
      showToast('Network error creating operator account', 'error');
    } finally {
      setCreatingUser(false);
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSaveGeneralAndPrefs} className="space-y-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* General Machine Configuration & Theme */}
          <section className="cf-card p-4 sm:p-6">
            <h2 className="font-display text-base font-semibold text-[#102D27] dark:text-[#F2F5F3]">
              Machine Configuration &amp; Appearance
            </h2>
            <p className="mt-0.5 text-xs text-[#77827C] dark:text-[#93A69D]">
              Default cycle presets, unit identifier, and application theme
            </p>

            <div className="mt-5 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#183F35] dark:text-[#DDEBE1]">
                  Machine Display Name
                </label>
                <input
                  type="text"
                  value={form.machineName}
                  onChange={(e) => setForm({ ...form, machineName: e.target.value })}
                  className="w-full rounded-lg border border-[#102D27]/15 bg-[#F5F7F6]/50 px-3.5 py-2 text-sm text-[#102D27] dark:border-[#DDEBE1]/15 dark:bg-[#0B1915] dark:text-white"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#183F35] dark:text-[#DDEBE1]">
                    Default Duration (sec)
                  </label>
                  <input
                    type="number"
                    min={15}
                    max={300}
                    value={form.defaultDurationSec}
                    onChange={(e) => setForm({ ...form, defaultDurationSec: Number(e.target.value) })}
                    className="w-full rounded-lg border border-[#102D27]/15 bg-[#F5F7F6]/50 px-3 py-2 font-mono text-sm text-[#102D27] tabular-nums dark:border-[#DDEBE1]/15 dark:bg-[#0B1915] dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#183F35] dark:text-[#DDEBE1]">
                    Default Target RPM
                  </label>
                  <input
                    type="number"
                    min={form.minRpmLimit}
                    max={form.maxRpmLimit}
                    step={50}
                    value={form.defaultTargetRpm}
                    onChange={(e) => setForm({ ...form, defaultTargetRpm: Number(e.target.value) })}
                    className="w-full rounded-lg border border-[#102D27]/15 bg-[#F5F7F6]/50 px-3 py-2 font-mono text-sm text-[#102D27] tabular-nums dark:border-[#DDEBE1]/15 dark:bg-[#0B1915] dark:text-white"
                  />
                </div>
              </div>

              {/* Application Theme */}
              <div>
                <label className="mb-2 block text-xs font-medium text-[#183F35] dark:text-[#DDEBE1]">
                  Application Theme
                </label>
                <div className="grid grid-cols-1 gap-2 rounded-xl bg-[#F5F7F6] p-1.5 dark:bg-[#0B1915] sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, theme: 'light' })}
                    className={`inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                      form.theme === 'light'
                        ? 'bg-white text-[#102D27] shadow-sm'
                        : 'text-[#77827C] hover:text-[#102D27] dark:text-[#93A69D]'
                    }`}
                  >
                    <Sun className="h-3.5 w-3.5" />
                    Warm Cream (Light)
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, theme: 'dark' })}
                    className={`inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                      form.theme === 'dark'
                        ? 'bg-[#183F35] text-white shadow-sm'
                        : 'text-[#77827C] hover:text-[#102D27] dark:text-[#93A69D]'
                    }`}
                  >
                    <Moon className="h-3.5 w-3.5" />
                    Deep Forest (Dark)
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Notification Preferences */}
          <section className="cf-card p-4 sm:p-6">
            <h2 className="font-display text-base font-semibold text-[#102D27] dark:text-[#F2F5F3]">
              Notification Preferences
            </h2>
            <p className="mt-0.5 text-xs text-[#77827C] dark:text-[#93A69D]">
              Configure automated operational alerts and maintenance reminders
            </p>

            <div className="mt-5 space-y-3">
              {[
                {
                  key: 'notifyCycleComplete' as const,
                  title: 'Cycle Completion Alerts',
                  desc: 'Notify when servo cutoff completes target dispensing mass.',
                },
                {
                  key: 'notifyLowWater' as const,
                  title: 'Reservoir Float Low-Water Warnings',
                  desc: 'Alert immediately when reservoir level drops below 15%.',
                },
                {
                  key: 'notifyFilterReminder' as const,
                  title: 'Mesh Filter Sanitization Reminders',
                  desc: 'Warn when extraction cycles meet cleaning interval.',
                },
                {
                  key: 'notifySafetyFault' as const,
                  title: 'Critical Safety Interlock & E-Stop Alerts',
                  desc: 'Immediate alert on door open, missing container, or E-Stop.',
                },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex cursor-pointer items-start justify-between gap-4 rounded-lg border border-[#102D27]/8 p-3.5 hover:bg-[#F5F7F6]/50 dark:border-[#DDEBE1]/10 dark:hover:bg-[#0B1915]"
                >
                  <div>
                    <div className="text-xs font-semibold text-[#102D27] dark:text-white">{item.title}</div>
                    <div className="mt-0.5 text-[11px] text-[#77827C] dark:text-[#93A69D]">{item.desc}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={form[item.key]}
                    onChange={(e) => setForm({ ...form, [item.key]: e.target.checked })}
                    className="mt-0.5 h-4 w-4 accent-[#183F35] dark:accent-[#4E9B85]"
                  />
                </label>
              ))}
            </div>
          </section>
        </div>

        {/* Safety-Critical Motor Limits & Density Calibration (Admin Locked) */}
        <section className="cf-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#102D27]/8 pb-4 dark:border-[#DDEBE1]/10">
            <div className="flex items-center gap-2.5">
              {isAdmin ? (
                <ShieldAlert className="h-5 w-5 text-[#4E9B85]" />
              ) : (
                <Lock className="h-5 w-5 text-amber-600" />
              )}
              <div>
                <h2 className="font-display text-base font-semibold text-[#102D27] dark:text-[#F2F5F3]">
                  Safety-Critical Calibration &amp; Speed Limits
                </h2>
                <p className="text-xs text-[#77827C] dark:text-[#93A69D]">
                  Restricted to authorized Administrators · Controls PWM bounds and Equation 4.1 mL-to-gram conversion
                </p>
              </div>
            </div>
            {!isAdmin && (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200"
              >
                Administrator Sign-In Required
              </button>
            )}
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#183F35] dark:text-[#DDEBE1]">
                Min Motor Speed (RPM)
              </label>
              <input
                type="number"
                disabled={!isAdmin}
                min={300}
                max={1200}
                step={50}
                value={form.minRpmLimit}
                onChange={(e) => setForm({ ...form, minRpmLimit: Number(e.target.value) })}
                className="w-full rounded-lg border border-[#102D27]/15 bg-[#F5F7F6]/50 px-3 py-2 font-mono text-sm tabular-nums disabled:opacity-60 dark:border-[#DDEBE1]/15 dark:bg-[#0B1915] dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#183F35] dark:text-[#DDEBE1]">
                Max Motor Speed (RPM)
              </label>
              <input
                type="number"
                disabled={!isAdmin}
                min={800}
                max={2400}
                step={50}
                value={form.maxRpmLimit}
                onChange={(e) => setForm({ ...form, maxRpmLimit: Number(e.target.value) })}
                className="w-full rounded-lg border border-[#102D27]/15 bg-[#F5F7F6]/50 px-3 py-2 font-mono text-sm tabular-nums disabled:opacity-60 dark:border-[#DDEBE1]/15 dark:bg-[#0B1915] dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#183F35] dark:text-[#DDEBE1]">
                Filter Clean Interval (Cycles)
              </label>
              <input
                type="number"
                disabled={!isAdmin}
                min={1}
                max={50}
                value={form.filterCleanIntervalCycles}
                onChange={(e) => setForm({ ...form, filterCleanIntervalCycles: Number(e.target.value) })}
                className="w-full rounded-lg border border-[#102D27]/15 bg-[#F5F7F6]/50 px-3 py-2 font-mono text-sm tabular-nums disabled:opacity-60 dark:border-[#DDEBE1]/15 dark:bg-[#0B1915] dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#183F35] dark:text-[#DDEBE1]">
                Servo Transit Offset M_offset (g)
              </label>
              <input
                type="number"
                disabled={!isAdmin}
                step={0.1}
                min={0}
                max={10}
                value={form.servoTransitOffsetG}
                onChange={(e) => setForm({ ...form, servoTransitOffsetG: Number(e.target.value) })}
                className="w-full rounded-lg border border-[#102D27]/15 bg-[#F5F7F6]/50 px-3 py-2 font-mono text-sm tabular-nums disabled:opacity-60 dark:border-[#DDEBE1]/15 dark:bg-[#0B1915] dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#183F35] dark:text-[#DDEBE1]">
                Thin Extract Density (g/mL)
              </label>
              <input
                type="number"
                disabled={!isAdmin}
                step={0.001}
                min={0.95}
                max={1.15}
                value={form.densityThin}
                onChange={(e) => setForm({ ...form, densityThin: Number(e.target.value) })}
                className="w-full rounded-lg border border-[#102D27]/15 bg-[#F5F7F6]/50 px-3 py-2 font-mono text-sm tabular-nums disabled:opacity-60 dark:border-[#DDEBE1]/15 dark:bg-[#0B1915] dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#183F35] dark:text-[#DDEBE1]">
                Medium Extract Density (g/mL)
              </label>
              <input
                type="number"
                disabled={!isAdmin}
                step={0.001}
                min={0.95}
                max={1.15}
                value={form.densityMedium}
                onChange={(e) => setForm({ ...form, densityMedium: Number(e.target.value) })}
                className="w-full rounded-lg border border-[#102D27]/15 bg-[#F5F7F6]/50 px-3 py-2 font-mono text-sm tabular-nums disabled:opacity-60 dark:border-[#DDEBE1]/15 dark:bg-[#0B1915] dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#183F35] dark:text-[#DDEBE1]">
                Thick Extract Density (g/mL)
              </label>
              <input
                type="number"
                disabled={!isAdmin}
                step={0.001}
                min={0.95}
                max={1.15}
                value={form.densityThick}
                onChange={(e) => setForm({ ...form, densityThick: Number(e.target.value) })}
                className="w-full rounded-lg border border-[#102D27]/15 bg-[#F5F7F6]/50 px-3 py-2 font-mono text-sm tabular-nums disabled:opacity-60 dark:border-[#DDEBE1]/15 dark:bg-[#0B1915] dark:text-white"
              />
            </div>
          </div>

          <div className="mt-6 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#183F35] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#102D27] disabled:opacity-60 dark:bg-[#4E9B85]"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Saving Configuration...' : 'Save Machine Settings'}
            </button>
          </div>
        </section>
      </form>

      {/* Operator Account Management (Admin only) */}
      <section className="cf-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#102D27]/8 pb-4 dark:border-[#DDEBE1]/10">
          <div>
            <h2 className="font-display text-base font-semibold text-[#102D27] dark:text-[#F2F5F3]">
              User Account &amp; Access Control
            </h2>
            <p className="text-xs text-[#77827C] dark:text-[#93A69D]">
              Signed in as: {user ? `${user.fullName} (${user.username} · ${user.role})` : 'Not signed in'}
            </p>
          </div>
        </div>

        {isAdmin ? (
          <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <form onSubmit={handleCreateUser} className="space-y-3 lg:col-span-5">
              <div className="text-xs font-semibold text-[#183F35] dark:text-[#DDEBE1]">
                Add Authorized Operator
              </div>
              <input
                type="text"
                required
                minLength={3}
                placeholder="Username"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                className="w-full rounded-lg border border-[#102D27]/15 bg-[#F5F7F6]/50 px-3 py-2 text-xs text-[#102D27] dark:border-[#DDEBE1]/15 dark:bg-[#0B1915] dark:text-white"
              />
              <input
                type="text"
                required
                placeholder="Full Name"
                value={newFullName}
                onChange={(e) => setNewFullName(e.target.value)}
                className="w-full rounded-lg border border-[#102D27]/15 bg-[#F5F7F6]/50 px-3 py-2 text-xs text-[#102D27] dark:border-[#DDEBE1]/15 dark:bg-[#0B1915] dark:text-white"
              />
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as 'operator' | 'admin')}
                  className="rounded-lg border border-[#102D27]/15 bg-[#F5F7F6]/50 px-3 py-2 text-xs text-[#102D27] dark:border-[#DDEBE1]/15 dark:bg-[#0B1915] dark:text-white"
                >
                  <option value="operator">Operator</option>
                  <option value="admin">Administrator</option>
                </select>
                <input
                  type="password"
                  required
                  minLength={6}
                  placeholder="Password (min 6)"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="rounded-lg border border-[#102D27]/15 bg-[#F5F7F6]/50 px-3 py-2 text-xs text-[#102D27] dark:border-[#DDEBE1]/15 dark:bg-[#0B1915] dark:text-white"
                />
              </div>
              <button
                type="submit"
                disabled={creatingUser}
                className="inline-flex min-h-[38px] w-full items-center justify-center gap-2 rounded-lg bg-[#183F35] px-4 py-2 text-xs font-semibold text-white hover:bg-[#102D27] dark:bg-[#4E9B85] sm:w-auto"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Create Account
              </button>
            </form>

            <div className="lg:col-span-7">
              <div className="mb-2 text-xs font-semibold text-[#183F35] dark:text-[#DDEBE1]">
                Registered System Accounts
              </div>
              <div className="divide-y divide-[#102D27]/8 rounded-lg border border-[#102D27]/10 dark:divide-[#DDEBE1]/10 dark:border-[#DDEBE1]/10">
                {operators.map((op) => (
                  <div key={op.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
                    <div>
                      <span className="font-semibold text-[#102D27] dark:text-white">{op.fullName}</span>
                      <span className="ml-2 font-mono text-[#77827C]">@{op.username}</span>
                    </div>
                    <span className="font-mono text-[11px] font-semibold uppercase text-[#4E9B85]">
                      {op.role}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-[#77827C]">
            <span>Sign in with an Administrator account to view and manage authorized operators.</span>
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="rounded-lg bg-[#183F35] px-4 py-2 text-xs font-semibold text-white dark:bg-[#4E9B85]"
            >
              Sign In
            </button>
          </div>
        )}
      </section>
    </div>
  );
};
