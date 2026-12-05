import { useCollectionText } from '../messages';

/** The page's single h1 heading. The heading is not visible but screen readers read it. The text comes from the catalogue (IC-10). */
export function PreviewTitle() {
  const t = useCollectionText();
  return <h1 className="preview-title">{t('collection.preview.title')}</h1>;
}
