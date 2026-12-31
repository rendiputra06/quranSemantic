import { PublicNavbar } from "@/components/layout/PublicNavbar";

export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col">
      <PublicNavbar />
      <main className="flex-1">{children}</main>
      <footer className="mt-16 border-t border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 py-6 text-xs text-[var(--text-muted)] sm:flex-row sm:px-6">
          <p>&copy; 2026 QuranSemantic · Terjemahan Al-Quran Kemenag RI (114 surah, 6.236 ayat)</p>
          <p>Vektor Semantik &amp; Multi-View (.npz)</p>
        </div>
      </footer>
    </div>
  );
}

