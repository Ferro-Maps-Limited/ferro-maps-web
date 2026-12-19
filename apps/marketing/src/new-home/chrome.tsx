import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Menu, X, type LucideIcon } from 'lucide-react'
import birdLogo from '../assets/new-home/bird-logo.png'

const NAV = [
  { id: 'whats-inside', label: 'What’s inside' },
  { id: 'saturday-shift', label: 'A Saturday shift' },
  { id: 'predictions', label: 'Predictions' },
  { id: 'faq', label: 'FAQ' },
]

export function StoreLink({
  variant,
  store,
  className = '',
}: {
  variant: 'blue' | 'dark' | 'light'
  store: 'apple' | 'google'
  className?: string
}) {
  const styles = {
    blue: 'bg-[#0E9BF7] text-white',
    dark: 'bg-[#1A2A4A] text-white',
    light: 'border border-[#CBD5E1] bg-white text-[#1A2A4A]',
  }[variant]
  const small = store === 'apple' ? 'Download on the' : 'Get it on'
  const name = store === 'apple' ? 'App Store' : 'Google Play'
  const hint = variant === 'light' ? 'text-[#5B6B85]' : 'text-[#C9D6EA]'

  return (
    <a
      href="#"
      onClick={(event) => event.preventDefault()}
      className={`inline-flex items-center gap-2.5 rounded-[14px] py-3 pl-5 pr-[22px] no-underline ${styles} ${className}`}
      aria-label={`${small} ${name}. Store link is a placeholder.`}
    >
      {store === 'apple' ? <AppleIcon className="h-5 w-5" /> : <PlayIcon className="h-5 w-5" />}
      <span className="flex flex-col leading-none">
        <span className={`text-[11px] ${hint}`}>{small}</span>
        <span className="text-[17px] font-extrabold">{name}</span>
      </span>
    </a>
  )
}

export function Eyebrow({ children }: { children: string }) {
  return (
    <p className="inline-flex rounded-full border border-[#CBD5E1] bg-white px-3 py-1.5 font-mono text-[12px] tracking-[0.04em] text-[#1A2A4A]">
      {children}
    </p>
  )
}

export function PlaceholderTag({ children }: { children: string }) {
  return (
    <span className="inline-flex rounded-md border-[1.5px] border-dashed border-[#FF8A00] bg-[#FFF4E5] px-2.5 py-1 font-mono text-[12px] font-bold text-[#C25E00]">
      {children}
    </span>
  )
}

export function IconBubble({ icon: Icon, className = '' }: { icon: LucideIcon; className?: string }) {
  return (
    <span className={`grid h-11 w-11 place-items-center rounded-full bg-[#0E9BF7] text-white ${className}`}>
      <Icon className="h-[22px] w-[22px]" aria-hidden="true" />
    </span>
  )
}

export function PhoneFrame({
  variant,
  className = '',
}: {
  variant: 'map' | 'list'
  className?: string
}) {
  return (
    <div
      className={`relative shrink-0 rounded-[46px] bg-[#1A2A4A] p-2.5 shadow-[0_30px_60px_rgba(0,0,0,0.25)] ${className}`}
      role="img"
      aria-label="Neutral phone preview placeholder. The draft’s old app screenshots are not shown here."
    >
      <div className="relative h-full overflow-hidden rounded-[38px] bg-[#e7eef6]">
        <div className="absolute left-1/2 top-3 z-10 h-[22px] w-20 -translate-x-1/2 rounded-full bg-[#0B1426]" />
        {variant === 'map' ? <MapPreview /> : <ListPreview />}
      </div>
    </div>
  )
}

function MapPreview() {
  return (
    <div className="nh-street absolute inset-0">
      <span className="absolute left-[18%] top-[22%] h-16 w-24 rounded-full bg-[#c9e7c4]" />
      <span className="absolute left-[22%] top-[46%] h-3.5 w-3.5 rounded-full bg-[#0E9BF7] ring-4 ring-white" />
      <span className="absolute right-[28%] top-[34%] h-4 w-4 rounded-full bg-[#1A2A4A] ring-4 ring-white" />
      <span className="absolute bottom-[28%] right-[22%] h-3.5 w-3.5 rounded-full bg-[#5BE3A0] ring-4 ring-white" />
      <p className="absolute inset-x-4 bottom-8 text-center font-mono text-[11px] font-bold tracking-wide text-[#4A5A75]">
        App preview placeholder
      </p>
    </div>
  )
}

function ListPreview() {
  return (
    <div className="absolute inset-0 flex flex-col justify-center gap-3 px-5 pt-8">
      {['h-14', 'h-14', 'h-14', 'h-10'].map((height, index) => (
        <div key={index} className={`${height} rounded-2xl bg-white/80`} />
      ))}
      <p className="mt-2 text-center font-mono text-[11px] font-bold tracking-wide text-[#4A5A75]">
        App preview placeholder
      </p>
    </div>
  )
}

export function Nav() {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState('')

  useEffect(() => {
    const nodes = NAV.map((item) => document.getElementById(item.id)).filter((node): node is HTMLElement => node !== null)
    const observer = new IntersectionObserver(
      (entries) => {
        const hit = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0]
        if (hit?.target.id) setActive(hit.target.id)
      },
      { rootMargin: '-30% 0px -55% 0px', threshold: [0.15, 0.4] },
    )
    nodes.forEach((node) => observer.observe(node))
    return () => observer.disconnect()
  }, [])

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-40">
      <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-3 px-4 pt-4 sm:px-6 lg:px-10">
        <Link
          to="/new-home"
          className="pointer-events-auto flex items-center gap-2.5 rounded-2xl bg-white py-2 pl-3 pr-4 no-underline shadow-[0_8px_24px_rgba(20,38,74,0.12)]"
        >
          <img src={birdLogo} alt="" className="h-8 w-[34px] object-contain" />
          <span className="font-[900] text-[18px] text-[#1A2A4A] sm:text-[20px]">Ferro Maps</span>
        </Link>

        <nav
          aria-label="On this page"
          className="pointer-events-auto hidden items-center gap-1 rounded-2xl bg-white p-1.5 shadow-[0_8px_24px_rgba(20,38,74,0.12)] lg:flex"
        >
          {NAV.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className={`rounded-xl px-[18px] py-2.5 text-[14px] font-semibold text-[#1A2A4A] no-underline ${
                active === item.id ? 'bg-[#E6F1FB]' : ''
              }`}
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="pointer-events-auto flex items-center gap-1.5 rounded-2xl bg-white p-1.5 shadow-[0_8px_24px_rgba(20,38,74,0.12)]">
          <a
            href="#"
            onClick={(event) => event.preventDefault()}
            aria-label="App Store placeholder"
            className="grid h-9 w-9 place-items-center rounded-[10px] bg-[#1A2A4A] text-white"
          >
            <AppleIcon className="h-[18px] w-[18px]" />
          </a>
          <a
            href="#"
            onClick={(event) => event.preventDefault()}
            aria-label="Google Play placeholder"
            className="grid h-9 w-9 place-items-center rounded-[10px] bg-[#E6F1FB]"
          >
            <PlayIcon className="h-[18px] w-[18px]" />
          </a>
          <button
            type="button"
            className="grid h-9 w-9 place-items-center rounded-[10px] text-[#1A2A4A] lg:hidden"
            aria-expanded={open}
            aria-controls="new-home-menu"
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <X className="h-[18px] w-[18px]" /> : <Menu className="h-[18px] w-[18px]" />}
            <span className="sr-only">{open ? 'Close menu' : 'Open menu'}</span>
          </button>
        </div>
      </div>
      {open && (
        <nav
          id="new-home-menu"
          aria-label="On this page"
          className="pointer-events-auto mx-4 mt-2 rounded-2xl bg-white p-2 shadow-[0_8px_24px_rgba(20,38,74,0.12)] lg:hidden"
        >
          {NAV.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              onClick={() => setOpen(false)}
              className="block rounded-xl px-4 py-3 text-[15px] font-semibold text-[#1A2A4A] no-underline"
            >
              {item.label}
            </a>
          ))}
        </nav>
      )}
    </header>
  )
}

export function SiteFooter() {
  return (
    <footer className="bg-[#F3F8FC] px-5 py-16 text-[#14264A] sm:px-8">
      <div className="mx-auto grid max-w-[1240px] gap-10 border-t border-[#E3ECF5] pt-10 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <Link to="/new-home" className="flex items-center gap-3 no-underline">
            <img src={birdLogo} alt="" className="h-9 w-10 object-contain" />
            <span className="text-[22px] font-extrabold text-[#14264A]">Ferro Maps</span>
          </Link>
          <p className="mt-4 max-w-xs text-[15px] leading-relaxed text-[#4A5A75]">
            Know where the demand is before you drive. One map, built for the driver’s seat.
          </p>
        </div>
        <div>
          <p className="font-mono text-[11px] font-bold tracking-[0.08em] text-[#6B7892]">ON THIS PAGE</p>
          <ul className="mt-4 space-y-3 text-[15px]">
            {NAV.map((item) => (
              <li key={item.id}>
                <a href={`#${item.id}`} className="text-[#14264A] no-underline">
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="font-mono text-[11px] font-bold tracking-[0.08em] text-[#6B7892]">LEGAL</p>
          <ul className="mt-4 space-y-3 text-[15px]">
            <li>
              <Link to="/privacy-policy" className="text-[#14264A] no-underline">
                Privacy Policy
              </Link>
            </li>
            <li>
              <Link to="/terms-conditions" className="text-[#14264A] no-underline">
                Terms
              </Link>
            </li>
            <li>
              <a href="/contact" className="text-[#14264A] no-underline">
                Contact
              </a>
            </li>
          </ul>
        </div>
        <div>
          <p className="font-mono text-[11px] font-bold tracking-[0.08em] text-[#6B7892]">GET THE APP</p>
          <StoreLink variant="light" store="google" className="mt-4" />
          <a href="mailto:admin@ferromaps.com" className="mt-3 block text-[15px] text-[#14264A] no-underline">
            admin@ferromaps.com
          </a>
        </div>
      </div>
      <div className="mx-auto mt-10 flex max-w-[1240px] flex-col gap-2 border-t border-[#E3ECF5] pt-6 text-[13px] text-[#6B7892] sm:flex-row sm:items-center sm:justify-between">
        <p>Ferro Maps © 2026</p>
        <p>Data from TfL Open Data and OpenStreetMap</p>
        <p>Made for London’s drivers</p>
      </div>
    </footer>
  )
}

function AppleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.8-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z" />
    </svg>
  )
}

function PlayIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3.18 23.76c.3.17.64.24.99.2l12.6-7.27-2.75-2.75-10.84 9.82z" fill="#EA4335" />
      <path d="M22.33 10.5 19.37 8.8l-3.09 3.09 3.09 3.09 2.99-1.72c.85-.49.85-1.77-.03-2.26z" fill="#FBBC04" />
      <path d="M2.17.24C1.8.45 1.54.86 1.54 1.4v21.2c0 .54.26.95.63 1.16l12.36-11.87L2.17.24z" fill="#4285F4" />
      <path d="m14.53 12.89 2.75-2.75L3.18.24C2.88.07 2.54 0 2.2.04L14.53 12.89z" fill="#34A853" />
    </svg>
  )
}
