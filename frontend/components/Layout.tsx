import Link from 'next/link'
import Head from 'next/head'
import Image from 'next/image'
import { useRouter } from 'next/router'
import { useState, ReactNode } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { Plus, User, LogOut, Menu, X, ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

const NOINDEX_PREFIXES = ['/dashboard', '/create', '/jobs', '/shorts', '/profile', '/login', '/signup', '/forgot-password', '/reset-password']

export default function Layout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth()
  const router = useRouter()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const isActive = (path: string) => router.pathname === path
  const noIndex = NOINDEX_PREFIXES.some(p => router.pathname === p || router.pathname.startsWith(p + '/'))

  const guestLinks = [
    { href: '/#how-it-works', label: 'How it works' },
    { href: '/#faq',          label: 'FAQ' },
  ]

  const authLinks = [
    { href: '/dashboard', label: 'Dashboard' },
    { href: '/shorts', label: 'Shorts' },
  ]

  const navLinks = user ? authLinks : guestLinks

  const mobileLinks = [
    { href: '/dashboard', label: 'Dashboard' },
    { href: '/create', label: 'Create Video' },
    { href: '/shorts', label: 'Viral Shorts' },
    { href: '/profile', label: 'Profile & Settings' },
  ]

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {noIndex && (
        <Head><meta name="robots" content="noindex,nofollow" /></Head>
      )}

      {/* Navbar */}
      <nav className="fixed top-0 left-0 right-0 z-50 bg-background/80 backdrop-blur-xl border-b border-border h-14">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-full flex items-center justify-between">

          {/* Logo */}
          <Link href="/" className="flex items-center shrink-0">
            <Image src="/brand/logo-horizontal.png" alt="Veelora" width={321} height={90} priority className="h-7 w-auto" />
          </Link>

          {/* Desktop center nav */}
          <div className="hidden sm:flex items-center gap-1">
            {navLinks.map(link => (
              <Link
                key={link.href}
                href={link.href}
                className={cn(
                  'text-sm px-3 py-1.5 rounded-lg font-medium transition-colors',
                  isActive(link.href)
                    ? 'text-white bg-white/[0.08]'
                    : 'text-muted-foreground hover:text-white hover:bg-white/[0.05]'
                )}
              >
                {link.label}
              </Link>
            ))}
          </div>

          {/* Desktop right */}
          <div className="hidden sm:flex items-center gap-2">
            {user ? (
              <>
                <Button asChild size="sm" className="h-8 text-xs gap-1.5">
                  <Link href="/create">
                    <Plus className="w-3.5 h-3.5" />
                    Create
                  </Link>
                </Button>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button className="flex items-center gap-1.5 pl-2 pr-1.5 py-1.5 rounded-lg hover:bg-white/[0.05] transition-colors outline-none">
                      <div className="w-6 h-6 rounded-full bg-violet-600/20 border border-violet-500/20 flex items-center justify-center">
                        <span className="text-[10px] font-bold text-violet-400">
                          {user.email[0].toUpperCase()}
                        </span>
                      </div>
                      <ChevronDown className="w-3.5 h-3.5 text-zinc-500" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-52">
                    <DropdownMenuLabel className="font-normal pb-2">
                      <p className="text-xs font-medium text-white truncate">{user.email}</p>
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem asChild>
                      <Link href="/profile" className="cursor-pointer gap-2">
                        <User className="w-3.5 h-3.5" />
                        Profile &amp; Settings
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={logout}
                      className="text-red-400 focus:text-red-400 focus:bg-red-500/10 gap-2 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Log out
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            ) : (
              <>
                <Button asChild variant="ghost" size="sm">
                  <Link href="/login">Login</Link>
                </Button>
                <Button asChild size="sm">
                  <Link href="/signup">Sign up</Link>
                </Button>
              </>
            )}
          </div>

          {/* Mobile right */}
          <div className="flex sm:hidden items-center gap-2">
            {user ? (
              <>
                <Button asChild size="sm" className="h-8 text-xs gap-1">
                  <Link href="/create"><Plus className="w-3.5 h-3.5" />Create</Link>
                </Button>
                <button
                  onClick={() => setMobileMenuOpen(v => !v)}
                  className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.05] transition-colors"
                  aria-label="Menu"
                >
                  {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
                </button>
              </>
            ) : (
              <>
                <Button asChild variant="ghost" size="sm" className="h-8 text-xs">
                  <Link href="/login">Login</Link>
                </Button>
                <Button asChild size="sm" className="h-8 text-xs">
                  <Link href="/signup">Sign up</Link>
                </Button>
              </>
            )}
          </div>
        </div>

        {/* Mobile dropdown */}
        {mobileMenuOpen && user && (
          <div className="sm:hidden border-t border-border bg-background/95 backdrop-blur-xl px-4 py-3 flex flex-col gap-1 animate-fade-in">
            {mobileLinks.map(link => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setMobileMenuOpen(false)}
                className={cn(
                  'text-sm font-medium py-2.5 px-3 rounded-xl transition-colors',
                  isActive(link.href)
                    ? 'text-white bg-white/[0.08]'
                    : 'text-zinc-400 hover:text-white hover:bg-white/[0.05]'
                )}
              >
                {link.label}
              </Link>
            ))}
            <div className="border-t border-border mt-2 pt-3 px-3 flex items-center justify-between">
              <span className="text-xs text-zinc-500 truncate max-w-[200px]">{user.email}</span>
              <button
                onClick={() => { setMobileMenuOpen(false); logout() }}
                className="text-xs text-red-400 hover:text-red-300 font-medium transition-colors flex items-center gap-1.5"
              >
                <LogOut className="w-3 h-3" />
                Logout
              </button>
            </div>
          </div>
        )}
      </nav>

      {/* Page content */}
      <main className="flex-1 pt-14">{children}</main>

      {/* Footer */}
      <footer className="border-t border-border mt-auto">
        <div className="max-w-6xl mx-auto px-6 py-12">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-8 mb-10">
            {/* Brand */}
            <div className="col-span-2 sm:col-span-1">
              <Link href="/" className="flex items-center mb-3">
                <Image src="/brand/logo-horizontal.png" alt="Veelora" width={321} height={90} className="h-6 w-auto" />
              </Link>
              <p className="text-xs text-zinc-500 leading-relaxed">
                Open-source, self-hosted AI Shorts generator. Bring your own API keys.
              </p>
            </div>

            {/* Tools */}
            <div>
              <p className="text-[11px] font-semibold text-zinc-500 uppercase tracking-[0.12em] mb-3">Tools</p>
              <div className="flex flex-col gap-2">
                {[
                  { href: '/dashboard', label: 'Dashboard' },
                  { href: '/create',    label: 'Create video' },
                  { href: '/shorts',    label: 'Viral Shorts' },
                  { href: '/article',   label: 'Article to video' },
                  { href: '/seo',       label: 'SEO generator' },
                ].map(l => (
                  <Link key={l.href} href={l.href} className="text-xs text-zinc-500 hover:text-white transition-colors">{l.label}</Link>
                ))}
              </div>
            </div>

            {/* Account */}
            <div>
              <p className="text-[11px] font-semibold text-zinc-500 uppercase tracking-[0.12em] mb-3">Account</p>
              <div className="flex flex-col gap-2">
                {[
                  { href: '/profile', label: 'Profile & Settings' },
                  { href: '/login',   label: 'Log in' },
                  { href: '/signup',  label: 'Sign up' },
                ].map(l => (
                  <Link key={l.href} href={l.href} className="text-xs text-zinc-500 hover:text-white transition-colors">{l.label}</Link>
                ))}
              </div>
            </div>
          </div>

          <div className="border-t border-border pt-6 flex flex-col sm:flex-row items-center justify-between gap-3">
            <p className="text-xs text-zinc-600">Veelora · MIT License</p>
            <p className="text-xs text-zinc-700">Built with AI · Next.js · FastAPI</p>
          </div>
        </div>
      </footer>
    </div>
  )
}
