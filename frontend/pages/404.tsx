import Link from 'next/link'
import { motion } from 'motion/react'
import { ArrowLeft, Video } from 'lucide-react'
import { Button } from '@/components/ui/button'
import SEO from '@/components/SEO'

export default function NotFound() {
  return (
    <>
      <SEO title="Page not found" noIndex />
      <div className="min-h-[calc(100vh-3.5rem)] flex items-center justify-center px-6 relative overflow-hidden">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[400px] bg-violet-600/[0.06] rounded-full blur-[120px]" />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="relative z-10 text-center max-w-md"
        >
          <div className="flex justify-center mb-6">
            <div className="w-16 h-16 rounded-2xl bg-violet-600/15 border border-violet-500/20 flex items-center justify-center">
              <Video className="w-7 h-7 text-violet-400" strokeWidth={1.5} />
            </div>
          </div>

          <p className="text-violet-400 text-xs font-bold uppercase tracking-[0.2em] mb-3">404</p>
          <h1 className="text-3xl font-bold text-white mb-3">Page not found</h1>
          <p className="text-zinc-400 text-sm leading-relaxed mb-8">
            The page you&apos;re looking for doesn&apos;t exist or has been moved.
          </p>

          <div className="flex flex-wrap gap-3 justify-center">
            <Button asChild>
              <Link href="/">Go home</Link>
            </Button>
            <Button asChild variant="ghost">
              <Link href="/dashboard">
                <ArrowLeft className="w-4 h-4 mr-1" />
                Dashboard
              </Link>
            </Button>
          </div>
        </motion.div>
      </div>
    </>
  )
}
