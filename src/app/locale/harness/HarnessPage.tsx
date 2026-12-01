/**
 * Pseudo locale harness page (IC-15, AJA-4042). Every text comes from the message catalogue.
 * `?embedded=1` adds one embedded text. The browser test uses it as the negative control.
 */
import { useMessage } from '@/app/locale';

const embedded = new URLSearchParams(window.location.search).get('embedded') === '1';

export function HarnessPage() {
  const m = useMessage();
  return (
    <main className="pseudo-harness">
      <h1>{m('genui.json.unknownBlock')}</h1>
      <p>{m('genui.json.unknownBlock')}</p>
      {embedded ? <p data-testid="embedded">Embedded text</p> : null}
      <div className="pseudo-harness__actions">
        <button type="button">{m('controls.dropdown.searchLabel')}</button>
        <button type="button">{m('genui.choices.label')}</button>
      </div>
      <input
        type="search"
        aria-label={m('controls.dropdown.searchLabel')}
        placeholder={m('controls.dropdown.searchLabel')}
      />
      <table>
        <thead>
          <tr>
            <th scope="col">{m('genui.source.title')}</th>
            <th scope="col">{m('genui.kpis.label')}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>{m('genui.table.rowCount', { count: 1 })}</td>
            <td>{m('controls.switch.status.on')}</td>
          </tr>
          <tr>
            <td>{m('genui.table.rowCount', { count: 1234 })}</td>
            <td>{m('controls.switch.status.off')}</td>
          </tr>
          <tr>
            <td>{m('controls.dropdown.noResults')}</td>
            <td>{m('genui.choices.label')}</td>
          </tr>
        </tbody>
      </table>
    </main>
  );
}
