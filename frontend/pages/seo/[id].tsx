import { useState, useCallback } from 'react'
import { useRouter } from 'next/router'
import Link from 'next/link'
import useSWR from 'swr'
import { useRequireAuth } from '@/contexts/AuthContext'
import { seo, SeoJob, SeoResult } from '@/lib/api'

// ── Copy button ───────────────────────────────────────────────────────────────

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  const copy = useCallback(async () => {
    await navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }, [text])
  return (
    <button
      onClick={copy}
      className={`flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-lg border transition-all duration-200 ${
        copied
          ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
          : 'bg-white/[0.04] border-white/[0.08] text-zinc-400 hover:text-white hover:border-violet-500/30'
      }`}
    >
      {copied ? (
        <>
          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
          Copied
        </>
      ) : (
        <>
          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
          </svg>
          Copy
        </>
      )}
    </button>
  )
}

// ── Section card ──────────────────────────────────────────────────────────────

function Section({
  title,
  icon,
  copyText,
  children,
}: {
  title: string
  icon: React.ReactNode
  copyText?: string
  children: React.ReactNode
}) {
  return (
    <div className="bg-[#18181b] border border-white/[0.07] rounded-2xl p-5">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2.5">
          <span className="text-violet-400">{icon}</span>
          <h3 className="text-sm font-semibold text-white">{title}</h3>
        </div>
        {copyText && <CopyButton text={copyText} />}
      </div>
      {children}
    </div>
  )
}

// ── Processing skeleton ───────────────────────────────────────────────────────

function ProcessingState({ status }: { status: string }) {
  const step = status === 'queued' ? 'Waiting in queue…' : 'AI is writing your SEO metadata…'
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <div className="w-14 h-14 rounded-2xl bg-violet-600/10 border border-violet-500/15 flex items-center justify-center mb-5">
        <div className="w-6 h-6 rounded-full border-2 border-violet-500 border-t-transparent animate-spin" />
      </div>
      <p className="text-base font-semibold text-white mb-1.5">{step}</p>
      <p className="text-sm text-zinc-500">This usually takes 10–20 seconds.</p>
    </div>
  )
}

// ── Results ───────────────────────────────────────────────────────────────────

function Results({ result, topic }: { result: SeoResult; topic: string }) {
  return (
    <div className="grid grid-cols-1 gap-5">

      {/* Titles */}
      <Section
        title="Click-worthy Titles"
        icon={<svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}><path strokeLinecap="round" strokeLinejoin="round" d="M7 8h10M7 12h6" /></svg>}
        copyText={result.titles.join('\n')}
      >
        <ol className="flex flex-col gap-2">
          {result.titles.map((t, i) => (
            <li key={i} className="flex items-start gap-3 group">
              <span className="text-[10px] font-bold text-zinc-600 mt-0.5 w-4 shrink-0">{i + 1}</span>
              <span className="text-sm text-zinc-200 flex-1">{t}</span>
              <CopyButton text={t} />
            </li>
          ))}
        </ol>
      </Section>

      {/* Description */}
      <Section
        title="Description"
        icon={<svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}><path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 10h16M4 14h8" /></svg>}
        copyText={result.description}
      >
        <p className="text-sm text-zinc-300 leading-relaxed whitespace-pre-wrap">{result.description}</p>
      </Section>

      {/* Tags + Hashtags in 2 col */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <Section
          title="Tags"
          icon={<svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}><path strokeLinecap="round" strokeLinejoin="round" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A2 2 0 013 12V7a4 4 0 014-4z" /></svg>}
          copyText={result.tags.join(', ')}
        >
          <div className="flex flex-wrap gap-1.5">
            {result.tags.map((tag, i) => (
              <span key={i} className="text-[11px] bg-white/[0.05] border border-white/[0.07] text-zinc-400 px-2 py-0.5 rounded-md">
                {tag}
              </span>
            ))}
          </div>
        </Section>

        <Section
          title="Hashtags"
          icon={<svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}><path strokeLinecap="round" strokeLinejoin="round" d="M7 20l4-16m2 16l4-16M6 9h14M4 15h14" /></svg>}
          copyText={result.hashtags.join(' ')}
        >
          <div className="flex flex-wrap gap-1.5">
            {result.hashtags.map((tag, i) => (
              <span key={i} className="text-[11px] bg-violet-500/10 border border-violet-500/20 text-violet-300 px-2 py-0.5 rounded-md">
                {tag}
              </span>
            ))}
          </div>
        </Section>
      </div>

      {/* Chapters */}
      <Section
        title="Chapter Timestamps"
        icon={<svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}><path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>}
        copyText={result.chapters.join('\n')}
      >
        <ol className="flex flex-col gap-2">
          {result.chapters.map((ch, i) => (
            <li key={i} className="flex items-center gap-3">
              <span className="font-mono text-xs text-violet-400 shrink-0 w-10">{ch.split(' ')[0]}</span>
              <span className="text-sm text-zinc-300">{ch.split(' ').slice(1).join(' ')}</span>
            </li>
          ))}
        </ol>
      </Section>

      {/* Pinned comment */}
      <Section
        title="Pinned Comment"
        icon={<svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}><path strokeLinecap="round" strokeLinejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" /></svg>}
        copyText={result.pinned_comment}
      >
        <p className="text-sm text-zinc-300 leading-relaxed bg-white/[0.03] rounded-xl p-3 border border-white/[0.05]">
          {result.pinned_comment}
        </p>
      </Section>

      {/* Keywords + CTR tips in 2 col */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <Section
          title="Primary Keywords"
          icon={<svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35m0 0A7.5 7.5 0 104.5 4.5a7.5 7.5 0 0012.15 12.15z" /></svg>}
          copyText={result.keywords.join('\n')}
        >
          <ol className="flex flex-col gap-1.5">
            {result.keywords.map((kw, i) => (
              <li key={i} className="flex items-center gap-2.5">
                <span className="text-[10px] font-bold text-zinc-600 w-4 shrink-0">{i + 1}</span>
                <span className="text-sm text-zinc-300">{kw}</span>
              </li>
            ))}
          </ol>
        </Section>

        <Section
          title="CTR Tips"
          icon={<svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}><path strokeLinecap="round" strokeLinejoin="round" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" /></svg>}
          copyText={result.ctr_tips.join('\n')}
        >
          <ol className="flex flex-col gap-2.5">
            {result.ctr_tips.map((tip, i) => (
              <li key={i} className="flex items-start gap-2.5">
                <span className="text-violet-400 shrink-0 mt-0.5">
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                </span>
                <span className="text-sm text-zinc-300">{tip}</span>
              </li>
            ))}
          </ol>
        </Section>
      </div>

      {/* Thumbnail ideas */}
      <Section
        title="Thumbnail Ideas"
        icon={<svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}><path strokeLinecap="round" strokeLinejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>}
        copyText={result.thumbnail_ideas.join('\n\n')}
      >
        <div className="flex flex-col gap-3">
          {result.thumbnail_ideas.map((idea, i) => (
            <div key={i} className="flex items-start gap-3 bg-white/[0.03] rounded-xl p-3 border border-white/[0.05]">
              <span className="text-xs font-bold text-violet-400 shrink-0 mt-0.5">#{i + 1}</span>
              <p className="text-sm text-zinc-300 leading-relaxed flex-1">{idea}</p>
              <CopyButton text={idea} />
            </div>
          ))}
        </div>
      </Section>

    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function SeoJobPage() {
  const { user, loading: authLoading } = useRequireAuth()
  const router = useRouter()
  const { id } = router.query

  const { data: job, error } = useSWR<SeoJob>(
    user && id ? `seo-${id}` : null,
    () => seo.get(id as string),
    {
      refreshInterval: (job) => {
        if (!job) return 3000
        if (job.status === 'done' || job.status === 'failed') return 0
        return 3000
      },
    }
  )

  if (authLoading || !user) {
    return (
      <div className="flex justify-center items-center h-[calc(100vh-4rem)]">
        <div className="w-8 h-8 rounded-full border-2 border-violet-500 border-t-transparent animate-spin" />
      </div>
    )
  }

  const isProcessing = !job || job.status === 'queued' || job.status === 'processing_seo'

  return (
    <div className="max-w-3xl mx-auto px-4 py-10">

      {/* Back + header */}
      <div className="flex items-start gap-4 mb-8">
        <Link
          href="/seo"
          className="flex items-center gap-1.5 text-zinc-500 hover:text-white transition-colors text-sm mt-0.5 shrink-0"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          Back
        </Link>
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-white tracking-tight leading-snug">
            {job?.topic ?? 'Loading…'}
          </h1>
          {job && (
            <p className="text-xs text-zinc-600 mt-1">
              {new Date(job.queued_at).toLocaleString()}
            </p>
          )}
        </div>
      </div>

      {/* Loading */}
      {!job && !error && (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 rounded-full border-2 border-violet-500 border-t-transparent animate-spin" />
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="bg-red-500/10 border border-red-500/20 text-red-400 rounded-2xl p-4 text-sm">
          {error.message}
        </div>
      )}

      {/* Failed */}
      {job?.status === 'failed' && (
        <div className="bg-red-500/10 border border-red-500/20 rounded-2xl p-5">
          <p className="text-red-300 font-semibold text-sm mb-1">Generation failed</p>
          <p className="text-red-400/70 text-xs">{job.error_message ?? 'Unknown error'}</p>
          <Link href="/seo" className="inline-block mt-4 text-xs text-violet-400 hover:text-violet-300 transition-colors">
            ← Try again
          </Link>
        </div>
      )}

      {/* Processing */}
      {job && isProcessing && job.status !== 'failed' && (
        <ProcessingState status={job.status} />
      )}

      {/* Results */}
      {job?.status === 'done' && job.result && (
        <Results result={job.result} topic={job.topic} />
      )}

    </div>
  )
}
