import type { Metadata } from "next";
import { LandingPageClient } from "@/components/landing/LandingPageClient";

export const metadata: Metadata = {
  title: "QuranSemantic — Word Embedding & Multi-View Embedding Al-Quran",
  description:
    "Pelajari konsep, rumus matematis, dan simulasi interaktif Word2Vec, FastText, GloVe, serta Multi-View Embedding pada korpus Al-Quran.",
};

export default function LandingPage() {
  return <LandingPageClient />;
}
