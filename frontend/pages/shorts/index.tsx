import Link from 'next/link'
import { useRouter } from 'next/router'
import useSWR from 'swr'
import { Scissors, Zap, AlertTriangle, ChevronRight, Loader2, Link2 } from 'lucide-react'
import { useRequireAuth } from '@/contexts/AuthContext'
import { shortsApi, ShortsJob } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { useState } from 'react'

const CLIP_COUNTS = [
  { value: '3',  label: '3 clips' },
  { value: '5',  label: '5 clips' },
  { value: '10', label: '10 clips' },
]

const DURATIONS = [
  { value: '15', label: '15s max' },
  { value: '30', label: '30s max' },
  { value: '60', label: '60s max' },
]

const CAPTIONS = [
  { value: 'bold',    label: 'Bold (recommended)' },
  { value: 'minimal', label: 'Minimal' },
  { value: 'none',    label: 'No captions' },
]

function statusBadge(status: string): { label: string; variant: 'default' | 'success' | 'destructive' | 'warning' | 'secondary' } {
  if (status.startsWith('processing_clip')) {
    const n = status.split('_').pop()
    return { label: `Clip ${n}`, variant: 'default' }
  }
  const map: Record<string, { label: string; variant: 'default' | 'success' | 'destructive' | 'warning' | 'secondary' }> = {
    queued:                { label: 'Queued',      variant: 'warning' },
    processing_metadata:   { label: 'Fetching',    variant: 'default' },
    processing_transcript: { label: 'Transcript',  variant: 'default' },
    processing_llm:        { label: 'Selecting',   variant: 'default' },
    done:                  { label: 'Done',        variant: 'success' },
    failed:                { label: 'Failed',      variant: 'destructive' },
  }
  return map[status] ?? { label: status, variant: 'secondary' }
}

export default function ShortsIndex() {
  const { user, loading: authLoading } = useRequireAuth()
  const router = useRouter()

  const [url, setUrl]           = useState('')
  const [count, setCount]       = useState('3')
  const [maxDur, setMaxDur]     = useState('60')
  const [captions, setCaptions] = useState('bold')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError]       = useState<string | null>(null)

  const { data: history, isLoading, mutate } = useSWR<ShortsJob[]>(
    user ? 'shorts-list' : null,
    shortsApi.list,
    { refreshInterval: 6000 }
  )

  if (authLoading || !user) {
    return (
      <div className="flex justify-center items-center h-[calc(100vh-3.5rem)]">
        <div className="w-8 h-8 rounded-full border-2 border-violet-500 border-t-transparent animate-spin" />
      </div>
    )
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const trimmed = url.trim()
    if (!trimmed) return
    if (!trimmed.includes('youtube.com') && !trimmed.includes('youtu.be')) {
      setError('Please enter a YouTube URL (youtube.com or youtu.be)')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      const res = await shortsApi.create({
        url: trimmed,
        clip_count: Number(count),
        max_clip_dur: Number(maxDur),
        caption_style: captions,
      })
      mutate()
      router.push(`/shorts/${res.job_id}`)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create job')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="max-w-3xl mx-auto px-5 py-10">

      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-1">
          <div className="w-8 h-8 rounded-xl bg-violet-600/15 border border-violet-500/20 flex items-center justify-center">
            <Scissors className="w-4 h-4 text-violet-400" strokeWidth={1.75} />
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Viral Shorts</h1>
        </div>
        <p className="text-sm text-muted-foreground mt-1 ml-11">
          Paste a YouTube URL — AI finds the most engaging moments and clips them into ready-to-post Shorts.
        </p>
      </div>

      {/* Form card */}
      <div className="bg-card border border-border rounded-2xl overflow-hidden mb-8">
        <div className="h-px bg-gradient-to-r from-transparent via-violet-500/40 to-transparent" />

        <form onSubmit={handleSubmit} className="p-6 flex flex-col gap-5">

          {/* URL */}
          <div className="flex flex-col gap-2">
            <Label>YouTube URL</Label>
            <div className="relative">
              <Link2 className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-600 pointer-events-none" />
              <Input
                type="url"
                value={url}
                onChange={e => setUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="pl-10"
              />
            </div>
          </div>

          {/* Options row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="flex flex-col gap-2">
              <Label>Number of clips</Label>
              <Select value={count} onValueChange={setCount}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CLIP_COUNTS.map(c => (
                    <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-2">
              <Label>Max duration</Label>
              <Select value={maxDur} onValueChange={setMaxDur}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DURATIONS.map(d => (
                    <SelectItem key={d.value} value={d.value}>{d.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-2">
              <Label>Captions</Label>
              <Select value={captions} onValueChange={setCaptions}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CAPTIONS.map(c => (
                    <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Error */}
          {error && (
            <div className="flex items-center gap-2.5 text-sm text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {error}
            </div>
          )}

          {/* Submit */}
          <div className="flex justify-end">
            <Button type="submit" disabled={submitting || !url.trim()} className="gap-2">
              {submitting
                ? <><Loader2 className="w-4 h-4 animate-spin" />Creating...</>
                : <><Zap className="w-4 h-4" />Generate Shorts</>
              }
            </Button>
          </div>
        </form>
      </div>

      {/* History */}
      <h2 className="text-xs font-semibold text-zinc-600 uppercase tracking-[0.15em] mb-4">Recent jobs</h2>

      {isLoading && (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-16 rounded-2xl" />
          ))}
        </div>
      )}

      {history && history.length === 0 && (
        <p className="text-muted-foreground text-sm">No Shorts generated yet — paste a YouTube URL above.</p>
      )}

      {history && history.length > 0 && (
        <div className="flex flex-col gap-2">
          {history.map(job => {
            const { label, variant } = statusBadge(job.status)
            return (
              <Link
                key={job.id}
                href={`/shorts/${job.id}`}
                className="flex items-center justify-between gap-4 bg-card border border-border hover:border-violet-500/25 rounded-2xl px-5 py-4 transition-all duration-150 group hover:-translate-y-0.5 hover:shadow-md hover:shadow-violet-500/5"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white truncate group-hover:text-violet-300 transition-colors">
                    {job.video_title || job.source_url || job.topic}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {job.clip_count} clips · {new Date(job.queued_at).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <Badge variant={variant} className="flex items-center gap-1.5">
                    {job.status.startsWith('processing') && <Loader2 className="w-2.5 h-2.5 animate-spin" />}
                    {label}
                  </Badge>
                  <ChevronRight className="w-4 h-4 text-zinc-600 group-hover:text-violet-400 transition-colors" />
                </div>
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
