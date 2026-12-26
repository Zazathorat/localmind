import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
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
  title: "LocalMind — private AI for your documents",
  description:
    "Chat with your PDFs and notes using an LLM that runs entirely in your browser on WebGPU. Full RAG pipeline, zero servers, nothing leaves your device.",
  openGraph: {
    title: "LocalMind — private AI for your documents",
    description: "In-browser RAG: pdf.js + transformers.js embeddings + WebLLM on WebGPU. No API keys, no uploads.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#09090b",
  colorScheme: "dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="h-full">{children}</body>
    </html>
  );
}
