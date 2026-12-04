import { useId } from 'react';
import type { ReactNode } from 'react';

export interface StatusProps {
  readonly kind: 'info' | 'loading' | 'empty' | 'success' | 'error' | 'blocked';
  readonly title: string;
  readonly children: ReactNode;
}

/** Presentational state only; callers supply usable, sanitized messages. */
export function Status({ kind, title, children }: StatusProps) {
  const titleId = useId();
  const urgent = kind === 'error' || kind === 'blocked';
  return (
    <section
      className={'status status--' + kind}
      role={urgent ? 'alert' : 'status'}
      aria-live={urgent ? 'assertive' : 'polite'}
      aria-atomic="true"
      aria-labelledby={titleId}
    >
      <h2 id={titleId}>{title}</h2>
      <div className="status__body">{children}</div>
    </section>
  );
}
