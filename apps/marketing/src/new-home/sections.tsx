import { useState } from 'react'
import {
  Calendar,
  CircleParking,
  CreditCard,
  Gauge,
  MapPin,
  MessageCircle,
  Moon,
  Play,
  PoundSterling,
  TrendingUp,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import { SHOW_UNAPPROVED_MARKETING_FEATURES as SHOW_UNAPPROVED } from './flags'
import { Eyebrow, IconBubble, PhoneFrame, PlaceholderTag, StoreLink } from './chrome'
import birdBinoculars from '../assets/new-home/bird-binoculars.png'
import birdDark from '../assets/new-home/bird-dark.png'
import birdDetective from '../assets/new-home/bird-detective.png'
import birdDriving from '../assets/new-home/bird-driving.png'
import birdLogo from '../assets/new-home/bird-logo.png'
import birdPhone from '../assets/new-home/bird-phone.png'
import birdPointing from '../assets/new-home/bird-pointing.png'
import birdTile from '../assets/new-home/bird-tile-a.png'
import avatarPlaceholder from '../assets/new-home/avatar-placeholder.png'

export function Hero() {
  return (
    <section
      className="overflow-hidden px-4 pb-8 pt-24 sm:px-6 lg:px-10"
      style={{
        backgroundImage:
          'linear-gradient(180deg, #0B1A36 0%, #14305E 55%, #2C7FD0 82%, #F3F8FC 100%)',
      }}
    >
      <div className="nh-hero mx-auto flex max-w-[1000px] flex-col items-center text-center">
        <p className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 py-1 pl-1.5 pr-3.5">
          <span className="rounded-full bg-[#0E9BF7] px-2 py-0.5 text-[12px] font-extrabold text-white">New</span>
          <span className="font-mono text-[11px] font-bold tracking-[0.06em] text-[#DCEBFA] sm:text-[12px]">
            FERRO MAPS · FOR LONDON’S GIG DRIVERS
          </span>
        </p>
        <h1 className="mt-6 font-[900] text-[34px] leading-[1.02] tracking-[-0.03em] text-white sm:text-[52px] lg:text-[68px] xl:text-[80px]">
          Know where the demand is
          <span className="mt-1 block text-[#0E9BF7]">before you drive.</span>
        </h1>
        <p className="mt-5 max-w-[640px] text-[16px] leading-relaxed text-[#C9D6EA] sm:text-[19px]">
          Ferro Maps shows where work is about to pick up: matches, concerts, flight arrivals and busy stations. It also shows where you can park and which road charges you’ll pay. One map, built for the driver’s seat.
        </p>
        <div className="mt-6 flex flex-col items-center gap-3 sm:flex-row">
          <StoreLink variant="blue" store="apple" />
          <StoreLink variant="light" store="google" />
        </div>
        <p className="mt-5 text-[15px] font-extrabold text-[#5BE3A0]">
          Free. No subscription. Every feature open to every driver.
        </p>
        <p className="mt-2 text-[12px] text-[#8EA3C2]">Store buttons are placeholders for the web team to link.</p>
      </div>

      <div className="mx-auto mt-10 grid max-w-[360px] grid-cols-2 gap-3 lg:hidden">
        <OpportunityCard compact />
        <TodayCard compact />
      </div>
      <div className="relative mx-auto mt-6 h-[400px] max-w-[390px] overflow-hidden lg:hidden">
        <PhoneFrame variant="map" className="mx-auto h-[560px] w-[280px]" />
      </div>

      <div className="relative mx-auto mt-14 hidden h-[540px] max-w-[1200px] lg:block">
        <PhoneFrame variant="map" className="absolute left-1/2 top-6 h-[620px] w-[300px] -translate-x-1/2" />
        <OpportunityCard className="absolute left-4 top-24 w-[270px] xl:left-10" />
        <TodayCard className="absolute right-4 top-16 w-[300px] xl:right-10" />
      </div>
    </section>
  )
}

function OpportunityCard({ compact = false, className = '' }: { compact?: boolean; className?: string }) {
  return (
    <article className={`rounded-[22px] border border-white/20 bg-white/10 p-4 text-left shadow-[0_20px_40px_rgba(0,0,0,0.3)] backdrop-blur-md ${className}`}>
      <div className="flex items-center gap-3">
        <img src={birdDetective} alt="" className={compact ? 'h-11 w-11 object-contain' : 'h-14 w-14 object-contain'} />
        <p className="font-mono text-[11px] font-bold uppercase leading-tight tracking-[0.06em] text-[#7FD0FF]">
          Best live
          <br />
          opportunity
        </p>
      </div>
      <p className={`mt-3 font-extrabold text-white ${compact ? 'text-[15px]' : 'text-[22px]'}`}>Chelsea v Liverpool</p>
      <p className="mt-1 flex items-baseline gap-2">
        <span className={`font-[900] text-[#0E9BF7] ${compact ? 'text-[28px]' : 'text-[34px]'}`}>65%</span>
        {!compact && <span className="text-[13px] text-[#A9BBD6]">confidence</span>}
      </p>
    </article>
  )
}

function TodayCard({ compact = false, className = '' }: { compact?: boolean; className?: string }) {
  const rows = [
    ['Chelsea v Liverpool', compact ? '' : 'Stamford Bridge', '65%', 'green'],
    ['England Women v Ukraine Women', compact ? '' : 'Match', '60%', 'amber'],
    [compact ? 'Heathrow T5 · pre-booked' : 'Heathrow T5', compact ? '' : 'Pre-booked job', 'Job', 'blue'],
  ] as const
  return (
    <article className={`rounded-[22px] border border-white/20 bg-white/10 p-4 text-left shadow-[0_20px_40px_rgba(0,0,0,0.3)] backdrop-blur-md ${className}`}>
      <p className="font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-[#7FD0FF]">Today near you</p>
      <ul className="mt-3 space-y-2">
        {rows.map(([title, detail, score, tone]) => (
          <li key={title} className="flex items-center gap-2 rounded-[14px] bg-white/[0.07] px-2.5 py-2">
            <span className="min-w-0 flex-1">
              <span className={`block font-bold text-white ${compact ? 'text-[12px] leading-tight' : 'text-[14px]'}`}>{title}</span>
              {detail && <span className="block text-[11px] text-[#A9BBD6]">{detail}</span>}
            </span>
            <Score tone={tone}>{score}</Score>
          </li>
        ))}
      </ul>
    </article>
  )
}

function Score({ children, tone }: { children: string; tone: 'green' | 'amber' | 'blue' }) {
  const bg = tone === 'green' ? 'bg-[#5BE3A0]' : tone === 'amber' ? 'bg-[#FFB72E]' : 'bg-[#BFE6FF]'
  return <span className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[12px] font-bold text-[#0B1426] ${bg}`}>{children}</span>
}

function Word({ children, delay = 0 }: { children: string; delay?: number }) {
  return (
    <span className="nh-word" style={{ transitionDelay: `${delay}ms` }}>
      {children}
    </span>
  )
}

export function Statement() {
  const tiles: Array<{ label: string; icon: LucideIcon } | { bird: string; alt: string }> = [
    { label: 'Plan', icon: Calendar },
    { bird: birdPhone, alt: 'Ferro holding a phone' },
    { label: 'Predictions', icon: TrendingUp },
    { label: 'Map', icon: MapPin },
    { label: 'Parking', icon: CircleParking },
    { label: 'Road charges', icon: PoundSterling },
    { label: 'Surge window', icon: Zap },
    { label: 'Your reports', icon: MessageCircle },
    { bird: birdTile, alt: 'Ferro with a clock and coins' },
    { label: 'Ferro Autopay', icon: CreditCard },
    { bird: birdDark, alt: 'Ferro in sunglasses' },
    { label: 'Late finishes', icon: Moon },
  ]

  return (
    <section id="saturday-shift" className="scroll-mt-24 px-4 py-16 sm:px-6 lg:px-10">
      <h2 className="mx-auto max-w-[1000px] text-center text-[30px] font-extrabold leading-[1.15] tracking-[-0.02em] sm:text-[40px] lg:text-[46px]">
        <Word>One map,</Word> <Word delay={80}>built for</Word>{' '}
        <img src={birdBinoculars} alt="" className="mx-1 inline-block h-12 w-20 object-contain align-middle sm:h-14 sm:w-24" />{' '}
        <Word delay={160}>the driver’s seat.</Word>
        <span className="mt-2 block">
          <Word delay={240}>Where work picks up,</Word> <Word delay={320}>where you can park</Word>{' '}
          <img src={birdDriving} alt="" className="mx-1 inline-block h-12 w-24 object-contain align-middle" />
        </span>
        <span className="mt-2 block">
          <Word delay={400}>and which road charges</Word> <Word delay={480}>you’ll pay.</Word>
        </span>
      </h2>

      <p className="mt-12 text-center text-[17px] text-[#4A5A75]">Used by London’s gig drivers between jobs.</p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {['#Uber drivers', '#Bolt drivers', '#Pre-booked jobs', '#Private jobs'].map((chip) => (
          <span key={chip} className="rounded-full bg-[#E6F1FB] px-3 py-1.5 text-[13px] font-semibold text-[#1A2A4A]">
            {chip}
          </span>
        ))}
      </div>

      <div className="mx-auto mt-10 hidden max-w-[1240px] items-center justify-center gap-4 xl:flex">
        <TileGrid items={tiles.slice(0, 6)} />
        <PhoneFrame variant="list" className="h-[620px] w-[300px]" />
        <TileGrid items={tiles.slice(6)} />
      </div>
      <div className="mx-auto mt-8 max-w-[420px] xl:hidden">
        <PhoneFrame variant="list" className="mx-auto h-[520px] w-[260px]" />
        <div className="mt-4 grid grid-cols-3 gap-3">
          {tiles
            .filter((tile): tile is { label: string; icon: LucideIcon } => 'label' in tile)
            .map((tile) => (
              <StopTile key={tile.label} label={tile.label} icon={tile.icon} />
            ))}
        </div>
      </div>

      <p className="mx-auto mt-10 max-w-xl rounded-full border border-[#E3ECF5] bg-white px-4 py-2 text-center text-[14px]">
        <span className="font-[900] text-[#1FA971]">Free</span>
        <span className="font-semibold text-[#1A2A4A]"> · No subscription · Data from TfL Open Data and OpenStreetMap</span>
      </p>
      <p className="mx-auto mt-6 max-w-[620px] text-center text-[18px] leading-relaxed text-[#4A5A75]">
        Scroll through a day on the road. Every stop is something Ferro does for you, in the order a driver meets it.
      </p>
      <div className="mt-6 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
        <StoreLink variant="dark" store="apple" />
        <StoreLink variant="light" store="google" />
      </div>
    </section>
  )
}

function TileGrid({ items }: { items: Array<{ label: string; icon: LucideIcon } | { bird: string; alt: string }> }) {
  return (
    <div className="grid grid-cols-3 gap-4">
      {items.map((item) =>
        'bird' in item ? (
          <div key={item.alt} className="grid h-[150px] w-[150px] place-items-center overflow-hidden rounded-3xl bg-[#DDF0FF]">
            <img src={item.bird} alt={item.alt} className="h-full w-full object-contain" />
          </div>
        ) : (
          <StopTile key={item.label} label={item.label} icon={item.icon} />
        ),
      )}
    </div>
  )
}

function StopTile({ label, icon }: { label: string; icon: LucideIcon }) {
  return (
    <div className="flex h-[136px] w-full flex-col items-center justify-center gap-3 rounded-3xl border border-[#E3ECF5] bg-white px-2 shadow-[0_8px_12px_rgba(20,38,74,0.06)] xl:h-[150px] xl:w-[150px]">
      <IconBubble icon={icon} />
      <p className="text-center text-[14px] font-bold leading-tight text-[#1A2A4A] xl:text-[15px]">{label}</p>
    </div>
  )
}

const events = [
  ['Chelsea v Liverpool', 'Match · Stamford Bridge', '65%', 'green'],
  ['England Women v Ukraine Women', 'Match', '60%', 'amber'],
  ['Placebo (30th Anniversary)', 'Concert', 'LIVE', 'blue'],
  ['Heathrow T5', 'Flight arrivals', 'FLIGHTS', 'blue'],
] as const

const planRows = [
  ['Chelsea v Liverpool', 'Predicted surge · Stamford Bridge', '65%', 'green'],
  ['England Women v Ukraine Women', 'Predicted surge', '60%', 'amber'],
  ['Heathrow T5', 'Your pre-booked job', 'JOB', 'blue'],
] as const

export function Features() {
  const [roads, setRoads] = useState(false)

  function showRoads() {
    setRoads(true)
    document.getElementById('on-the-map')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  return (
    <section id="whats-inside" className="scroll-mt-24 px-4 py-8 sm:px-6 lg:px-10">
      <div className="mx-auto grid max-w-[1240px] items-end gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <div>
          <Eyebrow>Follow one Saturday shift</Eyebrow>
          <h2 className="mt-4 max-w-[589px] text-[34px] font-extrabold leading-[1.1] tracking-[-0.02em] sm:text-[46px]">
            Every stop is something Ferro does for you.
          </h2>
        </div>
        <p className="max-w-[400px] text-[16px] leading-relaxed text-[#4A5A75] lg:justify-self-end">
          From the 07:45 plan to the 22:30 late finishes: what’s about to pick up, where to park, what the road charges cost and when a window closes. One map, built for the driver’s seat.
        </p>
      </div>

      <div className="mx-auto mt-10 grid max-w-[1240px] gap-4 lg:grid-cols-2">
        {SHOW_UNAPPROVED && <PlannerCard />}
        <article
          id="on-the-map"
          className={`rounded-[28px] bg-[#14264A] p-6 text-white sm:p-10 ${SHOW_UNAPPROVED ? '' : 'lg:col-span-2'}`}
        >
          <p className="inline-flex rounded-full bg-white/10 px-2.5 py-1 font-mono text-[11px] font-bold tracking-[0.08em]">ON THE MAP</p>
          <h3 className="mt-4 max-w-[532px] text-[28px] font-extrabold leading-tight sm:text-[32px]">
            One map. Flip between Events and Roads.
          </h3>
          <p className="mt-3 max-w-[532px] text-[16px] leading-relaxed text-[#C9D6EA]">
            Events shows where work is about to pick up: matches, concerts, flight arrivals and busy stations. Roads shows where you can park and which road charges you’ll pay.
          </p>
          <div className="mt-6 rounded-[24px] bg-[#0E1B33] p-4">
            <div className="inline-flex rounded-full bg-[#101C33] p-1" role="tablist" aria-label="Map layers">
              <button
                type="button"
                role="tab"
                aria-selected={!roads}
                onClick={() => setRoads(false)}
                className={`rounded-full px-4 py-2 text-[15px] font-bold ${roads ? 'text-white' : 'bg-[#0E9BF7] text-white'}`}
              >
                Events
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={roads}
                onClick={() => setRoads(true)}
                className={`rounded-full px-4 py-2 text-[15px] font-bold ${roads ? 'bg-[#0E9BF7] text-white' : 'text-white'}`}
              >
                Roads
              </button>
            </div>
            <ul className="mt-3 space-y-2">
              {(roads ? roadRows : events).map(([title, detail, score, tone]) => (
                <li key={title} className="flex items-center gap-3 rounded-2xl bg-white/5 px-4 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold">{title}</span>
                    <span className="block text-[13px] text-[#A9BBD6]">{detail}</span>
                  </span>
                  <Score tone={tone}>{score}</Score>
                </li>
              ))}
            </ul>
          </div>
        </article>
      </div>

      <article className="mx-auto mt-4 max-w-[1240px] rounded-[28px] bg-[#14264A] p-6 text-white sm:p-10">
        <div className="grid items-center gap-8 lg:grid-cols-[1fr_340px_300px]">
          <div>
            <div className="flex flex-wrap gap-2">
              <span className="rounded-full bg-white/10 px-2.5 py-1 font-mono text-[11px] font-bold tracking-[0.08em]">PARKING</span>
              <span className="rounded-full bg-[#FFB72E] px-2.5 py-1 font-mono text-[11px] font-bold tracking-[0.08em] text-[#14264A]">ROAD CHARGES</span>
            </div>
            <h3 className="mt-4 max-w-[440px] text-[28px] font-extrabold leading-tight sm:text-[32px]">
              Know where you can park, and what the road will charge.
            </h3>
            <p className="mt-3 max-w-[440px] text-[16px] leading-relaxed text-[#C9D6EA]">
              Switch to Roads. Car parks show their prices before you turn in, and the charges on your route show up before you cross into them, with speed cameras on the way.
            </p>
            <button
              type="button"
              onClick={showRoads}
              className="mt-5 rounded-full bg-white px-5 py-3 text-[15px] font-extrabold text-[#14264A]"
            >
              See the Roads view
            </button>
            <img src={birdBinoculars} alt="Ferro looking through binoculars" className="mt-4 h-40 w-48 object-contain object-left" />
            <p className="text-[12px] text-[#8EA3C2]">*Prices in the mock are placeholders; real tariffs come from the app.</p>
          </div>
          <div className="rounded-[24px] bg-white p-4 text-[#14264A]">
            <div className="flex items-center gap-3 px-2 py-1">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#14264A] font-extrabold text-white">P</span>
              <p className="text-[18px] font-extrabold">Car park prices</p>
            </div>
            {['Up to 1 hour', 'Up to 2 hours', 'Up to 4 hours', 'All day'].map((row) => (
              <div key={row} className="flex items-center justify-between border-b border-[#EEF2F8] px-2 py-3 last:border-0">
                <span>{row}</span>
                <PlaceholderTag>£ from app</PlaceholderTag>
              </div>
            ))}
          </div>
          <div className="rounded-[24px] bg-white p-4 text-[#14264A]">
            <p className="px-1 text-[18px] font-extrabold">Two charges today</p>
            <ChargeRow icon={PoundSterling} title="Congestion Charge" detail="On your route" tone="bg-[#E24B4B]" />
            <ChargeRow icon={PoundSterling} title="ULEZ" detail="On your route" tone="bg-[#FFB72E]" />
            <ChargeRow icon={Gauge} title="Speed camera" detail="Ahead on this road" tone="bg-[#14264A]" />
          </div>
        </div>
      </article>

      <div className="mx-auto mt-4 grid max-w-[1240px] gap-4 lg:grid-cols-2">
        {SHOW_UNAPPROVED && <SurgeCard />}
        <AlertsCard wide={!SHOW_UNAPPROVED} />
      </div>

      {SHOW_UNAPPROVED && <AutopayCard />}
    </section>
  )
}

const roadRows = [
  ['Car parks', 'Prices before you turn in', '£', 'blue'],
  ['Congestion Charge', 'On your route', '£', 'amber'],
  ['ULEZ', 'On your route', '£', 'amber'],
  ['Speed camera', 'Ahead on this road', 'CAM', 'blue'],
] as const

function ChargeRow({
  icon: Icon,
  title,
  detail,
  tone,
}: {
  icon: LucideIcon
  title: string
  detail: string
  tone: string
}) {
  return (
    <div className="mt-3 flex items-center gap-3 rounded-2xl bg-[#F3F8FC] px-3 py-2.5">
      <span className={`grid h-9 w-9 place-items-center rounded-full text-white ${tone}`}>
        <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
      </span>
      <span>
        <span className="block font-bold">{title}</span>
        <span className="block text-[13px] text-[#5B6B85]">{detail}</span>
      </span>
    </div>
  )
}

function PlannerCard() {
  return (
    <article className="rounded-[28px] border border-[#E3ECF5] bg-white p-6 sm:p-10">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full border border-[#E3ECF5] px-2.5 py-1 font-mono text-[13px] font-bold">07:45</span>
        <span className="rounded-full bg-[#E5F8EE] px-2.5 py-1 text-[11px] font-bold tracking-wide text-[#1FA971]">IN THE APP</span>
        <span className="rounded-full bg-[#E6F1FB] px-2.5 py-1 text-[11px] font-bold tracking-wide text-[#0E9BF7]">PLAN</span>
      </div>
      <h3 className="mt-5 text-[28px] font-extrabold leading-tight sm:text-[32px]">See the whole day before your first job.</h3>
      <p className="mt-3 text-[16px] leading-relaxed text-[#4A5A75]">
        Open the Plan. It lists today’s predicted surges near you, each with a confidence score and a window that says when to be there and when it ends. Add your pre-booked and private jobs alongside them.
      </p>
      <div className="mt-5 rounded-[22px] bg-[#F3F8FC] p-4">
        <p className="text-[18px] font-extrabold">Today’s plan</p>
        <ul className="mt-3 space-y-2">
          {planRows.map(([title, detail, score, tone]) => (
            <li key={title} className="flex items-center gap-3 rounded-2xl bg-white px-4 py-3">
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{title}</span>
                <span className="block text-[13px] text-[#5B6B85]">{detail}</span>
              </span>
              <Score tone={tone}>{score}</Score>
            </li>
          ))}
        </ul>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {['Matches', 'Concerts', 'Flight arrivals', 'Busy stations', 'Pre-booked jobs'].map((chip) => (
          <span key={chip} className="rounded-full bg-[#E6F1FB] px-3 py-1.5 text-[13px] font-semibold">
            {chip}
          </span>
        ))}
      </div>
    </article>
  )
}

function SurgeCard() {
  return (
    <article className="rounded-[28px] bg-[#1B1030] p-6 text-white sm:p-10">
      <p className="inline-flex rounded-full bg-[#3A2158] px-2.5 py-1 font-mono text-[11px] font-bold tracking-[0.08em] text-[#F3C6FF]">
        SURGE WINDOW
      </p>
      <h3 className="mt-4 text-[28px] font-extrabold leading-tight">Be there while the window is open.</h3>
      <p className="mt-3 text-[16px] leading-relaxed text-[#D7C6EA]">
        When a surge window opens near you, Ferro counts it down, so you know how long it’s still worth the drive.
      </p>
      <div className="mt-5 rounded-[24px] border border-[#FF4D9A]/40 bg-[#140C24] px-4 py-6 text-center">
        <p className="font-extrabold">Surge window open · Stamford Bridge</p>
        <div className="relative mx-auto mt-4 grid h-[200px] w-[200px] place-items-center">
          <span className="absolute inset-2 rounded-full bg-[#FF4D9A]/35 blur-2xl" />
          <span className="absolute inset-5 rounded-full border-[12px] border-[#FF4D9A]" />
          <span>
            <span className="block font-bold">Window open</span>
            <span className="font-mono text-[14px] text-[#FFD0E6]">[mm:ss left]</span>
          </span>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 text-left">
          <div className="rounded-2xl border border-white/10 px-3 py-3">
            <p className="text-[12px] text-[#B9A8CC]">Event</p>
            <p className="font-bold">Chelsea v Liverpool</p>
          </div>
          <div className="rounded-2xl border border-white/10 px-3 py-3">
            <p className="text-[12px] text-[#B9A8CC]">Confidence</p>
            <p className="text-[20px] font-extrabold text-[#FF4D9A]">65%</p>
          </div>
        </div>
      </div>
    </article>
  )
}

const alerts: Array<[LucideIcon, string, string]> = [
  [Zap, 'Surge window open', 'Stamford Bridge · Chelsea v Liverpool'],
  [PoundSterling, 'Two charges today', 'Congestion Charge and ULEZ on your route'],
  [Gauge, 'Speed camera ahead', 'On this road'],
  [MessageCircle, 'Is it busy here?', 'Tap an answer to report'],
  [Moon, 'Window closed', 'England Women v Ukraine Women left the map'],
  [MapPin, 'Best live opportunity', 'Placebo (30th Anniversary)'],
]

function AlertsCard({ wide }: { wide: boolean }) {
  return (
    <article className={`rounded-[28px] bg-[#14264A] p-6 text-white sm:p-10 ${wide ? 'lg:col-span-2' : ''}`}>
      <p className="inline-flex rounded-full bg-white/10 px-2.5 py-1 font-mono text-[11px] font-bold tracking-[0.08em]">ALERTS</p>
      <h3 className="mt-4 text-[28px] font-extrabold leading-tight">Short nudges that know the road.</h3>
      <p className="mt-3 text-[16px] leading-relaxed text-[#C9D6EA]">
        A window opens, a charge is coming up, a camera is ahead or a pin leaves the map. Ferro tells you once, then gets out of the way.
      </p>
      <ul className="mt-5 space-y-2">
        {alerts.map(([Icon, title, detail]) => (
          <li key={title} className="flex items-center gap-3 rounded-2xl bg-[#1C335C] px-3 py-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#0E9BF7]">
              <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
            <span>
              <span className="block font-bold">{title}</span>
              <span className="block text-[13px] text-[#C9D6EA]">{detail}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <button type="button" className="rounded-xl bg-white py-3 font-bold text-[#14264A]">
          Route there
        </button>
        <button type="button" className="rounded-xl bg-[#1C335C] py-3 font-bold text-white">
          Later
        </button>
      </div>
    </article>
  )
}

function AutopayCard() {
  return (
    <article className="mx-auto mt-4 grid max-w-[1240px] items-center gap-8 rounded-[28px] border border-[#E3ECF5] bg-white p-6 sm:p-10 lg:grid-cols-2">
      <div>
        <div className="flex flex-wrap gap-2">
          <span className="rounded-full bg-[#E6F1FB] px-2.5 py-1 text-[11px] font-bold tracking-wide text-[#0E9BF7]">FERRO AUTOPAY</span>
          <span className="rounded-full bg-[#FFF4E5] px-2.5 py-1 text-[11px] font-bold tracking-wide text-[#C25E00]">IN TESTING</span>
        </div>
        <h3 className="mt-4 text-[28px] font-extrabold leading-tight sm:text-[32px]">Pay for parking without leaving the map.</h3>
        <p className="mt-3 max-w-[520px] text-[16px] leading-relaxed text-[#4A5A75]">
          Ferro Autopay pays for your parking by card. Your plate goes with the payment, and the receipt stays in the app.
        </p>
      </div>
      <div className="rounded-[24px] bg-[#F3F8FC] p-5">
        <div className="flex items-center justify-between">
          <p className="text-[20px] font-extrabold">Receipt</p>
          <span className="rounded-full bg-[#E5F8EE] px-2.5 py-1 text-[12px] font-bold text-[#1FA971]">Paid by card</span>
        </div>
        <div className="mt-4 flex items-center justify-between border-b border-[#E3ECF5] py-3">
          <span>Plate</span>
          <span className="rounded-md bg-[#FFD84D] px-2 py-1 font-mono text-[14px] font-extrabold tracking-wide">AB12 CDE</span>
        </div>
        <div className="flex items-center justify-between border-b border-[#E3ECF5] py-3">
          <span>Car park</span>
          <PlaceholderTag>name from app</PlaceholderTag>
        </div>
        <div className="flex items-center justify-between py-3">
          <span>Amount</span>
          <PlaceholderTag>£ from app</PlaceholderTag>
        </div>
        <p className="text-[12px] text-[#6B7892]">Example plate. Not a real vehicle.</p>
      </div>
    </article>
  )
}

const shifts = [
  { id: 'early', label: 'Early starts' },
  { id: 'match', label: 'Match days' },
  { id: 'airport', label: 'Airport runs' },
  { id: 'late', label: 'Late finishes' },
]

export function Shifts() {
  const [tab, setTab] = useState('late')
  return (
    <section className="px-4 py-16 sm:px-6 lg:px-10">
      <div className="mx-auto max-w-[1240px] rounded-[32px] bg-white px-4 py-10 sm:px-8 lg:px-10">
        <div className="text-center">
          <Eyebrow>Fits every shift</Eyebrow>
          <h2 className="mx-auto mt-4 max-w-[560px] text-[34px] font-extrabold leading-[1.08] tracking-[-0.02em] sm:text-[48px]">
            Adapted for the way you drive London
          </h2>
          <div className="mt-6 flex flex-wrap justify-center gap-2" role="tablist" aria-label="Shift">
            {shifts.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                onClick={() => setTab(item.id)}
                className={`rounded-xl border px-4 py-2.5 text-[15px] font-semibold ${
                  tab === item.id ? 'border-[#0E9BF7] bg-[#E6F1FB] text-[#14264A]' : 'border-[#E3ECF5] bg-white text-[#14264A]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
        {tab === 'late' ? <LateFinish /> : <ShiftPlaceholder label={shifts.find((item) => item.id === tab)?.label ?? ''} />}
        <p className="mt-8 text-center text-[15px] text-[#4A5A75]">And for every kind of London day</p>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          {['#matches', '#concerts', '#flight arrivals', '#busy stations', '#car parks', '#road charges'].map((chip) => (
            <span key={chip} className="rounded-full bg-[#E6F1FB] px-3 py-1.5 text-[13px] font-semibold">
              {chip}
            </span>
          ))}
        </div>
      </div>
    </section>
  )
}

function LateFinish() {
  return (
    <div className="mx-auto mt-8 grid max-w-[1000px] overflow-hidden rounded-[28px] bg-[#14264A] text-white lg:grid-cols-[1.1fr_0.9fr]">
      <div className="relative grid min-h-[280px] place-items-center bg-[radial-gradient(circle_at_30%_60%,rgba(14,155,247,0.45),transparent_60%)]">
        <img src={birdPointing} alt="Ferro pointing" className="h-[320px] w-auto max-w-full object-contain lg:h-[398px]" />
      </div>
      <div className="p-6 sm:p-8">
        <p className="inline-flex rounded-full bg-white/10 px-2.5 py-1 font-mono text-[13px] font-bold">22:30</p>
        <h3 className="mt-4 text-[26px] font-extrabold leading-tight">The map stays true until the last show ends.</h3>
        <p className="mt-3 text-[15px] leading-relaxed text-[#C9D6EA]">
          Concerts let out late, and Ferro follows them. A pin leaves the map the minute its window closes, so everything you see is still worth the drive.
        </p>
        <div className="mt-4 rounded-2xl bg-white p-3 text-[#14264A]">
          <div className="flex items-center gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-[#0E9BF7] font-extrabold text-white">F</span>
            <span>
              <span className="block font-mono text-[11px] font-bold tracking-wide text-[#0E9BF7]">BEST LIVE OPPORTUNITY</span>
              <span className="block font-extrabold">Placebo (30th Anniversary)</span>
            </span>
          </div>
          <p className="mt-2 flex flex-wrap gap-x-3 text-[12px] text-[#6B7892]">
            <span className="line-through">England Women v Ukraine Women</span>
            <span>Window closed · left the map</span>
          </p>
        </div>
        <p className="mt-4 flex items-center gap-3">
          <span className="font-mono text-[40px] font-extrabold text-[#0E9BF7]">22:30</span>
          <span className="max-w-[140px] text-[14px] leading-tight text-[#C9D6EA]">the Saturday shift’s last stop</span>
        </p>
      </div>
    </div>
  )
}

function ShiftPlaceholder({ label }: { label: string }) {
  return (
    <div className="mx-auto mt-8 grid min-h-[280px] max-w-[1000px] place-items-center rounded-[28px] border-[1.5px] border-dashed border-[#FF8A00] bg-[#FFF4E5] p-8 text-center">
      <p className="font-mono text-[13px] font-bold text-[#C25E00]">{label}</p>
      <p className="mt-2 max-w-md text-[16px] text-[#8A5A20]">Copy for this shift is not in this draft.</p>
    </div>
  )
}

export function Results() {
  return (
    <section className="px-4 py-12 sm:px-6 lg:px-10">
      <div className="mx-auto flex max-w-[1240px] flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
        <h2 className="max-w-[664px] text-[34px] font-extrabold leading-[1.08] tracking-[-0.02em] sm:text-[48px]">
          What drivers are achieving with Ferro Maps
        </h2>
        <div className="sm:text-right">
          <div className="flex sm:justify-end">
            {[birdDetective, birdDark, birdLogo].map((src) => (
              <img key={src} src={src} alt="" className="-ml-2 h-10 w-10 rounded-full bg-[#E6F1FB] object-contain ring-2 ring-[#F3F8FC] first:ml-0" />
            ))}
          </div>
          <div className="mt-2">
            <PlaceholderTag>Driver count TBC</PlaceholderTag>
          </div>
        </div>
      </div>
      <div className="mx-auto mt-8 flex max-w-[1240px] gap-4 overflow-x-auto pb-2 lg:grid lg:grid-cols-4 lg:overflow-visible">
        {Array.from({ length: 4 }, (_, index) => (
          <article
            key={index}
            className="flex h-[340px] w-[250px] shrink-0 flex-col justify-between rounded-3xl border-[1.5px] border-dashed border-[#FF8A00] bg-[#E6EEF7] p-5 lg:h-[380px] lg:w-auto"
          >
            <p>
              <span className="font-bold text-[#14264A]">[Driver name]</span>
              <span className="text-[12px] text-[#5B6B85]"> · [platform]</span>
            </p>
            <p className="text-center">
              <span className="block font-extrabold text-[#8A97AD]">Driver photo</span>
              <span className="font-mono text-[11px] font-medium text-[#C25E00]">to be collected</span>
            </p>
            <p className="font-bold text-[#5B6B85]">[Result to be collected from a real driver]</p>
          </article>
        ))}
      </div>
    </section>
  )
}

export function Metrics() {
  const stats = [
    ['9', 'stops in one Saturday shift'],
    ['2', 'phones: iPhone and Android'],
    ['£0', 'subscription. Every feature open'],
  ]
  return (
    <section className="px-4 py-16 text-center sm:px-6">
      <Eyebrow>Real shifts, real numbers</Eyebrow>
      <h2 className="mx-auto mt-4 max-w-[640px] text-[34px] font-extrabold leading-[1.08] tracking-[-0.02em] sm:text-[48px]">
        How drivers stay ahead over a shift
      </h2>
      <p className="mt-6 font-[900] text-[64px] leading-none tracking-[-0.04em] text-[#0E9BF7] drop-shadow-[0_0_24px_rgba(14,155,247,0.35)] sm:text-[96px]">
        [stat TBC]
      </p>
      <div className="mt-3">
        <span className="inline-flex rounded-lg bg-white px-3 py-1.5 text-[13px] font-semibold text-[#C25E00]">
          Needs a real figure from Ferro data
        </span>
      </div>
      <div className="mx-auto mt-8 grid max-w-[640px] place-items-center rounded-[999px] bg-[#E7F3FC] px-6 py-4">
        <img src={birdDriving} alt="Ferro flying beside two taxis" className="h-auto w-full max-w-[560px] object-contain" />
      </div>
      <div className="mx-auto mt-8 grid max-w-[980px] gap-8 sm:grid-cols-3">
        {stats.map(([value, label]) => (
          <p key={label}>
            <span className="block font-[900] text-[64px] leading-none text-[#14264A]">{value}</span>
            <span className="mt-2 block text-[15px] text-[#5B6B85]">{label}</span>
          </p>
        ))}
      </div>
    </section>
  )
}

const featureCards: Array<[LucideIcon, string, string]> = [
  [TrendingUp, 'Confidence score', 'Every predicted surge shows how sure Ferro is, so you can judge whether it’s worth the drive.'],
  [Calendar, 'A window, not a guess', 'Each prediction says when to be there and when it ends.'],
  [MessageCircle, 'Your reports', 'Answer one quick question about where you are. Your answers keep the map honest.'],
  [MapPin, 'The Ferro button', 'Not sure where to head next? Tap it for the best live opportunity near you right now.'],
]

export function Predictions() {
  const [report, setReport] = useState('Busy')
  return (
    <section id="predictions" className="scroll-mt-24 px-4 py-12 sm:px-6 lg:px-10">
      <div className="mx-auto grid max-w-[1240px] items-center gap-8 lg:grid-cols-2">
        <div>
          <Eyebrow>Smarter shifts, less guessing</Eyebrow>
          <h2 className="mt-4 text-[40px] font-extrabold leading-[1.05] tracking-[-0.03em] sm:text-[56px]">
            Every score
            <br />
            is earned
          </h2>
          <p className="mt-4 max-w-[460px] text-[17px] leading-relaxed text-[#4A5A75]">
            Each prediction carries a confidence score and a window: when to be there and when it ends. Your reports tell Ferro what the road is really doing.
          </p>
          <a
            href="#prediction-cards"
            className="mt-6 inline-flex rounded-full bg-[#14264A] px-6 py-3 text-[15px] font-extrabold text-white no-underline"
          >
            See how predictions work
          </a>
        </div>
        <div className="rounded-[32px] bg-gradient-to-b from-[#D7ECFF] to-[#F7C9E8] p-4 sm:p-8">
          <div className="rounded-2xl bg-white p-4 shadow-[0_12px_30px_rgba(20,38,74,0.08)]">
            <div className="flex items-center justify-between">
              <p className="font-mono text-[11px] font-bold tracking-[0.06em] text-[#1FA971]">PREDICTED SURGE</p>
              <Score tone="green">65%</Score>
            </div>
            <p className="mt-2 text-[18px] font-extrabold">Chelsea v Liverpool</p>
            <p className="mt-1 text-[14px] text-[#5B6B85]">Confidence score + a window: when to be there, and when it ends.</p>
          </div>
          <div className="mt-4 rounded-2xl bg-white p-4 shadow-[0_12px_30px_rgba(20,38,74,0.08)]">
            <p className="font-mono text-[11px] font-bold tracking-[0.06em] text-[#0E9BF7]">YOUR REPORTS</p>
            <p className="mt-1 text-[18px] font-extrabold">Is it busy here?</p>
            <div className="mt-3 flex gap-2" role="group" aria-label="Report how busy it is">
              {['Busy', 'Steady', 'Quiet'].map((answer) => (
                <button
                  key={answer}
                  type="button"
                  aria-pressed={report === answer}
                  onClick={() => setReport(answer)}
                  className={`rounded-full px-3 py-1.5 text-[14px] font-bold ${
                    report === answer ? 'bg-[#0E9BF7] text-white' : 'bg-[#EEF2F8] text-[#14264A]'
                  }`}
                >
                  {answer}
                </button>
              ))}
            </div>
            {SHOW_UNAPPROVED && (
              <p className="mt-3 inline-flex rounded-full bg-[#EFE7FF] px-2.5 py-1 text-[12px] font-bold text-[#7A4AD0]">
                Level 11 · Bright Feathers
              </p>
            )}
          </div>
        </div>
      </div>
      <div id="prediction-cards" className="mx-auto mt-8 grid max-w-[1240px] gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {featureCards.map(([Icon, title, body]) => (
          <article key={title} className="rounded-[24px] border border-[#E3ECF5] bg-white p-6">
            <IconBubble icon={Icon} />
            <h3 className="mt-4 text-[20px] font-extrabold">{title}</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-[#4A5A75]">{body}</p>
          </article>
        ))}
      </div>
    </section>
  )
}

const quotes = Array.from({ length: 6 }, (_, index) => index)

export function Stories() {
  return (
    <section id="stories" className="px-4 py-16 text-center sm:px-6 lg:px-10">
      <Eyebrow>A closer look</Eyebrow>
      <h2 className="mx-auto mt-4 max-w-[480px] text-[34px] font-extrabold leading-[1.08] tracking-[-0.02em] sm:text-[48px]">
        How drivers use Ferro every day
      </h2>
      <div className="mt-4">
        <PlaceholderTag>Rating TBC · no reviews collected yet</PlaceholderTag>
      </div>
      <div className="mx-auto mt-8 flex max-w-[1028px] items-center gap-4 overflow-x-auto pb-2 lg:justify-center lg:overflow-visible">
        {[300, 380, 300].map((height, index) => (
          <article
            key={height + index}
            className="grid w-[250px] shrink-0 place-items-center rounded-[28px] bg-[#14264A] text-white lg:w-[300px]"
            style={{ height }}
          >
            <span className="grid h-14 w-14 place-items-center rounded-full bg-white/15">
              <Play className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="-mt-24 text-center">
              <span className="block text-[18px] font-bold">Driver video</span>
              <span className="text-[13px] text-[#C9D6EA]">to be filmed</span>
            </span>
          </article>
        ))}
      </div>
      <div className="mx-auto mt-8 grid max-w-[1240px] gap-4 text-left md:grid-cols-3">
        {quotes.map((quote) => (
          <article
            key={quote}
            className={`rounded-[20px] border-[1.5px] border-dashed border-[#FF8A00] bg-white p-6 ${quote > 2 ? 'hidden md:block' : ''}`}
          >
            <p className="text-[16px] leading-relaxed text-[#8A97AD]">“Driver quote — to be collected from a real Ferro driver.”</p>
            <div className="mt-5 flex items-center gap-3">
              <img src={avatarPlaceholder} alt="" className="h-10 w-10" />
              <span>
                <span className="block font-bold">[Driver name]</span>
                <span className="block text-[12px] text-[#8A97AD]">[Platform · area]</span>
              </span>
            </div>
          </article>
        ))}
      </div>
      <a
        href="#stories"
        onClick={(event) => event.preventDefault()}
        className="mt-8 inline-flex rounded-full bg-[#14264A] px-6 py-3 text-[15px] font-extrabold text-white no-underline"
      >
        View all reviews
      </a>
    </section>
  )
}

const faqs: Array<{ q: string; a: string | null; gated?: boolean }> = [
  {
    q: 'Is Ferro Maps free?',
    a: 'Yes. No subscription and nothing locked. Every feature is open to every driver. Short ads keep Ferro free, and they never cover the Events and Roads switch.',
  },
  { q: 'Which phones does it work on?', a: null },
  { q: 'Where does the data come from?', a: null },
  { q: 'Does it replace my Uber or Bolt app?', a: null },
  { q: 'Is Ferro Autopay live?', a: null, gated: true },
]

export function Faq() {
  const [open, setOpen] = useState(0)
  const rows = faqs.filter((item) => !item.gated || SHOW_UNAPPROVED)
  return (
    <section id="faq" className="scroll-mt-24 px-4 py-16 sm:px-6 lg:px-10">
      <div className="mx-auto grid max-w-[1240px] gap-10 lg:grid-cols-[440px_1fr]">
        <div>
          <Eyebrow>Common questions</Eyebrow>
          <h2 className="mt-4 text-[40px] font-extrabold leading-[1.08] tracking-[-0.02em] sm:text-[48px]">
            Frequently asked questions
          </h2>
          <div className="mt-6 max-w-[360px] rounded-[24px] bg-white p-7">
            <img src={birdDetective} alt="" className="h-12 w-12 object-contain" />
            <p className="mt-4 text-[20px] font-extrabold">Can’t find your answer?</p>
            <a href="mailto:admin@ferromaps.com" className="mt-2 block font-semibold text-[#0E9BF7] no-underline">
              admin@ferromaps.com
            </a>
            <a
              href="mailto:admin@ferromaps.com"
              className="mt-4 inline-flex rounded-full bg-[#14264A] px-5 py-3 text-[15px] font-extrabold text-white no-underline"
            >
              Contact us
            </a>
          </div>
        </div>
        <div className="space-y-3">
          {rows.map((item, index) => {
            const expanded = open === index
            return (
              <article key={item.q} className="rounded-[18px] border border-[#E3ECF5] bg-white px-6 py-5">
                <button
                  type="button"
                  className="flex w-full items-center gap-4 text-left"
                  aria-expanded={expanded}
                  onClick={() => setOpen(expanded ? -1 : index)}
                >
                  <span className="flex-1 text-[17px] font-bold">{item.q}</span>
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-[#14264A] text-lg leading-none text-white">
                    {expanded ? '–' : '+'}
                  </span>
                </button>
                {expanded &&
                  (item.a ? (
                    <p className="mt-3 text-[15px] leading-relaxed text-[#4A5A75]">{item.a}</p>
                  ) : (
                    <p className="mt-3">
                      <PlaceholderTag>[Answer TBC]</PlaceholderTag>
                    </p>
                  ))}
              </article>
            )
          })}
        </div>
      </div>
    </section>
  )
}

const checks = [
  'The same app on iPhone and Android',
  'Every feature open to every driver',
  'Data from TfL Open Data and OpenStreetMap, listed in the app under About',
  'Questions: admin@ferromaps.com',
]

export function FinalCta() {
  return (
    <section className="px-4 pb-8 pt-4 sm:px-6 lg:px-10">
      <div
        className="mx-auto grid max-w-[1240px] items-center gap-8 rounded-[40px] px-6 py-10 text-white sm:px-12 sm:py-16 lg:grid-cols-[1.1fr_0.9fr]"
        style={{ backgroundImage: 'linear-gradient(159deg, #0E9BF7 0%, #14305E 71%)' }}
      >
        <div>
          <h2 className="max-w-[620px] text-[36px] font-extrabold leading-[1.08] tracking-[-0.02em] sm:text-[48px]">
            Free for every driver. On iPhone and Android.
          </h2>
          <p className="mt-4 max-w-[560px] text-[16px] leading-relaxed text-white/90">
            No subscription and nothing locked. Short ads keep Ferro free, and they never cover the Events and Roads switch.
          </p>
          <ul className="mt-6 space-y-3 rounded-[20px] bg-white px-5 py-4 text-[15px] text-[#14264A]">
            {checks.map((item) => (
              <li key={item} className="flex gap-2">
                <span className="font-extrabold text-[#0E9BF7]" aria-hidden="true">
                  ✓
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <div className="mt-6 flex flex-wrap items-center gap-4">
            <div className="flex flex-col gap-3">
              <StoreLink variant="dark" store="apple" />
              <StoreLink variant="light" store="google" />
            </div>
            <div className="grid h-[120px] w-[120px] place-items-center rounded-2xl border-[1.5px] border-dashed border-[#FF8A00] bg-[#FFF4E5] text-center">
              <span className="font-mono text-[13px] font-bold leading-tight text-[#C25E00]">
                QR code
                <br />
                placeholder
              </span>
            </div>
            <p className="max-w-[140px] text-[14px] leading-snug text-white/90">Scan the QR code to download the app</p>
          </div>
        </div>
        <div className="grid place-items-center rounded-[28px] bg-white p-4">
          <img src={birdPhone} alt="Ferro holding a phone" className="h-auto w-full max-w-[420px] object-contain" />
        </div>
      </div>
    </section>
  )
}
