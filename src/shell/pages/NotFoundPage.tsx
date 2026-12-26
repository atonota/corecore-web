import { Button, Result } from 'antd';
import { useNavigate } from 'react-router-dom';

import { useMessage } from '@/app/locale';

import { routes } from '../paths';

export default function NotFoundPage() {
  const m = useMessage();
  const navigate = useNavigate();
  return (
    <div className="shell-page">
      <Result
        status="404"
        title={<h1 className="shell-h1">{m('shell.pages.notFound')}</h1>}
        subTitle={m('shell.pages.notFoundText')}
        extra={
          <Button type="primary" onClick={() => navigate(routes.home())}>
            {m('shell.pages.goHome')}
          </Button>
        }
      />
    </div>
  );
}
