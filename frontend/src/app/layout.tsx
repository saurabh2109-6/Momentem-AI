import type { Metadata } from "next";
import { Inter, Manrope } from "next/font/google";
import "./globals.css";
import { RealtimeChallengeBanner } from "@/components/RealtimeChallengeBanner";
import { ChatCallOverlay } from "@/components/ChatCallOverlay";
import { FloatingStudyTimer } from "@/components/FloatingStudyTimer";
import { LanguageProvider } from "@/contexts/LanguageContext";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Momentum — Learn Together. Challenge Your Limits.",
  description:
    "An intelligent learning platform where daily discipline meets real-time competitive quiz battles, adaptive practice, and connected study.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${manrope.variable} dark h-full antialiased`}
      style={{ colorScheme: "dark" }}
      suppressHydrationWarning
    >
      <body className="min-h-full bg-[#0F141E] text-[#E2E8F0] flex flex-col font-sans overflow-x-clip">
        <LanguageProvider>
          {children}
          <RealtimeChallengeBanner />
          <ChatCallOverlay />
          <FloatingStudyTimer />
        </LanguageProvider>
      </body>
    </html>
  );
}
