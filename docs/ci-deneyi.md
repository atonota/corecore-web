# Web CI parça deneyi

Otomatik PR ve ana dal kontrollerinde Chromium ve WebKit sekizer parçaya ayrılır. İş adları ve 35 dakikalık parça süresi korunur. Başarısız ön kontrolde gereksiz paket indirme ve rapor birleştirme yapılmaz. Zorunlu sonuç başarısız kalır.

## Deney

1. Önce olağan koşularda npm, tarayıcı ve apt için adım özetlerindeki tam eşleşmeleri kaydedin. apt eski imajdan yüklenirse tam eşleşme sayılmaz. GitHub'ın PR ile sınırlı yazma alanı korunur. Fork için tarayıcı ve apt anahtarları ayrıca ayrıdır.
2. Dal güncelleme trafiği deneyi bittikten sonra aynı sabit revizyon için CI iş akışını elle bir kez 8, bir kez 4 ile çalıştırın. İlki bitmeden diğerini başlatmayın. Deney adları zorunlu kontrollerden ayrıdır. Sonraki çiftte sırayı değiştirin. Soğuk ve sıcak önbellekleri ayrı değerlendirin.
3. Her tam deneme için GitHub Actions REST yanıtını ayrı dosyaya alın. Aşağıdaki örnekte kimlikler ve deneme numaraları ortam değişkenlerinden gelir.

```bash
repo=atonota/corecore-web
/usr/local/bin/happier-gh api "repos/$repo/actions/runs/$RUN8/attempts/$ATTEMPT8/jobs?per_page=100" > jobs8.json
/usr/local/bin/happier-gh api "repos/$repo/actions/runs/$RUN4/attempts/$ATTEMPT4/jobs?per_page=100" > jobs4.json
python3 -I scripts/ci_shards.py --compare jobs8.json jobs4.json
```

Karşılaştırma yalnız aynı SHA'da tam ve başarılı iki elle başlatılmış denemeyi kabul eder. Tek koşuyu sınıflandırmak için `python3 -I scripts/ci_shards.py < jobs8.json` kullanın. Ham yanıtları depoya eklemeyin.

## Ölçümler

- İş-dakika tüm tamamlanmış iş sürelerinin toplamıdır. Faturalama yuvarlamaları uygulanmaz. Geçen süre ilk işin başlaması ile son işin bitmesi arasındadır. İlk işin kuyruğu ve PR çevrimi ayrıca izlenir.
- Parça beklemesi ön kontrol bitişi ile parça başlangıcı arasındadır. p95 en yakın üst sıradaki örnektir. İş akışı içindeki özet çalışmakta olan toplayıcıyı süre hesabına katmaz. Tam ölçüm için koşu sonrası karşılaştırmayı kullanın.
- Başarısız ve eksik işleri ayrı sayın. Zaman aşımı, iptal, kurulum, test ve rapor hatalarını karşılaştırın. 4 + 4 seçeneği daha çok hata, zaman aşımı veya yavaşlama doğurursa deneyi durdurun. Varsayılan zaten 8 + 8 olarak kalır.
- Başarı için p95 bekleme 30 dakikanın altına inerken toplam PR çevrimi ve iş başına test maliyeti düşmeli. Atlanan zorunlu test olmamalı. Tek başarılı çift bu kararı vermek için yetersizdir.

## Yerelde kapsam denetimi

Bağımlılıklar kurulduktan sonra aşağıdaki komut iki düzenin de aynı testleri aynı sayıda seçtiğini denetler. Tarayıcı açmaz ve çalışma süresi ölçmez.

```bash
python3 -I - <<'PY'
from collections import Counter
import subprocess

def names(*args):
    command = ["node_modules/.bin/playwright", "test", "--list", "--reporter=list", *args]
    text = subprocess.check_output(command, text=True)
    return Counter(line for line in text.splitlines() if line.startswith("  [") and " › " in line)

baseline = names()
for size in (8, 4):
    selected = Counter()
    for browser in ("^chromium-", "^(webkit-|iphone-13)"):
        for i in range(1, size + 1):
            selected += names("--grep", browser, f"--shard={i}/{size}")
    if not baseline or baseline != selected:
        raise SystemExit(f"{size} + {size} kapsamı farklı")
    print(size, sum(selected.values()))
PY
```

## Göndermeden önce

Node sürümünü `.nvmrc` ile eşleştirin. Temiz bir çalışma dizininde `npm ci` çalıştırın. Aynı revizyonda aşağıdaki komutlar ilk hatada durur. Test hatasında yalnız hatalı adımı tekrar çalıştırın, gönderimden önce tüm adımları geçirin.

```sh
python3 -I -B -m unittest discover -s tests/ci && npm run lint && npm run typecheck && npm test
```
