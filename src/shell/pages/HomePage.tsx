import { ArrowClockwise, WarningCircle } from '@phosphor-icons/react';
import { Button } from 'antd';
import { useId } from 'react';
import { Link } from 'react-router-dom';
import { useLanguage, useMessage } from '@/app/locale';
import { moduleRegistrations } from '@/modules';
import { useShellAccess } from '../access';
import { PageHeader } from '../header/PageHeader';
import { moduleAllowed } from '../nav';
import { productLeaves } from '../productNav';

/**
 * Home page (CW-P63). The contract has no source for pending work.
 * So the page never says that there is no pending work.
 * It lists the sections the user can open under a neutral heading.
 * While the permission check runs or after it fails, the page says so and offers a retry.
 */
export default function HomePage() {
  const m = useMessage();
  const access = useShellAccess();
  const language = useLanguage();
  const headingId = useId();
  const links = access?.ready
    ? moduleRegistrations.filter(({ path }) => moduleAllowed(path, access.readable))
    : [];
  // The same list as in the menu. Products come last, so a late answer moves no section link.
  const products = access?.ready ? productLeaves(access.products ?? [], m) : [];
  const empty = links.length + products.length === 0;
  const checking = access !== null && !access.ready;
  const failed = access?.ready === true && access.failed === true;
  return (
    <div className="shell-page shell-home">
      <PageHeader
        title={m('shell.home.title')}
        crumbs={[{ label: m('shell.home.title') }]}
        view="report"
        onViewChange={() => undefined}
        state={{ kind: 'none' }}
        tools={false}
      />
      <div className="shell-body">
        <p className="shell-muted">{m('shell.home.noWorkSource')}</p>
        {checking && (
          <p className="shell-muted" role="status">
            {m('shell.home.checking')}
          </p>
        )}
        {failed && (
          <div className="shell-hd-err" role="alert">
            <WarningCircle aria-hidden="true" />
            <span>{m('shell.home.checkFailed')}</span>
            {access.retry && (
              <Button icon={<ArrowClockwise aria-hidden="true" />} onClick={access.retry}>
                {m('collection.state.retry')}
              </Button>
            )}
          </div>
        )}
        {!empty && (
          <section className="shell-home-section" aria-labelledby={headingId}>
            <h2 className="shell-home-heading" id={headingId}>
              {m('shell.home.sections')}
            </h2>
            <ul className="shell-home-list" aria-labelledby={headingId}>
              {links.map(({ id, path, label }) => (
                <li key={id}>
                  <Link to={path}>{label[language]}</Link>
                </li>
              ))}
              {products.map(({ id, to, label }) => (
                <li key={id}>
                  <a href={to}>{label}</a>
                </li>
              ))}
            </ul>
          </section>
        )}
        {access?.ready && !failed && empty && access.products !== null && (
          <p className="shell-muted">{m('shell.home.noSections')}</p>
        )}
      </div>
    </div>
  );
}
