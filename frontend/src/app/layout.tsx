import type { Metadata } from "next";
import { Sora, Inter, Space_Grotesk } from "next/font/google";
import "./globals.css";
import { RealtimeChallengeBanner } from "@/components/RealtimeChallengeBanner";
import { ChatCallOverlay } from "@/components/ChatCallOverlay";
import { LanguageProvider } from "@/contexts/LanguageContext";

const sora = Sora({
  variable: "--font-sora",
  subsets: ["latin"],
  display: "swap",
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Momentum · StudyMate AI — Smart Planner & Competitive Study Arena",
  description:
    "Plan your day, practice with AI-generated exam questions in English & Hindi, compete in real-time 1v1 quiz battles, and chat with friends in one unified platform.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${sora.variable} ${inter.variable} ${spaceGrotesk.variable} dark h-full antialiased`}
      style={{ colorScheme: "dark" }}
      suppressHydrationWarning
    >
      <body className="min-h-full bg-[#080B18] text-[#F8FAFC] flex flex-col font-sans overflow-x-clip">
        <LanguageProvider>
          {children}
          <RealtimeChallengeBanner />
          <ChatCallOverlay />
        </LanguageProvider>
      </body>
    </html>
  );
}
