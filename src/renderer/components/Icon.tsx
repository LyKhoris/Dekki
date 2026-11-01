import type { ReactNode } from 'react'

export function Icon({ name }: { name: string }) {
  const paths: Record<string, ReactNode> = {
    check: <path d="m5 12 4 4 10-10" />, sort: <><path d="M4 6h16M4 12h11M4 18h6" /></>, filters: <><path d="M4 7h16M4 17h16" /><circle cx="9" cy="7" r="2" fill="currentColor" /><circle cx="15" cy="17" r="2" fill="currentColor" /></>, forward: <path d="m10 6 6 6-6 6" />,
    plus: <path d="M12 5v14M5 12h14" />, back: <path d="m14 5-7 7 7 7" />,
    close: <path d="m6 6 12 12M6 18 18 6" />, minimize: <path d="M5 12h14" />,
    maximize: <rect x="5" y="5" width="14" height="14" rx="1" />,
    star: <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z" />,
    link: <><path d="m10 13 4-4M9 15l-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0M15 9l1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0" /></>,
    external: <><path d="M14 3h7v7m0-7L10 14M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5" /></>,
    download: <path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5" />,
    settings: <><path d="M19.30 9.56L21.85 10.26L21.85 13.74L19.30 14.44L18.89 15.44L20.19 17.74L17.74 20.19L15.44 18.89L14.44 19.30L13.74 21.85L10.26 21.85L9.56 19.30L8.56 18.89L6.26 20.19L3.81 17.74L5.11 15.44L4.70 14.44L2.15 13.74L2.15 10.26L4.70 9.56L5.11 8.56L3.81 6.26L6.26 3.81L8.56 5.11L9.56 4.70L10.26 2.15L13.74 2.15L14.44 4.70L15.44 5.11L17.74 3.81L20.19 6.26L18.89 8.56Z" /><circle cx="12" cy="12" r="3.2" /></>
  }
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] || <circle cx="12" cy="12" r="8" />}</svg>
}
