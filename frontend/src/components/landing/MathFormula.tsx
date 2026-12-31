import { cn } from "@/lib/utils";

interface MathVariable {
  symbol: string;
  meaning: string;
}

interface MathFormulaProps {
  title?: string;
  note?: string;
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
  note,
  children,
  variables,
  className,
}: MathFormulaProps) {
  return (
    <div
      className={cn(
        "rounded-xl border border-[var(--border)] border-l-2 border-l-[var(--primary)] bg-[var(--surface)] p-4",
        className
      )}
    >
      {(title || note) && (
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          {title && (
            <span className="text-xs font-semibold text-[var(--text)]">
              {title}
            </span>
          )}
          {note && (
            <span className="text-[11px] text-[var(--text-muted)]">
              {note}
            </span>
          )}
        </div>
      )}

      <div className="overflow-x-auto py-2.5 text-center font-serif text-base text-[var(--text)] sm:text-lg">
        <div className="inline-flex flex-wrap items-center justify-center gap-1 whitespace-nowrap">
          {children}
        </div>
      </div>

      {variables && variables.length > 0 && (
        <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 border-t border-[var(--border)] pt-2.5 text-[11px] text-[var(--text-muted)]">
          {variables.map((v) => (
            <div key={v.symbol} className="inline-flex items-baseline gap-1.5">
              <dt className="shrink-0 font-serif font-semibold text-[var(--text)]">
                {v.symbol}
              </dt>
              <dd>{v.meaning}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
