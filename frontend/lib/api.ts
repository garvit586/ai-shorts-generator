const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'

function getToken(): string | null {
  if (typeof window === 'undefined') return null
  return localStorage.getItem('token')
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken()
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  })

  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }))
    throw new Error(err.detail || `HTTP ${res.status}`)
  }

  return res.json()
}

// ── Auth ──────────────────────────────────────────────────────────────────────

export interface AuthResponse {
  token: string
  user_id: string
  email: string
  tier: string
}

export const auth = {
  signup: (email: string, password: string) =>
    request<AuthResponse>('/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  login: (email: string, password: string) =>
    request<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  me: () => request<{ user_id: string; email: string; tier: string; webhook_url: string | null }>('/auth/me'),

  updateProfile: (webhook_url: string | null) =>
    request<{ user_id: string; email: string; tier: string; webhook_url: string | null }>('/auth/me', {
      method: 'PATCH',
      body: JSON.stringify({ webhook_url }),
    }),
}

// ── Jobs ──────────────────────────────────────────────────────────────────────

export interface Job {
  id: string
  topic: string
  status: string
  content_mode: string
  language: string
  voice: string
  youtube_upload: boolean
  aspect_ratio: string
  video_style: string
  queued_at: string
  started_at: string | null
  finished_at: string | null
  youtube_url: string | null
  retry_count: number
  error_message: string | null
  queue_position: number | null
  estimated_wait_seconds: number | null
}

export interface CreateJobPayload {
  topic: string
  content_mode?: string
  language?: string
  voice?: string
  youtube_upload?: boolean
  aspect_ratio?: string
  video_style?: string
}

export const jobs = {
  create: (payload: CreateJobPayload) =>
    request<{ job_id: string; status: string; queue_position: number; message: string }>('/jobs', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  list: () => request<Job[]>('/jobs'),

  get: (id: string) => request<Job>(`/jobs/${id}`),

  downloadUrl: (id: string) => {
    const token = getToken()
    return `${API_BASE}/jobs/${id}/download${token ? `?token=${encodeURIComponent(token)}` : ''}`
  },

  thumbnailUrl: (id: string) => {
    const token = getToken()
    return `${API_BASE}/jobs/${id}/thumbnail${token ? `?token=${encodeURIComponent(token)}` : ''}`
  },

  assetUrl: (id: string, type: 'script' | 'audio' | 'images') => {
    const token = getToken()
    return `${API_BASE}/jobs/${id}/assets/${type}${token ? `?token=${encodeURIComponent(token)}` : ''}`
  },

  retry: (id: string) =>
    request<{ job_id: string; status: string; queue_position: number; message: string }>(`/jobs/${id}/retry`, {
      method: 'POST',
    }),

  usageToday: () =>
    request<{ used: number; limit: number; tier: string }>('/jobs/usage/today'),
}

// ── Viral Shorts ──────────────────────────────────────────────────────────────

export interface ShortClip {
  index: number
  filename: string
  title: string
  hook_text: string
  hashtags: string[]
  start_sec: number
  end_sec: number
  duration: number
  reason: string
}

export interface ShortsJob {
  id: string
  topic: string
  source_url: string | null
  status: string
  clip_count: number
  queued_at: string
  started_at: string | null
  finished_at: string | null
  error_message: string | null
  queue_position: number | null
  video_title: string | null
  clips: ShortClip[]
}

export interface CreateShortsPayload {
  url: string
  clip_count?: number
  max_clip_dur?: number
  caption_style?: string
}

export const shortsApi = {
  create: (payload: CreateShortsPayload) =>
    request<{ job_id: string; status: string; queue_position: number }>('/shorts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  list: () => request<ShortsJob[]>('/shorts'),

  get: (id: string) => request<ShortsJob>(`/shorts/${id}`),

  clipUrl: (id: string, index: number) => {
    const token = getToken()
    return `${API_BASE}/shorts/${id}/clip/${index}${token ? `?token=${encodeURIComponent(token)}` : ''}`
  },
}

// ── Article Video ─────────────────────────────────────────────────────────────

export interface ArticleJob {
  id: string
  topic: string
  source_url: string | null
  status: string
  language: string
  voice: string
  aspect_ratio: string
  video_style: string
  queued_at: string
  started_at: string | null
  finished_at: string | null
  error_message: string | null
  queue_position: number | null
  youtube_url: string | null
}

export interface CreateArticlePayload {
  url: string
  language?: string
  voice?: string
  aspect_ratio?: string
  video_style?: string
}

export const article = {
  create: (payload: CreateArticlePayload) =>
    request<{ job_id: string; status: string; queue_position: number }>('/article-video', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  list: () => request<ArticleJob[]>('/article-video'),

  get: (id: string) => request<ArticleJob>(`/article-video/${id}`),
}

// ── SEO ───────────────────────────────────────────────────────────────────────

export interface SeoResult {
  titles: string[]
  description: string
  tags: string[]
  hashtags: string[]
  chapters: string[]
  pinned_comment: string
  thumbnail_ideas: string[]
  keywords: string[]
  ctr_tips: string[]
}

export interface SeoJob {
  id: string
  topic: string
  status: string
  queued_at: string
  started_at: string | null
  finished_at: string | null
  error_message: string | null
  queue_position: number | null
  result: SeoResult | null
}

export const seo = {
  create: (topic: string) =>
    request<{ job_id: string; status: string; queue_position: number }>('/seo', {
      method: 'POST',
      body: JSON.stringify({ topic }),
    }),

  list: () => request<SeoJob[]>('/seo'),

  get: (id: string) => request<SeoJob>(`/seo/${id}`),
}

// ── Health ────────────────────────────────────────────────────────────────────

export const health = () =>
  request<{ status: string; queue_depth: number; active_jobs: number }>('/health')
