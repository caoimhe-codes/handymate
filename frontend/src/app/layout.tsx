import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import FeedbackWidget from "@/components/FeedbackWidget";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "HandyMate - AI Contractor",
  description: "Your personal, AI-powered DIY contractor.",
  // Name shown under the icon when the site is added to a phone home screen.
  // The icon itself comes from src/app/apple-icon.png. There is deliberately no
  // web app manifest: the shortcut should open in the user's browser, not as a
  // standalone app.
  other: {
    "apple-mobile-web-app-title": "HandyMate",
  },
};

export const viewport: Viewport = {
  themeColor: "#042f2e",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        {children}
        <FeedbackWidget />
      </body>
    </html>
  );
}
