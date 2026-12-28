import { Link } from 'react-router-dom';
import { useLanguage, useMessage } from '@/app/locale';
import { moduleRegistrations } from '@/modules';
import { useShellAccess } from '../access';
import { PageHeader } from '../header/PageHeader';
import { moduleAllowed } from '../nav';

export default function HomePage() {
  const m = useMessage();
  const access = useShellAccess();
  const language = useLanguage();
  const links = access?.ready
    ? moduleRegistrations.filter(({ path }) => moduleAllowed(path, access.readable))
    : [];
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
        <p className="shell-muted">{m('shell.home.empty')}</p>
        {links.length > 0 && (
          <ul className="shell-home-list">
            {links.map(({ id, path, label }) => (
              <li key={id}>
                <Link to={path}>{language === 'tr' ? label.tr : label.en}</Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
