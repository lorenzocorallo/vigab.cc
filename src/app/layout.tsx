import type { Metadata } from "next"
import { connection } from "next/server"
import { env } from "@/env"
import "./globals.css"

export const metadata: Metadata = {
  title: "Gabriele Viganò Short URLs",
  description: "viganogabriele.com, but shorter.",
  metadataBase: new URL(`https://${env.DOMAIN}`),
  openGraph: {
    type: "website",
    siteName: env.DOMAIN,
    images: "/apple-touch-icon.png?v=10",
  },
  twitter: { card: "summary" },
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  // Built without its domain (Docker): prerendered pages would keep a wrong one.
  if (!process.env.DOMAIN) await connection()

  return (
    <html lang="en" className="dark">
      <head>
        <link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48 64x64" />
        <link
          rel="icon"
          type="image/png"
          sizes="64x64"
          href="/favicon-dark.png?v=10"
          media="(prefers-color-scheme: dark)"
        />
        <link
          rel="icon"
          type="image/png"
          sizes="64x64"
          href="/favicon-light.png?v=10"
          media="(prefers-color-scheme: light)"
        />
        <link
          rel="icon"
          type="image/png"
          sizes="64x64"
          href="/favicon-dark.png?v=10"
        />
        <link
          rel="apple-touch-icon"
          sizes="180x180"
          href="/apple-touch-icon.png?v=10"
        />
      </head>
      <body>{children}</body>
    </html>
  )
}
