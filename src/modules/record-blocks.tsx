import { Component, type ComponentType, lazy, type ReactNode, Suspense, useMemo } from 'react';

import { useMessage } from '@/app/locale';
import { useShellAccess } from '@/shell/access';

import {
  type RecordBlockProps,
  type RecordBlockRegistration,
  recordBlockRegistrations,
  recordBlocksFor,
} from './record-block-list';

/** A failing block shows a short notice; the record form and the other blocks keep working. */
class BlockBoundary extends Component<{ fallback: ReactNode; children: ReactNode }> {
  public override state = { failed: false };
  public static getDerivedStateFromError() {
    return { failed: true };
  }
  public override render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

const lazyBlocks = new Map<string, ComponentType<RecordBlockProps>>();
function lazyBlock(block: RecordBlockRegistration): ComponentType<RecordBlockProps> {
  const loaded = lazyBlocks.get(block.id) ?? lazy(block.load);
  lazyBlocks.set(block.id, loaded);
  return loaded;
}

export default function ModuleRecordBlocks({ doctype, name, api }: RecordBlockProps) {
  const m = useMessage();
  const access = useShellAccess();
  const readable = access?.ready ? access.readable : null;
  const blocks = useMemo(
    () => recordBlocksFor(doctype, readable, recordBlockRegistrations),
    [doctype, readable],
  );
  if (blocks.length === 0) return null;
  return (
    <div className="rv-module-blocks">
      {blocks.map((block) => {
        const Block = lazyBlock(block);
        const failed = <p role="status">{m('modules.recordBlocks.failed')}</p>;
        return (
          <section key={block.id} className="rv-section-card" aria-label={m(block.label)}>
            <BlockBoundary fallback={failed}>
              <Suspense fallback={<p role="status">{m('modules.recordBlocks.loading')}</p>}>
                <Block doctype={doctype} name={name} api={api} />
              </Suspense>
            </BlockBoundary>
          </section>
        );
      })}
    </div>
  );
}
