import React from 'react';
import {
  CONNECT_MARK_PATH,
  CONNECT_MARK_VIEWBOX,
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

export const ConnectMarkIcon: React.FC<ConnectMarkIconProps> = ({
  className = 'h-[18px] w-[18px]',
  animate = false,
}) => (
  <svg
    data-testid="connect-mark-icon"
    viewBox={CONNECT_MARK_VIEWBOX}
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    className={`inline-block shrink-0 overflow-visible select-none ${
      animate ? 'pm-connect-spin-flip' : ''
    } ${className}`}
  >
    <path
      d={CONNECT_MARK_PATH}
      fill="currentColor"
      fillRule="evenodd"
      clipRule="evenodd"
    />
  </svg>
);
