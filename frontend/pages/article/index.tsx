import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/router'
import useSWR from 'swr'
import { useRequireAuth } from '@/contexts/AuthContext'
import { article, ArticleJob, jobs } from '@/lib/api'

const VOICES = [
  { value: 'en-IN-PrabhatNeural', label: 'Prabhat (Indian English)' },
  { value: 'en-US-AndrewNeural',  label: 'Andrew (US English)' },
  { value: 'en-US-AriaNeural',    label: 'Aria (US English)' },
  { value: 'en-GB-RyanNeural',    label: 'Ryan (British English)' },
  { value: 'en-AU-WilliamNeural', label: 'William (Australian)' },
]

const STYLES = [
  { value: 'cinematic',   label: 'Cinematic' },
  { value: 'documentary', label: 'Documentary' },
  { value: 'minimal',     label: 'Minimal' },
  { value: 'energetic',   label: 'Energetic' },
]

const RATIOS = [
  { value: '9:16', label: '9:16 — Shorts / Reels' },
  { value: '16:9', label: '16:9 — Landscape' },
  { value: '1:1',  label: '1:1 — Square' },
]

function statusInfo(status: string): { label: string; cls: string } {
  const map: Record<string, { label: string; cls: string }> = {
    queued:             { label: 'Queued',      cls: 'bg-amber-500/10 border-amber-500/20 text-amber-400' },
    processing_extract: { label: 'Extracting',  cls: 'bg-blue-500/10 border-blue-500/20 text-blue-400' },
    processing_llm:     { label: 'Scripting',   cls: 'bg-violet-500/10 border-violet-500/20 text-violet-400' },
    processing_tts:     { label: 'Voiceover',   cls: 'bg-violet-500/10 border-violet-500/20 text-violet-400' },
    processing_images:  { label: 'Images',      cls: 'bg-violet-500/10 border-violet-500/20 text-violet-400' },
    processing_compose: { label: 'Composing',   cls: 'bg-violet-500/10 border-violet-500/20 text-violet-400' },
    done:               { label: 'Done',        cls: 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' },
    failed:             { label: 'Failed',      cls: 'bg-red-500/10 border-red-500/20 text-red-400' },
  }
  return map[status] ?? { label: status, cls: 'bg-zinc-800 border-zinc-700 text-zinc-400' }
}

export default function ArticleIndex() {
  const { user, loading: authLoading } = useRequireAuth()
  const router = useRouter()

  const [url, setUrl]             = useState('')
  const [voice, setVoice]         = useState('en-IN-PrabhatNeural')
  const [style, setStyle]         = useState('cinematic')
  const [ratio, setRatio]         = useState('9:16')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError]         = useState<string | null>(null)

  const { data: history, isLoading, mutate } = useSWR<ArticleJob[]>(
    user ? 'article-list' : null,
    article.list,
    { refreshInterval: 6000 }
  )

  if (authLoading || !user) {
    return (
      <div className="flex justify-center items-center h-[calc(100vh-4rem)]">
        <div className="w-8 h-8 rounded-full border-2 border-violet-500 border-t-transparent animate-spin" />
      </div>
    )
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const trimmed = url.trim()
    if (!trimmed) return
    if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
      setError('Please enter a full URL starting with https://')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      const res = await article.create({ url: trimmed, voice, video_style: style, aspect_ratio: ratio })
      mutate()
      router.push(`/jobs/${res.job_id}`)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create job')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-10">

      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-1">
          <div className="w-8 h-8 rounded-xl bg-violet-600/15 border border-violet-500/20 flex items-center justify-center">
            <svg className="w-4 h-4 text-violet-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 12h6m-6-4h4" />
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Blog → Video</h1>
        </div>
        <p className="text-sm text-zinc-500">
          Paste any article URL. AI extracts the content, writes a script, and generates a full narrated video.
        </p>
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit} className="bg-[#18181b] border border-white/[0.07] rounded-2xl p-6 mb-8">

        {/* URL */}
        <div className="mb-5">
          <label className="block text-sm font-medium text-zinc-300 mb-2">Article URL</label>
          <input
            type="url"
            value={url}
            onChange={e => setUrl(e.target.value)}
            placeholder="https://example.com/your-blog-post"
            className="w-full bg-[#09090b] border border-white/[0.08] rounded-xl px-4 py-3 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-violet-500/50 focus:ring-1 focus:ring-violet-500/25 transition-all"
          />
        </div>

        {/* Options row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-5">

          <div>
            <label className="block text-xs font-medium text-zinc-500 mb-1.5">Voice</label>
            <select
              value={voice}
              onChange={e => setVoice(e.target.value)}
              className="w-full bg-[#09090b] border border-white/[0.08] rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500/50 transition-all"
            >
              {VOICES.map(v => <option key={v.value} value={v.value}>{v.label}</option>)}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-500 mb-1.5">Style</label>
            <select
              value={style}
              onChange={e => setStyle(e.target.value)}
              className="w-full bg-[#09090b] border border-white/[0.08] rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500/50 transition-all"
            >
              {STYLES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-500 mb-1.5">Aspect ratio</label>
            <select
              value={ratio}
              onChange={e => setRatio(e.target.value)}
              className="w-full bg-[#09090b] border border-white/[0.08] rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500/50 transition-all"
            >
              {RATIOS.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          </div>
        </div>

        {error && <p className="text-red-400 text-xs mb-4">{error}</p>}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting || !url.trim()}
            className="flex items-center gap-2 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 disabled:cursor-not-allowed text-white px-5 py-2.5 rounded-xl font-semibold text-sm transition-all duration-200 shadow-lg shadow-violet-500/20 hover:-translate-y-0.5 disabled:hover:translate-y-0"
          >
            {submitting ? (
              <>
                <div className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                Creating…
              </>
            ) : (
              <>
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
                Generate Video
              </>
            )}
          </button>
        </div>
      </form>

      {/* History */}
      <h2 className="text-sm font-semibold text-zinc-400 uppercase tracking-widest mb-4">History</h2>

      {isLoading && (
        <div className="flex flex-col gap-3">
          {[1, 2, 3].map(i => (
            <div key={i} className="h-16 bg-[#18181b] rounded-2xl border border-white/[0.07] skeleton" />
          ))}
        </div>
      )}

      {history && history.length === 0 && (
        <p className="text-zinc-600 text-sm">No article videos yet — generate your first one above.</p>
      )}

      {history && history.length > 0 && (
        <div className="flex flex-col gap-3">
          {history.map(job => {
            const s = statusInfo(job.status)
            const label = job.source_url
              ? new URL(job.source_url.startsWith('http') ? job.source_url : `https://${job.source_url}`).hostname
              : job.topic
            return (
              <Link
                key={job.id}
                href={`/jobs/${job.id}`}
                className="flex items-center justify-between gap-4 bg-[#18181b] border border-white/[0.07] hover:border-violet-500/25 rounded-2xl px-5 py-4 transition-all duration-150 group"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white truncate group-hover:text-violet-300 transition-colors">
                    {job.topic !== job.source_url ? job.topic : label}
                  </p>
                  <p className="text-xs text-zinc-600 mt-0.5 truncate">{label}</p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${s.cls}`}>
                    {s.label}
                  </span>
                  <svg className="w-4 h-4 text-zinc-600 group-hover:text-violet-400 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                  </svg>
                </div>
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
