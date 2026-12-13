import React from 'react';
import {
  CONNECT_WORDMARK_PATH,
  CONNECT_WORDMARK_VIEWBOX,
} from './connect-logo-paths.ts';

export interface ConnectWordmarkProps {
  className?: string;
  color?: string;
}

export const ConnectWordmark: React.FC<ConnectWordmarkProps> = ({
  className = 'h-5 w-auto',
  color,
}) => (
  <svg
    data-testid="connect-wordmark-logo"
    viewBox={CONNECT_WORDMARK_VIEWBOX}
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-label="connect"
    role="img"
    className={`inline-block shrink-0 select-none ${className}`}
    style={color ? { color } : undefined}
  >
    <path
      d={CONNECT_WORDMARK_PATH}
      fill={color ?? 'currentColor'}
      fillRule="evenodd"
      clipRule="evenodd"
    />
  </svg>
);

export interface ConnectMarkIconProps {
  className?: string;
  animate?: boolean;
  active?: boolean;
}

/**
 * Medium-weight vector Connect emblem (opposing sync arcs around center dot)
 * tuned optically for 16–20px transport/utility bars.
 */
export const ConnectMarkIcon: React.FC<ConnectMarkIconProps> = ({
  className = 'h-[18px] w-[18px]',
  animate = false,
}) => (
  <svg
    data-testid="connect-mark-icon"
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    className={`inline-block shrink-0 overflow-visible select-none ${
      animate ? 'pm-connect-spin-flip' : ''
    } ${className}`}
  >
    <path
      d="M4.8 11.4A7.3 7.3 0 0 1 17.3 6.9l1.4 1.4"
      stroke="currentColor"
      strokeWidth="2.15"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M19 5.3v3.3h-3.3"
      stroke="currentColor"
      strokeWidth="2.15"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M19.2 12.6A7.3 7.3 0 0 1 6.7 17.1l-1.4-1.4"
      stroke="currentColor"
      strokeWidth="2.15"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M5 18.7v-3.3h3.3"
      stroke="currentColor"
      strokeWidth="2.15"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="12" cy="12" r="2.15" fill="currentColor" />
  </svg>
);
