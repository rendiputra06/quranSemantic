import { cn } from "@/lib/utils";

interface MathVariable {
  symbol: string;
  meaning: string;
}

interface MathFormulaProps {
  title?: string;
  badge?: string;
  children: React.ReactNode;
  variables?: MathVariable[];
  className?: string;
}

export function Frac({
  num,
  den,
  className,
}: {
  num: React.ReactNode;
  den: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "mx-1 inline-flex flex-col items-center justify-center align-middle leading-tight",
        className
      )}
    >
      <span className="border-b border-current px-1.5 pb-0.5 text-[0.92em]">
        {num}
      </span>
      <span className="px-1.5 pt-0.5 text-[0.92em]">{den}</span>
    </span>
  );
}

export function MathFormula({
  title,
  badge,
  children,
  variables,
  className,
}: MathFormulaProps) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/70 p-4",
        className
      )}
    >
      {(title || badge) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && (
            <span className="text-xs font-semibold tracking-wide text-[var(--text)]">
              {title}
            </span>
          )}
          {badge && (
            <span className="rounded-full bg-[var(--primary-soft)] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--primary)]">
              {badge}
            </span>
          )}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-[var(--border)]/80 bg-[var(--surface)] px-4 py-3.5 text-center font-serif text-base text-[var(--text)] sm:text-lg">
        <div className="inline-flex flex-wrap items-center justify-center gap-1 whitespace-nowrap">
          {children}
        </div>
      </div>

      {variables && variables.length > 0 && (
        <dl className="mt-3 grid gap-x-4 gap-y-1.5 text-[11px] text-[var(--text-muted)] sm:grid-cols-2">
          {variables.map((v) => (
            <div key={v.symbol} className="flex items-baseline gap-2">
              <dt className="shrink-0 font-serif font-semibold text-[var(--text)]">
                {v.symbol}
              </dt>
              <dd className="leading-snug">: {v.meaning}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

