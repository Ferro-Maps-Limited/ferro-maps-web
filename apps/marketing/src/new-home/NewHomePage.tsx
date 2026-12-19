import { useEffect } from 'react'
import { Helmet } from 'react-helmet-async'
import '@fontsource/nunito/900.css'
import { Nav, SiteFooter } from './chrome'
import { Faq, Features, FinalCta, Hero, Metrics, Predictions, Results, Shifts, Statement, Stories } from './sections'
import './new-home.css'

export default function NewHomePage() {
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce) return
    document.documentElement.classList.add('nh-motion')
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('.nh-word'))
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return
          entry.target.classList.add('is-in')
          observer.unobserve(entry.target)
        })
      },
      { threshold: 0.6 },
    )
    nodes.forEach((node) => observer.observe(node))
    return () => {
      observer.disconnect()
      document.documentElement.classList.remove('nh-motion')
    }
  }, [])

  return (
    <div className="min-h-screen overflow-x-clip bg-[#F3F8FC] font-nunito text-[#14264A]">
      <Helmet>
        <title>Ferro Maps — Know where the demand is before you drive</title>
        <meta
          name="description"
          content="Ferro Maps shows London gig drivers where work is about to pick up, where to park, and which road charges they’ll pay. One map, built for the driver’s seat."
        />
        <meta name="robots" content="noindex" />
      </Helmet>
      <Nav />
      <main>
        <Hero />
        <Statement />
        <Features />
        <Shifts />
        <Results />
        <Metrics />
        <Predictions />
        <Stories />
        <Faq />
        <FinalCta />
      </main>
      <SiteFooter />
    </div>
  )
}
