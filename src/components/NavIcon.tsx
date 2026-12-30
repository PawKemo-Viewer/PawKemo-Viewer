export type NavIconName =
  "home" | "creators" | "favorites" | "settings" | "account" | "search" | "back" | "help"

export function NavIcon({ name }: { name: NavIconName }) {
  const common = {
    width: 20,
    height: 20,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  }
  switch (name) {
    case "home":
      return (
        <svg {...common}>
          <path d="m3 10 9-7 9 7" />
          <path d="M5 9v12h14V9M9 21v-7h6v7" />
        </svg>
      )
    case "creators":
      return (
        <svg {...common}>
          <circle cx="9" cy="8" r="4" />
          <path d="M2.5 21a6.5 6.5 0 0 1 13 0M16 4.5a4 4 0 0 1 0 7.5M18 15a5.5 5.5 0 0 1 3.5 5" />
        </svg>
      )
    case "favorites":
      return (
        <svg {...common}>
          <path d="M20.8 8.8c0 5.2-8.8 11-8.8 11s-8.8-5.8-8.8-11A4.8 4.8 0 0 1 12 6.1a4.8 4.8 0 0 1 8.8 2.7Z" />
        </svg>
      )
    case "settings":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3" />
          <path
            d="m19.4 15 .1.1 1.2 2.1-2 2-2.1-1.2-.2.1a8 8 0 0 1-1.7.7l-.6 2.2h-2.8l-.6-2.2a8 8 0 0 1-1.7-.7l-.2-.1-2.1 1.2-2-2 1.2-2.1-.1-.2a8 8 0 0 1-.7-1.7L1.9 12v-2.8l2.2-.6a8 8 0 0 1 .7-1.7l.1-.2-1.2-2.1 2-2 2.1 1.2.2-.1a8 8 0 0 1 1.7-.7l.6-2.2h2.8l.6 2.2a8 8 0 0 1 1.7.7l.2.1 2.1-1.2 2 2-1.2 2.1.1.2a8 8 0 0 1 .7 1.7l2.2.6V12l-2.2.6a8 8 0 0 1-.7 1.7Z"
            transform="translate(1 1) scale(.92)"
          />
        </svg>
      )
    case "account":
      return (
        <svg {...common}>
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21a8 8 0 0 1 16 0" />
        </svg>
      )
    case "search":
      return (
        <svg {...common}>
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="m16 16 4 4" />
        </svg>
      )
    case "back":
      return (
        <svg {...common}>
          <path d="m11 5-7 7 7 7M4 12h16" />
        </svg>
      )
    case "help":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M9.5 9a2.5 2.5 0 1 1 4.2 1.8c-.8.7-1.7 1.2-1.7 2.4" />
          <circle cx="12" cy="17" r=".6" fill="currentColor" stroke="none" />
        </svg>
      )
  }
}
