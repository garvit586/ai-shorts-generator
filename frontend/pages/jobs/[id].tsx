import { useState } from 'react'
import { useRouter } from 'next/router'
import Link from 'next/link'
import useSWR from 'swr'
import { motion, AnimatePresence } from 'motion/react'
import {
  ArrowLeft, Check, Loader2, Minus, AlertTriangle,
  Download, Youtube, RotateCcw, Plus, FileText, Mic,
  Image as ImageIcon, Clock, Sparkles,
} from 'lucide-react'
import { useRequireAuth } from '@/contexts/AuthContext'
import { useToast } from '@/contexts/ToastContext'
import { jobs, Job } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

// ── Pipeline stages ────────────────────────────────────────────────────────────

const STAGES = [
  { key: 'processing_llm',     label: 'Script Generated',    desc: 'Writing script & scene prompts' },
  { key: 'processing_tts',     label: 'Voice Generated',     desc: 'Recording voiceover with TTS' },
  { key: 'processing_images',  label: 'Images Created',      desc: 'Generating AI scene images' },
  { key: 'processing_compose', label: 'Video Composed',      desc: 'Assembling clips with Ken Burns' },
  { key: 'processing_upload',  label: 'Uploaded to YouTube', desc: 'Publishing to your channel' },
]
const STAGE_ORDER = STAGES.map(s => s.key)

type StageState = 'done' | 'active' | 'pending' | 'skipped'

function getStageState(stageKey: string, job: Job): StageState {
  if (stageKey === 'processing_upload' && !job.youtube_upload) return 'skipped'
  if (job.status === 'done') return 'done'
  if (job.status === 'failed' || job.status === 'queued') return 'pending'
  const stageIdx   = STAGE_ORDER.indexOf(stageKey)
  const currentIdx = STAGE_ORDER.indexOf(job.status)
  if (currentIdx === -1) return 'pending'
  if (stageIdx < currentIdx) return 'done'
  if (stageIdx === currentIdx) return 'active'
  return 'pending'
}

const STATUS_BADGE_VARIANT: Record<string, 'default' | 'success' | 'destructive' | 'warning' | 'secondary'> = {
  queued:             'warning',
  processing_llm:     'default',
  processing_tts:     'default',
  processing_images:  'default',
  processing_compose: 'default',
  processing_upload:  'default',
  done:               'success',
  failed:             'destructive',
}

const STATUS_LABEL: Record<string, string> = {
  queued:             'Queued',
  processing_llm:     'Writing Script',
  processing_tts:     'Generating Voice',
  processing_images:  'Creating Images',
  processing_compose: 'Composing Video',
  processing_upload:  'Uploading',
  done:               'Completed',
  failed:             'Failed',
}

const PROGRESS_MAP: Record<string, number> = {
  queued: 2, processing_llm: 15, processing_tts: 35,
  processing_images: 55, processing_compose: 78,
  processing_upload: 92, done: 100, failed: 0,
}

function isJobActive(status: string) {
  return status.startsWith('processing_') || status === 'queued'
}

function formatWait(seconds: number) {
  return seconds < 60 ? `~${seconds}s` : `~${Math.ceil(seconds / 60)} min`
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleString(undefined, {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  })
}

// ── Stage icon (animated) ──────────────────────────────────────────────────────

function StageIcon({ state }: { state: StageState }) {
  const base = 'flex items-center justify-center w-8 h-8 rounded-full border shrink-0'
  return (
    <AnimatePresence mode="wait">
      {state === 'done' && (
        <motion.span key="done"
          initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }}
          transition={{ duration: 0.2 }}
          className={cn(base, 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400')}
        >
          <Check className="w-4 h-4" strokeWidth={2.5} />
        </motion.span>
      )}
      {state === 'active' && (
        <motion.span key="active"
          initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }}
          transition={{ duration: 0.2 }}
          className={cn(base, 'bg-violet-500/15 border-violet-500/30')}
          style={{ boxShadow: '0 0 14px rgba(139,92,246,0.35)' }}
        >
          <Loader2 className="w-4 h-4 text-violet-400 animate-spin" />
        </motion.span>
      )}
      {state === 'skipped' && (
        <motion.span key="skipped"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          className={cn(base, 'bg-zinc-800 border-border text-zinc-600')}
        >
          <Minus className="w-4 h-4" />
        </motion.span>
      )}
      {state === 'pending' && (
        <motion.span key="pending"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          className={cn(base, 'border-border')}
        >
          <span className="w-2 h-2 rounded-full bg-zinc-700" />
        </motion.span>
      )}
    </AnimatePresence>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function JobDetails() {
  const router = useRouter()
  const { id } = router.query
  const { user, loading: authLoading } = useRequireAuth()
  const { showToast } = useToast()
  const [retrying, setRetrying] = useState(false)

  const { data: job, error } = useSWR<Job>(
    id && user ? `job-${id}` : null,
    () => jobs.get(id as string),
    { refreshInterval: (job) => (job && isJobActive(job.status) ? 3000 : 0) }
  )

  async function handleRetry() {
    if (!job) return
    setRetrying(true)
    try {
      const result = await jobs.retry(job.id)
      showToast('Job re-queued!', 'success')
      router.push(`/jobs/${result.job_id}`)
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Retry failed', 'error')
      setRetrying(false)
    }
  }

  if (authLoading || !user) {
    return (
      <div className="flex justify-center items-center h-[calc(100vh-3.5rem)]">
        <div className="w-8 h-8 rounded-full border-2 border-violet-500 border-t-transparent animate-spin" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="max-w-4xl mx-auto px-6 py-10">
        <div className="bg-red-500/10 border border-red-500/20 rounded-2xl p-5 mb-4 flex items-center gap-3">
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
          <p className="text-red-400 text-sm">Failed to load job: {error.message}</p>
        </div>
        <Link href="/dashboard" className="text-sm text-violet-400 hover:text-violet-300 transition-colors inline-flex items-center gap-1.5">
          <ArrowLeft className="w-4 h-4" />
          Back to Dashboard
        </Link>
      </div>
    )
  }

  if (!job) {
    return (
      <div className="max-w-4xl mx-auto px-6 py-10">
        <Skeleton className="h-4 w-28 rounded mb-7" />
        <div className="grid grid-cols-1 md:grid-cols-5 gap-6">
          <div className="md:col-span-3 flex flex-col gap-4">
            <Skeleton className="h-8 w-3/4 rounded-xl" />
            <Skeleton className="h-4 w-1/2 rounded-lg" />
            <Skeleton className="h-64 rounded-2xl mt-2" />
          </div>
          <div className="md:col-span-2">
            <Skeleton className="h-80 rounded-2xl" />
          </div>
        </div>
      </div>
    )
  }

  const badgeVariant  = STATUS_BADGE_VARIANT[job.status] ?? 'secondary'
  const statusLabel   = STATUS_LABEL[job.status] ?? job.status
  const inProgress    = isJobActive(job.status)
  const progress      = PROGRESS_MAP[job.status] ?? 0

  const ASSETS = [
    { type: 'script' as const,  label: 'Script',       sublabel: 'content.json',   Icon: FileText  },
    { type: 'audio' as const,   label: 'Voiceover',    sublabel: 'voiceover.mp3',  Icon: Mic       },
    { type: 'images' as const,  label: 'Scene Images', sublabel: 'images.zip',     Icon: ImageIcon },
  ]

  return (
    <motion.div
      className="max-w-4xl mx-auto px-6 py-10"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
    >
      {/* Back */}
      <Link href="/dashboard" className="inline-flex items-center gap-1.5 text-sm text-zinc-500 hover:text-white transition-colors mb-7">
        <ArrowLeft className="w-4 h-4" />
        Back to Dashboard
      </Link>

      <div className="grid grid-cols-1 md:grid-cols-5 gap-6">

        {/* Left: progress & pipeline */}
        <div className="md:col-span-3 flex flex-col gap-5">

          {/* Title + badge */}
          <div className="flex items-start justify-between gap-4">
            <h1 className="text-xl font-bold text-white leading-snug">{job.topic}</h1>
            <Badge variant={badgeVariant} className="shrink-0 flex items-center gap-1.5">
              {inProgress && <Loader2 className="w-3 h-3 animate-spin" />}
              {statusLabel}
            </Badge>
          </div>

          {/* Meta */}
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="capitalize">{job.language}</span>
            <span>·</span>
            <span>Submitted {formatDate(job.queued_at)}</span>
            {job.finished_at && (
              <>
                <span>·</span>
                <span>Finished {formatDate(job.finished_at)}</span>
              </>
            )}
          </div>

          {/* Queue position banner */}
          <AnimatePresence>
            {job.status === 'queued' && job.queue_position != null && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="bg-amber-500/8 border border-amber-500/20 rounded-xl px-4 py-3 flex items-center gap-3 text-sm overflow-hidden"
              >
                <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="text-amber-300">
                  Position <strong>#{job.queue_position + 1}</strong> in queue
                  {job.estimated_wait_seconds != null && (
                    <> · estimated wait <strong>{formatWait(job.estimated_wait_seconds)}</strong></>
                  )}
                </span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Progress bar */}
          {job.status !== 'failed' && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs text-muted-foreground">Overall progress</span>
                <span className="text-xs text-zinc-400 tabular-nums">{progress}%</span>
              </div>
              <div className="w-full bg-white/[0.06] rounded-full h-1.5 overflow-hidden">
                <motion.div
                  className={cn('h-full rounded-full', job.status === 'done' ? 'bg-emerald-500' : 'bg-violet-500')}
                  initial={{ width: '0%' }}
                  animate={{ width: `${progress}%` }}
                  transition={{ duration: 0.8, ease: 'easeOut' }}
                />
              </div>
            </div>
          )}

          {/* Pipeline stepper */}
          <div className="bg-card border border-border rounded-2xl p-5">
            <p className="text-[10px] font-semibold text-zinc-600 uppercase tracking-[0.15em] mb-5">Pipeline</p>
            <div className="flex flex-col">
              {STAGES.map((stage, i) => {
                const state           = getStageState(stage.key, job)
                const isSkipped       = state === 'skipped'
                const isCurrentActive = state === 'active'
                const isLast          = i === STAGES.length - 1
                return (
                  <motion.div
                    key={stage.key}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.07 }}
                    className="flex gap-4"
                  >
                    {/* Icon + connector */}
                    <div className="flex flex-col items-center">
                      <StageIcon state={state} />
                      {!isLast && (
                        <motion.div
                          className="w-px flex-1 my-1"
                          animate={{ backgroundColor: state === 'done' ? 'rgba(52,211,153,0.25)' : 'rgba(255,255,255,0.05)' }}
                          transition={{ duration: 0.5 }}
                          style={{ minHeight: '20px' }}
                        />
                      )}
                    </div>
                    {/* Text */}
                    <div className={cn('pb-5', isLast && 'pb-0')}>
                      <p className={cn('text-sm font-medium leading-tight',
                        state === 'done'   ? 'text-white' :
                        isCurrentActive    ? 'text-violet-300' :
                        isSkipped          ? 'text-zinc-600 line-through' :
                        'text-zinc-500'
                      )}>
                        {stage.label}
                      </p>
                      <p className={cn('text-xs mt-0.5',
                        isCurrentActive ? 'text-violet-400/70' :
                        isSkipped       ? 'text-zinc-700' :
                        state === 'done' ? 'text-zinc-500' :
                        'text-zinc-700'
                      )}>
                        {isCurrentActive ? `${stage.desc}...` :
                         isSkipped       ? 'Skipped (YouTube upload disabled)' :
                         stage.desc}
                      </p>
                    </div>
                  </motion.div>
                )
              })}
            </div>
          </div>

          {/* Error */}
          <AnimatePresence>
            {job.status === 'failed' && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-red-500/10 border border-red-500/20 rounded-2xl p-5"
              >
                <div className="flex items-center gap-2.5 mb-2">
                  <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                  <p className="text-sm font-semibold text-red-300">Job failed</p>
                </div>
                <p className="text-xs text-red-400/80 font-mono break-all leading-relaxed">
                  {job.error_message || 'Unknown error'}
                </p>
              </motion.div>
            )}
          </AnimatePresence>

        </div>

        {/* Right: preview & actions */}
        <div className="md:col-span-2 flex flex-col gap-5">

          {/* Video player / status visual */}
          <div className="rounded-2xl overflow-hidden border border-border shadow-xl shadow-black/30">
            <AnimatePresence mode="wait">
              {job.status === 'done' ? (
                <motion.div key="player"
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.4 }}
                >
                  <video
                    src={jobs.downloadUrl(job.id)}
                    poster={jobs.thumbnailUrl(job.id)}
                    controls
                    playsInline
                    className="w-full"
                  />
                </motion.div>
              ) : (
                <motion.div key="placeholder"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="aspect-[9/16] flex flex-col items-center justify-center gap-3 bg-card"
                >
                  {inProgress ? (
                    <>
                      <div className="w-12 h-12 rounded-full border-2 border-violet-500/30 border-t-violet-500 animate-spin" />
                      <p className="text-xs text-zinc-600">Generating...</p>
                    </>
                  ) : (
                    <>
                      <Minus className="w-8 h-8 text-zinc-700" />
                      <p className="text-xs text-zinc-700">No preview</p>
                    </>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Action buttons */}
          <div className="flex flex-col gap-3">
            {job.status === 'done' && (
              <motion.div
                className="flex flex-col gap-3"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.15 }}
              >
                <Button asChild className="w-full gap-2">
                  <a href={jobs.downloadUrl(job.id)} target="_blank" rel="noreferrer">
                    <Download className="w-4 h-4" />
                    Download MP4
                  </a>
                </Button>
                {job.youtube_url && (
                  <Button asChild variant="outline" className="w-full gap-2 border-red-500/20 text-red-400 hover:bg-red-500/10 hover:text-red-300">
                    <a href={job.youtube_url} target="_blank" rel="noreferrer">
                      <Youtube className="w-4 h-4" />
                      View on YouTube
                    </a>
                  </Button>
                )}
              </motion.div>
            )}

            {job.status === 'failed' && (
              <Button onClick={handleRetry} disabled={retrying} className="w-full gap-2">
                <RotateCcw className={cn('w-4 h-4', retrying && 'animate-spin')} />
                {retrying ? 'Queuing retry...' : 'Retry job'}
              </Button>
            )}

            <Button asChild variant="outline" className="w-full gap-2">
              <Link href="/create">
                <Sparkles className="w-4 h-4" />
                New Video
              </Link>
            </Button>
          </div>

          {/* Asset downloads */}
          {job.status === 'done' && (
            <motion.div
              className="bg-card border border-border rounded-2xl p-5"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.25 }}
            >
              <p className="text-[10px] font-semibold text-zinc-600 uppercase tracking-[0.15em] mb-4">Individual assets</p>
              <div className="flex flex-col gap-2">
                {ASSETS.map((asset, i) => (
                  <motion.a
                    key={asset.type}
                    href={jobs.assetUrl(job.id, asset.type)}
                    target="_blank"
                    rel="noreferrer"
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.3 + i * 0.07 }}
                    className="flex items-center gap-3 bg-white/[0.02] border border-border rounded-xl px-3 py-2.5 hover:border-violet-500/25 hover:bg-violet-500/5 transition-all duration-200 group"
                  >
                    <asset.Icon className="w-4 h-4 text-zinc-500 group-hover:text-violet-400 transition-colors shrink-0" strokeWidth={1.5} />
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-zinc-300 group-hover:text-white transition-colors">{asset.label}</p>
                      <p className="text-[10px] text-zinc-600">{asset.sublabel}</p>
                    </div>
                    <Download className="w-3.5 h-3.5 text-zinc-700 group-hover:text-violet-400 transition-colors ml-auto shrink-0" />
                  </motion.a>
                ))}
              </div>
            </motion.div>
          )}

        </div>
      </div>
    </motion.div>
  )
}
