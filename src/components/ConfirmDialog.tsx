import React from 'react';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  details?: Array<{ label: string; value: string }>;
  confirmLabel: string;
  variant?: 'primary' | 'danger';
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  details,
  confirmLabel,
  variant = 'primary',
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="cf-card w-full max-w-md p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
                variant === 'danger'
                  ? 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300'
                  : 'bg-[#DDEBE1] text-[#183F35] dark:bg-[#183F35] dark:text-[#DDEBE1]'
              }`}
            >
              {variant === 'danger' ? <AlertTriangle className="h-5 w-5" /> : <CheckCircle2 className="h-5 w-5" />}
            </div>
            <div>
              <h3 id="confirm-dialog-title" className="text-base font-semibold text-[#102D27] dark:text-[#F2F5F3]">
                {title}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1.5 text-[#77827C] transition-colors hover:bg-[#F7F5EE] hover:text-[#102D27] dark:hover:bg-[#183F35] dark:hover:text-white"
            aria-label="Close dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-[#77827C] dark:text-[#93A69D]">{description}</p>

        {details && details.length > 0 && (
          <div className="mt-4 divide-y divide-[#102D27]/10 rounded-lg border border-[#102D27]/10 bg-[#F7F5EE]/70 px-3.5 py-1 dark:divide-[#DDEBE1]/10 dark:border-[#DDEBE1]/10 dark:bg-[#0B1915]">
            {details.map((row) => (
              <div key={row.label} className="flex items-center justify-between py-2 text-xs">
                <span className="text-[#77827C] dark:text-[#93A69D]">{row.label}</span>
                <span className="font-mono font-medium text-[#102D27] tabular-nums dark:text-[#F2F5F3]">
                  {row.value}
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-end sm:gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[42px] w-full whitespace-nowrap rounded-lg border border-[#102D27]/15 px-4 py-2 text-sm font-medium text-[#102D27] transition-colors hover:bg-[#F7F5EE] dark:border-[#DDEBE1]/15 dark:text-[#DDEBE1] dark:hover:bg-[#183F35] sm:w-auto"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`min-h-[42px] w-full whitespace-nowrap rounded-lg px-4 py-2 text-sm font-semibold text-white transition-colors sm:w-auto ${
              variant === 'danger'
                ? 'bg-red-700 hover:bg-red-800'
                : 'bg-[#183F35] hover:bg-[#102D27] dark:bg-[#4E9B85] dark:hover:bg-[#3e8570]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
