import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { RealtimeChallengeBanner } from "@/components/RealtimeChallengeBanner";
import { ChatCallOverlay } from "@/components/ChatCallOverlay";
import { LanguageProvider } from "@/contexts/LanguageContext";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Momentum | Daily Planner, AI Study & Quiz Arena",
  description: "Plan your day, study with structured AI notes & quizzes, compete in real-time 1v1 battles, and chat securely inside one unified platform.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} dark h-full antialiased`}
      style={{ colorScheme: 'dark' }}
      suppressHydrationWarning
    >
      <body className="min-h-full bg-background text-foreground flex flex-col font-sans">
        <LanguageProvider>
          {children}
          <RealtimeChallengeBanner />
          <ChatCallOverlay />
        </LanguageProvider>
      </body>
    </html>
  );
}
