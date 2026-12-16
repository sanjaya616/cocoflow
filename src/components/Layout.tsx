import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  CheckCheck,
  LayoutDashboard,
  Menu,
  NotebookTabs,
  ShieldAlert,
  Sliders,
  X,
} from 'lucide-react';
import { type NavPage, useMachine } from '../context/MachineContext.tsx';

const NAV_ITEMS: Array<{ id: NavPage; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'control', label: 'Machine Control', icon: Sliders },
  { id: 'recipe', label: 'Recipes', icon: NotebookTabs },
  { id: 'monitoring', label: 'Live Monitoring', icon: Activity },
];

const MOBILE_DOCK_ITEMS: Array<{ id: NavPage; label: string; icon: React.ComponentType<{ className?: string }>; primary?: boolean }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'control', label: 'Control', icon: Sliders, primary: true },
  { id: 'recipe', label: 'Recipes', icon: NotebookTabs },
  { id: 'monitoring', label: 'Monitor', icon: Activity },
];

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    activePage,
    setActivePage,
    telemetry,
    serialConnected,
    alerts,
    acknowledgeAlertById,
    toast,
  } = useMachine();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const unreadAlerts = alerts.filter((a) => !a.acknowledged);
  const activeTitle = NAV_ITEMS.find((n) => n.id === activePage)?.label ?? 'Dashboard';

  return (
    <div className="flex min-h-[100dvh] w-full overflow-x-clip bg-[#F5F7F6] text-[#102D27] dark:bg-[#0B1915] dark:text-[#F2F5F3]">
      {/* Mobile Sidebar Overlay */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/45 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Dark Forest Tactile Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[272px] shrink-0 flex-col justify-between overflow-y-auto bg-[#102D27] text-white transition-transform duration-200 dark:bg-[#081411] lg:sticky lg:top-3 lg:m-3 lg:h-[calc(100dvh-1.5rem)] lg:w-[248px] lg:rounded-[28px] lg:translate-x-0 lg:shadow-[0_14px_38px_-12px_rgba(16,45,39,0.24)] xl:w-[272px] ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          {/* Official COCOFLOW Logo Lockup */}
          <div className="flex items-center justify-between border-b border-white/10 px-5 py-5">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white p-1 shadow-sm">
                <img
                  src="/assets/aistudio/image_e27f8100.png"
                  alt="COCOFLOW Logo"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-contain"
                />
              </div>
              <div>
                <div className="font-display text-base font-bold tracking-tight text-white">COCOFLOW</div>
                <div className="text-[11px] leading-tight text-[#A8BFA8]">
                  Smart Coconut Milk Extraction System
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="rounded-xl p-1.5 text-[#A8BFA8] hover:bg-[#183F35] hover:text-white lg:hidden"
              aria-label="Close navigation menu"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Primary Navigation */}
          <nav className="mt-4 space-y-1.5 px-3.5" aria-label="Main navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActivePage(item.id);
                    setMobileNavOpen(false);
                  }}
                  className={`flex min-h-[44px] w-full items-center gap-3 rounded-2xl px-4 py-2.5 text-left text-sm font-medium transition-all whitespace-nowrap ${
                    isActive
                      ? 'bg-[#4E9B85] text-white shadow-sm'
                      : 'text-[#DDEBE1]/85 hover:bg-[#183F35] hover:text-white'
                  }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-white' : 'text-[#A8BFA8]'}`} />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Local-only status; no account sign-in required */}
        <div className="border-t border-white/10 p-4">
          <div className="flex items-center justify-between gap-2 rounded-2xl bg-[#183F35]/60 px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#4E9B85]/25 text-[#DDEBE1]">
                <Activity className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-white">Local machine</div>
                <div className="truncate text-[11px] text-[#A8BFA8]">{serialConnected ? 'USB connected' : 'USB disconnected'}</div>
              </div>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col pb-20 lg:pb-0">
        {/* Clean Luminous Top Header (no date/time) */}
        <header className="sticky top-0 z-30 bg-[#F5F7F6]/90 px-4 py-3.5 backdrop-blur-md dark:bg-[#0B1915]/90 sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#183F35] shadow-[0_4px_14px_rgba(16,45,39,0.06)] transition-transform active:scale-95 dark:bg-[#11241E] dark:text-[#DDEBE1] lg:hidden"
                aria-label="Open navigation menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="flex items-center gap-2.5 lg:hidden">
                <div className="h-8 w-8 overflow-hidden rounded-xl bg-white p-0.5 shadow-sm">
                  <img
                    src="/assets/aistudio/image_e27f8100.png"
                    alt="COCOFLOW"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-contain"
                  />
                </div>
              </div>
              <h1 className="truncate font-display text-lg font-bold tracking-tight text-[#102D27] dark:text-[#F2F5F3] sm:text-xl">
                {activeTitle}
              </h1>
            </div>

            <div className="flex items-center gap-2.5 sm:gap-3">
              {/* Machine Connection Status */}
              <div className="hidden items-center gap-2 rounded-full bg-white/95 px-4 py-2 text-xs font-medium shadow-[0_4px_14px_rgba(16,45,39,0.06)] dark:bg-[#11241E] sm:flex">
                <span
                  className={`h-2 w-2 rounded-full ${
                    serialConnected ? 'bg-[#4E9B85]' : 'bg-red-600'
                  }`}
                />
                <span className="whitespace-nowrap text-[#183F35] dark:text-[#DDEBE1]">
                  {serialConnected ? 'USB Serial · 115200 baud' : 'Link Disconnected'}
                </span>
              </div>

              {/* Notification Bell (Circular frosted button with count badge) */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((o) => !o)}
                  className="relative flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#183F35] shadow-[0_4px_14px_rgba(16,45,39,0.06)] transition-colors hover:bg-[#DDEBE1]/60 dark:bg-[#11241E] dark:text-[#DDEBE1] dark:hover:bg-[#183F35]"
                  aria-label="View notifications"
                >
                  <Bell className="h-4 w-4" />
                  {unreadAlerts.length > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#4E9B85] px-1 font-mono text-[10px] font-bold text-white ring-2 ring-[#F5F7F6] dark:ring-[#0B1915]">
                      {unreadAlerts.length}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="fixed right-4 top-16 z-50 w-[calc(100vw-2rem)] max-w-sm rounded-[24px] border border-[#102D27]/10 bg-white p-4 shadow-xl dark:border-[#DDEBE1]/15 dark:bg-[#11241E] sm:absolute sm:right-0 sm:top-auto sm:mt-2 sm:w-96 sm:max-w-none">
                    <div className="flex items-center justify-between border-b border-[#102D27]/10 pb-2.5 dark:border-[#DDEBE1]/10">
                      <span className="text-xs font-semibold text-[#102D27] dark:text-[#F2F5F3]">
                        System Notifications
                      </span>
                      {unreadAlerts.length > 0 && (
                        <button
                          type="button"
                          onClick={() => acknowledgeAlertById()}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#4E9B85] hover:underline"
                        >
                          <CheckCheck className="h-3.5 w-3.5" />
                          Mark all read
                        </button>
                      )}
                    </div>
                    <div className="mt-2.5 max-h-72 space-y-2 overflow-y-auto">
                      {alerts.length === 0 ? (
                        <p className="py-6 text-center text-xs text-[#77827C]">No notifications recorded.</p>
                      ) : (
                        alerts.slice(0, 10).map((a) => (
                          <div
                            key={a.id}
                            onClick={() => !a.acknowledged && acknowledgeAlertById(a.id)}
                            className={`cursor-pointer rounded-2xl border p-3 text-xs transition-colors ${
                              a.acknowledged
                                ? 'border-[#102D27]/6 bg-[#F5F2EB]/60 text-[#77827C] dark:border-[#DDEBE1]/8 dark:bg-[#0B1915]/50'
                                : 'border-[#4E9B85]/30 bg-[#DDEBE1]/45 text-[#102D27] dark:bg-[#183F35]/60 dark:text-[#F2F5F3]'
                            }`}
                          >
                            <div className="flex items-center justify-between font-semibold">
                              <span
                                className={
                                  a.severity === 'critical'
                                    ? 'text-red-700 dark:text-red-300'
                                    : a.severity === 'warning'
                                    ? 'text-amber-700 dark:text-amber-300'
                                    : 'text-[#183F35] dark:text-[#5CB89E]'
                                }
                              >
                                {a.alertType}
                              </span>
                              <span className="font-mono text-[10px] font-normal text-[#77827C]">
                                {new Date(a.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </div>
                            <p className="mt-1 leading-relaxed">{a.message}</p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

            </div>
          </div>
        </header>

        {/* Active Safety Fault Banner */}
        {telemetry && telemetry.activeFaults.length > 0 && (
          <div className="mx-4 mb-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 dark:border-red-900/60 dark:bg-red-950/60 sm:mx-6 lg:mx-8">
            <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs font-medium text-red-800 dark:text-red-200">
                <ShieldAlert className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                <span>Safety Interlock Active: {telemetry.activeFaults.join(' · ')}</span>
              </div>
              <button
                type="button"
                onClick={() => setActivePage('control')}
                className="text-xs font-semibold text-red-800 underline hover:text-red-950 dark:text-red-200"
              >
                Inspect in Machine Control
              </button>
            </div>
          </div>
        )}

        {/* Main Workspace Container */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-4 pb-24 sm:px-6 lg:px-8 lg:py-6 lg:pb-8">
          {children}
        </main>
      </div>

      {/* Mobile & Tablet Portrait Dark Floating Bottom Navigation Dock */}
      <nav
        aria-label="Mobile quick navigation"
        className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-3 right-3 z-30 flex items-center justify-around rounded-[24px] bg-[#102D27] px-2 py-2 text-white shadow-xl sm:mx-auto sm:max-w-md lg:hidden"
      >
        {MOBILE_DOCK_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActivePage(item.id)}
              aria-label={item.label}
              className={`flex h-11 w-12 items-center justify-center rounded-2xl transition-all active:scale-95 ${
                item.primary
                  ? isActive
                    ? 'bg-[#4E9B85] text-white shadow-sm'
                    : 'bg-[#183F35] text-[#DDEBE1]'
                  : isActive
                  ? 'bg-[#183F35] text-[#5CB89E]'
                  : 'text-[#A8BFA8] hover:text-white'
              }`}
            >
              <Icon className="h-5 w-5" />
            </button>
          );
        })}
      </nav>

      {/* Transient Toast Banner */}
      {toast && (
        <div
          className={`fixed bottom-24 left-4 right-4 z-50 flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-xs font-medium shadow-lg sm:left-auto sm:right-5 sm:max-w-md lg:bottom-5 ${
            toast.type === 'error'
              ? 'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100'
              : toast.type === 'success'
              ? 'border-[#4E9B85]/40 bg-[#102D27] text-white'
              : 'border-[#102D27]/15 bg-white text-[#102D27] dark:border-[#DDEBE1]/15 dark:bg-[#11241E] dark:text-white'
          }`}
        >
          {toast.type === 'error' && <AlertTriangle className="h-4 w-4 text-red-600 dark:text-red-300" />}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
};
