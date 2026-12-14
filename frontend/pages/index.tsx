import Link from 'next/link'
import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import {
  Sparkles, Image as ImageIcon, Mic, Video, Youtube, Zap,
  PenLine, Download, ChevronDown, ArrowRight,
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import SEO from '@/components/SEO'
import { cn } from '@/lib/utils'

// ── Data ──────────────────────────────────────────────────────────────────────

const FEATURES = [
  { Icon: Sparkles,  title: 'AI Script Generation',  desc: 'Our AI writes a hook, narration, and YouTube metadata for any topic you give it — in seconds.' },
  { Icon: ImageIcon, title: 'AI Scene Images',        desc: 'AI generates 5 custom cinematic images tailored precisely to your script scenes.' },
  { Icon: Mic,       title: 'Natural Voiceover',      desc: 'Edge TTS produces a clear, natural voiceover in six languages with multiple voice options.' },
  { Icon: Video,     title: 'Ken Burns Video',        desc: 'FFmpeg composes a polished 9:16 Short with smooth zoom-pan animations and perfect timing.' },
  { Icon: Youtube,   title: 'Auto YouTube Upload',    desc: 'Optionally publish directly to your channel with AI-generated SEO title, description, and tags.' },
  { Icon: Zap,       title: 'Job Queue',              desc: 'Scalable background queue with real-time status tracking — submit and return when done.' },
]

const STEPS = [
  { num: '01', Icon: PenLine,  title: 'Enter any topic',     desc: 'Type anything — a news story, a tutorial, a motivational theme. Pick language and voice.' },
  { num: '02', Icon: Sparkles, title: 'AI builds the video', desc: 'Script, images, voiceover, and assembly happen automatically in the background — under 5 minutes.' },
  { num: '03', Icon: Download, title: 'Download or publish',  desc: 'Download the MP4, or let us upload directly to YouTube with SEO-optimised title and tags.' },
]

const FAQS = [
  { q: 'How long does a video take to generate?', a: "Typically 3–8 minutes depending on server load. You can close the page and come back — we'll keep the job running and notify you when it's done." },
  { q: 'What topics work best?', a: 'Any topic works. Educational explainers, motivational content, news summaries, how-to guides, fun facts — the AI adapts the script style automatically.' },
  { q: 'What resolution and format is the output?', a: 'Videos are 1080×1920 (9:16 vertical) at 30fps, exported as H.264 MP4. Perfect for YouTube Shorts, TikTok, and Instagram Reels.' },
  { q: 'Do I need a YouTube account?', a: "No. YouTube upload is optional. You can download the MP4 and upload it yourself, or enable auto-upload after adding your YouTube credentials in settings." },
  { q: 'Can I generate videos in languages other than English?', a: 'Yes. We support English, Hindi, Spanish, French, German, and Portuguese — each with multiple natural-sounding voices.' },
  { q: 'What happens if my job fails?', a: 'You\'ll see the failure reason on the job detail page. One click retries it. Jobs automatically retry up to 2 times before requiring manual action.' },
]

const DEMO_TOPICS = [
  'How AI is replacing jobs in 2025',
  "Warren Buffett's biggest investing secret",
  'Why you should wake up at 5am',
  'The most dangerous animal on Earth',
  'How to build a habit that actually sticks',
]

const PIPELINE_STAGES = [
  { label: 'AI writing script',    time: '0.8s', ms: 1000 },
  { label: 'Generating 5 images',  time: '12s',  ms: 1600 },
  { label: 'Recording voiceover',  time: '3.2s', ms: 1200 },
  { label: 'Assembling video',     time: '28s',  ms: 1800 },
]

const SAMPLE_VIDEOS: { title: string; tags: string; dur: string; from: string; via: string; to: string; videoSrc?: string }[] = [
  { title: 'How AI is Replacing Jobs in 2025',        tags: '#AI #future #tech',   dur: '0:58', from: '#2e1065', via: '#4c1d95', to: '#1e1b4b', videoSrc: '/sample-ai.mp4' },
  { title: "Warren Buffett's Biggest Secret Revealed", tags: '#investing #finance', dur: '0:45', from: '#431407', via: '#7c2d12', to: '#450a0a', videoSrc: '/sample-buffett.mp4' },
  { title: 'Why 5AM Will Change Your Life Forever',   tags: '#motivation #mindset', dur: '1:00', from: '#042f2e', via: '#065f46', to: '#083344', videoSrc: '/sample-5am.mp4' },
]

const TECH = [
  { name: 'Gemini',            role: 'Script & metadata' },
  { name: 'gpt-image-1',       role: 'Scene visuals' },
  { name: 'Edge TTS',          role: 'Voiceover' },
  { name: 'FFmpeg',            role: 'Assembly & export' },
  { name: 'FastAPI',           role: 'Backend & queue' },
  { name: 'Next.js 14',        role: 'Frontend' },
]

const HERO_STATS = [
  { value: '3–5 min', label: 'generation time' },
  { value: '6',       label: 'languages' },
  { value: '1080p',   label: '9:16 output' },
  { value: '100%',    label: 'automated' },
]

// ── Pipeline terminal ─────────────────────────────────────────────────────────

function PipelineTerminal() {
  const [topicIdx, setTopicIdx] = useState(0)
  const [visibleStages, setVisibleStages] = useState(0)
  const [complete, setComplete] = useState(false)

  useEffect(() => {
    let mounted = true
    setVisibleStages(0)
    setComplete(false)
    const timers: ReturnType<typeof setTimeout>[] = []

    let delay = 700
    PIPELINE_STAGES.forEach((stage, i) => {
      const t = setTimeout(() => {
        if (!mounted) return
        setVisibleStages(i + 1)
        if (i === PIPELINE_STAGES.length - 1) {
          const t2 = setTimeout(() => {
            if (!mounted) return
            setComplete(true)
            const t3 = setTimeout(() => {
              if (!mounted) return
              setTopicIdx(prev => (prev + 1) % DEMO_TOPICS.length)
            }, 3200)
            timers.push(t3)
          }, 600)
          timers.push(t2)
        }
      }, delay)
      timers.push(t)
      delay += stage.ms
    })

    return () => { mounted = false; timers.forEach(clearTimeout) }
  }, [topicIdx])

  const doneCount = complete ? PIPELINE_STAGES.length : visibleStages - 1

  return (
    <div className="bg-[#0d0d11] border border-white/[0.08] rounded-2xl overflow-hidden shadow-2xl shadow-black/60 w-full max-w-[380px]">
      {/* macOS traffic lights */}
      <div className="flex items-center gap-1.5 px-4 py-3 border-b border-white/[0.05] bg-white/[0.015]">
        <span className="w-2.5 h-2.5 rounded-full bg-[#ff5f57]" />
        <span className="w-2.5 h-2.5 rounded-full bg-[#febc2e]" />
        <span className="w-2.5 h-2.5 rounded-full bg-[#28c840]" />
        <span className="ml-auto text-[11px] text-zinc-600 font-mono tracking-tight">veelora — pipeline</span>
      </div>

      <div className="p-5 min-h-[230px]">
        {/* Command */}
        <div className="flex items-start gap-2 mb-5 font-mono text-[13px]">
          <span className="text-violet-500 shrink-0 mt-px">$</span>
          <div className="min-w-0">
            <span className="text-zinc-500">generate </span>
            <AnimatePresence mode="wait">
              <motion.span
                key={topicIdx}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.25 }}
                className="text-white break-words"
              >
                &ldquo;{DEMO_TOPICS[topicIdx]}&rdquo;
              </motion.span>
            </AnimatePresence>
          </div>
        </div>

        {/* Stages */}
        <div className="flex flex-col gap-2.5 font-mono text-[13px]">
          {PIPELINE_STAGES.map((stage, i) => {
            if (i >= visibleStages) return null
            const isDone = i < doneCount || complete
            const isActive = !complete && i === visibleStages - 1
            return (
              <motion.div
                key={stage.label}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.25 }}
                className="flex items-center gap-2.5"
              >
                <AnimatePresence mode="wait">
                  {isDone ? (
                    <motion.span key="done" initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="text-emerald-400 shrink-0 w-4 text-center">✓</motion.span>
                  ) : (
                    <motion.span key="spin" animate={{ opacity: [1, 0.3, 1] }} transition={{ repeat: Infinity, duration: 1 }} className="text-violet-400 shrink-0 w-4 text-center">◉</motion.span>
                  )}
                </AnimatePresence>
                <span className={isDone ? 'text-zinc-500' : 'text-white flex-1'}>{stage.label}</span>
                {isDone && <span className="text-zinc-700 ml-auto tabular-nums text-xs">{stage.time}</span>}
                {isActive && (
                  <motion.span animate={{ opacity: [0.3, 1, 0.3] }} transition={{ repeat: Infinity, duration: 1.2 }} className="text-violet-600 ml-auto text-xs">•••</motion.span>
                )}
              </motion.div>
            )
          })}
        </div>

        <AnimatePresence>
          {complete && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.4 }}
              className="mt-5 px-4 py-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl"
            >
              <p className="text-emerald-400 text-xs font-mono leading-relaxed">
                ✓ Short ready — download or publish to YouTube
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

// ── FAQ item ──────────────────────────────────────────────────────────────────

function FaqItem({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="border-b border-border last:border-0">
      <button onClick={() => setOpen(v => !v)} className="w-full flex items-center justify-between py-5 text-left gap-4 group">
        <span className="text-sm font-medium text-zinc-200 group-hover:text-white transition-colors">{q}</span>
        <motion.div animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.2 }}>
          <ChevronDown className="w-4 h-4 text-zinc-500 shrink-0" />
        </motion.div>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: 'easeInOut' }}
            className="overflow-hidden"
          >
            <p className="text-sm text-zinc-400 pb-5 leading-relaxed">{a}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// ── Hero variants ─────────────────────────────────────────────────────────────

const heroItem = {
  hidden: { opacity: 0, y: 20 },
  show: { opacity: 1, y: 0, transition: { duration: 0.55, ease: [0.25, 0.46, 0.45, 0.94] as any } },
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function Landing() {
  const { user } = useAuth()
  return (
    <>
    <SEO url="/" />
    <div className="flex flex-col">

      {/* ── Hero ─────────────────────────────────────────────────────────────── */}
      <section className="relative min-h-[calc(100vh-3.5rem)] flex items-center px-6 py-20 overflow-hidden">
        {/* Ambient background */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
          <div className="absolute top-[-10%] left-1/2 -translate-x-1/2 w-[900px] h-[600px] bg-violet-600/[0.07] rounded-full blur-[140px]" />
          <div className="absolute bottom-0 left-[-10%] w-[500px] h-[400px] bg-indigo-600/[0.05] rounded-full blur-[100px]" />
          <div className="absolute top-1/3 right-[-5%] w-[350px] h-[350px] bg-violet-500/[0.04] rounded-full blur-[80px]" />
          {/* Subtle grid */}
          <div className="absolute inset-0 opacity-[0.015]" style={{ backgroundImage: 'linear-gradient(#ffffff 1px, transparent 1px), linear-gradient(90deg, #ffffff 1px, transparent 1px)', backgroundSize: '64px 64px' }} />
        </div>

        <div className="relative z-10 w-full max-w-6xl mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 lg:gap-8 items-center">

            {/* Left: text */}
            <motion.div
              className="flex flex-col"
              variants={{ hidden: {}, show: { transition: { staggerChildren: 0.1, delayChildren: 0.1 } } }}
              initial="hidden"
              animate="show"
            >
              {/* Eyebrow */}
              <motion.div variants={heroItem} className="mb-6">
                <span className="inline-flex items-center gap-2 bg-violet-500/10 border border-violet-500/20 text-violet-400 text-xs font-semibold px-4 py-1.5 rounded-full tracking-wide">
                  <motion.span className="w-1.5 h-1.5 rounded-full bg-violet-400" animate={{ opacity: [1, 0.3, 1] }} transition={{ repeat: Infinity, duration: 2 }} />
                  Open Source · Self-Hosted
                </span>
              </motion.div>

              {/* H1 */}
              <motion.h1 variants={heroItem} className="text-5xl sm:text-6xl font-extrabold text-white leading-[1.05] tracking-tight mb-6">
                Turn any idea<br />into a{' '}
                <span className="text-gradient">YouTube Short</span>
              </motion.h1>

              {/* Subtitle */}
              <motion.p variants={heroItem} className="text-lg text-zinc-400 leading-relaxed mb-8 max-w-md">
                Type a topic. AI writes the script, generates cinematic visuals,
                records a voiceover, and assembles your Short — automatically.
              </motion.p>

              {/* CTAs */}
              <motion.div variants={heroItem} className="flex flex-wrap items-center gap-3 mb-8">
                {user ? (
                  <Button size="lg" asChild className="shadow-lg shadow-violet-500/25 hover:shadow-violet-500/40 transition-shadow">
                    <Link href="/create">Create a video <ArrowRight className="w-4 h-4 ml-1.5" /></Link>
                  </Button>
                ) : (
                  <>
                    <Button size="lg" asChild className="shadow-lg shadow-violet-500/25 hover:shadow-violet-500/40 transition-shadow">
                      <Link href="/signup">Get started</Link>
                    </Button>
                    <Button size="lg" variant="outline" asChild>
                      <Link href="#how-it-works">How it works</Link>
                    </Button>
                  </>
                )}
              </motion.div>

              {/* Stats row */}
              <motion.div variants={heroItem} className="flex flex-wrap gap-6">
                {HERO_STATS.map(s => (
                  <div key={s.label} className="flex flex-col">
                    <span className="text-xl font-bold text-white">{s.value}</span>
                    <span className="text-xs text-zinc-600">{s.label}</span>
                  </div>
                ))}
              </motion.div>
            </motion.div>

            {/* Right: terminal */}
            <motion.div
              className="hidden lg:flex justify-end"
              initial={{ opacity: 0, x: 30 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.7, delay: 0.3, ease: [0.25, 0.46, 0.45, 0.94] }}
            >
              <PipelineTerminal />
            </motion.div>

          </div>
        </div>

        {/* Scroll cue */}
        <motion.div
          className="absolute bottom-6 left-1/2 -translate-x-1/2"
          animate={{ y: [0, 7, 0] }}
          transition={{ repeat: Infinity, duration: 2, ease: 'easeInOut' }}
        >
          <ChevronDown className="w-5 h-5 text-zinc-700" />
        </motion.div>
      </section>

      {/* ── Output showcase ───────────────────────────────────────────────────── */}
      <section className="py-24 px-6 relative overflow-hidden">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/[0.06] to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-white/[0.06] to-transparent" />
        </div>

        <div className="max-w-4xl mx-auto text-center mb-16">
          <motion.p initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }} className="text-xs font-semibold text-violet-400 uppercase tracking-[0.15em] mb-3">Sample output</motion.p>
          <motion.h2 initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.5 }} className="text-3xl sm:text-4xl font-bold text-white tracking-tight mb-4">
            Publish-ready 9:16 Shorts
          </motion.h2>
          <motion.p initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.5, delay: 0.1 }} className="text-zinc-400 max-w-sm mx-auto">
            1080×1920 MP4 with Ken Burns motion, captions, and YouTube-optimised metadata.
          </motion.p>
        </div>

        {/* Phone frames */}
        <div className="flex items-end justify-center gap-5 sm:gap-8">
          {SAMPLE_VIDEOS.map((vid, i) => {
            const isCenter = i === 1
            const rotate = i === 0 ? '-rotate-[4deg]' : i === 2 ? 'rotate-[4deg]' : ''
            const mb = i === 1 ? 0 : 20
            return (
              <motion.div
                key={vid.title}
                initial={{ opacity: 0, y: 40 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.12, duration: 0.6, ease: [0.25, 0.46, 0.45, 0.94] }}
                whileHover={{ y: -8, transition: { duration: 0.2 } }}
                className={cn('relative shrink-0 cursor-pointer', rotate)}
                style={{ marginBottom: mb, zIndex: isCenter ? 10 : 5 }}
              >
                <div
                  className={cn(
                    'relative rounded-[2rem] border-[3px] border-zinc-800 overflow-hidden shadow-2xl',
                    isCenter ? 'shadow-amber-500/20' : 'shadow-black/60'
                  )}
                  style={{ width: isCenter ? '152px' : '130px', aspectRatio: '9/16' }}
                >
                  {/* Notch */}
                  <div className="absolute top-3 left-1/2 -translate-x-1/2 w-10 h-2.5 bg-black rounded-full z-20" />

                  {/* Content: real video if available, otherwise gradient */}
                  {vid.videoSrc ? (
                    <video
                      src={vid.videoSrc}
                      className="absolute inset-0 w-full h-full object-cover"
                      autoPlay
                      muted
                      loop
                      playsInline
                    />
                  ) : (
                    <div
                      className="absolute inset-0"
                      style={{ background: `linear-gradient(160deg, ${vid.from}, ${vid.via}, ${vid.to})` }}
                    >
                      <div className="absolute inset-0 opacity-20 mix-blend-overlay" style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")", backgroundSize: '128px' }} />
                      {/* Play button for gradient frames */}
                      <div className="absolute inset-0 flex items-center justify-center">
                        <div className="w-9 h-9 rounded-full bg-white/20 backdrop-blur-md flex items-center justify-center shadow-lg border border-white/10">
                          <div className="w-0 h-0 border-t-[5px] border-t-transparent border-b-[5px] border-b-transparent border-l-[9px] border-l-white ml-0.5" />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Duration badge — on top of everything */}
                  <div className="absolute top-8 right-2 bg-black/60 text-white text-[9px] font-mono px-1.5 py-0.5 rounded backdrop-blur-sm z-10">{vid.dur}</div>

                  {/* Bottom caption overlay */}
                  <div className="absolute bottom-0 left-0 right-0 p-3 bg-gradient-to-t from-black via-black/60 to-transparent z-10">
                    <p className="text-white font-bold leading-tight mb-1" style={{ fontSize: '9px' }}>{vid.title}</p>
                    <p className="text-zinc-400" style={{ fontSize: '8px' }}>{vid.tags}</p>
                  </div>

                  {/* Top shimmer for center */}
                  {isCenter && <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-amber-400/60 to-transparent z-10" />}
                </div>

                {isCenter && (
                  <div className="absolute -bottom-8 left-1/2 -translate-x-1/2 whitespace-nowrap">
                    <span className="text-[10px] text-zinc-600 font-medium">Sample output</span>
                  </div>
                )}
              </motion.div>
            )
          })}
        </div>
      </section>

      {/* ── Features ─────────────────────────────────────────────────────────── */}
      <section className="px-6 py-24 max-w-6xl mx-auto w-full">
        <div className="text-center mb-16">
          <p className="text-xs font-semibold text-violet-400 uppercase tracking-[0.15em] mb-3">What&apos;s included</p>
          <h2 className="text-3xl sm:text-4xl font-bold text-white tracking-tight mb-4">Everything automated</h2>
          <p className="text-zinc-400 max-w-sm mx-auto">From a blank topic to a publishable Short — every step handled by AI.</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {FEATURES.map((f, i) => (
            <motion.div
              key={f.title}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-60px' }}
              transition={{ delay: (i % 3) * 0.09, duration: 0.4 }}
              className="bg-card border border-border rounded-2xl p-6 hover:border-violet-500/20 hover:bg-[#1a1a1f] transition-all duration-300 hover:-translate-y-1 hover:shadow-lg hover:shadow-violet-500/5 group"
            >
              <div className="w-10 h-10 rounded-xl bg-violet-500/10 border border-violet-500/15 flex items-center justify-center mb-4 group-hover:bg-violet-500/15 transition-colors">
                <f.Icon className="w-5 h-5 text-violet-400" strokeWidth={1.5} />
              </div>
              <h3 className="font-semibold text-white mb-2">{f.title}</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">{f.desc}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* ── How it Works ─────────────────────────────────────────────────────── */}
      <section className="border-y border-white/[0.06] py-24 px-6" id="how-it-works">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="text-3xl sm:text-4xl font-bold text-white tracking-tight mb-4">How it works</h2>
            <p className="text-zinc-400 max-w-sm mx-auto">Three steps from idea to published Short.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-10 relative">
            <div className="hidden md:block absolute top-8 left-[calc(16.666%+2rem)] right-[calc(16.666%+2rem)] h-px bg-gradient-to-r from-transparent via-violet-500/20 to-transparent" />
            {STEPS.map((step, i) => (
              <motion.div
                key={step.num}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.15, duration: 0.5 }}
                className="flex flex-col items-center text-center relative"
              >
                <div className="w-16 h-16 rounded-2xl bg-violet-600/15 border border-violet-500/25 flex items-center justify-center mb-5 z-10 shadow-lg shadow-violet-500/10">
                  <step.Icon className="w-6 h-6 text-violet-400" strokeWidth={1.5} />
                </div>
                <span className="text-[10px] font-bold text-violet-500 tracking-[0.2em] uppercase mb-2">{step.num}</span>
                <h3 className="font-bold text-white mb-2">{step.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{step.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Tech stack ───────────────────────────────────────────────────────── */}
      <section className="py-16 px-6">
        <div className="max-w-3xl mx-auto text-center">
          <p className="text-xs text-zinc-600 uppercase tracking-[0.15em] font-semibold mb-8">Powered by</p>
          <div className="flex flex-wrap justify-center gap-3">
            {TECH.map((t, i) => (
              <motion.div
                key={t.name}
                initial={{ opacity: 0, scale: 0.9 }}
                whileInView={{ opacity: 1, scale: 1 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.07, duration: 0.3 }}
                className="flex flex-col items-center bg-white/[0.03] border border-white/[0.07] rounded-xl px-5 py-3 hover:border-violet-500/20 hover:bg-violet-500/5 transition-all duration-200"
              >
                <span className="text-sm font-semibold text-white">{t.name}</span>
                <span className="text-[11px] text-zinc-600 mt-0.5">{t.role}</span>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ── FAQ ──────────────────────────────────────────────────────────────── */}
      <section className="border-t border-white/[0.06] py-24 px-6" id="faq">
        <div className="max-w-2xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="text-3xl sm:text-4xl font-bold text-white tracking-tight mb-4">Frequently asked questions</h2>
            <p className="text-zinc-400">Everything you need to know before generating your first Short.</p>
          </div>
          <div className="bg-[#18181b] border border-white/[0.07] rounded-2xl px-6">
            {FAQS.map(item => <FaqItem key={item.q} q={item.q} a={item.a} />)}
          </div>
        </div>
      </section>

      {/* ── Bottom CTA ───────────────────────────────────────────────────────── */}
      <section className="border-t border-white/[0.06] py-28 px-6 relative overflow-hidden">
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[500px] bg-violet-600/[0.07] rounded-full blur-[120px]" />
        </div>
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5 }}
          className="relative z-10 max-w-xl mx-auto text-center"
        >
          <p className="text-xs font-semibold text-violet-400 uppercase tracking-[0.15em] mb-4">Get started</p>
          <h2 className="text-3xl sm:text-4xl font-bold text-white tracking-tight mb-4">
            Ready to automate your channel?
          </h2>
          <p className="text-zinc-400 mb-10 leading-relaxed">
            Generate your first YouTube Short in under 5 minutes.
          </p>
          <Button size="lg" asChild className="shadow-xl shadow-violet-500/30 hover:shadow-violet-500/50 transition-shadow">
            <Link href={user ? '/create' : '/signup'}>
              {user ? 'Create a video' : 'Get started'} <ArrowRight className="w-4 h-4 ml-1.5" />
            </Link>
          </Button>
          <p className="text-xs text-zinc-700 mt-5">Open source · Self-hosted · Bring your own API keys</p>
        </motion.div>
      </section>

    </div>
    </>
  )
}
