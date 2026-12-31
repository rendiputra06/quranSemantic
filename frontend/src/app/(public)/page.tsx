import type { Metadata } from "next";
import { LandingPageClient } from "@/components/landing/LandingPageClient";

export const metadata: Metadata = {
  title: "QuranSemantic | Word Embedding & Multi-View Al-Quran",
  description:
    "Penjelasan matematis dan simulasi interaktif Word2Vec, FastText, GloVe, dan Multi-View Embedding pada 6.236 ayat Al-Quran.",
};

export default function LandingPage() {
  return <LandingPageClient />;
}
