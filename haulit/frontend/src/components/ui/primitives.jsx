import { Loader2 } from 'lucide-react';

const VARIANTS = {
  primary: 'bg-navy text-white hover:bg-navy-dark active:bg-navy-dark disabled:bg-slate/40',
  accent: 'bg-amber text-white hover:bg-amber-dark active:bg-amber-dark disabled:bg-slate/40',
  ghost: 'bg-transparent text-navy border border-line hover:bg-navy/5 disabled:text-slate/50',
  danger: 'bg-danger text-white hover:bg-danger/90 disabled:bg-slate/40',
};

/** Every variant keeps a >=44px tap target — this app gets used one-handed, outdoors, often in a hurry. */
export function Button({ variant = 'primary', className = '', loading = false, children, disabled, ...props }) {
  return (
    <button
      disabled={disabled || loading}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed ${VARIANTS[variant]} ${className}`}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function Card({ className = '', children, ...props }) {
  return (
    <div className={`rounded-xl border border-line bg-paper-raised ${className}`} {...props}>
      {children}
    </div>
  );
}

export function Input({ label, error, className = '', id, ...props }) {
  const inputId = id || label?.toLowerCase().replace(/\s+/g, '-');
  return (
    <label className="block" htmlFor={inputId}>
      {label && <span className="mb-1 block text-sm font-medium text-ink">{label}</span>}
      <input
        id={inputId}
        className={`min-h-11 w-full rounded-lg border border-line bg-white px-3 text-base text-ink placeholder:text-slate/60 focus:border-navy ${className}`}
        {...props}
      />
      {error && <span className="mt-1 block text-sm text-danger">{error}</span>}
    </label>
  );
}

export function Select({ label, className = '', id, children, ...props }) {
  const selectId = id || label?.toLowerCase().replace(/\s+/g, '-');
  return (
    <label className="block" htmlFor={selectId}>
      {label && <span className="mb-1 block text-sm font-medium text-ink">{label}</span>}
      <select
        id={selectId}
        className={`min-h-11 w-full rounded-lg border border-line bg-white px-3 text-base text-ink focus:border-navy ${className}`}
        {...props}
      >
        {children}
      </select>
    </label>
  );
}

const BADGE_COLORS = {
  neutral: 'bg-slate/10 text-slate',
  navy: 'bg-navy/10 text-navy',
  amber: 'bg-amber/10 text-amber-dark',
  moss: 'bg-moss/10 text-moss',
  danger: 'bg-danger/10 text-danger',
};

export function Badge({ color = 'neutral', className = '', children }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold uppercase tracking-wide ${BADGE_COLORS[color]} ${className}`}
    >
      {children}
    </span>
  );
}

export function Spinner({ className = '' }) {
  return <Loader2 className={`animate-spin ${className}`} aria-label="Loading" />;
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-line px-6 py-12 text-center">
      {Icon && <Icon className="h-10 w-10 text-slate/50" aria-hidden="true" />}
      <p className="font-display text-lg font-semibold text-ink">{title}</p>
      {description && <p className="max-w-sm text-sm text-slate">{description}</p>}
      {action}
    </div>
  );
}
