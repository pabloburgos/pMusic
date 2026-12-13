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
          fill="currentColor"
          fillRule="evenodd"
          clipRule="evenodd"
          aria-hidden="true"
          data-icon-filled={filledAttr}
        >
          {/* Solid filled magnifying glass lens with crisp subtle crescent glint cutout + solid handle */}
          <path d="M10.75 2.75a8 8 0 1 0 4.92 14.3l4.18 4.18a1.45 1.45 0 0 0 2.05-2.05l-4.18-4.18A8 8 0 0 0 10.75 2.75ZM7.35 7.45a4.6 4.6 0 0 1 4.2-1.18.85.85 0 0 1-.42 1.65 2.9 2.9 0 0 0-2.64.74.85.85 0 1 1-1.14-1.21Z" />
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
        <circle cx="10.75" cy="10.75" r="7.2" />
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
          fillRule="evenodd"
          clipRule="evenodd"
          aria-hidden="true"
          data-icon-filled={filledAttr}
        >
          {/* Layered album deck top bars */}
          <rect x="6.5" y="3" width="11" height="1.8" rx="0.9" />
          <rect x="4.7" y="5.9" width="14.6" height="1.9" rx="0.95" />
          {/* Solid filled album card with crisp musical-note cutout */}
          <path d="M5.5 8.8h13a2.6 2.6 0 0 1 2.6 2.6v7a2.6 2.6 0 0 1-2.6 2.6h-13a2.6 2.6 0 0 1-2.6-2.6v-7a2.6 2.6 0 0 1 2.6-2.6Zm9.2 3.1-3.4.85a.85.85 0 0 0-.64.82v3.35a1.55 1.55 0 1 0 1.35 1.53v-3.5l2.2-.55v1.95a1.4 1.4 0 1 0 1.35 1.4v-4.95a.85.85 0 0 0-.86-.9Z" />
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
        <path d="M7.2 3.6h9.6" />
        <path d="M5.3 6.5h13.4" />
        <rect x="3.4" y="9.2" width="17.2" height="11.2" rx="2.4" />
        <path d="M11 16.9V13l3.6-.9v3.6" />
        <circle cx="9.8" cy="17.1" r="1.2" />
        <circle cx="13.4" cy="15.9" r="1.1" />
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
