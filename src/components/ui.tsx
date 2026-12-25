/** Shared building blocks: large touch targets, large text. */
import { useCallback, useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type Ref } from 'react';
import { useStore } from '../store';

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-emerald-700 text-white active:bg-emerald-800 disabled:bg-gray-300 disabled:text-gray-500',
  // Green outline, so buttons stand apart from input fields (gray outline).
  secondary:
    'bg-white text-emerald-800 border-2 border-emerald-700 active:bg-emerald-50 disabled:border-gray-300 disabled:text-gray-400',
  danger: 'bg-white text-red-700 border-2 border-red-300 active:bg-red-50',
  ghost: 'text-emerald-800 underline underline-offset-4',
};

const SIZES = {
  xl: 'min-h-20 px-4 py-3 text-xl',
  lg: 'min-h-14 px-4 py-3 text-lg',
  md: 'min-h-12 px-3 py-2 text-base',
};

export function Button({
  variant = 'primary',
  size = 'lg',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: keyof typeof SIZES }) {
  return (
    <button
      type="button"
      {...props}
      className={`w-full rounded-xl font-semibold ${SIZES[size]} ${VARIANTS[variant]} ${className}`}
    />
  );
}

export function Page({
  title,
  subtitle,
  backLabel = 'Terug',
  showBack = true,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  backLabel?: string;
  showBack?: boolean;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const { back, unsaved, retryUnsaved } = useStore();
  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col">
      {/* select-none: a long press on the title should not select it. */}
      <header className="page-header sticky top-0 z-10 bg-gray-800 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 text-white select-none">
        {showBack && (
          <button type="button" onClick={back} className="-ml-2 mb-1 min-h-11 px-2 text-base text-gray-200">
            ‹ {backLabel}
          </button>
        )}
        <h1 className="text-2xl font-bold">{title}</h1>
        {subtitle && <p className="mt-0.5 text-base text-gray-300">{subtitle}</p>}
        <div aria-hidden="true" className="duimstok-strip -mx-4 mt-3 -mb-3" />
      </header>
      <main className="flex-1 space-y-4 p-4">
        {unsaved > 0 && (
          <Notice kind="error">
            <b>Je laatste wijziging is niet bewaard.</b> Misschien is je telefoon vol. Sluit de app nog niet.
            <Button variant="secondary" className="mt-3" onClick={retryUnsaved}>
              Probeer opnieuw
            </Button>
          </Notice>
        )}
        {children}
      </main>
      <ToastBar bottom={!footer} />
      {footer && (
        <footer className="sticky bottom-0 space-y-3 border-t border-gray-300 bg-gray-200 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {footer}
        </footer>
      )}
    </div>
  );
}

/** What just happened, with a way back. Sits just above the buttons at the bottom of the screen. */
function ToastBar({ bottom }: { bottom: boolean }) {
  const { toast, hideToast } = useStore();
  const holder = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState(0);
  // The footer below it differs in height per screen.
  useEffect(() => {
    if (toast) setOffset(bottom ? 0 : (holder.current?.nextElementSibling?.getBoundingClientRect().height ?? 0));
  }, [toast, bottom]);
  return (
    <div
      ref={holder}
      role="status"
      className="pointer-events-none sticky z-20 px-4"
      style={{ bottom: `calc(${offset}px + 0.75rem)` }}
    >
      {toast && (
        <div key={toast.id} className="pointer-events-auto flex items-center justify-between gap-3 rounded-xl bg-gray-900 py-2 pr-2 pl-4 text-white shadow-lg">
          <span className="min-w-0 py-2 text-base break-words">{toast.text}</span>
          {toast.undo && (
            <button
              type="button"
              className="min-h-12 shrink-0 rounded-lg px-3 text-base font-bold text-yellow-300 active:bg-gray-700"
              onClick={() => {
                toast.undo?.();
                hideToast();
              }}
            >
              Zet terug
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** The question that is open, if any (see ask() in the store). */
export function QuestionDialog() {
  const { question, answer } = useStore();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (question) box.current?.focus();
  }, [question]);
  if (!question) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-gray-900/60 p-4 sm:items-center" onClick={() => answer(false)}>
      <div
        ref={box}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="vraag"
        aria-describedby={question.text ? 'vraag-uitleg' : undefined}
        tabIndex={-1}
        className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-xl outline-none"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === 'Escape' && answer(false)}
      >
        <h2 id="vraag" className="text-xl font-bold">
          {question.title}
        </h2>
        {question.text && (
          <p id="vraag-uitleg" className="text-base text-gray-700">
            {question.text}
          </p>
        )}
        <Button variant={question.danger ? 'danger' : 'primary'} onClick={() => answer(true)}>
          {question.yes}
        </Button>
        <Button variant="secondary" onClick={() => answer(false)}>
          {question.no}
        </Button>
      </div>
    </div>
  );
}

/** Something that opens on a tap, with an arrow that shows it can. */
export function Fold({
  title,
  children,
  className = '',
  startOpen = false,
}: {
  title: ReactNode;
  children: ReactNode;
  className?: string;
  /** Open from the start, and scrolled to. */
  startOpen?: boolean;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (!startOpen || !ref.current) return;
    ref.current.open = true;
    ref.current.scrollIntoView({ block: 'center' });
  }, [startOpen]);
  return (
    <details ref={ref} className={`group rounded-xl bg-white shadow-sm ${className}`}>
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 p-4 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1 text-lg font-semibold">{title}</span>
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="h-7 w-7 shrink-0 fill-none stroke-emerald-800 stroke-[2.5] transition-transform group-open:rotate-180"
        >
          <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>
      <div className="space-y-3 border-t border-gray-200 p-4">{children}</div>
    </details>
  );
}

export function Card({
  children,
  className = '',
  highlighted = false,
  id,
}: {
  children: ReactNode;
  className?: string;
  /** Light green with a green edge, e.g. for something just added. */
  highlighted?: boolean;
  id?: string;
}) {
  const tone = highlighted ? 'bg-emerald-50 ring-2 ring-emerald-600' : 'bg-white';
  return (
    <section id={id} className={`rounded-xl p-4 shadow-sm ${tone} ${className}`}>
      {children}
    </section>
  );
}

export function Field({
  label,
  hint,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; ref?: Ref<HTMLInputElement> }) {
  return (
    <label className="block">
      <span className="mb-1 block text-base font-semibold text-gray-800">{label}</span>
      <input
        {...props}
        className="min-h-14 w-full rounded-xl border-2 border-gray-300 bg-white px-3 text-lg focus:border-emerald-700 focus:outline-none"
      />
      {hint && <span className="mt-1 block text-sm text-gray-600">{hint}</span>}
    </label>
  );
}

export function Checkbox({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange(checked: boolean): void;
}) {
  return (
    <label className="flex min-h-14 cursor-pointer items-start gap-3 rounded-xl border-2 border-gray-300 bg-white p-3">
      <input
        type="checkbox"
        className="mt-0.5 h-6 w-6 shrink-0 accent-emerald-700"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        <span className="block text-lg font-semibold text-gray-800">{label}</span>
        {hint && <span className="mt-1 block text-sm text-gray-600">{hint}</span>}
      </span>
    </label>
  );
}

export function Notice({
  kind,
  reveal = false,
  children,
}: {
  kind: 'error' | 'warning' | 'ok' | 'info';
  /** Scroll into view when it appears. Errors always do. */
  reveal?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // An error often appears outside the part of the screen he is looking at (for example at the
  // top of a long form after tapping "Opslaan" at the bottom), so bring it into view.
  useEffect(() => {
    if ((kind !== 'error' && !reveal) || !ref.current) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // "center" keeps it clear of the sticky header and footer.
    ref.current.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' });
  }, [kind, reveal]);
  const styles = {
    error: 'border-red-300 bg-red-50 text-red-900',
    warning: 'border-amber-400 bg-amber-50 text-amber-900',
    ok: 'border-emerald-300 bg-emerald-50 text-emerald-900',
    info: 'border-sky-300 bg-sky-50 text-sky-950',
  }[kind];
  return (
    <div ref={ref} role={kind === 'error' ? 'alert' : 'status'} className={`rounded-xl border-2 p-3 text-base wrap-anywhere ${styles}`}>
      {children}
    </div>
  );
}

export interface ErrorMessage {
  text: string;
  /** Changes on every setError, so the notice scrolls into view again even when the text is the same. */
  id: number;
}

/** Error state for a screen; show it with <ErrorNotice>. setError('') hides it. */
export function useError() {
  const [error, setState] = useState<ErrorMessage>({ text: '', id: 0 });
  const setError = useCallback((text: string) => setState((e) => ({ text, id: e.id + 1 })), []);
  return [error, setError] as const;
}

export function ErrorNotice({ error }: { error: ErrorMessage }) {
  return error.text ? (
    <Notice key={error.id} kind="error">
      {error.text}
    </Notice>
  ) : null;
}

export const selectClass =
  'min-h-14 w-full rounded-xl border-2 border-gray-300 bg-white px-3 text-lg focus:border-emerald-700 focus:outline-none';

