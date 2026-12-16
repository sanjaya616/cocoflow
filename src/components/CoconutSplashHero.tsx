import React from 'react';

/**
 * Dew-kissed coconut palm frond accent used across the intro curtain and hero showcase.
 */
export const FloatingBotanicalLeaves: React.FC<{ className?: string }> = ({ className = '' }) => (
  <img
    src="/assets/aistudio/image_5ca1cf31.png"
    alt=""
    aria-hidden="true"
    referrerPolicy="no-referrer"
    className={`pointer-events-none select-none object-contain ${className}`}
  />
);
