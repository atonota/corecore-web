import { unusedAntdPart } from './unused-antd-part';

const onClick = unusedAntdPart('The typography copy action');

/**
 * Stands in for the copy hook of antd typography. Every text calls the hook, so it returns the
 * idle state. Only the missing copy button would call `onClick`.
 */
export default function useNoCopyClick() {
  return { copied: false, copyLoading: false, onClick };
}
