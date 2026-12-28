import type { Metadata, Viewport } from "next";
import { Archivo_Black, Space_Grotesk } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/components/providers/auth-provider";
import { ToastProvider } from "@/components/providers/toast-provider";
import { PwaRegister } from "@/components/pwa-register";

const archivo = Archivo_Black({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-archivo",
  display: "swap",
});

const grotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-grotesk",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: {
    default: "Hustla — Skilled workers near you",
    template: "%s · Hustla",
  },
  description:
    "Find verified plumbers, electricians, tailors, mechanics and more near you. Book, pay and rate in minutes. Built for Nigeria.",
  applicationName: "Hustla",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Hustla",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    title: "Hustla — Skilled workers near you",
    description:
      "Find verified plumbers, electricians, tailors, mechanics and more near you. Book, pay and rate in minutes.",
    type: "website",
    locale: "en_NG",
    siteName: "Hustla",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: "#c8f560",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${archivo.variable} ${grotesk.variable}`}>
      <body className="min-h-dvh bg-paper font-sans text-ink antialiased">
        <ToastProvider>
          <AuthProvider>
            {children}
            <PwaRegister />
          </AuthProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
