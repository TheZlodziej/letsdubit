// The app's one icon set, from the redesign canvas (Icons artboard, DUB-81): a 24 px grid, 1.75 lines, round ends.
// One icon has one meaning on every screen; the canvas lists them.

const paths = {
  /** Play in the sidebar: a game controller. */
  "play-tab": (<><path d="M7.2 7.5h9.6a4 4 0 0 1 4 3.5l.7 4.9a2.2 2.2 0 0 1-3.9 1.7L15.5 15h-7l-2.1 2.6a2.2 2.2 0 0 1-3.9-1.7l.7-4.9a4 4 0 0 1 4-3.5z" /><path d="M8.5 9.9v2.8M7.1 11.3h2.8" /><circle cx={15} cy={10.4} r={1.1} fill="currentColor" stroke="none" /><circle cx={16.9} cy={12.2} r={1.1} fill="currentColor" stroke="none" /></>),
  /** A clapperboard. */
  projects: (<><path d="M4 10h16v8.5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" /><path d="M4 10l-.6-2.4a1.5 1.5 0 0 1 1.1-1.8l12.3-3.1a1.5 1.5 0 0 1 1.8 1.1l.6 2.3z" /><path d="M8.2 4.9l2.7 3.4M13.2 3.6l2.7 3.4" /></>),
  /** Finished videos. */
  library: (<><rect x={3} y={8} width={18} height={12.5} rx={2} /><path d="M5.5 5.2h13M8 2.5h8" /><path d="M10.6 11.7v5l4.1-2.5z" /></>),
  users: (<><circle cx={9} cy={8} r={3.5} /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.4M18.2 14.3a6.5 6.5 0 0 1 3.3 5.7" /></>),
  person: (<><circle cx={12} cy={8} r={4} /><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" /></>),
  "person-remove": (<><circle cx={9} cy={8} r={3.5} /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M17.5 8.5l4 4M21.5 8.5l-4 4" /></>),
  join: <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M3 12h11M10 8l4 4-4 4" />,
  leave: <path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M10 12h11M17 8l4 4-4 4" />,
  mic: (<><rect x={9} y={3} width={6} height={11} rx={3} /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" /></>),
  /** Blocked or missing. */
  "mic-off": <path d="M9 9v2a3 3 0 0 0 4.6 2.5M15 11V6a3 3 0 0 0-5.7-1.3M5.5 11.5a6.5 6.5 0 0 0 10.7 5M18.5 11.5a6.4 6.4 0 0 1-.4 2.2M12 18v3M4 4l16 16" />,
  result: (<><rect x={3} y={5} width={18} height={14} rx={2} /><path d="M8.3 12.2l2.6 2.6 4.8-5.4" /></>),
  server: (<><rect x={4} y={4} width={16} height={6.5} rx={2} /><rect x={4} y={13.5} width={16} height={6.5} rx={2} /><circle cx={8} cy={7.25} r={1.25} fill="currentColor" stroke="none" /><circle cx={8} cy={16.75} r={1.25} fill="currentColor" stroke="none" /></>),
  settings: (<><path d="M10.1 5.3L10.4 2.7L13.6 2.7L13.9 5.3L15.5 5.9L17.4 4.3L19.7 6.6L18.1 8.5L18.7 10.1L21.3 10.4L21.3 13.6L18.7 13.9L18.1 15.5L19.7 17.4L17.4 19.7L15.5 18.1L13.9 18.7L13.6 21.3L10.4 21.3L10.1 18.7L8.5 18.1L6.6 19.7L4.3 17.4L5.9 15.5L5.3 13.9L2.7 13.6L2.7 10.4L5.3 10.1L5.9 8.5L4.3 6.6L6.6 4.3L8.5 5.9z" /><circle cx={12} cy={12} r={3} /></>),
  bell: (<><path d="M6 10a6 6 0 0 1 12 0c0 4.8 2 6.5 2 6.5H4S6 14.8 6 10z" /><path d="M10 19.8a2.2 2.2 0 0 0 4 0" /></>),
  sidebar: (<><rect x={3} y={4} width={18} height={16} rx={2} /><path d="M9 4v16" /></>),
  back: <path d="M15 5l-7 7 7 7" />,
  forward: <path d="M9 5l7 7-7 7" />,
  down: <path d="M6 9.5l6 6 6-6" />,
  minimise: <path d="M6 12h12" />,
  maximise: <rect x={6} y={6} width={12} height={12} rx={1.5} />,
  restore: <><rect x={5} y={8} width={11} height={11} rx={1.5} /><path d="M9 5h8.5A1.5 1.5 0 0 1 19 6.5V15" /></>,
  close: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
  /** People's devices. */
  desktop: (<><rect x={3} y={4} width={18} height={12} rx={2} /><path d="M8.5 20h7M12 16v4" /></>),
  browser: (<><rect x={3} y={4} width={18} height={16} rx={2} /><path d="M3 9h18" /><circle cx={6.3} cy={6.5} r={0.9} fill="currentColor" stroke="none" /><circle cx={9} cy={6.5} r={0.9} fill="currentColor" stroke="none" /></>),
  plus: <path d="M12 5v14M5 12h14" />,
  /** The Advanced settings of finding lines: voices, time, line time and letters (Jakub, 25 Dec). */
  voices: <path d="M3.5 10v4M7.75 7v10M12 3.5v17M16.25 7v10M20.5 10v4" />,
  time: (<><circle cx={12} cy={13.5} r={7.5} /><path d="M12 13.5V9.5M9.5 2.5h5M18.2 7.3l1.3-1.3" /></>),
  duration: <path d="M4 8h16M16.5 4.5L20 8l-3.5 3.5M20 16H4M7.5 12.5L4 16l3.5 3.5" />,
  letters: <path d="M5 8V5h14v3M12 5v14M9 19h6" />,
  search: (<><circle cx={11} cy={11} r={6.5} /><path d="M20 20l-4.3-4.3" /></>),
  edit: (<><path d="M4 20l1-4.3L16.1 4.6a2 2 0 0 1 2.8 0l.5.5a2 2 0 0 1 0 2.8L8.3 19z" /><path d="M14 6.7l3.3 3.3" /></>),
  /** A text box with a cursor (Edit is the pencil). */
  rename: <path d="M12 7H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h7M18 7h1a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-1M15 4v16M13 4h4M13 20h4" />,
  trash: <path d="M4 7h16M9 7V5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 5v2M6 7l.8 11.6a2 2 0 0 0 2 1.9h6.4a2 2 0 0 0 2-1.9L18 7M10 11v5.5M14 11v5.5" />,
  /** Your lines on a phone. */
  lines: (<><path d="M9 6h11M9 12h11M9 18h11" /><path d="M4.5 6h.01M4.5 12h.01M4.5 18h.01" strokeWidth={2.75} /></>),
  more: (<><circle cx={5} cy={12} r={1.6} fill="currentColor" stroke="none" /><circle cx={12} cy={12} r={1.6} fill="currentColor" stroke="none" /><circle cx={19} cy={12} r={1.6} fill="currentColor" stroke="none" /></>),
  copy: (<><rect x={8} y={8} width={12} height={12} rx={2} /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>),
  paste: (<><path d="M15 5h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2" /><rect x={9} y={3} width={6} height={4} rx={1.5} /><path d="M12 10.5v6M9.5 14l2.5 2.5 2.5-2.5" /></>),
  connected: (<><g fill="currentColor" stroke="none"><rect x={2.5} y={14} width={5} height={7.5} rx={1.5} /></g><g fill="currentColor" stroke="none"><rect x={9.5} y={8.5} width={5} height={13} rx={1.5} /></g><g fill="currentColor" stroke="none"><rect x={16.5} y={3} width={5} height={18.5} rx={1.5} /></g></>),
  disconnected: (<><g fill="currentColor" stroke="none" opacity={0.4}><rect x={2.5} y={14} width={5} height={7.5} rx={1.5} /></g><g fill="currentColor" stroke="none" opacity={0.4}><rect x={9.5} y={8.5} width={5} height={13} rx={1.5} /></g><g fill="currentColor" stroke="none" opacity={0.4}><rect x={16.5} y={3} width={5} height={18.5} rx={1.5} /></g><path d="M3.5 3.5l17 17" strokeWidth={2.5} /></>),
  todo: <circle cx={12} cy={12} r={8.5} strokeWidth={2.25} strokeDasharray="3.4 3.275" />,
  link: <path d="M10 14a4.2 4.2 0 0 0 6 0l3-3a4.2 4.2 0 0 0-6-6l-1 1M14 10a4.2 4.2 0 0 0-6 0l-3 3a4.2 4.2 0 0 0 6 6l1-1" />,
  folder: <path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
  download: <path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14" />,
  import: (<><path d="M8 9H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-2" /><path d="M12 3v11M8.5 10.5L12 14l3.5-3.5" /></>),
  export: (<><path d="M8 9H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-2" /><path d="M12 14V3M8.5 6.5L12 3l3.5 3.5" /></>),
  video: (<><rect x={3} y={6} width={13} height={12} rx={2} /><path d="M16 10.8l4.2-2.6a.5.5 0 0 1 .8.4v6.8a.5.5 0 0 1-.8.4L16 13.2" /></>),
  /** The file is gone, or none was exported. */
  "no-video": <path d="M9.5 6H14a2 2 0 0 1 2 2v4.5M16 10.8l4.2-2.6a.5.5 0 0 1 .8.4v6.8a.5.5 0 0 1-.8.4l-.7-.4M15.4 17.4A2 2 0 0 1 14 18H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h1M4 4l16 16" />,
  /** Dubbed video: the video with your voice in it. */
  youtube: (<><rect x={2.5} y={5.5} width={19} height={13} rx={4} /><path d="M10.2 9.4v5.2l4.4-2.6z" /></>),
  check: <path d="M5 12.5l4.5 4.5L19 7" />,
  /** Status icons are solid, so they read at 16 px. What is cut out of them is the background. */
  success: (<><g fill="currentColor" stroke="none"><circle cx={12} cy={12} r={10} /></g><path d="M7.5 12.4l3.1 3.1 6-6.6" fill="none" stroke="var(--bg)" strokeWidth={2.5} /></>),
  info: (<><g fill="currentColor" stroke="none"><circle cx={12} cy={12} r={10} /></g><path d="M12 11.5v5" fill="none" stroke="var(--bg)" strokeWidth={2.5} /><circle cx={12} cy={7.6} r={1.5} fill="var(--bg)" stroke="none" /></>),
  /** About in Settings: an outline, as the other sections have (Jakub, 26 Dec). `info` is a message's. */
  about: (<><circle cx={12} cy={12} r={9} /><path d="M12 11.2v5" /><circle cx={12} cy={7.9} r={1.1} fill="currentColor" stroke="none" /></>),
  warning: (<><path d="M12 4L2.8 20h18.4z" fill="currentColor" strokeWidth={3} /><path d="M12 9.5v4.5" fill="none" stroke="var(--bg)" strokeWidth={2.5} /><circle cx={12} cy={17.6} r={1.5} fill="var(--bg)" stroke="none" /></>),
  error: (<><path d="M8.3 3h7.4L21 8.3v7.4L15.7 21H8.3L3 15.7V8.3z" fill="currentColor" strokeWidth={2} /><path d="M9 9l6 6M15 9l-6 6" fill="none" stroke="var(--bg)" strokeWidth={2.5} /></>),
  working: (<><circle cx={12} cy={12} r={8.5} strokeWidth={3} opacity={0.28} /><path d="M12 3.5a8.5 8.5 0 0 1 8.5 8.5" strokeWidth={3} /></>),
  /** Try again, Retake, and Reset of a microphone test. */
  retry: <path d="M20 4.5V10h-5.5M19.6 10A8 8 0 1 0 20 14" />,
  /** Use default: an arrow turning back. */
  default: <path d="M4 4.5V10h5.5M4.4 10A8 8 0 1 1 4 14" />,
  /** Regenerate. */
  regenerate: <path d="M20 4v5h-5M4 20v-5h5M19.4 9A8 8 0 0 0 5 8M4.6 15A8 8 0 0 0 19 16" />,
  undo: <path d="M8 5L4 9l4 4M4 9h10a5.5 5.5 0 0 1 0 11h-4" />,
  play: <path d="M7 5.4v13.2a1 1 0 0 0 1.5.9l10.8-6.6a1 1 0 0 0 0-1.8L8.5 4.5a1 1 0 0 0-1.5.9z" />,
  pause: <path d="M8.5 5v14M15.5 5v14" />,
  stop: <rect x={6.5} y={6.5} width={11} height={11} rx={2} fill="currentColor" />,
  prev: <path d="M6 5v14M18.5 6.2v11.6a.8.8 0 0 1-1.2.7L9 12.7a.8.8 0 0 1 0-1.4l8.3-5.8a.8.8 0 0 1 1.2.7z" />,
  next: <path d="M18 5v14M5.5 6.2v11.6a.8.8 0 0 0 1.2.7l8.3-5.8a.8.8 0 0 0 0-1.4L6.7 5.5a.8.8 0 0 0-1.2.7z" />,
  loop: <path d="M17 2.5L20.5 6 17 9.5M3.5 11V9a3 3 0 0 1 3-3h14M7 21.5L3.5 18 7 14.5M20.5 13v2a3 3 0 0 1-3 3h-14" />,
  volume: <path d="M4 9.5v5h3.5L13 19V5L7.5 9.5zM16.5 9a4.2 4.2 0 0 1 0 6M19 6.5a7.8 7.8 0 0 1 0 11" />,
  "volume-low": <path d="M4 9.5v5h3.5L13 19V5L7.5 9.5zM16.5 9a4.2 4.2 0 0 1 0 6" />,
  mute: <path d="M4 9.5v5h3.5L13 19V5L7.5 9.5zM16.5 9.5l5 5M21.5 9.5l-5 5" />,
  subtitles: (<><rect x={3} y={5} width={18} height={14} rx={2} /><path d="M7 15h5M15.5 15H17M7 11.5h1.5M12 11.5h5" /></>),
  full: <path d="M4 9V6a2 2 0 0 1 2-2h3M15 4h3a2 2 0 0 1 2 2v3M20 15v3a2 2 0 0 1-2 2h-3M9 20H6a2 2 0 0 1-2-2v-3" />,
  "exit-full": <path d="M9 4v3a2 2 0 0 1-2 2H4M20 9h-3a2 2 0 0 1-2-2V4M15 20v-3a2 2 0 0 1 2-2h3M4 15h3a2 2 0 0 1 2 2v3" />,
  split: <path d="M12 4v16M8 12H2.5M5.5 9l-3 3 3 3M16 12h5.5M18.5 9l3 3-3 3" />,
  merge: <path d="M12 4v16M2.5 12H8M5.5 9l3 3-3 3M21.5 12H16M18.5 9l-3 3 3 3" />,
  /** Deleting part of the video: the kept video is the box, the deleted part the cross. */
  "delete-part": (<><rect x={2} y={6} width={5} height={12} rx={1.5} /><rect x={17} y={6} width={5} height={12} rx={1.5} /><path d="M9.8 9.8l4.4 4.4M14.2 9.8l-4.4 4.4" /></>),
  "delete-start": (<><rect x={10} y={6} width={12} height={12} rx={1.5} /><path d="M2.3 9.8l4.4 4.4M6.7 9.8l-4.4 4.4" /></>),
  "delete-end": (<><rect x={2} y={6} width={12} height={12} rx={1.5} /><path d="M17.3 9.8l4.4 4.4M21.7 9.8l-4.4 4.4" /></>),
  /** Set to playhead. */
  playhead: <path d="M8 3h8a1 1 0 0 1 1 1v4l-5 4.5L7 8V4a1 1 0 0 1 1-1zM12 12.5V21" />,
  colour: (<><path d="M12 3a9 9 0 1 0 0 18c1.6 0 2-1 2-2s-1-1.6-1-2.5 1-1.5 2-1.5h2a4 4 0 0 0 4-4c0-4.4-4-8-9-8z" /><circle cx={7.5} cy={11.2} r={1.25} fill="currentColor" stroke="none" /><circle cx={11} cy={7.6} r={1.25} fill="currentColor" stroke="none" /><circle cx={15.6} cy={8.4} r={1.25} fill="currentColor" stroke="none" /></>),
  /** Pick a colour from the screen. */
  pipette: <path d="M12 3.5c3.5 4 6 7 6 10.5a6 6 0 0 1-12 0c0-3.5 2.5-6.5 6-10.5zM9 14a3 3 0 0 0 3 3" />,
  /** Hear only this character. */
  solo: (<><path d="M4 15v-3a8 8 0 0 1 16 0v3" /><rect x={3} y={14} width={4.5} height={6.5} rx={1.5} /><rect x={16.5} y={14} width={4.5} height={6.5} rx={1.5} /></>),
  record: (<><circle cx={12} cy={12} r={9} /><circle cx={12} cy={12} r={5} fill="currentColor" stroke="none" /></>),
  /** Leave for later. */
  later: (<><path d="M6 21V4" strokeWidth={2.25} /><path d="M6 4h11.5a.5.5 0 0 1 .4.8L15.5 8.5l2.4 3.7a.5.5 0 0 1-.4.8H6z" fill="currentColor" strokeWidth={1.5} /></>),
  "next-line": <path d="M4 12h15M13 6l6 6-6 6" />,
  /** Finish, Finish early, and End recording once everyone is done: an arrow to the end. */
  finish: <path d="M4 12h11.5M10.5 7l5 5-5 5M20 5v14" />,
  light: (<><circle cx={12} cy={12} r={4} /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></>),
  dark: <path d="M20 14.2A8.5 8.5 0 1 1 9.8 4a6.8 6.8 0 0 0 10.2 10.2z" />,
  system: (<><circle cx={12} cy={12} r={8.5} /><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" /></>),
  recording: (<><g fill="currentColor" stroke="none"><circle cx={12} cy={12} r={10} /></g><circle cx={12} cy={12} r={3.75} fill="var(--bg)" stroke="none" /></>),
};

export type IconName = keyof typeof paths;

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg className={name === "working" ? "icon spin" : "icon"} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" data-icon={name}>
      {paths[name]}
    </svg>
  );
}

/** The Let's dub it! mark: speech bubble with level bars. */
export function LogoMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <path fill="var(--accent)" d="M6 4h20a4 4 0 0 1 4 4v13a4 4 0 0 1-4 4H15.5l-5.6 4.3A1 1 0 0 1 8.3 28.5V25H6a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4z" />
      <g fill="var(--on-accent)">
        <rect x={9.5} y={11.5} width={3} height={6} rx={1.5} />
        <rect x={14.5} y={9} width={3} height={11} rx={1.5} />
        <rect x={19.5} y={12.5} width={3} height={4} rx={1.5} />
      </g>
    </svg>
  );
}
