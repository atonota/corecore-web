import { Button } from 'antd';
import { useNavigate } from 'react-router-dom';

import { useMessage } from '@/app/locale';

import { routes } from '../paths';
import { StatusPage } from './StatusPage';

export default function NotFoundPage() {
  const navigate = useNavigate();
  const m = useMessage();
  return (
    <StatusPage title={m('shell.pages.notFound')} text={m('shell.pages.notFoundText')}>
      <Button type="primary" onClick={() => navigate(routes.home())}>
        {m('shell.pages.goHome')}
      </Button>
    </StatusPage>
  );
}
