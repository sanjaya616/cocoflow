import React, { useState } from 'react';
import { Lock, UserCheck, X } from 'lucide-react';
import { useMachine } from '../context/MachineContext.tsx';

export const AuthModal: React.FC = () => {
  const { authModalOpen, setAuthModalOpen, hasAdmin, envPasscodeConfigured, claimAdmin, login } = useMachine();

  const isFirstRunClaim = !hasAdmin && !envPasscodeConfigured;
  const [username, setUsername] = useState(isFirstRunClaim ? 'admin' : '');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!authModalOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    const result = isFirstRunClaim
      ? await claimAdmin(username, fullName, password)
      : await login(username, password);
    setSubmitting(false);
    if (!result.ok) {
      setError(result.error || 'Authentication failed');
    } else {
      setPassword('');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="cf-card w-full max-w-md p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[#DDEBE1] p-1 text-[#183F35] dark:bg-[#183F35] dark:text-[#DDEBE1]">
              {isFirstRunClaim ? (
                <img
                  src="/assets/aistudio/image_e27f8100.png"
                  alt="COCOFLOW"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-contain"
                />
              ) : (
                <Lock className="h-5 w-5" />
              )}
            </div>
            <div>
              <h3 id="auth-modal-title" className="text-base font-semibold text-[#102D27] dark:text-[#F2F5F3]">
                {isFirstRunClaim ? 'Initialize Administrator Account' : 'Operator Sign In'}
              </h3>
              <p className="text-xs text-[#77827C] dark:text-[#93A69D]">
                {isFirstRunClaim
                  ? 'First-run setup: claim primary administrator credentials for machine control.'
                  : 'Authorized credentials are required to operate motors or edit safety calibration.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAuthModalOpen(false)}
            className="rounded-lg p-1.5 text-[#77827C] hover:bg-[#F7F5EE] hover:text-[#102D27] dark:hover:bg-[#183F35] dark:hover:text-white"
            aria-label="Close sign in dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {isFirstRunClaim && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#183F35] dark:text-[#DDEBE1]">
                Full Name
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. S.L.C. Rathnayaka"
                className="w-full rounded-lg border border-[#102D27]/15 bg-[#F7F5EE]/50 px-3 py-2 text-sm text-[#102D27] outline-none transition-colors focus:border-[#4E9B85] focus:bg-white dark:border-[#DDEBE1]/15 dark:bg-[#0B1915] dark:text-[#F2F5F3]"
              />
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#183F35] dark:text-[#DDEBE1]">
              Username
            </label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={envPasscodeConfigured ? 'admin' : 'Enter username'}
              className="w-full rounded-lg border border-[#102D27]/15 bg-[#F7F5EE]/50 px-3 py-2 text-sm text-[#102D27] outline-none transition-colors focus:border-[#4E9B85] focus:bg-white dark:border-[#DDEBE1]/15 dark:bg-[#0B1915] dark:text-[#F2F5F3]"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#183F35] dark:text-[#DDEBE1]">
              Password
            </label>
            <input
              type="password"
              required
              minLength={isFirstRunClaim ? 6 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isFirstRunClaim ? 'Minimum 6 characters' : 'Enter password'}
              className="w-full rounded-lg border border-[#102D27]/15 bg-[#F7F5EE]/50 px-3 py-2 text-sm text-[#102D27] outline-none transition-colors focus:border-[#4E9B85] focus:bg-white dark:border-[#DDEBE1]/15 dark:bg-[#0B1915] dark:text-[#F2F5F3]"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setAuthModalOpen(false)}
              className="min-h-[40px] whitespace-nowrap rounded-lg border border-[#102D27]/15 px-4 py-2 text-sm font-medium text-[#102D27] hover:bg-[#F7F5EE] dark:border-[#DDEBE1]/15 dark:text-[#DDEBE1] dark:hover:bg-[#183F35]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-lg bg-[#183F35] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#102D27] disabled:opacity-60 dark:bg-[#4E9B85] dark:hover:bg-[#3e8570]"
            >
              <UserCheck className="h-4 w-4" />
              {submitting ? 'Verifying...' : isFirstRunClaim ? 'Create & Sign In' : 'Sign In'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
