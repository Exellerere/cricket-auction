'use client';

import React from 'react';

export type AuctionIconName =
  | 'overview'
  | 'organisations'
  | 'tournaments'
  | 'teams'
  | 'players'
  | 'setup'
  | 'live'
  | 'squads'
  | 'analytics'
  | 'reports'
  | 'settings'
  | 'gavel'
  | 'purse'
  | 'timer'
  | 'projector'
  | 'shield'
  | 'sun'
  | 'moon'
  | 'search'
  | 'bell'
  | 'bolt'
  | 'upload'
  | 'download'
  | 'user';

interface ComicIconProps {
  name: AuctionIconName;
  size?: number;
  className?: string;
}

/**
 * Custom bold-inked Comic Pop-Art vector icon system matching CricketLive's 2.2px stroke language.
 */
export function ComicIcon({ name, size = 18, className = '' }: ComicIconProps) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    xmlns: 'http://www.w3.org/2000/svg',
    className: `inline-block shrink-0 ${className}`,
    'aria-hidden': true as const,
  };

  switch (name) {
    case 'gavel':
      return (
        <svg {...common}>
          <rect x="11" y="3" width="9" height="5.5" rx="1.5" transform="rotate(35 15.5 5.5)" fill="#facc15" stroke="#000" strokeWidth="2.2" />
          <path d="M12.5 9.5L4.5 17.5" stroke="#000" strokeWidth="2.8" strokeLinecap="round" />
          <rect x="13" y="18" width="8" height="3" rx="1" fill="#22d3ee" stroke="#000" strokeWidth="2" />
        </svg>
      );
    case 'purse':
      return (
        <svg {...common}>
          <rect x="3" y="6" width="18" height="13" rx="3" fill="#4ade80" stroke="#000" strokeWidth="2.2" />
          <path d="M15 11H21V15H15C13.9 15 13 14.1 13 13C13 11.9 13.9 11 15 11Z" fill="#facc15" stroke="#000" strokeWidth="2" />
          <circle cx="15.5" cy="13" r="1" fill="#000" />
        </svg>
      );
    case 'timer':
      return (
        <svg {...common}>
          <circle cx="12" cy="13" r="8" fill="#fef08a" stroke="#000" strokeWidth="2.2" />
          <path d="M12 9V13L15 15" stroke="#ef4444" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M9.5 3H14.5M12 3V5" stroke="#000" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'projector':
      return (
        <svg {...common}>
          <rect x="2.5" y="4" width="19" height="12.5" rx="2.5" fill="#22d3ee" stroke="#000" strokeWidth="2.2" />
          <polygon points="10,7.5 16,10.25 10,13" fill="#facc15" stroke="#000" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M8 20H16M12 16.5V20" stroke="#000" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'overview':
      return (
        <svg {...common}>
          <polygon points="12,2 14.8,8.2 21.5,7.2 17,12.5 21,18.2 14.5,16.8 12,22 9.5,16.8 3,18.2 7,12.5 2.5,7.2 9.2,8.2" fill="#facc15" stroke="#000" strokeWidth="2.1" strokeLinejoin="round" />
        </svg>
      );
    case 'organisations':
      return (
        <svg {...common}>
          <rect x="4" y="3" width="10" height="18" rx="1.5" fill="#38bdf8" stroke="#000" strokeWidth="2.2" />
          <rect x="14" y="9" width="6" height="12" rx="1" fill="#facc15" stroke="#000" strokeWidth="2.2" />
          <path d="M7 7H11M7 11H11M7 15H11" stroke="#000" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'tournaments':
      return (
        <svg {...common}>
          <path d="M7 4H17V10C17 12.8 14.8 15 12 15C9.2 15 7 12.8 7 10V4Z" fill="#facc15" stroke="#000" strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M7 6H4C4 9 5.5 10.5 7 10.5M17 6H20C20 9 18.5 10.5 17 10.5" stroke="#000" strokeWidth="2.1" strokeLinecap="round" />
          <path d="M12 15V19M8.5 20H15.5" stroke="#000" strokeWidth="2.3" strokeLinecap="round" />
        </svg>
      );
    case 'teams':
      return (
        <svg {...common}>
          <path d="M12 3L4 6.5V12C4 16.5 7.5 20 12 21.5C16.5 20 20 16.5 20 12V6.5L12 3Z" fill="#22d3ee" stroke="#000" strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M9 12L11 14L15.5 9.5" stroke="#000" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'players':
      return (
        <svg {...common}>
          <circle cx="12" cy="7.5" r="3.5" fill="#fdba74" stroke="#000" strokeWidth="2.2" />
          <path d="M5 20C5 16.1 8.1 13 12 13C15.9 13 19 16.1 19 20" fill="#4ade80" stroke="#000" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'setup':
      return (
        <svg {...common}>
          <path d="M4 7H20M4 12H20M4 17H20" stroke="#000" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="8" cy="7" r="2.2" fill="#facc15" stroke="#000" strokeWidth="2" />
          <circle cx="15" cy="12" r="2.2" fill="#22d3ee" stroke="#000" strokeWidth="2" />
          <circle cx="10" cy="17" r="2.2" fill="#4ade80" stroke="#000" strokeWidth="2" />
        </svg>
      );
    case 'live':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.5" fill="#ef4444" stroke="#000" strokeWidth="2.2" />
          <circle cx="12" cy="12" r="3.2" fill="#fef08a" stroke="#000" strokeWidth="1.8" />
        </svg>
      );
    case 'squads':
      return (
        <svg {...common}>
          <rect x="4" y="4" width="16" height="16" rx="2.5" fill="#e0e7ff" stroke="#000" strokeWidth="2.2" />
          <path d="M8 9H16M8 13H16M8 17H13" stroke="#000" strokeWidth="2.1" strokeLinecap="round" />
        </svg>
      );
    case 'analytics':
      return (
        <svg {...common}>
          <rect x="4" y="12" width="4" height="8" rx="1" fill="#38bdf8" stroke="#000" strokeWidth="2" />
          <rect x="10" y="7" width="4" height="13" rx="1" fill="#facc15" stroke="#000" strokeWidth="2" />
          <rect x="16" y="4" width="4" height="16" rx="1" fill="#4ade80" stroke="#000" strokeWidth="2" />
        </svg>
      );
    case 'reports':
      return (
        <svg {...common}>
          <path d="M6 3H14L19 8V20C19 20.6 18.6 21 18 21H6C5.4 21 5 20.6 5 20V4C5 3.4 5.4 3 6 3Z" fill="#fef08a" stroke="#000" strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M14 3V8H19M8.5 13H15.5M8.5 16.5H13.5" stroke="#000" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'settings':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3.2" fill="#facc15" stroke="#000" strokeWidth="2.2" />
          <path d="M12 2.5V5M12 19V21.5M4.5 12H2M22 12H19.5M5.6 5.6L7.4 7.4M16.6 16.6L18.4 18.4M18.4 5.6L16.6 7.4M7.4 16.6L5.6 18.4" stroke="#000" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'shield':
      return (
        <svg {...common}>
          <path d="M12 2.5L4.5 6V11.5C4.5 16.2 7.8 20.2 12 21.5C16.2 20.2 19.5 16.2 19.5 11.5V6L12 2.5Z" fill="#4ade80" stroke="#000" strokeWidth="2.2" strokeLinejoin="round" />
        </svg>
      );
    case 'sun':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="4.5" fill="#facc15" stroke="#000" strokeWidth="2.2" />
          <path d="M12 2V4.5M12 19.5V22M2 12H4.5M19.5 12H22M4.9 4.9L6.7 6.7M17.3 17.3L19.1 19.1M19.1 4.9L17.3 6.7M6.7 17.3L4.9 19.1" stroke="#000" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'moon':
      return (
        <svg {...common}>
          <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5A8.5 8.5 0 1 0 20.5 14.5Z" fill="#fde047" stroke="#000" strokeWidth="2.2" strokeLinejoin="round" />
        </svg>
      );
    case 'search':
      return (
        <svg {...common}>
          <circle cx="10.5" cy="10.5" r="6.5" fill="#fff" stroke="#000" strokeWidth="2.2" />
          <path d="M15.5 15.5L20.5 20.5" stroke="#000" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      );
    case 'bell':
      return (
        <svg {...common}>
          <path d="M18 8A6 6 0 0 0 6 8C6 14 3.5 16 3.5 16H20.5C20.5 16 18 14 18 8Z" fill="#facc15" stroke="#000" strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M10.3 19.5C10.7 20.2 11.3 20.5 12 20.5C12.7 20.5 13.3 20.2 13.7 19.5" stroke="#000" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'bolt':
      return (
        <svg {...common}>
          <path d="M13 2L4.5 13H11.5L10.5 22L19.5 11H12.5L13 2Z" fill="#facc15" stroke="#000" strokeWidth="2.2" strokeLinejoin="round" />
        </svg>
      );
    case 'upload':
      return (
        <svg {...common}>
          <path d="M12 16V4M12 4L7 9M12 4L17 9" stroke="#000" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M4 17V19C4 20.1 4.9 21 6 21H18C19.1 21 20 20.1 20 19V17" stroke="#000" strokeWidth="2.3" strokeLinecap="round" />
        </svg>
      );
    case 'download':
      return (
        <svg {...common}>
          <path d="M12 4V16M12 16L7 11M12 16L17 11" stroke="#000" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M4 18V20H20V18" stroke="#000" strokeWidth="2.3" strokeLinecap="round" />
        </svg>
      );
    case 'user':
    default:
      return (
        <svg {...common}>
          <circle cx="12" cy="8" r="4" fill="#fde047" stroke="#000" strokeWidth="2.2" />
          <path d="M4.5 20.5C5.5 16.5 8.5 14.5 12 14.5C15.5 14.5 18.5 16.5 19.5 20.5" stroke="#000" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
  }
}
