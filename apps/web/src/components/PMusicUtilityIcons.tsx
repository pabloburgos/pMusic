import React from 'react';

export interface UtilityIconProps {
  className?: string;
  animate?: boolean;
}

/**
 * Smooth rounded 6-lobe pMusic settings gear (no jagged Lucide teeth) with gentle click spin.
 */
export const PMusicSettingsIcon: React.FC<UtilityIconProps> = ({
  className = 'h-[17px] w-[17px]',
  animate = false,
}) => (
  <svg
    data-testid="pmusic-settings-icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.15"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={`inline-block shrink-0 overflow-visible select-none ${
      animate ? 'pm-gear-turn-pop' : ''
    } ${className}`}
  >
    <path d="M12.00,2.75C12.50,2.75 14.04,2.74 14.30,3.04C14.56,3.34 14.18,5.14 14.41,5.53C14.63,5.93 15.94,6.68 16.40,6.68C16.85,6.68 18.22,5.45 18.61,5.53C19.00,5.60 19.76,6.94 20.01,7.38C20.26,7.81 21.04,9.14 20.91,9.51C20.78,9.89 19.03,10.46 18.80,10.85C18.58,11.24 18.58,12.76 18.80,13.15C19.03,13.54 20.78,14.11 20.91,14.49C21.04,14.86 20.26,16.19 20.01,16.62C19.76,17.06 19.00,18.40 18.61,18.47C18.22,18.55 16.85,17.32 16.40,17.32C15.94,17.32 14.63,18.07 14.41,18.47C14.18,18.86 14.56,20.66 14.30,20.96C14.04,21.26 12.50,21.25 12.00,21.25C11.50,21.25 9.96,21.26 9.70,20.96C9.44,20.66 9.82,18.86 9.59,18.47C9.37,18.07 8.06,17.32 7.60,17.32C7.15,17.32 5.78,18.55 5.39,18.47C5.00,18.40 4.24,17.06 3.99,16.62C3.74,16.19 2.96,14.86 3.09,14.49C3.22,14.11 4.97,13.54 5.20,13.15C5.42,12.76 5.42,11.24 5.20,10.85C4.97,10.46 3.22,9.89 3.09,9.51C2.96,9.14 3.74,7.81 3.99,7.37C4.24,6.94 5.00,5.60 5.39,5.53C5.78,5.45 7.15,6.68 7.60,6.68C8.06,6.68 9.37,5.93 9.59,5.53C9.82,5.14 9.44,3.34 9.70,3.04C9.96,2.74 11.50,2.75 12.00,2.75Z" />
    <circle cx="12" cy="12" r="3.2" />
  </svg>
);

/**
 * Tactile studio-fader equalizer icon whose 3 knobs glide horizontally along
 * their tracks independently with staggered spring timing on click.
 */
export const AnimatedSlidersIcon: React.FC<UtilityIconProps> = ({
  className = 'h-[18px] w-[18px]',
  animate = false,
}) => (
  <svg
    data-testid="animated-sliders-icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.15"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={`inline-block shrink-0 overflow-visible select-none ${className}`}
  >
    {/* Horizontal fader rails */}
    <line x1="3.5" y1="6" x2="20.5" y2="6" />
    <line x1="3.5" y1="12" x2="20.5" y2="12" />
    <line x1="3.5" y1="18" x2="20.5" y2="18" />

    {/* Independent gliding knobs */}
    <g className={animate ? 'pm-fader-knob-1' : ''}>
      <circle cx="9.2" cy="6" r="2.35" fill="currentColor" stroke="none" />
    </g>
    <g className={animate ? 'pm-fader-knob-2' : ''}>
      <circle cx="15.8" cy="12" r="2.35" fill="currentColor" stroke="none" />
    </g>
    <g className={animate ? 'pm-fader-knob-3' : ''}>
      <circle cx="10.4" cy="18" r="2.35" fill="currentColor" stroke="none" />
    </g>
  </svg>
);
