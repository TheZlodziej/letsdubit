// Line icons from the design canvas (Icons artboard): 24x24, square caps, mitred joins.

const paths = {
  minimise: <path d="M6 12h12" />,
  maximise: <rect x="6" y="6" width="12" height="12" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  sidebar: (<><rect x="3" y="4" width="18" height="16" /><path d="M9 4v16" /></>),
  projects: (<><rect x="3" y="5" width="18" height="14" /><path d="M7 5v14M17 5v14M3 9h4M3 15h4M17 9h4M17 15h4" /></>),
  videos: (<><rect x="3" y="5" width="18" height="14" /><path d="M10 9v6l5-3z" /></>),
  join: <path d="M14 4h6v16h-6M10 8l4 4-4 4M14 12H3" />,
  lobby: (<><circle cx="9" cy="9" r="3.5" /><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6" /><path d="M16 5.5a3.5 3.5 0 0 1 0 7M18 14c2 .8 3 2.8 3 6" /></>),
  mic: (<><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" /></>),
  result: (<><path d="M4 4h16v12H4zM8 20h8M12 16v4" /><path d="M10 7.5v5l4.5-2.5z" /></>),
  settings: (<><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></>),
  search: (<><circle cx="11" cy="11" r="6" /><path d="M20 20l-4.5-4.5" /></>),
  plus: <path d="M12 5v14M5 12h14" />,
  users: (<><circle cx="9" cy="8" r="3.5" /><path d="M3 20a6 6 0 0 1 12 0M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.4a6 6 0 0 1 3 5.6" /></>),
  folder: <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
  trash: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />,
  more: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth={3} />,
  video: (<><rect x="3" y="6" width="13" height="12" /><path d="M16 10.5l5-3v9l-5-3" /></>),
  back: <path d="M15 5l-7 7 7 7" />,
  // Leave for later (P3 Record).
  flag: (<><path d="M6 21V4" /><path d="M6 4h12l-3 4.5 3 4.5H6z" /></>),
  /** Use default (DUB-36): an arrow turning back. */
  revert: (<><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></>),
  /** Regenerate (DUB-36): the same arrow turning forward. */
  refresh: (<><path d="M21 12a9 9 0 1 1-3-6.7L21 8" /><path d="M21 3v5h-5" /></>),
  /** Singleplayer (DUB-36): one person. */
  person: (<><circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></>),
  redo: (<><path d="M19 4v5h-5" /><path d="M19 9a7.5 7.5 0 1 0 1 6" /></>),
  // Deleting part of the video (Jakub, 16 Dec): the kept video is the box, the deleted part the cross.
  "delete-middle": (<><rect x="2" y="6" width="5" height="12" /><rect x="17" y="6" width="5" height="12" /><path d="M9.5 8.5l5 7M14.5 8.5l-5 7" /></>),
  "delete-start": (<><path d="M2 8.5l5 7M7 8.5l-5 7" /><rect x="10" y="6" width="12" height="12" /></>),
  "delete-end": (<><rect x="2" y="6" width="12" height="12" /><path d="M17 8.5l5 7M22 8.5l-5 7" /></>),
  undo: (<><path d="M5 4v5h5" /><path d="M5 9a7.5 7.5 0 1 1 -1 6" /></>),
  edit: (<><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13 7l4 4" /></>),
  // Rename: a text box with a cursor (Edit is the pencil).
  rename: (<><path d="M4 7h9M4 17h9M4 7v10M13 7v10" /><path d="M17 5v14M15 5h4M15 19h4" /></>),
  copy: (<><rect x="8" y="8" width="12" height="12" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>),
  download: <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />,
  upload: <path d="M12 15V4M7 9l5-5 5 5M5 20h14" />,
  subtitles: (<><rect x="3" y="5" width="18" height="14" /><path d="M7 15h4M14 15h3M7 11h2M12 11h5" /></>),
  full: <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />,
  "exit-full": <path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" />,
  play: <path d="M8 5v14l11-7z" />,
  pause: <path d="M8 5v14M16 5v14" />,
  check: <path d="M4.5 12.5l5 5 10-11" />,
  find: (<><path d="M4 6h10M4 11h7M4 16h5" /><circle cx="16.5" cy="15.5" r="3.5" /><path d="M19 18l2.5 2.5" /></>),
  split: (<><circle cx="6" cy="6" r="2.5" /><circle cx="6" cy="18" r="2.5" /><path d="M8 7.5L20 18M8 16.5L20 6" /></>),
  merge: <path d="M6 4c0 5 6 5 6 10v6M18 4c0 5-6 5-6 10" />,
  loop: <path d="M4 11V9a3 3 0 0 1 3-3h12l-3-3M20 13v2a3 3 0 0 1-3 3H5l3 3" />,
  volume: (<><path d="M4 9v6h4l5 4V5L8 9z" /><path d="M16.5 9a4 4 0 0 1 0 6" /></>),
  headphones: (<><path d="M4 15v-3a8 8 0 0 1 16 0v3" /><rect x="3" y="14" width="4" height="6" /><rect x="17" y="14" width="4" height="6" /></>),
  mute: (<><path d="M4 9v6h4l5 4V5L8 9z" /><path d="M16 9l5 6M21 9l-5 6" /></>),
  palette: (<><path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 2-2s-1-1.5-1-2.5 1-1.5 2-1.5h2a4 4 0 0 0 4-4c0-4.4-4-8-9-8z" /><circle cx="7.5" cy="11" r="1" /><circle cx="11" cy="7.5" r="1" /><circle cx="15.5" cy="8.5" r="1" /></>),
  prev: <path d="M6 5v14M18 5l-9 7 9 7z" />,
  next: <path d="M18 5v14M6 5l9 7-9 7z" />,
  up: <path d="M6 15l6-6 6 6" />,
  down: <path d="M6 9l6 6 6-6" />,
  right: <path d="M9 6l6 6-6 6" />,
  pin: <path d="M7 3h10v4l-5 5-5-5zM12 12v9" />,
  paste: (<><rect x="6" y="5" width="12" height="16" /><path d="M9 5V3h6v2" /></>),
  youtube: (<><rect x="2.5" y="5.5" width="19" height="13" rx="4" /><path d="M10 9.5v5l4.5-2.5z" /></>),
  server: (<><rect x="4" y="4" width="16" height="6" rx="1" /><rect x="4" y="14" width="16" height="6" rx="1" /><path d="M8 7h.01M8 17h.01" /></>),
  /** The server's status (DUB-25): a circle with a check, or with a dash. */
  running: (<><circle cx="12" cy="12" r="8.5" /><path d="M8.5 12.5l2.5 2.5 4.5-5" /></>),
  /** People's devices (DUB-31): a monitor, and a browser window. */
  desktop: (<><rect x="3" y="4" width="18" height="12" rx="1" /><path d="M9 20h6M12 16v4" /></>),
  browser: (<><rect x="3" y="4" width="18" height="16" rx="1" /><path d="M3 9h18M6.5 6.5h.01M9 6.5h.01" /></>),
  link: <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />,
};

export type IconName = keyof typeof paths;

/** Window-control icons use a thinner stroke, as in the canvas's title bar. */
export function Icon({ name, size = 16, thin = false }: { name: IconName; size?: number; thin?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={thin ? 1.5 : 1.8}
      strokeLinecap="square" strokeLinejoin="miter" aria-hidden="true" data-icon={name}>
      {paths[name]}
    </svg>
  );
}

/** The Let's dub it! mark: speech bubble with level bars (Brand artboard). */
export function LogoMark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <path fill="var(--primary)" d="M3 5h26v19H15l-6.5 5v-5H3z" />
      <g fill="var(--on-primary)">
        <rect x="9.5" y="11.5" width="3" height="6" />
        <rect x="14.5" y="9" width="3" height="11" />
        <rect x="19.5" y="12.5" width="3" height="4" />
      </g>
    </svg>
  );
}
