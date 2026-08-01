import type { Metadata } from "next";
import type { Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { RegisterServiceWorker } from "./canvas/RegisterServiceWorker";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Scatterfield",
    template: "%s · Scatterfield",
  },
  description:
    "A calm, spatial workspace for your files, notes, links, images, and devices.",
  applicationName: "Scatterfield",
  category: "productivity",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [{ url: "/favicon.svg", type: "image/svg+xml" }],
    shortcut: "/favicon.svg",
  },
  appleWebApp: {
    capable: true,
    title: "Scatterfield",
    statusBarStyle: "default",
  },
  openGraph: {
    title: "Scatterfield",
    description: "A calm, spatial workspace for your files, notes, links, images, and devices.",
    type: "website",
    images: [{ url: "/og.png", width: 1667, height: 941, alt: "Scatterfield spatial workspace" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Scatterfield",
    description: "A calm, spatial workspace for your files, notes, links, images, and devices.",
    images: ["/og.png"],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f3ee" },
    { media: "(prefers-color-scheme: dark)", color: "#171a18" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <RegisterServiceWorker />
        {children}
      </body>
    </html>
  );
}
