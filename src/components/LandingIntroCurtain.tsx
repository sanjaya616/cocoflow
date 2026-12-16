import React, { useCallback, useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { ChevronDown } from 'lucide-react';
import { FloatingBotanicalLeaves } from './CoconutSplashHero.tsx';

interface LandingIntroCurtainProps {
  onOpen: () => void;
}

export const LandingIntroCurtain: React.FC<LandingIntroCurtainProps> = ({ onOpen }) => {
  const triggeredRef = useRef(false);
  const wheelAccumRef = useRef(0);
  const touchStartYRef = useRef<number | null>(null);

  const triggerOpen = useCallback(() => {
    if (triggeredRef.current) return;
    triggeredRef.current = true;
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    onOpen();
  }, [onOpen]);

  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      if (e.deltaY > 0) {
        wheelAccumRef.current += e.deltaY;
        if (wheelAccumRef.current >= 14) {
          triggerOpen();
        }
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length > 0) {
        touchStartYRef.current = e.touches[0].clientY;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (touchStartYRef.current !== null && e.touches.length > 0) {
        const delta = touchStartYRef.current - e.touches[0].clientY;
        if (delta > 16) {
          triggerOpen();
        }
      }
    };

    const onScroll = () => {
      if (window.scrollY > 6) {
        triggerOpen();
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault();
        triggerOpen();
      }
    };

    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [triggerOpen]);

  return (
    <motion.div
      initial={{ opacity: 1, y: 0 }}
      exit={{ y: '-100%', opacity: 0.96 }}
      transition={{ duration: 0.82, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-0 z-50 flex min-h-[100dvh] flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-[#0B1F1A] via-[#102D27] to-[#173D33] px-4 py-6 select-none sm:px-6 sm:py-8"
    >
      {/* Atmospheric Real Coconut & Palm Foliage Backdrop Layer (soft-focus editorial depth) */}
      <motion.div
        initial={{ opacity: 0, scale: 1.08 }}
        animate={{ opacity: 0.24, scale: 1.02 }}
        transition={{ duration: 1.4, ease: [0.16, 1, 0.3, 1] }}
        className="pointer-events-none absolute inset-0"
        aria-hidden="true"
      >
        <img
          src="/assets/aistudio/image_95b3600b.png"
          alt=""
          referrerPolicy="no-referrer"
          className="h-full w-full scale-110 object-cover object-center blur-2xl saturate-125"
        />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_46%,rgba(16,45,39,0.35)_0%,rgba(11,31,26,0.88)_75%,#091A16_100%)]" />
      </motion.div>

      {/* Ambient Emerald & Coconut-Cream Light Halos */}
      <motion.div
        animate={{ scale: [1, 1.08, 1], opacity: [0.35, 0.5, 0.35] }}
        transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none absolute -left-24 -top-24 h-[320px] w-[320px] rounded-full bg-[#5BB344]/20 blur-[110px] sm:h-[460px] sm:w-[460px] sm:blur-[120px]"
        aria-hidden="true"
      />
      <motion.div
        animate={{ scale: [1, 1.1, 1], opacity: [0.28, 0.45, 0.28] }}
        transition={{ duration: 9.5, repeat: Infinity, ease: 'easeInOut', delay: 1 }}
        className="pointer-events-none absolute -bottom-28 -right-24 h-[340px] w-[340px] rounded-full bg-[#4E9B85]/25 blur-[110px] sm:h-[480px] sm:w-[480px] sm:blur-[120px]"
        aria-hidden="true"
      />

      {/* Out-of-Focus Botanical Leaves in Background Depth */}
      <motion.div
        initial={{ opacity: 0, x: -30, rotate: -35 }}
        animate={{ opacity: 0.5, x: 0, rotate: [-22, -15, -22] }}
        transition={{
          opacity: { duration: 1.0, delay: 0.15 },
          x: { duration: 1.0, delay: 0.15, ease: [0.16, 1, 0.3, 1] },
          rotate: { duration: 8.5, repeat: Infinity, ease: 'easeInOut' },
        }}
        className="pointer-events-none absolute left-[7%] top-[10%] hidden blur-[2px] md:block"
      >
        <FloatingBotanicalLeaves className="h-40 w-40 drop-shadow-2xl" />
      </motion.div>

      <motion.div
        initial={{ opacity: 0, x: 30, rotate: 35 }}
        animate={{ opacity: 0.45, x: 0, rotate: [142, 150, 142] }}
        transition={{
          opacity: { duration: 1.0, delay: 0.2 },
          x: { duration: 1.0, delay: 0.2, ease: [0.16, 1, 0.3, 1] },
          rotate: { duration: 9.5, repeat: Infinity, ease: 'easeInOut' },
        }}
        className="pointer-events-none absolute bottom-[12%] right-[8%] hidden blur-[2px] md:block"
      >
        <FloatingBotanicalLeaves className="h-44 w-44 drop-shadow-2xl" />
      </motion.div>

      {/* Centerpiece: Luminous Frosted-Pearl Stage Card (Strictly Logo & Title) */}
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, y: -42, scale: 0.96 }}
        transition={{ duration: 0.78, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 flex w-full max-w-[660px] flex-col items-center rounded-[32px] border border-white/80 bg-gradient-to-br from-white/95 via-[#F7FAF8]/92 to-[#E8F1EC]/88 px-6 py-9 text-center shadow-[0_40px_110px_-20px_rgba(0,0,0,0.55),0_0_0_1px_rgba(255,255,255,0.6)_inset] backdrop-blur-2xl sm:rounded-[42px] sm:px-12 sm:py-14"
      >
        {/* Subtle top glass specular highlight */}
        <div
          className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white to-transparent opacity-90"
          aria-hidden="true"
        />

        {/* Crisp Foreground Floating Palm Fronds */}
        <motion.div
          initial={{ opacity: 0, scale: 0.65, rotate: -25 }}
          animate={{ opacity: 1, scale: 1, rotate: [-14, -7, -14], y: [0, -4, 0] }}
          transition={{
            opacity: { duration: 0.65, delay: 0.26 },
            scale: { duration: 0.65, delay: 0.26, ease: [0.16, 1, 0.3, 1] },
            rotate: { duration: 6.5, repeat: Infinity, ease: 'easeInOut' },
            y: { duration: 5.5, repeat: Infinity, ease: 'easeInOut' },
          }}
          className="pointer-events-none absolute -left-3 top-3 z-20 sm:-left-8 sm:top-6"
        >
          <FloatingBotanicalLeaves className="h-22 w-22 drop-shadow-lg sm:h-32 sm:w-32" />
        </motion.div>

        <motion.div
          initial={{ opacity: 0, scale: 0.65, rotate: 165 }}
          animate={{ opacity: 1, scale: 1, rotate: [152, 160, 152], y: [0, 4, 0] }}
          transition={{
            opacity: { duration: 0.65, delay: 0.32 },
            scale: { duration: 0.65, delay: 0.32, ease: [0.16, 1, 0.3, 1] },
            rotate: { duration: 7.2, repeat: Infinity, ease: 'easeInOut' },
            y: { duration: 6, repeat: Infinity, ease: 'easeInOut' },
          }}
          className="pointer-events-none absolute -right-3 bottom-4 z-20 sm:-right-8 sm:bottom-8"
        >
          <FloatingBotanicalLeaves className="h-20 w-20 drop-shadow-lg sm:h-28 sm:w-28" />
        </motion.div>

        {/* Precision Double-Ringed Porcelain Logo Medallion */}
        <div className="relative flex items-center justify-center">
          {/* Outer orbital emerald ring */}
          <motion.div
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1, rotate: 360 }}
            transition={{
              opacity: { duration: 0.7, delay: 0.18 },
              scale: { duration: 0.7, delay: 0.18, ease: [0.16, 1, 0.3, 1] },
              rotate: { duration: 24, repeat: Infinity, ease: 'linear' },
            }}
            className="pointer-events-none absolute -inset-3.5 rounded-full border border-[#4E9B85]/25 sm:-inset-5"
            aria-hidden="true"
          >
            <span className="absolute -top-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-gradient-to-br from-[#5BB344] to-[#4E9B85] shadow-[0_0_12px_rgba(91,179,68,0.65)]" />
          </motion.div>

          {/* Inner counter-rotating dashed precision ring */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.4, rotate: -360 }}
            transition={{
              opacity: { duration: 0.8, delay: 0.25 },
              rotate: { duration: 38, repeat: Infinity, ease: 'linear' },
            }}
            className="pointer-events-none absolute -inset-2 rounded-full border border-dashed border-[#183F35]/20 sm:-inset-2.5"
            aria-hidden="true"
          />

          {/* Warm mint glow under medallion */}
          <div
            className="pointer-events-none absolute inset-0 scale-125 rounded-full bg-[#4E9B85]/20 blur-2xl"
            aria-hidden="true"
          />

          {/* Seamless Porcelain Medallion housing official COCOFLOW Logo */}
          <motion.div
            initial={{ opacity: 0, scale: 0.86, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.78, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
            className="relative flex h-32 w-32 items-center justify-center overflow-hidden rounded-full bg-[#F5F9F7] p-2.5 shadow-[0_26px_64px_-16px_rgba(16,45,39,0.26),0_0_0_1px_rgba(16,45,39,0.06)] sm:h-44 sm:w-44 sm:p-3 md:h-52 md:w-52"
          >
            <img
              src="/assets/aistudio/image_e27f8100.png"
              alt="COCOFLOW Logo"
              referrerPolicy="no-referrer"
              className="h-full w-full scale-[1.08] rounded-full object-contain [mask-image:radial-gradient(circle_at_center,black_60%,transparent_94%)]"
            />
          </motion.div>
        </div>

        {/* Hairline Botanical Divider */}
        <motion.div
          initial={{ opacity: 0, scaleX: 0 }}
          animate={{ opacity: 1, scaleX: 1 }}
          transition={{ duration: 0.65, delay: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="mt-6 flex items-center gap-3 sm:mt-8"
          aria-hidden="true"
        >
          <span className="h-px w-10 bg-gradient-to-r from-transparent to-[#4E9B85]/60" />
          <span className="h-1.5 w-1.5 rounded-full bg-[#5BB344]" />
          <span className="h-px w-10 bg-gradient-to-l from-transparent to-[#4E9B85]/60" />
        </motion.div>

        {/* Editorial Two-Tone Poppins Title Lockup */}
        <motion.h1
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.72, delay: 0.24, ease: [0.16, 1, 0.3, 1] }}
          className="mt-4 font-display text-2xl font-bold leading-[1.16] tracking-tight text-[#102D27] sm:mt-5 sm:text-3xl md:text-4xl"
        >
          Smart Coconut Milk
          <span className="mt-1 block bg-gradient-to-r from-[#183F35] via-[#4E9B85] to-[#5BB344] bg-clip-text font-medium italic text-transparent">
            Extraction System
          </span>
        </motion.h1>
      </motion.div>

      {/* Luminous Ivory Scroll-to-Enter Indicator */}
      <motion.button
        type="button"
        onClick={triggerOpen}
        aria-label="Scroll down to open landing page"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 10 }}
        transition={{ duration: 0.6, delay: 0.45, ease: [0.16, 1, 0.3, 1] }}
        className="group relative z-10 mt-6 flex flex-col items-center gap-2 text-[#DDEBE1]/85 transition-colors hover:text-white sm:mt-8"
      >
        <span className="flex h-8 w-5 justify-center rounded-full border border-[#DDEBE1]/40 bg-white/5 p-1 backdrop-blur-sm sm:h-9">
          <motion.span
            animate={{ y: [0, 11, 0], opacity: [1, 0.35, 1] }}
            transition={{ duration: 1.7, repeat: Infinity, ease: 'easeInOut' }}
            className="h-2 w-1 rounded-full bg-[#5CB89E]"
          />
        </span>
        <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.26em]">
          Scroll to enter
          <ChevronDown className="h-3.5 w-3.5 text-[#5CB89E] transition-transform group-hover:translate-y-0.5" />
        </span>
      </motion.button>
    </motion.div>
  );
};
