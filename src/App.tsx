/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { LandingIntroCurtain } from './components/LandingIntroCurtain.tsx';
import { Layout } from './components/Layout.tsx';
import { MachineProvider, useMachine } from './context/MachineContext.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { HistoryPage } from './pages/HistoryPage.tsx';
import { LiveMonitoringPage } from './pages/LiveMonitoringPage.tsx';
import { MachineControlPage } from './pages/MachineControlPage.tsx';
import { MaintenancePage } from './pages/MaintenancePage.tsx';
import { RecipesPage } from './pages/RecipesPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';

const DashboardContent: React.FC = () => {
  const { activePage } = useMachine();

  const renderPage = () => {
    switch (activePage) {
      case 'dashboard':
        return <DashboardPage />;
      case 'control':
        return <MachineControlPage />;
      case 'recipe':
        return <RecipesPage />;
      case 'monitoring':
        return <LiveMonitoringPage />;
      case 'history':
        return <HistoryPage />;
      case 'maintenance':
        return <MaintenancePage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <DashboardPage />;
    }
  };

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={activePage}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      >
        {renderPage()}
      </motion.div>
    </AnimatePresence>
  );
};

export default function App() {
  const [introOpened, setIntroOpened] = useState(false);

  return (
    <MotionConfig reducedMotion="user">
      <MachineProvider>
        {!introOpened && (
          <div className="h-[140vh] w-full bg-[#0B1F1A]" aria-hidden="true" />
        )}

        <AnimatePresence>
          {!introOpened && (
            <LandingIntroCurtain
              key="landing-intro-curtain"
              onOpen={() => setIntroOpened(true)}
            />
          )}
        </AnimatePresence>

        {introOpened && (
          <motion.div
            key="landing-shell"
            initial={{ opacity: 0, y: 32, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.72, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
          >
            <Layout>
              <DashboardContent />
            </Layout>
          </motion.div>
        )}
      </MachineProvider>
    </MotionConfig>
  );
}
