import { Link } from 'react-router-dom';

import { useMessage } from '@/app/locale';

/** The customization module's block on a workspace record (CW-P161). */
export default function WorkspaceBlock() {
  const m = useMessage();
  return (
    <>
      <h2 className="rv-section-title">{m('modules.recordBlocks.customization.title')}</h2>
      <p>{m('modules.recordBlocks.customization.body')}</p>
      <Link to="/administration/customization">{m('modules.recordBlocks.customization.open')}</Link>
    </>
  );
}
