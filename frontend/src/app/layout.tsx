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
      className={`${sora.variable} ${inter.variable} ${spaceGrotesk.variable} dark h-full antialiased`}
      style={{ colorScheme: "dark" }}
      suppressHydrationWarning
    >
      <body className="min-h-full bg-[#070916] text-[#F8FAFC] flex flex-col font-sans overflow-x-clip">
        <LanguageProvider>
          {children}
          <RealtimeChallengeBanner />
          <ChatCallOverlay />
        </LanguageProvider>
      </body>
    </html>
  );
}
