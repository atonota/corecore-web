import { Button } from 'antd';
import { useNavigate } from 'react-router-dom';

import { routes } from '../paths';
import { StatusPage } from './StatusPage';
import { useStatusText } from './status-messages';

export default function NotFoundPage() {
  const navigate = useNavigate();
  const c = useStatusText();
  return (
    <StatusPage title={c.notFound} text={c.notFoundText}>
      <Button type="primary" onClick={() => navigate(routes.home())}>
        {c.goHome}
      </Button>
    </StatusPage>
  );
}
