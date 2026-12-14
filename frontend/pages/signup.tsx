import { useState, FormEvent } from 'react'
import Link from 'next/link'
import { Video, AlertTriangle, Loader2, Check } from 'lucide-react'
import { motion } from 'motion/react'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/contexts/ToastContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export default function Signup() {
  const { signup } = useAuth()
  const { showToast } = useToast()
  const [email, setEmail]       = useState('')
  const [password, setPassword] = useState('')
  const [error, setError]       = useState('')
  const [loading, setLoading]   = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (password.length < 8) {
      setError('Password must be at least 8 characters')
      return
    }
    setLoading(true)
    try {
      await signup(email, password)
      showToast('Account created! Welcome to Veelora.', 'success')
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Signup failed'
      setError(msg)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="relative min-h-[calc(100vh-3.5rem)] flex items-center justify-center px-4 overflow-hidden">

      {/* Background glow */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[400px] bg-violet-600/8 rounded-full blur-[100px]" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: 'easeOut' }}
        className="relative z-10 w-full max-w-sm"
      >

        {/* Logo */}
        <div className="flex justify-center mb-8">
          <Link href="/" className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-violet-600 flex items-center justify-center shadow-lg shadow-violet-500/30">
              <Video className="w-5 h-5 text-white" strokeWidth={2} />
            </div>
            <span className="text-lg font-bold text-white">Veelora</span>
          </Link>
        </div>

        {/* Card */}
        <div className="bg-white/[0.03] border border-white/[0.07] rounded-3xl p-8 sm:p-10 backdrop-blur-sm">
          <div className="text-center mb-8">
            <h1 className="text-2xl font-bold text-white tracking-tight mb-2">Create your account</h1>
            <p className="text-sm text-zinc-500">Accounts are stored on this server only</p>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="signup-email" className="text-xs font-medium text-zinc-400">Email address</Label>
              <Input
                id="signup-email"
                type="email"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                className="bg-[#232329] border-white/[0.1] text-white rounded-xl px-4 py-3 text-sm focus:ring-violet-500 placeholder:text-zinc-600"
                placeholder="you@example.com"
                autoComplete="email"
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="signup-password" className="text-xs font-medium text-zinc-400">Password</Label>
              <Input
                id="signup-password"
                type="password"
                required
                value={password}
                onChange={e => setPassword(e.target.value)}
                className="bg-[#232329] border-white/[0.1] text-white rounded-xl px-4 py-3 text-sm focus:ring-violet-500 placeholder:text-zinc-600"
                placeholder="Min 8 characters"
                autoComplete="new-password"
              />
              {password.length > 0 && password.length < 8 && (
                <div className="flex items-center gap-2 mt-1">
                  <div className="flex-1 h-1 bg-white/[0.06] rounded-full overflow-hidden">
                    <motion.div
                      className="h-full bg-amber-500 rounded-full"
                      animate={{ width: `${(password.length / 8) * 100}%` }}
                      transition={{ duration: 0.2 }}
                    />
                  </div>
                  <p className="text-xs text-amber-400 shrink-0">
                    {8 - password.length} more {8 - password.length !== 1 ? 'chars' : 'char'}
                  </p>
                </div>
              )}
            </div>

            {error && (
              <div className="flex items-center gap-2.5 text-sm text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                {error}
              </div>
            )}

            <Button
              type="submit"
              disabled={loading}
              className="w-full mt-1 shadow-lg shadow-violet-500/20"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
              {loading ? 'Creating account...' : 'Create account →'}
            </Button>
          </form>

          {/* Perks */}
          <div className="flex items-center justify-center gap-4 mt-5 flex-wrap">
            {['Open source', 'Self-hosted', 'Your own API keys'].map(perk => (
              <span key={perk} className="flex items-center gap-1.5 text-[11px] text-zinc-600">
                <Check className="w-3 h-3 text-emerald-500" strokeWidth={2.5} />
                {perk}
              </span>
            ))}
          </div>

          <p className="text-sm text-center text-zinc-500 mt-5">
            Already have an account?{' '}
            <Link href="/login" className="text-violet-400 font-medium hover:text-violet-300 transition-colors">
              Log in
            </Link>
          </p>
        </div>

      </motion.div>
    </div>
  )
}
