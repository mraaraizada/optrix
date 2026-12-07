const glyphs = {
  grid: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
  content: <><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v5h4M9 12h6m-6 4h6" /></>,
  settings: <><path d="m10 3-.6 2.2-1.5.9-2.2-.6-2 3.5 1.6 1.6v1.8L3.7 14l2 3.5 2.2-.6 1.5.9.6 2.2h4l.6-2.2 1.5-.9 2.2.6 2-3.5-1.6-1.6v-1.8l1.6-1.6-2-3.5-2.2.6-1.5-.9L14 3z" /><circle cx="12" cy="11.5" r="3" /></>,
  search: <><circle cx="10.5" cy="10.5" r="5.5" /><path d="m15 15 4.5 4.5" /></>,
  chevron: <path d="m6 9 6 6 6-6" />,
  'arrow-up-right': <path d="M6 18 18 6M8 6h10v10" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  bookmark: <path d="M6 3h12v18l-6-4-6 4V3z" />,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m4 7 8 6 8-6" /></>,
  user: <><circle cx="12" cy="7" r="4" /><path d="M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2" /></>,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  external: <path d="M13 4h7v7m0-7-9 9m7 1v5H5V6h5" />,
  plus: <path d="M12 5v14M5 12h14" />,
  upload: <path d="M12 16V4m-5 5 5-5 5 5M4 15v5h16v-5" />,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5m0-8h.01" /></>,
}

export function Icon({ name, size = 20 }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {glyphs[name]}
    </svg>
  )
}

export function BrandMark() {
  return (
    <svg aria-hidden="true" width="23" height="25" viewBox="0 0 23 25" fill="none">
      <path d="M13.8 1.5 3.4 14h7.1L9.1 23.5 20 10.4h-7.2l1-8.9Z" fill="white" stroke="#111" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  )
}
