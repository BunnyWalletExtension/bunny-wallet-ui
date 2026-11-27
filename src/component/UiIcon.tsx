import type { ReactNode } from 'react';

const paths = {
    automation: <><rect x="4" y="7" width="16" height="13" rx="4"/><path d="M12 3v4M9 3h6M1 12v4m22-4v4M9 16h6"/><path d="M8 11h.01M16 11h.01"/></>,
    refresh: <><path d="M20 7v5h-5"/><path d="M4 17v-5h5"/><path d="M6 7a7 7 0 0 1 12-1l2 6M4 12l2 6a7 7 0 0 0 12-1"/></>,
    faucet: <><path d="M4 10h12a4 4 0 0 1 4 4v1h-5v-1H4zM8 10V6m-3 0h6M3 10v4"/><path d="M18 18c-2 2-2 4 0 4s2-2 0-4Z"/></>,
    right: <path d="m9 6 6 6-6 6"/>,
    close: <path d="m6 6 12 12M6 18 18 6"/>,
    check: <path d="m5 12 4 4L19 6"/>,
    alert: <><circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 4h.01"/></>,
    wallet: <><path d="M20 8H5a2 2 0 0 1 0-4h13v4" /><path d="M3 6v12a2 2 0 0 0 2 2h15V8" /><path d="M20 12h-5v4h5" /></>,
    earn: <><path d="m3 17 6-6 4 4 8-10" /><path d="M15 5h6v6" /><path d="M3 21h18" /></>,
    swap: <path d="M4 7h16m-4-4 4 4-4 4M20 17H4m4-4-4 4 4 4" />,
    activity: <><path d="M3 11a9 9 0 1 1 2.6 7M3 5v6h6" /><path d="M12 7v5l3 2" /></>,
    user: <><circle cx="12" cy="8" r="3" /><path d="M5 21v-2a7 7 0 0 1 14 0v2" /></>,
    copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V4H4v12h4" /></>,
    chevron: <path d="m7 10 5 5 5-5" />,
    back: <path d="m14 6-6 6 6 6" />,
    sent: <path d="M6 18 18 6M6 6h12v12" />,
    received: <path d="M18 6 6 18M6 6v12h12" />,
} satisfies Record<string, ReactNode>;

export type UiIconName = keyof typeof paths;

export default function UiIcon({ name, className = '' }: { name: UiIconName; className?: string }) {
    return <svg className={`ui-icon ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{paths[name]}</svg>;
}
