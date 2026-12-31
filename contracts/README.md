# Arka uç sözleşmeleri

Bu klasör arka uç sözleşmelerinin bir kopyasını tutar. Kopyadaki dosyaları elle değiştirmeyin.

- `openapi/` klasöründe OpenAPI dosyaları durur.
- `docs/contracts.md` dosyası ortak adları tutar.
- `glossary.json` dosyası sunucunun terim sözlüğüdür. Kaynakta varsa kopyalanır. Katalog testi çevrilmeyecek adları bu dosyadan okur.
- `SOURCE.json` dosyası kaynak depo adını, commit kimliğini ve dosya özetlerini tutar.
  Tek dosya daha yeni bir commit'ten alınırsa o dosyanın satırında ayrı `commit` alanı bulunur.
  Bütün kopya yenilenince bu alan kendiliğinden kalkar.

## Kopyayı yenileme

Kaynak `atonota/corecore` deposudur. Deponun yerel kopyasını siz verirsiniz. Kopyanın kökünde `contracts/` klasörü ve `docs/contracts.md` dosyası bulunmalıdır.

Kaynak depoyu ön yüz deposunun yanına kopyalayın.

```bash
git clone https://github.com/atonota/corecore.git ../backend
```

Sonra kopyayı yenileyin:

```bash
node contracts/sync.mjs --source ../backend
```

Kaynağı ortam değişkeniyle de verebilirsiniz:

```bash
ATONOTA_BACKEND_DIR=../backend node contracts/sync.mjs
```

Şu komut, kopyanın güncel olup olmadığını denetler. Komut bir şey yazmaz. Kopya eskiyse 1 ile çıkar.

```bash
node contracts/sync.mjs --source ../backend --check
```

Kopyayı yeniledikten sonra API tiplerini yeniden üretin.
