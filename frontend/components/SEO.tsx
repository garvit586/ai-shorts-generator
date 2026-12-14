import Head from 'next/head'

interface SEOProps {
  title?: string
  description?: string
  image?: string
  url?: string
  noIndex?: boolean
}

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'
const DEFAULT_TITLE = 'Veelora — AI YouTube Shorts Generator'
const DEFAULT_DESC  = 'Open-source, self-hosted AI Shorts generator. AI writes the script, generates visuals, records voiceover, and assembles the video — automatically.'
const DEFAULT_IMG   = '/og-image.png'

export default function SEO({ title, description, image, url, noIndex }: SEOProps) {
  const fullTitle = title ? `${title} | Veelora` : DEFAULT_TITLE
  const desc      = description || DEFAULT_DESC
  const img       = `${SITE_URL}${image || DEFAULT_IMG}`
  const canonical = `${SITE_URL}${url || ''}`

  return (
    <Head>
      <title>{fullTitle}</title>
      <meta name="description" content={desc} />
      {noIndex && <meta name="robots" content="noindex,nofollow" />}
      <link rel="canonical" href={canonical} />

      {/* Open Graph */}
      <meta property="og:type"        content="website" />
      <meta property="og:title"       content={fullTitle} />
      <meta property="og:description" content={desc} />
      <meta property="og:image"       content={img} />
      <meta property="og:url"         content={canonical} />
      <meta property="og:site_name"   content="Veelora" />

      {/* Twitter */}
      <meta name="twitter:card"        content="summary_large_image" />
      <meta name="twitter:title"       content={fullTitle} />
      <meta name="twitter:description" content={desc} />
      <meta name="twitter:image"       content={img} />
    </Head>
  )
}
