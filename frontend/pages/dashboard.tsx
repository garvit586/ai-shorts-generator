import Link from 'next/link'
import { useRouter } from 'next/router'
import useSWR from 'swr'
import {
  LayoutDashboard, Plus, Scissors, FileText, Search, User,
  Video, CheckCircle2, Loader2, AlertCircle, TrendingUp,
} from 'lucide-react'
import { useRequireAuth } from '@/contexts/AuthContext'
import { jobs, Job } from '@/lib/api'
import JobCard from '@/components/JobCard'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

const NAV_ITEMS = [
  { href: '/dashboard', label: 'Dashboard',    icon: LayoutDashboard },
  { href: '/create',    label: 'Create Video', icon: Plus },
  { href: '/shorts',    label: 'Viral Shorts', icon: Scissors },
  { href: '/article',  label: 'Blog → Video', icon: FileText },
  { href: '/seo',      label: 'SEO Generator', icon: Search },
  { href: '/profile',  label: 'Profile',       icon: User },
]

function isInProgress(status: string) {
  return status.startsWith('processing_') || status === 'queued'
}

export default function Dashboard() {
  const { user, loading: authLoading } = useRequireAuth()
  const router = useRouter()

  const { data, error, isLoading } = useSWR<Job[]>(
    user ? 'jobs-list' : null,
    jobs.list,
    { refreshInterval: 8000 }
  )

  const { data: usage } = useSWR(
    user ? 'usage-today' : null,
    jobs.usageToday,
    { refreshInterval: 30000 }
  )

  if (authLoading || !user) {
    return (
      <div className="flex justify-center items-center h-[calc(100vh-3.5rem)]">
        <div className="w-8 h-8 rounded-full border-2 border-violet-500 border-t-transparent animate-spin" />
      </div>
    )
  }

  const usedToday  = usage?.used  ?? 0
  const dailyLimit = usage?.limit ?? 3
  const usagePct   = Math.min((usedToday / dailyLimit) * 100, 100)
  const isActive   = (path: string) => router.pathname === path

  const totalJobs    = data?.length ?? 0
  const doneJobs     = data?.filter(j => j.status === 'done').length ?? 0
  const activeJobs   = data?.filter(j => isInProgress(j.status)).length ?? 0
  const failedJobs   = data?.filter(j => j.status === 'failed').length ?? 0

  return (
    <div className="flex min-h-[calc(100vh-3.5rem)]">

      {/* Sidebar */}
      <aside className="hidden md:flex flex-col w-56 shrink-0 border-r border-border sticky top-14 self-start h-[calc(100vh-3.5rem)]">
        <nav className="flex flex-col gap-0.5 p-3 flex-1">
          <p className="text-[10px] font-semibold text-zinc-600 uppercase tracking-[0.15em] px-3 mb-3 mt-1">Menu</p>
          {NAV_ITEMS.map(item => {
            const active = isActive(item.href)
            const Icon = item.icon
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150',
                  active
                    ? 'bg-violet-600/15 text-violet-300 border border-violet-500/20'
                    : 'text-zinc-400 hover:text-white hover:bg-white/[0.05]'
                )}
              >
                <Icon className={cn('w-4 h-4 shrink-0', active ? 'text-violet-400' : 'text-zinc-500')} strokeWidth={1.75} />
                {item.label}
              </Link>
            )
          })}
        </nav>

        {/* User card */}
        <div className="p-3 border-t border-border">
          <div className="flex items-center gap-3 px-2 py-2">
            <div className="w-8 h-8 rounded-full bg-violet-600/20 border border-violet-500/20 flex items-center justify-center shrink-0">
              <span className="text-xs font-bold text-violet-400">{user.email[0].toUpperCase()}</span>
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-white truncate">{user.email}</p>
            </div>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1 min-w-0 px-5 md:px-8 py-7">

        {/* Header */}
        <div className="flex items-start justify-between mb-7 gap-4">
          <div>
            <h1 className="text-2xl font-bold text-white tracking-tight">Your Videos</h1>
            <p className="text-sm text-muted-foreground mt-0.5">{totalJobs} total generated</p>
          </div>
          <Button asChild size="sm" className="shrink-0 gap-2">
            <Link href="/create">
              <Plus className="w-4 h-4" />
              New Video
            </Link>
          </Button>
        </div>

        {/* Stat cards */}
        {data && data.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
            {[
              { label: 'Total', value: totalJobs,  icon: Video,         color: 'text-zinc-400', bg: 'bg-white/[0.03]' },
              { label: 'Done',  value: doneJobs,   icon: CheckCircle2,  color: 'text-emerald-400', bg: 'bg-emerald-500/5' },
              { label: 'Active',value: activeJobs, icon: Loader2,       color: 'text-violet-400', bg: 'bg-violet-500/5' },
              { label: 'Failed',value: failedJobs, icon: AlertCircle,   color: 'text-red-400',  bg: 'bg-red-500/5' },
            ].map(stat => {
              const Icon = stat.icon
              return (
                <div key={stat.label} className={cn('rounded-2xl border border-border p-4 flex items-center gap-3', stat.bg)}>
                  <Icon className={cn('w-4 h-4 shrink-0', stat.color)} strokeWidth={1.75} />
                  <div>
                    <p className="text-lg font-bold text-white leading-none">{stat.value}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{stat.label}</p>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* Usage meter */}
        {usage && (
          <div className="bg-white/[0.02] border border-border rounded-2xl px-5 py-4 mb-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <TrendingUp className="w-4 h-4 text-zinc-500 shrink-0" strokeWidth={1.75} />
              <div>
                <p className="text-sm font-medium text-white">Today&apos;s usage</p>
                <p className="text-xs text-muted-foreground mt-0.5">Daily limit set by the server admin</p>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <div className="w-28 hidden sm:block">
                <div className="h-1.5 bg-white/[0.06] rounded-full overflow-hidden">
                  <div
                    className={cn(
                      'h-full rounded-full transition-all duration-500',
                      usedToday >= dailyLimit ? 'bg-red-500' : 'bg-violet-500'
                    )}
                    style={{ width: `${usagePct}%` }}
                  />
                </div>
              </div>
              <span className={cn('text-sm font-bold tabular-nums', usedToday >= dailyLimit ? 'text-red-400' : 'text-white')}>
                {usedToday} / {dailyLimit}
              </span>
              <span className={cn(
                'text-xs px-2.5 py-1 rounded-full font-medium border',
                usedToday >= dailyLimit
                  ? 'bg-red-500/10 border-red-500/20 text-red-400'
                  : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
              )}>
                {usedToday >= dailyLimit ? 'Limit reached' : `${dailyLimit - usedToday} left`}
              </span>
            </div>
          </div>
        )}

        {/* Loading skeletons */}
        {isLoading && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="bg-card border border-border rounded-2xl overflow-hidden">
                <Skeleton className="h-40 rounded-none" />
                <div className="p-4 flex flex-col gap-3">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                  <Skeleton className="h-1.5 w-full rounded-full" />
                  <Skeleton className="h-3 w-1/3" />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="bg-red-500/10 border border-red-500/20 text-red-400 rounded-2xl p-4 text-sm flex items-center gap-3">
            <AlertCircle className="w-4 h-4 shrink-0" />
            Failed to load videos: {error.message}
          </div>
        )}

        {/* Empty state */}
        {data && data.length === 0 && (
          <div className="flex flex-col items-center justify-center py-28 text-center animate-fade-in">
            <div className="w-16 h-16 rounded-2xl bg-violet-600/10 border border-violet-500/15 flex items-center justify-center mb-6">
              <Video className="w-8 h-8 text-violet-400" strokeWidth={1.5} />
            </div>
            <p className="text-lg font-semibold text-white mb-2">No videos yet</p>
            <p className="text-sm text-muted-foreground mb-7 max-w-xs">
              Generate your first YouTube Short in under 5 minutes — no creative skills required.
            </p>
            <Button asChild>
              <Link href="/create">Create your first video →</Link>
            </Button>
          </div>
        )}

        {/* Job grid */}
        {data && data.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 animate-fade-in">
            {data.map(job => (
              <JobCard key={job.id} initialJob={job} />
            ))}
          </div>
        )}

      </div>
    </div>
  )
}
