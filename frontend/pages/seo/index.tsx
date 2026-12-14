import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/router'
import useSWR from 'swr'
import { useRequireAuth } from '@/contexts/AuthContext'
import { seo, SeoJob } from '@/lib/api'

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    queued:         { label: 'Queued',     cls: 'bg-amber-500/10 border-amber-500/20 text-amber-400' },
    processing_seo: { label: 'Processing', cls: 'bg-violet-500/10 border-violet-500/20 text-violet-400' },
    done:           { label: 'Done',       cls: 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' },
    failed:         { label: 'Failed',     cls: 'bg-red-500/10 border-red-500/20 text-red-400' },
  }
  const s = map[status] ?? { label: status, cls: 'bg-zinc-800 border-zinc-700 text-zinc-400' }
  return (
    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${s.cls}`}>
      {s.label}
    </span>
  )
}

export default function SeoIndex() {
  const { user, loading: authLoading } = useRequireAuth()
  const router = useRouter()
  const [topic, setTopic] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const { data: jobs, error, isLoading, mutate } = useSWR<SeoJob[]>(
    user ? 'seo-list' : null,
    seo.list,
    { refreshInterval: 5000 }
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
    if (!topic.trim()) return
    setSubmitting(true)
    setSubmitError(null)
    try {
      const res = await seo.create(topic.trim())
      setTopic('')
      mutate()
      router.push(`/seo/${res.job_id}`)
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to create SEO job')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-10">

      {/* Page header */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-1">
          <div className="w-8 h-8 rounded-xl bg-violet-600/15 border border-violet-500/20 flex items-center justify-center">
            <svg className="w-4 h-4 text-violet-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35m0 0A7.5 7.5 0 104.5 4.5a7.5 7.5 0 0012.15 12.15z" />
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">SEO Generator</h1>
        </div>
        <p className="text-sm text-zinc-500">
          Generate click-optimised YouTube titles, descriptions, tags, chapters, and more.
        </p>
      </div>

      {/* Create form */}
      <form onSubmit={handleSubmit} className="bg-[#18181b] border border-white/[0.07] rounded-2xl p-6 mb-8">
        <label className="block text-sm font-medium text-zinc-300 mb-2">
          Topic or keyword
        </label>
        <textarea
          value={topic}
          onChange={e => setTopic(e.target.value)}
          placeholder="e.g. &quot;10 habits that changed my life&quot; or &quot;how to learn programming fast&quot;"
          rows={3}
          className="w-full bg-[#09090b] border border-white/[0.08] rounded-xl px-4 py-3 text-sm text-white placeholder-zinc-600 resize-none focus:outline-none focus:border-violet-500/50 focus:ring-1 focus:ring-violet-500/25 transition-all"
        />
        {submitError && (
          <p className="text-red-400 text-xs mt-2">{submitError}</p>
        )}
        <div className="flex justify-end mt-4">
          <button
            type="submit"
            disabled={submitting || !topic.trim()}
            className="flex items-center gap-2 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 disabled:cursor-not-allowed text-white px-5 py-2.5 rounded-xl font-semibold text-sm transition-all duration-200 shadow-lg shadow-violet-500/20 hover:-translate-y-0.5 disabled:hover:translate-y-0"
          >
            {submitting ? (
              <>
                <div className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                Generating…
              </>
            ) : (
              <>
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
                Generate SEO
              </>
            )}
          </button>
        </div>
      </form>

      {/* Past jobs */}
      <h2 className="text-sm font-semibold text-zinc-400 uppercase tracking-widest mb-4">History</h2>

      {isLoading && (
        <div className="flex flex-col gap-3">
          {[1, 2, 3].map(i => (
            <div key={i} className="h-16 bg-[#18181b] rounded-2xl border border-white/[0.07] skeleton" />
          ))}
        </div>
      )}

      {error && (
        <p className="text-red-400 text-sm">Failed to load history: {error.message}</p>
      )}

      {jobs && jobs.length === 0 && (
        <p className="text-zinc-600 text-sm">No SEO jobs yet — generate your first one above.</p>
      )}

      {jobs && jobs.length > 0 && (
        <div className="flex flex-col gap-3">
          {jobs.map(job => (
            <Link
              key={job.id}
              href={`/seo/${job.id}`}
              className="flex items-center justify-between gap-4 bg-[#18181b] border border-white/[0.07] hover:border-violet-500/25 rounded-2xl px-5 py-4 transition-all duration-150 group"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-white truncate group-hover:text-violet-300 transition-colors">
                  {job.topic}
                </p>
                <p className="text-xs text-zinc-600 mt-0.5">
                  {new Date(job.queued_at).toLocaleDateString()}
                </p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <StatusBadge status={job.status} />
                <svg className="w-4 h-4 text-zinc-600 group-hover:text-violet-400 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                </svg>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
