import { useState, FormEvent } from 'react'
import { useRouter } from 'next/router'
import { Sparkles, AlertTriangle, Check, Smartphone, Monitor, Square, Loader2, Youtube } from 'lucide-react'
import { useRequireAuth } from '@/contexts/AuthContext'
import { useToast } from '@/contexts/ToastContext'
import { jobs } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'

// ── Data ──────────────────────────────────────────────────────────────────────

const LANGUAGES = [
  { value: 'en', label: 'English' },
  { value: 'hi', label: 'Hindi' },
  { value: 'es', label: 'Spanish' },
  { value: 'fr', label: 'French' },
  { value: 'de', label: 'German' },
  { value: 'pt', label: 'Portuguese' },
]

const VOICES: Record<string, { value: string; label: string }[]> = {
  en: [
    { value: 'en-IN-PrabhatNeural', label: 'Prabhat (Indian English, Male)' },
    { value: 'en-US-GuyNeural',     label: 'Guy (US, Male)' },
    { value: 'en-US-JennyNeural',   label: 'Jenny (US, Female)' },
    { value: 'en-GB-RyanNeural',    label: 'Ryan (British, Male)' },
  ],
  hi: [
    { value: 'hi-IN-MadhurNeural', label: 'Madhur (Male)' },
    { value: 'hi-IN-SwaraNeural',  label: 'Swara (Female)' },
  ],
  es: [{ value: 'es-ES-AlvaroNeural',  label: 'Alvaro (Male)' }],
  fr: [{ value: 'fr-FR-HenriNeural',   label: 'Henri (Male)' }],
  de: [{ value: 'de-DE-ConradNeural',  label: 'Conrad (Male)' }],
  pt: [{ value: 'pt-BR-AntonioNeural', label: 'Antonio (Male)' }],
}

const VIDEO_STYLES = [
  { value: 'cinematic',   label: 'Cinematic',   desc: 'Dramatic, high-production storytelling', emoji: '🎬' },
  { value: 'documentary', label: 'Documentary', desc: 'Factual, authoritative, informative',     emoji: '🎥' },
  { value: 'minimal',     label: 'Minimal',     desc: 'Calm, clean, conversational',             emoji: '✨' },
  { value: 'energetic',   label: 'Energetic',   desc: 'Bold, fast-paced, high energy',           emoji: '⚡' },
]

const ASPECT_RATIOS = [
  { value: '9:16', label: '9:16', sublabel: 'Short', Icon: Smartphone, available: true },
  { value: '16:9', label: '16:9', sublabel: 'Landscape', Icon: Monitor, available: false },
  { value: '1:1',  label: '1:1',  sublabel: 'Square',    Icon: Square,  available: false },
]

const EXAMPLE_TOPICS = [
  'How AI is replacing jobs in 2025',
  "Warren Buffett's biggest secret",
  'Why you should wake up at 5am',
  'The most dangerous animal on Earth',
]

// ── Sub-components ────────────────────────────────────────────────────────────

function StepLabel({ step, children }: { step: number; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 mb-4">
      <span className="w-6 h-6 rounded-full bg-violet-500/15 border border-violet-500/25 text-violet-400 text-xs font-bold flex items-center justify-center shrink-0">
        {step}
      </span>
      <span className="text-sm font-semibold text-white">{children}</span>
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function Create() {
  const { user, loading } = useRequireAuth()
  const { showToast } = useToast()
  const router = useRouter()

  const [topic, setTopic]                 = useState('')
  const [language, setLanguage]           = useState('en')
  const [voice, setVoice]                 = useState('en-IN-PrabhatNeural')
  const [aspectRatio, setAspectRatio]     = useState('9:16')
  const [videoStyle, setVideoStyle]       = useState('cinematic')
  const [youtubeUpload, setYoutubeUpload] = useState(false)
  const [submitting, setSubmitting]       = useState(false)
  const [error, setError]                 = useState('')

  if (loading || !user) {
    return (
      <div className="flex justify-center items-center h-[calc(100vh-3.5rem)]">
        <div className="w-8 h-8 rounded-full border-2 border-violet-500 border-t-transparent animate-spin" />
      </div>
    )
  }

  function handleLanguageChange(lang: string) {
    setLanguage(lang)
    const voices = VOICES[lang]
    if (voices?.length) setVoice(voices[0].value)
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!topic.trim()) return
    setError('')
    setSubmitting(true)
    try {
      const result = await jobs.create({
        topic: topic.trim(),
        content_mode: 'custom',
        language,
        voice,
        youtube_upload: youtubeUpload,
        aspect_ratio: aspectRatio,
        video_style: videoStyle,
      })
      showToast('Video queued! Tracking progress...', 'success')
      router.push(`/jobs/${result.job_id}`)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
      setSubmitting(false)
    }
  }

  return (
    <div className="max-w-2xl mx-auto px-5 py-10">

      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-1">
          <div className="w-8 h-8 rounded-xl bg-violet-600/15 border border-violet-500/20 flex items-center justify-center">
            <Sparkles className="w-4 h-4 text-violet-400" strokeWidth={1.75} />
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Create a new video</h1>
        </div>
        <p className="text-sm text-muted-foreground mt-1.5 ml-11">
          Enter any topic and our AI generates a complete YouTube Short.
        </p>
      </div>

      {/* Form card */}
      <div className="bg-card border border-border rounded-2xl overflow-hidden">
        <div className="h-px bg-gradient-to-r from-transparent via-violet-500/40 to-transparent" />

        <form onSubmit={handleSubmit} className="p-6 sm:p-8 flex flex-col gap-8">

          {/* ── Topic ──────────────────────────────────────────────────────── */}
          <div>
            <StepLabel step={1}>Topic</StepLabel>
            <Textarea
              value={topic}
              onChange={e => setTopic(e.target.value)}
              required
              rows={3}
              placeholder="e.g. How AI is changing the music industry"
              className="mb-3"
            />
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {EXAMPLE_TOPICS.map(t => (
                  <button
                    key={t} type="button"
                    onClick={() => setTopic(t)}
                    className="text-xs bg-white/[0.03] border border-white/[0.07] text-zinc-500 px-3 py-1 rounded-full hover:bg-violet-500/10 hover:text-violet-400 hover:border-violet-500/20 transition-all duration-150"
                  >
                    {t}
                  </button>
                ))}
              </div>
              <span className={cn('text-xs shrink-0 tabular-nums mt-1', topic.length > 200 ? 'text-red-400' : 'text-zinc-700')}>
                {topic.length}
              </span>
            </div>
          </div>

          {/* ── Video Style ─────────────────────────────────────────────────── */}
          <div>
            <StepLabel step={2}>Video Style</StepLabel>
            <div className="grid grid-cols-2 gap-3">
              {VIDEO_STYLES.map(s => {
                const selected = videoStyle === s.value
                return (
                  <button
                    key={s.value}
                    type="button"
                    onClick={() => setVideoStyle(s.value)}
                    className={cn(
                      'relative flex items-start gap-3 rounded-xl border p-4 text-left transition-all duration-200',
                      selected
                        ? 'border-violet-500/40 bg-violet-600/10 shadow-sm shadow-violet-500/10'
                        : 'border-border bg-white/[0.02] hover:border-white/[0.14] hover:bg-white/[0.04]'
                    )}
                  >
                    <span className="text-xl shrink-0 mt-0.5">{s.emoji}</span>
                    <div className="min-w-0">
                      <p className={cn('text-sm font-semibold', selected ? 'text-violet-300' : 'text-white')}>
                        {s.label}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{s.desc}</p>
                    </div>
                    {selected && (
                      <span className="absolute top-2.5 right-2.5 w-4 h-4 bg-violet-500 rounded-full flex items-center justify-center shrink-0">
                        <Check className="w-2.5 h-2.5 text-white" strokeWidth={3} />
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          </div>

          {/* ── Aspect Ratio ────────────────────────────────────────────────── */}
          <div>
            <StepLabel step={3}>Aspect Ratio</StepLabel>
            <div className="grid grid-cols-3 gap-3">
              {ASPECT_RATIOS.map(r => {
                const selected = aspectRatio === r.value
                const Icon = r.Icon
                return (
                  <button
                    key={r.value}
                    type="button"
                    disabled={!r.available}
                    onClick={() => r.available && setAspectRatio(r.value)}
                    className={cn(
                      'relative flex flex-col items-center gap-2 rounded-xl border p-4 transition-all duration-200',
                      !r.available
                        ? 'border-border bg-white/[0.01] opacity-40 cursor-not-allowed'
                        : selected
                          ? 'border-violet-500/40 bg-violet-600/10'
                          : 'border-border bg-white/[0.02] hover:border-white/[0.14] hover:bg-white/[0.04]'
                    )}
                  >
                    <Icon className={cn('w-5 h-5', selected ? 'text-violet-400' : 'text-zinc-500')} strokeWidth={1.5} />
                    <div className="text-center">
                      <p className={cn('text-sm font-semibold', selected ? 'text-violet-300' : 'text-white')}>
                        {r.label}
                      </p>
                      <p className="text-xs text-muted-foreground">{r.sublabel}</p>
                    </div>
                    {!r.available && (
                      <span className="absolute top-2 right-2 text-[9px] bg-zinc-800 text-zinc-500 px-1.5 py-0.5 rounded-full font-semibold border border-border">
                        Soon
                      </span>
                    )}
                    {selected && (
                      <span className="absolute top-2 right-2 w-4 h-4 bg-violet-500 rounded-full flex items-center justify-center">
                        <Check className="w-2.5 h-2.5 text-white" strokeWidth={3} />
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          </div>

          {/* ── Language & Voice ────────────────────────────────────────────── */}
          <div>
            <StepLabel step={4}>Language &amp; Voice</StepLabel>
            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-2">
                <Label>Language</Label>
                <Select value={language} onValueChange={handleLanguageChange}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LANGUAGES.map(l => (
                      <SelectItem key={l.value} value={l.value}>{l.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-2">
                <Label>Voice</Label>
                <Select value={voice} onValueChange={setVoice}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(VOICES[language] || VOICES['en']).map(v => (
                      <SelectItem key={v.value} value={v.value}>{v.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {/* ── YouTube Upload ───────────────────────────────────────────────── */}
          <div className="flex items-center justify-between bg-white/[0.02] rounded-xl px-5 py-4 border border-border">
            <div className="flex items-center gap-3">
              <Youtube className="w-4 h-4 text-zinc-500 shrink-0" strokeWidth={1.75} />
              <div>
                <p className="text-sm font-semibold text-white">Auto-upload to YouTube</p>
                <p className="text-xs text-muted-foreground mt-0.5">Requires client_secrets.json on the server</p>
              </div>
            </div>
            <Switch
              checked={youtubeUpload}
              onCheckedChange={setYoutubeUpload}
            />
          </div>

          {/* ── Error ───────────────────────────────────────────────────────── */}
          {error && (
            <div className="flex items-center gap-3 text-sm text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {error}
            </div>
          )}

          {/* ── Submit ──────────────────────────────────────────────────────── */}
          <div className="flex gap-3 pt-1">
            <Button
              type="submit"
              disabled={submitting || !topic.trim()}
              className="flex-1 h-12 text-base gap-2"
            >
              {submitting
                ? <><Loader2 className="w-4 h-4 animate-spin" />Generating video...</>
                : <><Sparkles className="w-4 h-4" />Generate video</>
              }
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => router.push('/dashboard')}
              className="h-12 px-6"
            >
              Cancel
            </Button>
          </div>

          <p className="text-xs text-muted-foreground text-center -mt-3">
            Generation takes 3–8 minutes. You can close this page and check your dashboard.
          </p>

        </form>
      </div>
    </div>
  )
}
