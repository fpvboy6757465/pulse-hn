import type { SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement>

function IconBase({ children, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  )
}

export function PulseMark(props: IconProps) {
  return (
    <svg viewBox="0 0 44 44" width="32" height="32" aria-hidden="true" focusable="false" {...props}>
      <rect width="44" height="44" rx="12" fill="currentColor" opacity="0.12" />
      <path
        d="M7 23h6l3-9 5 17 4-12 3 4h9"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="36" cy="23" r="2" fill="#7de3c3" />
    </svg>
  )
}

export function FlameIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 3c.6 3.4 4 4.6 4 8.4A4 4 0 0 1 12 15a4 4 0 0 1-4-3.6c0-1.3.5-2.3 1.3-3.2C9.2 9.7 9 8.2 9 7c1.2.3 2.2-.4 3-4Z" />
      <path d="M12 21a6 6 0 0 0 6-6c0-1-.2-1.9-.7-2.7A6.2 6.2 0 0 1 12 21Z" />
    </IconBase>
  )
}

export function BookmarkIcon({ filled, ...props }: IconProps & { filled?: boolean }) {
  return (
    <IconBase {...props} fill={filled ? 'currentColor' : 'none'}>
      <path d="M6 4.5h12a1 1 0 0 1 1 1V21l-7-4.2L5 21V5.5a1 1 0 0 1 1-1Z" />
    </IconBase>
  )
}

export function RefreshIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M20 12a8 8 0 1 1-2.3-5.7" />
      <path d="M20 4v4.5h-4.5" />
    </IconBase>
  )
}

export function CommentIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M20 12.5a7.5 7.5 0 0 1-10.8 6.7L4 20.5l1.4-4.7A7.5 7.5 0 1 1 20 12.5Z" />
    </IconBase>
  )
}

export function ArrowUpIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 19V5" />
      <path d="m6 11 6-6 6 6" />
    </IconBase>
  )
}

export function ExternalIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M14 5h5v5" />
      <path d="M19 5 10 14" />
      <path d="M19 13.5V19H5V5h5.5" />
    </IconBase>
  )
}

export function WifiOffIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M3 3l18 18" />
      <path d="M8.5 15.5a5 5 0 0 1 7 0" />
      <path d="M5 12a10 10 0 0 1 3.2-2.2" />
      <path d="M19 12a10 10 0 0 0-7.4-2.9" />
      <circle cx="12" cy="19" r="0.8" fill="currentColor" />
    </IconBase>
  )
}

export function AlertIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 4 3 20h18L12 4Z" />
      <path d="M12 10v4" />
      <circle cx="12" cy="17" r="0.6" fill="currentColor" />
    </IconBase>
  )
}

export function TimeIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </IconBase>
  )
}
