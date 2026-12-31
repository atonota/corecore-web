import { Alert, Button, Select } from 'antd';
import { PlainInput as Input } from '@/components/controls';
import { useCallback, useId, useState } from 'react';
import { isReadOnly, useRoles } from '../access';
import { parseExplanation } from '../contracts';
import { useRead } from '../data';
import { useMessage, type MessageKey } from '@/app/locale';
import { useDisplayNames } from '@/shell/display-names';
import { useModule } from '../context';
import { ModuleFrame, ResourceView, Section } from '../shared';
import PermissionLog from './PermissionLog';
import PermissionsAndRules from './PermissionsAndRules';
import RolesSection from './RoleMatrix';
import SupportReport from './SupportReport';
import { UsersSection } from './Users';

type Permission = 'read' | 'write' | 'create' | 'delete' | 'submit' | 'cancel';
/** The server's access reason and its message. */
const ACCESS_REASON: Record<ReturnType<typeof parseExplanation>['reason'], MessageKey> = {
  allowed: 'modules.access.reason.allowed',
  allowed_by_share: 'modules.access.reason.allowedByShare',
  no_role_permission: 'modules.access.reason.noRolePermission',
  no_matching_rule: 'modules.access.reason.noMatchingRule',
  user_permission: 'modules.access.reason.userPermission',
  not_permitted_or_missing: 'modules.access.reason.notPermittedOrMissing',
};
const operations: Permission[] = ['read', 'write', 'create', 'delete', 'submit', 'cancel'];
export default function AdministrationPage() {
  const env = useModule();
  const m = useMessage();
  const names = useDisplayNames();
  const id = useId();
  const [doctype, setDoctype] = useState('');
  const [name, setName] = useState('');
  const [ptype, setPtype] = useState<Permission>('read');
  const [query, setQuery] = useState<{ doctype: string; name: string; ptype: Permission }>();
  const explain = env?.client?.explainPermission;
  const load = useCallback(
    async (signal: AbortSignal) => parseExplanation(await (query && explain?.(query, { signal }))),
    [explain, query],
  );
  const read = useRead(query && explain ? load : null, JSON.stringify(query));
  // The assistant role sees only the users section on this page (G-168). The server still checks.
  const roles = useRoles();
  const readOnly = isReadOnly(roles);
  return (
    <ModuleFrame title={m('modules.common.administration')}>
      <UsersSection />
      {readOnly ? (
        <Alert type="info" message={m('modules.common.usersOnly')} />
      ) : (
        <>
          <Section title={m('modules.common.roles')}>
            <RolesSection />
          </Section>
          <Section title={m('modules.common.permissionsAndRules')}>
            <PermissionsAndRules />
          </Section>
          {/* The server lets only this role decide. Other people do not see the section. */}
          {roles?.includes('Tenant Admin') && <SupportReport />}
          <Section title={m('modules.common.permissionLog')}>
            <PermissionLog />
          </Section>
          <Section title={m('modules.common.explain')}>
            <p>{m('modules.common.accessNote')}</p>
            {!explain ? (
              <Alert type="info" message={m('modules.common.unavailable')} />
            ) : (
              <form
                className="module-stack module-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (doctype.trim() && name.trim())
                    setQuery({ doctype: names.find(doctype), name: name.trim(), ptype });
                }}
              >
                <label htmlFor={`${id}-doctype`}>{m('modules.common.doctype')}</label>
                <Input
                  id={`${id}-doctype`}
                  required
                  maxLength={140}
                  value={doctype}
                  onChange={(event) => setDoctype(event.target.value)}
                />
                <label htmlFor={`${id}-name`}>{m('modules.common.record')}</label>
                <Input
                  id={`${id}-name`}
                  required
                  maxLength={140}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
                <label htmlFor={`${id}-operation`}>{m('modules.common.operation')}</label>
                <Select<Permission>
                  id={`${id}-operation`}
                  value={ptype}
                  onChange={setPtype}
                  options={operations.map((value) => ({
                    value,
                    label: m(`modules.common.${value}`),
                  }))}
                />
                <Button htmlType="submit" type="primary" disabled={!doctype.trim() || !name.trim()}>
                  {m('modules.common.explain')}
                </Button>
              </form>
            )}
            {query && (
              <ResourceView state={read.state} retry={read.refresh}>
                {(result) => (
                  <Section title={m('modules.common.accessResult')}>
                    <Alert
                      type={result.allowed ? 'success' : 'warning'}
                      message={m(ACCESS_REASON[result.reason])}
                    />
                    <dl>
                      <dt>{m('modules.common.record')}</dt>
                      <dd>
                        {names.doctype(result.doctype)}: {names.record(result.doctype, result.name)}
                      </dd>
                      <dt>{m('modules.common.user')}</dt>
                      <dd>{result.user}</dd>
                      <dt>{m('modules.common.operation')}</dt>
                      <dd>{m(`modules.common.${result.ptype}`)}</dd>
                    </dl>
                    <Section title={m('modules.common.accessRules')}>
                      {result.rules.length === 0 ? (
                        <p>{m('modules.common.empty')}</p>
                      ) : (
                        <ul className="module-records">
                          {result.rules.map((rule) => (
                            <li key={rule.name}>
                              <p>{rule.title}</p>
                              <dl>
                                <dt>{m('modules.rule.role')}</dt>
                                <dd>{names.role(rule.role)}</dd>
                                <dt>{m('modules.common.applies')}</dt>
                                <dd>
                                  {rule.applies ? m('modules.common.yes') : m('modules.common.no')}
                                </dd>
                                <dt>{m('modules.common.matches')}</dt>
                                <dd>
                                  {rule.matches ? m('modules.common.yes') : m('modules.common.no')}
                                </dd>
                              </dl>
                            </li>
                          ))}
                        </ul>
                      )}
                    </Section>
                  </Section>
                )}
              </ResourceView>
            )}
          </Section>
        </>
      )}
    </ModuleFrame>
  );
}
