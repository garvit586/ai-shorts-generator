import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/router'
import useSWR from 'swr'
import {
  Video, AlertTriangle, RefreshCw, Download, Youtube,
  Clock, CheckCircle2, XCircle, Loader2, Play,
} from 'lucide-react'
import { jobs, Job } from '@/lib/api'
import { useToast } from '@/contexts/ToastContext'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const STATUS_LABELS: Record<string, string> = {
  queued:               'Queued',
  processing_llm:       'Writing script',
  processing_tts:       'Generating voice',
  processing_images:    'Creating images',
  processing_compose:   'Composing',
  processing_upload:    'Uploading',
  done:                 'Done',
  failed:               'Failed',
}

const STATUS_BADGE: Record<string, 'default' | 'success' | 'destructive' | 'warning' | 'secondary'> = {
  queued:               'warning',
  processing_llm:       'default',
  processing_tts:       'default',
  processing_images:    'default',
  processing_compose:   'default',
  processing_upload:    'default',
  done:                 'success',
  failed:               'destructive',
}

const PROGRESS: Record<string, number> = {
  queued:               2,
  processing_llm:       15,
  processing_tts:       35,
  processing_images:    55,
  processing_compose:   80,
  processing_upload:    92,
  done:                 100,
  failed:               0,
}

function isInProgress(status: string) {
  return status.startsWith('processing_') || status === 'queued'
}

interface Props {
  initialJob: Job
}

export default function JobCard({ initialJob }: Props) {
  const router = useRouter()
  const { showToast } = useToast()
  const [regenerating, setRegenerating] = useState(false)
  const [thumbError, setThumbError] = useState(false)

  const { data: job } = useSWR<Job>(
    `job-${initialJob.id}`,
    () => jobs.get(initialJob.id),
    {
      fallbackData: initialJob,
      refreshInterval: isInProgress(initialJob.status) ? 4000 : 0,
    }
  )

  if (!job) return null

  const label      = STATUS_LABELS[job.status] ?? job.status
  const badge      = STATUS_BADGE[job.status] ?? 'secondary'
  const progress   = PROGRESS[job.status] ?? 0
  const inProgress = isInProgress(job.status)

  async function handleRegenerate(e: React.MouseEvent) {
    e.preventDefault()
    e.stopPropagation()
    const current = job ?? initialJob
    setRegenerating(true)
    try {
      const result = await jobs.create({
        topic: current.topic,
        content_mode: current.content_mode,
        language: current.language,
        voice: current.voice,
        youtube_upload: current.youtube_upload,
        aspect_ratio: current.aspect_ratio,
        video_style: current.video_style,
      })
      showToast('Regenerating video...', 'success')
      router.push(`/jobs/${result.job_id}`)
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to regenerate', 'error')
      setRegenerating(false)
    }
  }

  return (
    <Link
      href={`/jobs/${job.id}`}
      className="group block bg-card border border-border rounded-2xl overflow-hidden hover:border-violet-500/30 hover:shadow-lg hover:shadow-violet-500/5 transition-all duration-300 hover:-translate-y-0.5"
    >
      {/* Thumbnail area */}
      {job.status === 'done' && !thumbError ? (
        <div className="w-full h-40 bg-zinc-900 overflow-hidden relative">
          <img
            src={jobs.thumbnailUrl(job.id)}
            alt="Video thumbnail"
            className="w-full h-full object-cover object-top transition-transform duration-500 group-hover:scale-105"
            onError={() => setThumbError(true)}
          />
          <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-card to-transparent" />
          <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-200">
            <div className="w-10 h-10 rounded-full bg-black/40 backdrop-blur-sm flex items-center justify-center border border-white/20">
              <Play className="w-4 h-4 text-white ml-0.5" fill="white" />
            </div>
          </div>
        </div>
      ) : inProgress ? (
        <div className="w-full h-40 bg-zinc-900/60 flex items-center justify-center relative overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-br from-violet-600/5 to-transparent" />
          <div className="relative flex flex-col items-center gap-2.5">
            <Loader2 className="w-7 h-7 text-violet-500 animate-spin" strokeWidth={1.5} />
            <span className="text-[10px] text-zinc-600 font-medium tracking-wide uppercase">{label}...</span>
          </div>
        </div>
      ) : job.status === 'failed' ? (
        <div className="w-full h-40 bg-red-500/5 flex items-center justify-center border-b border-red-500/10">
          <XCircle className="w-8 h-8 text-red-500/40" strokeWidth={1.5} />
        </div>
      ) : (
        <div className="w-full h-40 bg-zinc-900/60 flex items-center justify-center">
          <Video className="w-8 h-8 text-zinc-700" strokeWidth={1.5} />
        </div>
      )}

      {/* Card body */}
      <div className="p-4 flex flex-col gap-3">

        {/* Topic + badge */}
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-semibold text-white text-sm leading-snug line-clamp-2 flex-1">
            {job.topic}
          </h3>
          <Badge variant={badge} className="shrink-0 flex items-center gap-1">
            {inProgress && <Loader2 className="w-2.5 h-2.5 animate-spin" />}
            {label}
          </Badge>
        </div>

        {/* Meta */}
        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground flex-wrap">
          <Clock className="w-3 h-3" />
          <span>{new Date(job.queued_at).toLocaleDateString()}</span>
          <span className="text-zinc-700">·</span>
          <span className="capitalize">{job.language}</span>
          <span className="text-zinc-700">·</span>
          <span className="capitalize">{job.video_style}</span>
          {job.queue_position != null && job.status === 'queued' && (
            <>
              <span className="text-zinc-700">·</span>
              <span>Queue #{job.queue_position + 1}</span>
            </>
          )}
        </div>

        {/* Error snippet */}
        {job.status === 'failed' && job.error_message && (
          <p className="text-[11px] text-red-400/80 bg-red-500/5 border border-red-500/10 rounded-lg p-2 line-clamp-2 font-mono">
            {job.error_message}
          </p>
        )}

        {/* Progress bar */}
        {job.status !== 'failed' && (
          <div className="w-full bg-white/[0.04] rounded-full h-0.5 overflow-hidden">
            <div
              className={cn(
                'h-full rounded-full transition-all duration-700',
                job.status === 'done' ? 'bg-emerald-500' : 'bg-violet-500'
              )}
              style={{ width: `${progress}%` }}
            />
          </div>
        )}

        {/* Actions — done */}
        {job.status === 'done' && (
          <div className="flex gap-2 pt-0.5" onClick={e => e.preventDefault()}>
            <Button asChild size="sm" className="h-8 text-xs gap-1.5" onClick={e => e.stopPropagation()}>
              <a href={jobs.downloadUrl(job.id)} target="_blank" rel="noreferrer">
                <Download className="w-3.5 h-3.5" />
                Download
              </a>
            </Button>
            {job.youtube_url && (
              <Button
                asChild size="sm" variant="outline"
                className="h-8 text-xs gap-1.5 border-red-500/20 text-red-400 hover:bg-red-500/10 hover:text-red-300"
                onClick={e => e.stopPropagation()}
              >
                <a href={job.youtube_url} target="_blank" rel="noreferrer">
                  <Youtube className="w-3.5 h-3.5" />
                  YouTube
                </a>
              </Button>
            )}
            <Button
              size="sm" variant="ghost"
              className="h-8 text-xs ml-auto gap-1.5"
              onClick={handleRegenerate}
              disabled={regenerating}
            >
              <RefreshCw className={cn('w-3.5 h-3.5', regenerating && 'animate-spin')} />
              {regenerating ? '' : 'Redo'}
            </Button>
          </div>
        )}

        {/* Failed CTA */}
        {job.status === 'failed' && (
          <p className="text-xs text-violet-400 font-medium flex items-center gap-1.5">
            <AlertTriangle className="w-3 h-3" />
            Click to view &amp; retry →
          </p>
        )}

      </div>
    </Link>
  )
}
