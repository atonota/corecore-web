import { describe, expect, it } from 'vitest';

import { htmlToPlainText } from './plain-text.ts';

describe('htmlToPlainText', () => {
  it('etiketleri atar ve kodları harfe çevirir', () => {
    expect(htmlToPlainText('<p>Merhaba <strong>Ayşe</strong> &amp; ekip</p>')).toBe(
      'Merhaba Ayşe & ekip',
    );
  });

  it('betik, stil ve şablon içeriğini metne katmaz', () => {
    expect(
      htmlToPlainText(
        'a<script>alert(1)</script><style>p{}</style><template>t</template><noscript>n</noscript> b',
      ),
    ).toBe('a b');
  });

  it('listede olmayan öğenin yazısını korur', () => {
    expect(htmlToPlainText('<div><h1>Başlık</h1>\n  <img src="x" alt="resim"> metin</div>')).toBe(
      'Başlık metin',
    );
  });
});
