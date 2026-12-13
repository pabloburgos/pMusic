import React from 'react';

export type MobileNavTabId = 'Inicio' | 'Buscar' | 'Biblioteca' | 'Social';

export const MobileNavIcon: React.FC<{
  tab: MobileNavTabId;
  active: boolean;
  className?: string;
}> = ({ tab, active, className = 'h-6 w-6' }) => {
  const filledAttr = active ? 'true' : 'false';

  if (tab === 'Inicio') {
    if (active) {
      return (
        <svg
          viewBox="0 0 24 24"
          className={className}
          fill="currentColor"
          fillRule="evenodd"
          clipRule="evenodd"
          aria-hidden="true"
          data-icon-filled={filledAttr}
        >
          <path d="M10.75 2.45a2.1 2.1 0 0 1 2.5 0l7 5.2A2.2 2.2 0 0 1 21 9.39V19a2.5 2.5 0 0 1-2.5 2.5h-4a1 1 0 0 1-1-1v-4.25a1.5 1.5 0 0 0-3 0V20.5a1 1 0 0 1-1 1h-4A2.5 2.5 0 0 1 3 19V9.39c0-.69.32-1.34.86-1.74l6.89-5.2Z" />
        </svg>
      );
    }
    return (
      <svg
        viewBox="0 0 24 24"
        className={className}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        data-icon-filled={filledAttr}
      >
        <path d="M3.5 9.6c0-.66.31-1.29.84-1.69l6.7-5.15a1.55 1.55 0 0 1 1.92 0l6.7 5.15c.53.4.84 1.03.84 1.69V19a2.2 2.2 0 0 1-2.2 2.2H14.5v-4.9a2.5 2.5 0 0 0-5 0v4.9H5.7A2.2 2.2 0 0 1 3.5 19V9.6Z" />
      </svg>
    );
  }

  if (tab === 'Buscar') {
    if (active) {
      return (
        <svg
          viewBox="0 0 24 24"
          className={className}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          data-icon-filled={filledAttr}
        >
          <circle cx="10.75" cy="10.75" r="7" fill="currentColor" fillOpacity="0.22" />
          <path d="m16.2 16.2 4.6 4.6" />
        </svg>
      );
    }
    return (
      <svg
        viewBox="0 0 24 24"
        className={className}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        data-icon-filled={filledAttr}
      >
        <circle cx="10.75" cy="10.75" r="7" />
        <path d="m16.1 16.1 4.7 4.7" />
      </svg>
    );
  }

  if (tab === 'Biblioteca') {
    if (active) {
      return (
        <svg
          viewBox="0 0 24 24"
          className={className}
          fill="currentColor"
          aria-hidden="true"
          data-icon-filled={filledAttr}
        >
          <rect x="3" y="4" width="4.2" height="16" rx="1.2" />
          <rect x="9.1" y="4" width="4.2" height="16" rx="1.2" />
          <path d="M15.1 4.6a1.1 1.1 0 0 1 1.4-.78l3.7 1.16a1.1 1.1 0 0 1 .76 1.05V18.8a1.2 1.2 0 0 1-1.2 1.2h-3.6a1.1 1.1 0 0 1-1.06-.82V4.6Z" />
        </svg>
      );
    }
    return (
      <svg
        viewBox="0 0 24 24"
        className={className}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        data-icon-filled={filledAttr}
      >
        <rect x="3.5" y="4.5" width="3.8" height="15" rx="0.9" />
        <rect x="9.6" y="4.5" width="3.8" height="15" rx="0.9" />
        <path d="M15.6 5.2 20.5 6.8v12.7h-4.9V5.2Z" />
      </svg>
    );
  }

  // Social
  if (active) {
    return (
      <svg
        viewBox="0 0 24 24"
        className={className}
        fill="currentColor"
        aria-hidden="true"
        data-icon-filled={filledAttr}
      >
        <circle cx="9.2" cy="7.6" r="3.6" />
        <path d="M2.5 19.2c0-3.25 2.95-5.6 6.7-5.6s6.7 2.35 6.7 5.6v.4a.9.9 0 0 1-.9.9H3.4a.9.9 0 0 1-.9-.9v-.4Z" />
        <circle cx="17.2" cy="8.8" r="2.6" />
        <path d="M16.9 13.9c2.58.28 4.6 1.98 4.6 4.7v.35a.9.9 0 0 1-.9.9h-3.35a6.6 6.6 0 0 0-1.35-5.95h1Z" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-icon-filled={filledAttr}
    >
      <circle cx="9.2" cy="7.8" r="3.4" />
      <path d="M2.8 19.6c0-3.1 2.8-5.3 6.4-5.3s6.4 2.2 6.4 5.3" />
      <circle cx="16.9" cy="8.9" r="2.4" />
      <path d="M16.8 14.4c2.4.25 4.4 1.85 4.4 4.5" />
    </svg>
  );
};
