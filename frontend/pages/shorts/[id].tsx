import { useState, useCallback } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/router'
import useSWR from 'swr'
import { motion, AnimatePresence } from 'motion/react'
import {
  ArrowLeft, Check, Copy, Download, Loader2,
  CheckCircle2, AlertTriangle, Scissors, Clock, Hash,
} from 'lucide-react'
import { useRequireAuth } from '@/contexts/AuthContext'
import { shortsApi, ShortsJob, ShortClip } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

// ── Copy button ────────────────────────────────────────────────────────────────

function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false)
  const copy = useCallback(async () => {
    await navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }, [text])

  return (
    <motion.button
      onClick={copy}
      whileTap={{ scale: 0.94 }}
      className={cn(
        'flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg border transition-colors duration-200',
        copied
          ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
          : 'bg-white/[0.04] border-white/[0.08] text-zinc-400 hover:text-white hover:border-violet-500/30'
      )}
    >
      <AnimatePresence mode="wait">
        {copied ? (
          <motion.span key="copied" className="flex items-center gap-1.5"
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            transition={{ duration: 0.15 }}
          >
            <Check className="w-3 h-3" strokeWidth={2.5} />
            Copied
          </motion.span>
        ) : (
          <motion.span key="default" className="flex items-center gap-1.5"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
          >
            <Copy className="w-3 h-3" />
            {label}
          </motion.span>
        )}
      </AnimatePresence>
    </motion.button>
  )
}

// ── Processing state ───────────────────────────────────────────────────────────

const STEPS = [
  { key: 'processing_metadata',   label: 'Fetching video info' },
  { key: 'processing_transcript', label: 'Getting transcript' },
  { key: 'processing_llm',        label: 'Finding viral moments' },
  { key: 'clips',                 label: 'Generating clips' },
]

function ProcessingState({ status, clipCount }: { status: string; clipCount: number }) {
  const activeIdx = status.startsWith('processing_clip')
    ? 3
    : STEPS.findIndex(s => s.key === status)

  const clipNum = status.startsWith('processing_clip')
    ? parseInt(status.split('_').pop() || '1')
    : 0

  return (
    <motion.div
      className="bg-card border border-border rounded-2xl p-8 max-w-md mx-auto"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
    >
      {/* Header */}
      <div className="flex items-center gap-4 mb-8">
        <div className="w-10 h-10 rounded-xl bg-violet-600/15 border border-violet-500/20 flex items-center justify-center">
          <Loader2 className="w-5 h-5 text-violet-400 animate-spin" />
        </div>
        <div>
          <p className="text-sm font-semibold text-white">Processing your video</p>
          <p className="text-xs text-muted-foreground mt-0.5">Usually takes 2–5 minutes</p>
        </div>
      </div>

      {/* Steps */}
      <motion.div
        className="flex flex-col gap-5"
        initial="hidden"
        animate="show"
        variants={{ hidden: {}, show: { transition: { staggerChildren: 0.1 } } }}
      >
        {STEPS.map((step, i) => {
          const done   = i < activeIdx
          const active = i === activeIdx
          return (
            <motion.div
              key={step.key}
              variants={{ hidden: { opacity: 0, x: -10 }, show: { opacity: done || active ? 1 : 0.3, x: 0, transition: { duration: 0.35 } } }}
              className="flex items-center gap-3"
            >
              {/* Step indicator */}
              <AnimatePresence mode="wait">
                {done ? (
                  <motion.div key="done"
                    initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.5, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="w-7 h-7 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0"
                  >
                    <Check className="w-3.5 h-3.5 text-emerald-400" strokeWidth={2.5} />
                  </motion.div>
                ) : active ? (
                  <motion.div key="active"
                    initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.5, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="w-7 h-7 rounded-full border-2 border-violet-500 border-t-transparent animate-spin shrink-0"
                    style={{ boxShadow: '0 0 10px rgba(139,92,246,0.3)' }}
                  />
                ) : (
                  <motion.div key="pending"
                    className="w-7 h-7 rounded-full border border-border flex items-center justify-center shrink-0"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-zinc-700" />
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Label */}
              <span className={cn('text-sm font-medium flex-1', active ? 'text-white' : done ? 'text-zinc-400' : 'text-zinc-700')}>
                {step.key === 'clips' && active
                  ? `Generating clip ${clipNum} / ${clipCount}`
                  : step.label}
              </span>

              {/* Active pulse dots */}
              {active && (
                <motion.span
                  animate={{ opacity: [0.3, 1, 0.3] }}
                  transition={{ repeat: Infinity, duration: 1.4 }}
                  className="text-violet-400 text-sm tracking-widest"
                >
                  •••
                </motion.span>
              )}
            </motion.div>
          )
        })}
      </motion.div>
    </motion.div>
  )
}

// ── Clip card ──────────────────────────────────────────────────────────────────

function ClipCard({ clip, jobId }: { clip: ShortClip; jobId: string }) {
  const videoUrl = shortsApi.clipUrl(jobId, clip.index)
  const mins = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
  const dur  = Math.round(clip.duration)

  return (
    <div className="bg-card border border-border rounded-2xl overflow-hidden hover:border-violet-500/25 transition-all duration-200 hover:shadow-lg hover:shadow-violet-500/5">
      {/* Video preview — 9:16 portrait */}
      <div className="flex justify-center bg-black/40 px-6 pt-5 pb-4">
        <div className="relative overflow-hidden rounded-xl" style={{ width: '160px', aspectRatio: '9/16' }}>
          <video
            src={videoUrl}
            className="w-full h-full object-cover"
            controls
            preload="metadata"
            playsInline
          />
          {/* Duration badge */}
          <div className="absolute top-2 right-2 bg-black/70 text-white text-[10px] font-mono px-1.5 py-0.5 rounded-md">
            {dur}s
          </div>
          {/* Clip number */}
          <div className="absolute top-2 left-2 bg-violet-600/80 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-md">
            #{clip.index + 1}
          </div>
        </div>
      </div>

      {/* Info */}
      <div className="p-4">
        <p className="text-sm font-semibold text-white mb-1.5 line-clamp-2 leading-snug">
          {clip.title}
        </p>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-3">
          <Clock className="w-3 h-3" />
          <span>{mins(clip.start_sec)} – {mins(clip.end_sec)}</span>
          <span className="text-zinc-700">·</span>
          <span>{dur}s</span>
        </div>

        {/* Hashtags */}
        {clip.hashtags.length > 0 && (
          <div className="flex flex-wrap gap-1 mb-4">
            {clip.hashtags.slice(0, 5).map((tag, i) => (
              <span key={i} className="text-[11px] bg-violet-500/10 border border-violet-500/20 text-violet-300 px-2 py-0.5 rounded-md flex items-center gap-1">
                <Hash className="w-2.5 h-2.5" />
                {tag.replace(/^#/, '')}
              </span>
            ))}
          </div>
        )}

        {/* Actions */}
        <div className="flex gap-2 flex-wrap">
          <Button asChild size="sm" className="h-8 text-xs gap-1.5">
            <a href={videoUrl} download={`short_${String(clip.index + 1).padStart(2, '0')}.mp4`}>
              <Download className="w-3.5 h-3.5" />
              Download
            </a>
          </Button>
          <CopyButton text={clip.title} label="Title" />
          <CopyButton text={clip.hashtags.join(' ')} label="Tags" />
        </div>
      </div>
    </div>
  )
}

// ── Clip grid variants ─────────────────────────────────────────────────────────

const containerVariants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.08, delayChildren: 0.1 } },
}
const itemVariants = {
  hidden: { opacity: 0, y: 24 },
  show:   { opacity: 1, y: 0, transition: { duration: 0.4, ease: [0.25, 0.46, 0.45, 0.94] } },
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function ShortsJobPage() {
  const { user, loading: authLoading } = useRequireAuth()
  const router = useRouter()
  const { id } = router.query

  const { data: job, error } = useSWR<ShortsJob>(
    user && id ? `shorts-${id}` : null,
    () => shortsApi.get(id as string),
    {
      refreshInterval: (job) => {
        if (!job || job.status === 'done' || job.status === 'failed') return 0
        return 4000
      },
    }
  )

  if (authLoading || !user) {
    return (
      <div className="flex justify-center items-center h-[calc(100vh-3.5rem)]">
        <div className="w-8 h-8 rounded-full border-2 border-violet-500 border-t-transparent animate-spin" />
      </div>
    )
  }

  const isProcessing = !job || (job.status !== 'done' && job.status !== 'failed')

  return (
    <motion.div
      className="max-w-4xl mx-auto px-5 py-10"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
    >
      {/* Header */}
      <div className="flex items-start gap-4 mb-8">
        <Link href="/shorts" className="flex items-center gap-1.5 text-zinc-500 hover:text-white transition-colors text-sm mt-1 shrink-0">
          <ArrowLeft className="w-4 h-4" />
          Back
        </Link>
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 mb-1">
            <Scissors className="w-4 h-4 text-violet-400 shrink-0" strokeWidth={1.75} />
            <h1 className="text-xl font-bold text-white tracking-tight leading-snug truncate">
              {job?.video_title || job?.source_url || 'Generating Shorts…'}
            </h1>
          </div>
          {job && (
            <p className="text-xs text-muted-foreground">
              {job.clip_count} clips · {new Date(job.queued_at).toLocaleDateString()}
            </p>
          )}
        </div>
      </div>

      {/* Loading */}
      {!job && !error && (
        <div className="flex flex-col gap-4">
          <Skeleton className="h-16 rounded-2xl" />
          <Skeleton className="h-16 rounded-2xl" />
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="bg-red-500/10 border border-red-500/20 text-red-400 rounded-2xl p-4 text-sm flex items-center gap-3">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          {error.message}
        </div>
      )}

      {/* Failed */}
      {job?.status === 'failed' && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-red-500/10 border border-red-500/20 rounded-2xl p-5"
        >
          <p className="text-red-300 font-semibold text-sm mb-1">Generation failed</p>
          <p className="text-red-400/70 text-xs mb-4">{job.error_message ?? 'Unknown error'}</p>
          <Button asChild variant="outline" size="sm">
            <Link href="/shorts">← Try again</Link>
          </Button>
        </motion.div>
      )}

      {/* Processing */}
      <AnimatePresence>
        {job && isProcessing && job.status !== 'failed' && (
          <ProcessingState status={job.status} clipCount={job.clip_count} />
        )}
      </AnimatePresence>

      {/* Results */}
      <AnimatePresence>
        {job?.status === 'done' && job.clips.length > 0 && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.3 }}
          >
            {/* Results header */}
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-400" strokeWidth={1.75} />
                <span className="text-sm font-semibold text-white">{job.clips.length} clips ready</span>
                <Badge variant="success">{job.clips.length} done</Badge>
              </div>
              <Button asChild variant="ghost" size="sm">
                <Link href="/shorts">← New job</Link>
              </Button>
            </div>

            {/* Clip grid — staggered */}
            <motion.div
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5"
              variants={containerVariants}
              initial="hidden"
              animate="show"
            >
              {job.clips.map(clip => (
                <motion.div key={clip.index} variants={itemVariants}>
                  <ClipCard clip={clip} jobId={job.id} />
                </motion.div>
              ))}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  )
}
