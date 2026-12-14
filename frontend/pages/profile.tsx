import { useState } from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import { motion } from 'motion/react'
import { User, Zap, Globe, LayoutDashboard } from 'lucide-react'
import { useRequireAuth } from '@/contexts/AuthContext'
import { useToast } from '@/contexts/ToastContext'
import { auth, jobs } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import SEO from '@/components/SEO'
import { cn } from '@/lib/utils'

function SkeletonCard({ h = 'h-36' }: { h?: string }) {
  return <div className={cn(h, 'rounded-2xl bg-zinc-900/50 border border-white/[0.07] animate-pulse')} />
}

export default function Profile() {
  const { user: authUser, loading: authLoading } = useRequireAuth()
  const { showToast } = useToast()

  const { data: profile, mutate } = useSWR(authUser ? 'profile' : null, auth.me)
  const { data: usage } = useSWR(authUser ? 'usage-today' : null, jobs.usageToday)

  const [webhookUrl, setWebhookUrl] = useState<string>('')
  const [saving, setSaving] = useState(false)
  const [initialized, setInitialized] = useState(false)

  if (profile && !initialized) {
    setWebhookUrl(profile.webhook_url ?? '')
    setInitialized(true)
  }

  if (authLoading || !authUser) {
    return (
      <div className="max-w-2xl mx-auto px-6 py-12 flex flex-col gap-5">
        <SkeletonCard h="h-8" />
        <SkeletonCard h="h-28" />
        <SkeletonCard h="h-28" />
        <SkeletonCard h="h-52" />
      </div>
    )
  }

  const email = profile?.email ?? authUser.email
  const initial = email[0].toUpperCase()

  const usedCount = usage?.used ?? 0
  const limitCount = usage?.limit ?? 0
  const usedPct = limitCount > 0 ? Math.min(100, Math.round((usedCount / limitCount) * 100)) : 0
  const atLimit = usage ? usedCount >= limitCount : false

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    try {
      await auth.updateProfile(webhookUrl.trim() || null)
      await mutate()
      showToast('Settings saved', 'success')
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to save', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <SEO title="Profile" noIndex />

      <div className="max-w-2xl mx-auto px-6 py-12">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="mb-10"
        >
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs text-zinc-500 hover:text-white transition-colors mb-6"
          >
            <LayoutDashboard className="w-3.5 h-3.5" />
            Dashboard
          </Link>
          <p className="text-xs font-bold text-violet-400 uppercase tracking-[0.18em] mb-2">Settings</p>
          <h1 className="text-3xl font-extrabold text-white tracking-tight">Profile</h1>
        </motion.div>

        <div className="flex flex-col gap-5">

          {/* Account card */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.06 }}
            className="rounded-2xl border border-white/[0.07] bg-zinc-900/50 p-6"
          >
            <div className="flex items-center gap-2 mb-5">
              <User className="w-3.5 h-3.5 text-zinc-500" />
              <p className="text-xs font-semibold text-zinc-500 uppercase tracking-[0.12em]">Account</p>
            </div>

            <div className="flex items-center gap-4">
              {/* Avatar */}
              <div className="w-14 h-14 rounded-2xl bg-violet-600/20 border border-violet-500/20 flex items-center justify-center shrink-0">
                <span className="text-2xl font-bold text-violet-400">{initial}</span>
              </div>

              {/* Info */}
              <div className="flex-1 min-w-0">
                <p className="text-base font-semibold text-white truncate">{email}</p>
              </div>
            </div>
          </motion.div>

          {/* Usage card */}
          {usage && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.1 }}
              className="rounded-2xl border border-white/[0.07] bg-zinc-900/50 p-6"
            >
              <div className="flex items-center gap-2 mb-5">
                <Zap className="w-3.5 h-3.5 text-zinc-500" />
                <p className="text-xs font-semibold text-zinc-500 uppercase tracking-[0.12em]">Usage Today</p>
              </div>

              <div className="flex items-end justify-between mb-3">
                <div>
                  <span className="text-3xl font-bold text-white tabular-nums">{usedCount}</span>
                  <span className="text-zinc-500 text-sm ml-1.5">/ {limitCount} videos</span>
                </div>
                <span className={cn('text-xs font-medium', atLimit ? 'text-amber-400' : 'text-zinc-500')}>
                  {atLimit
                    ? 'Daily limit reached'
                    : `${limitCount - usedCount} remaining`}
                </span>
              </div>

              {/* Progress bar */}
              <div className="h-2 rounded-full bg-zinc-800 overflow-hidden mb-3">
                <div
                  className={cn(
                    'h-full rounded-full transition-all duration-700',
                    atLimit ? 'bg-amber-500' : 'bg-violet-500'
                  )}
                  style={{ width: `${usedPct}%` }}
                />
              </div>

              <p className="text-xs text-zinc-600">Resets daily. The limit is set by the server admin.</p>
            </motion.div>
          )}

          {/* Webhook card */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.14 }}
            className="rounded-2xl border border-white/[0.07] bg-zinc-900/50 p-6"
          >
            <div className="flex items-center gap-2 mb-1">
              <Globe className="w-3.5 h-3.5 text-zinc-500" />
              <p className="text-xs font-semibold text-zinc-500 uppercase tracking-[0.12em]">Webhook Notifications</p>
            </div>
            <p className="text-xs text-zinc-600 mb-6 mt-1">
              We POST a JSON payload to this URL when a job completes or fails. Leave blank to disable.
            </p>

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label htmlFor="webhook" className="block text-xs font-medium text-zinc-400 mb-2">
                  Webhook URL
                </label>
                <Input
                  id="webhook"
                  type="url"
                  placeholder="https://your-server.com/webhook"
                  value={webhookUrl}
                  onChange={e => setWebhookUrl(e.target.value)}
                />
              </div>
              <Button type="submit" disabled={saving} size="sm">
                {saving ? 'Saving...' : 'Save settings'}
              </Button>
            </form>

            {/* Payload preview */}
            <div className="mt-6 rounded-xl bg-zinc-950 border border-white/[0.05] p-4 overflow-x-auto">
              <p className="text-[10px] font-semibold text-zinc-600 uppercase tracking-wider mb-3">
                Example payload
              </p>
              <pre className="text-xs text-zinc-400 font-mono leading-relaxed whitespace-pre">{`{
  "event":        "job.completed",
  "job_id":       "abc123",
  "topic":        "The future of AI",
  "status":       "done",
  "youtube_url":  "https://youtube.com/watch?v=...",
  "download_url": "http://localhost:8000/jobs/abc123/download"
}`}</pre>
            </div>
          </motion.div>

        </div>
      </div>
    </>
  )
}
