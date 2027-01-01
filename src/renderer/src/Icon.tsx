const PATHS = {
  plus: "M8 3v10M3 8h10",
  dots: "M3.500 7.500v1M8 7.500v1M12.500 7.500v1",
  reload: "M13 8a5 5 0 1 1-1.6-3.7M13 2.5v3h-3",
  sound: "M2.500 6.200h2L8 3.500v9L4.500 9.800h-2zM10.500 6a3 3 0 0 1 0 4M12.300 4.200a5.400 5.400 0 0 1 0 7.600",
  muted: "M2.500 6.200h2L8 3.500v9L4.500 9.800h-2zM10.700 6.300l3.400 3.400M14.100 6.300l-3.400 3.400",
  flake: "M8 2v12M2.800 5l10.400 6M2.800 11l10.400-6M6.500 3l1.500 1.300L9.500 3M6.500 13l1.500-1.300L9.500 13",
  gear: "M3 5h6M12 5h1M3 11h1M7 11h6M10.500 3.500v3M5.500 9.500v3",
  side: "M2.500 3h11v10h-11zM6 3v10",
  bell: "M4 11V7.500a4 4 0 0 1 8 0V11l1 1.500H3zM6.800 14.200h2.400",
  keys: "M2 4.500h12v7H2zM4.500 7h.01M7 7h.01M9.500 7h.01M12 7h.01M5 9.300h6",
  check: "m3.500 8.500 3 3 6-7",
  open: "m4 6 4 4 4-4",
  pencil: "M10.500 3 13 5.500 5.500 13H3v-2.500z",
  up: "M8 13V3M4 7l4-4 4 4",
  down: "M8 3v10M4 9l4 4 4-4",
  stop: "M4.500 4.500h7v7h-7z",
  close: "m4.500 4.500 7 7M11.500 4.500l-7 7",
  back: "M10 3.500 5.500 8l4.500 4.500",
  pause: "M5.500 3.500v9M10.500 3.500v9",
  play: "M5 3.500v9l7.500-4.500z",
  twitch: "M3.500 2.500h10v7l-3 3H8L6 14v-1.500H3.500zM7.500 5.500v3M10.500 5.500v3",
  kick: "M3 3h3v3.500L9.500 3H13v2L10 8l3 3v2H9.500L6 9.500V13H3z",
  next: "m6 3.500 4.500 4.500L6 12.500",
  update: "M8 2.500v8M4.500 7 8 10.500 11.500 7M3 13.500h10",
  dashboard: "M2.500 3h4.500v10H2.500zM9.500 3h4v3.500h-4zM9.500 9h4v4h-4z",
  one: "M2.500 3.500h11v9h-11z",
  two: "M2.500 3.500h11v9h-11zM8 3.500v9",
  four: "M2.500 3.500h11v9h-11zM8 3.500v9M2.500 8h11",
}
export type IconName = keyof typeof PATHS

export const Icon = ({ name }: { name: IconName }) => (
  <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
)
