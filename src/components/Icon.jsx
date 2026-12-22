const paths = {
  store: <><path d="M3 10h18l-1.5-6h-15L3 10Z" /><path d="M5 10v10h14V10" /><path d="M9 20v-6h6v6" /></>,
  share: <><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="m8.6 10.7 6.8-4.4M8.6 13.3l6.8 4.4" /></>,
  qr: <><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4z" /><path d="M14 14h3v3h-3zM20 14v3M14 20h3M20 20h0" /></>,
  unit: <><path d="M4 6h16M4 12h16M4 18h16" /><path d="M8 4v4m8 2v4m-5 2v4" /></>,
  category: <><path d="M3 5h8l2 2h8v12H3z" /><path d="M3 9h18" /></>,
  price: <><path d="M12 3v18" /><path d="M17 7.5c0-1.4-1.8-2.5-4-2.5S9 6.1 9 7.5 10.8 10 13 10s4 1.1 4 2.5-1.8 2.5-4 2.5-4-1.1-4-2.5" /></>,
  image: <><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="8.5" cy="9" r="1.5" /><path d="m21 15-5-5L5 20" /></>,
  camera: <><path d="M4 7h3l2-3h6l2 3h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z" /><circle cx="12" cy="13" r="4" /></>,
  edit: <><path d="m15 5 4 4M4 20l4-.8L19 8a2.8 2.8 0 0 0-4-4L4 15l-.8 5Z" /></>,
  history: <><path d="M3 12a9 9 0 1 0 2.6-6.4L3 8" /><path d="M3 3v5h5m4-1v5l3 2" /></>,
  coins: <><circle cx="8" cy="8" r="5" /><path d="M3 8v3a5 5 0 0 0 9.6 2M13 5a5 5 0 1 1-2 9.6M16 12a5 5 0 0 1 0 10H8a5 5 0 0 1 0-10h8Zm-4 2v6m2-4h-4m4 3h-4" /></>,
  calculator: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M8 7h8v3H8zm0 7h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01M16 17h.01" /></>,
  'chevron-left': <path d="m15 18-6-6 6-6" />,
  'zoom-in': <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5M10.5 7.5v6m-3-3h6" /></>,
  'zoom-out': <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5m-13.5-10h6" /></>,
  rotate: <><path d="M20 7v5h-5M4 17v-5h5" /><path d="M5.6 9a7 7 0 0 1 11.9-2L20 12M4 12l2.5 5a7 7 0 0 0 11.9-2" /></>,
  star: <path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z" />,
  sheet: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M8 13h8m-8 4h8" /></>,
  trash: <><path d="M3 6h18m-2 0-.9 14H5.9L5 6m4 0V4h6v2m-5 4v6m4-6v6" /></>,
  backup: <><path d="M12 3v12m-4-4 4 4 4-4" /><path d="M5 17v3h14v-3" /></>,
  clean: <><path d="M3 12h4l2 8 4-16 2 8h6" /><path d="M4 4h3m10 16h3" /></>,
  delete: <><path d="M4 7h16m-2 0-.8 13H6.8L6 7m4 0V4h4v3m-3 4v5m4-5v5" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5m0-8h.01" /></>,
  check: <path d="m5 12 4 4L19 6" />,
  close: <><path d="m18 6-12 12M6 6l12 12" /></>,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
  more: <><circle cx="5" cy="12" r="1" fill="currentColor" /><circle cx="12" cy="12" r="1" fill="currentColor" /><circle cx="19" cy="12" r="1" fill="currentColor" /></>,
  download: <><path d="M12 3v12m-4-4 4 4 4-4" /><path d="M5 17v3h14v-3" /></>,
  expand: <><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5" /></>,
  print: <><path d="M6 9V3h12v6M6 17H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2" /><path d="M6 14h12v7H6z" /></>,
  eye: <><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" /><circle cx="12" cy="12" r="2.5" /></>,
  'chevron-right': <path d="m9 18 6-6-6-6" />,
  plus: <path d="M12 5v14m-7-7h14" />
}

const navigationPaths = {
  tag: (active) => <><path d="M3 4h8l10 8-9 9-9-9V4Z" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.12 : 0} /><path d="M3 4h8l10 8-9 9-9-9V4Z" /><circle cx="8" cy="9" r="1" /></>,
  'shopping-cart': (active) => <><path d="m6 7 1.5 7.5a2 2 0 0 0 2 1.5h8a2 2 0 0 0 2-1.5L21 9H7" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.12 : 0} /><path d="M3 4h2l2.5 11a2 2 0 0 0 2 1.5h8a2 2 0 0 0 2-1.5L21 9H7" /><circle cx="10" cy="20" r="1" /><circle cx="18" cy="20" r="1" /></>,
  'file-text': (active) => <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.12 : 0} /><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8m-8 4h8" /></>,
  sliders: (active) => <><path d="M4 6h16M4 12h16M4 18h16" /><circle cx="8" cy="6" r="2" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.12 : 0} /><circle cx="16" cy="12" r="2" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.12 : 0} /><circle cx="10" cy="18" r="2" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.12 : 0} /><circle cx="8" cy="6" r="2" /><circle cx="16" cy="12" r="2" /><circle cx="10" cy="18" r="2" /></>,
  user: (active) => <><circle cx="12" cy="8" r="4" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.12 : 0} /><path d="M4 21a8 8 0 0 1 16 0" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.12 : 0} /><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>
}

export default function Icon({ name, size = 18, active = false, strokeWidth, ...props }) {
  const navigationIcon = navigationPaths[name]
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth ?? (active ? 2.1 : 1.75)}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      {navigationIcon ? navigationIcon(active) : paths[name] || paths.info}
    </svg>
  )
}
