import type { ReactNode } from 'react';

/** The plain layout of "page not found" and "the page did not load": title, text and one action. */
export function StatusPage({
  title,
  text,
  children,
}: {
  title: string;
  text: string;
  children: ReactNode;
}) {
  return (
    <div className="shell-page">
      <div className="shell-body shell-status">
        <h1 className="shell-h1">{title}</h1>
        <p className="shell-muted">{text}</p>
        {children}
      </div>
    </div>
  );
}
