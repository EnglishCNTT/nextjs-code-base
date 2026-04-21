import type { Metadata } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import './globals.css'
import { Navbar } from '@/components/navbar'
import { Footer } from '@/components/footer'

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
})

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
})

export const metadata: Metadata = {
  title: {
    default: 'Brand — Professional Next.js Starter',
    template: '%s | Brand',
  },
  description:
    'A production-ready Next.js 15 starter with TypeScript, Tailwind CSS, shadcn/ui components, and feature-based architecture.',
  keywords: ['next.js', 'react', 'typescript', 'tailwind', 'shadcn/ui'],
  authors: [{ name: 'Brand Team' }],
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: 'https://brand.dev',
    siteName: 'Brand',
    title: 'Brand — Professional Next.js Starter',
    description:
      'A production-ready Next.js 15 starter with TypeScript, Tailwind CSS, shadcn/ui components, and feature-based architecture.',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Brand — Professional Next.js Starter',
    description:
      'A production-ready Next.js 15 starter with TypeScript, Tailwind CSS, shadcn/ui components, and feature-based architecture.',
  },
  robots: {
    index: true,
    follow: true,
  },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} flex h-full flex-col antialiased`}
      >
        <Navbar />
        <main className="flex-1">{children}</main>
        <Footer />
      </body>
    </html>
  )
}
