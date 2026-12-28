import { Alert, Button, theme } from 'antd';
import type { CSSProperties, ReactNode, Ref } from 'react';

import { useFormat, useMessage } from '@/app/locale';

import type { Resource } from './data';
import { useModule } from './context';
import './modules.css';

type Variables = CSSProperties & Record<`--${string}`, string | number>;
export function ModuleFrame({
  title,
  children,
  headerAction,
  showContext = true,
}: {
  title: string;
  children: ReactNode;
  headerAction?: ReactNode;
  showContext?: boolean;
}) {
  const { token } = theme.useToken();
  const env = useModule();
  const m = useMessage();
  const style: Variables = {
    '--module-gap': `${token.margin}px`,
    '--module-padding': `${token.padding}px`,
    '--module-text': token.colorText,
    '--module-muted': token.colorTextSecondary,
    '--module-surface': token.colorBgContainer,
    '--module-line': token.colorBorderSecondary,
    '--module-font': `${token.fontSize}px`,
    '--module-heading': `${token.fontSizeHeading3}px`,
  };
  return (
    <section className="module-page module-stack" style={style} aria-label={title}>
      <header>
        {headerAction ? (
          <div className="module-heading">
            <h1>{title}</h1>
            {headerAction}
          </div>
        ) : (
          <h1>{title}</h1>
        )}
        {env && showContext && (
          <dl className="module-context">
            <div>
              <dt>{m('modules.common.tenant')}</dt>
              <dd>{env.tenant}</dd>
            </div>
            <div>
              <dt>{m('modules.common.user')}</dt>
              <dd>{env.user}</dd>
            </div>
            <div>
              <dt>{m('modules.common.mode')}</dt>
              <dd>
                {env.mode === 'example' ? m('modules.common.example') : m('modules.common.live')}
              </dd>
            </div>
          </dl>
        )}
      </header>
      {!env ? <Alert type="info" message={m('modules.common.unavailable')} /> : children}
    </section>
  );
}
export function Section({
  title,
  headingRef,
  children,
}: {
  title: string;
  /** Lets the page move the focus to the title when the focused control leaves the page. */
  headingRef?: Ref<HTMLHeadingElement> | undefined;
  children: ReactNode;
}) {
  return (
    <section className="module-stack" aria-label={title}>
      <h2 {...(headingRef ? { ref: headingRef, tabIndex: -1 } : {})}>{title}</h2>
      {children}
    </section>
  );
}
export function ResourceView<T>({
  state,
  retry,
  children,
}: {
  state: Resource<T>;
  retry: () => void;
  children: (data: T) => ReactNode;
}) {
  const m = useMessage();
  if (state.status === 'ready') return children(state.data);
  if (state.status === 'loading') return <p role="status">{m('modules.common.loading')}</p>;
  if (state.status === 'unavailable')
    return <Alert type="info" message={m('modules.common.unavailable')} />;
  return (
    <div className="module-stack">
      <Alert role="alert" type="error" message={m(`modules.common.${state.error}`)} />
      <Button onClick={retry}>{m('modules.common.retry')}</Button>
    </div>
  );
}
export function Pager({
  label,
  start,
  hasNext,
  change,
}: {
  label: string;
  start: number;
  hasNext: boolean;
  change: (start: number) => void;
}) {
  const m = useMessage();
  return (
    <nav className="module-actions" aria-label={label}>
      <Button disabled={start === 0} onClick={() => change(Math.max(0, start - 20))}>
        {m('modules.common.previous')}
      </Button>
      <Button disabled={!hasNext} onClick={() => change(start + 20)}>
        {m('modules.common.next')}
      </Button>
    </nav>
  );
}
export function DateValue({ value }: { value: string | null | undefined }) {
  const format = useFormat();
  const m = useMessage();
  if (!value) return <>{m('modules.common.notProvided')}</>;
  // A calendar date is written without a time zone. A datetime uses the site's time zone (IC-13).
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const label = dateOnly ? format.date(value) : format.documentDateTime(value);
  if (label === value) return <>{m('modules.common.notProvided')}</>;
  return <time dateTime={value}>{label}</time>;
}
