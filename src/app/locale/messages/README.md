# İleti kataloğu

Bu klasör ekran metinlerini tutar. Kaynak katalog `en-GB.ts` dosyasıdır. Varsayılan dil `en-GB` dilidir.

## Taslak kataloglar (`sv`, `nb`, `fi`)

İsveççe (`sv.ts`), Norveççe Bokmål (`nb.ts`) ve Fince (`fi.ts`) katalogları kaynak katalogdaki bütün anahtarlarla makine taslağı olarak yazılmıştır.

- Her taslak katalog `machine-draft` durumunu ve “makine taslağı, insan incelemesi bekler” notunu taşır (`review.ts`).
- Taslak işareti kritik iletileri de kapsar. `catalogReviewOf` katalog düzeyinde, `reviewOf` ise tek ileti düzeyinde inceleme durumunu döndürür.
- Norveççe için yalnız `nb` (`nb-NO`) etiketi kullanılır; `no` etiketi kullanılmaz.
- Fincede sayıya ve yer tutucuya ek bağlanmayan cümleler kurulur.
- Çevrilmeyecek adlar (örneğin `AI Studio`) ve yer tutucular kaynakla aynı kalır.
- Testler `cw_p51.test.ts` ve `../e2e/cw_p51.spec.ts` dosyalarındadır.

## Sahte dil

Sahte dil, çevrilmemiş metni bulmak için kullanılan yapay bir dildir. Sahte dil metni uzatır ve harfleri değiştirir. Sahte dil her iletinin başına `⟦`, sonuna `⟧` işareti koyar.

Bileşene gömülü metin sahte dilde değişmez. Bu metin işaretsiz kalır ve denetim onu bulur.

İki sahte dil vardır.

- `en-XA` dili soldan sağa yazılır.
- `ar-XB` dili sağdan sola yazılır. Bu dilde sayfa yönü `rtl` olur.

Sahte dil kataloğu elle yazılmaz. `pseudo.ts` kataloğu `en-GB` kataloğundan üretir.

### Sahte dili açma

Sahte dil yalnız deneme derlemesinde açılır. Deneme derlemesi `npm run build:e2e` ve `npm run dev:e2e` komutlarıdır. Ürün derlemesinde (`npm run build`) sahte dil kodu yoktur.

1. Deneme sunucusunu `npm run dev:e2e` komutuyla başlatın.
2. Adresin sonuna `?pseudo=en-XA` ya da `?pseudo=ar-XB` yazın.
3. Sahte dili kapatmak için adresin sonuna `?pseudo=off` yazın.

Seçim sekme kapanana kadar geçerlidir.

### Testler

- `pseudo.test.ts` dosyası katalog üretimini, gömülü metin denetimini ve sayfa yönünü dener.
- `pseudo-build.node.test.ts` dosyası ürün derlemesinde sahte dil olmadığını dener.
- `../e2e/pseudo-locale.spec.ts` dosyası tarayıcıda gömülü metni, yatay taşmayı ve sayfa yönünü dener.

Deneme sayfası `../harness/` klasöründedir. Bu sayfadaki her metin katalogdan gelir.

## Kritik iletiler

Kritik ileti, yayından önce her açık dilde bulunması gereken iletidir. Hata, ödeme ve giriş iletileri kritiktir.

Liste `critical-messages.json` dosyasındadır.

- `areas` listesi anahtarın ilk parçasını tutar. Bu alandaki her anahtar kritiktir. Örneğin `payment.card.declined` anahtarı kritiktir.
- `keys` listesi başka alandaki tek anahtarı tutar.
- Fatura hata iletileri `keys` listesindedir. Örneğin `billing.error.name` anahtarı kritiktir.

Yayın testi `critical.test.ts` dosyasıdır. Kritik bir ileti açık bir dilde eksikse test düşer. Kritik olmayan eksik testi düşürmez. O iletide `en-GB` metni görünür.

Açık dil listesi henüz açılış verisinde yoktur. Test şimdilik `en-GB` ve `tr` listesini kullanır.

## Eski istemci ve yeni katalog

Çevirici tanımadığı içerikte ekranı bozmaz. Test `compat.test.ts` dosyasıdır.

- Eksik anahtarda `en-GB` metni görünür.
- Tanınmayan yazımda `en-GB` metni görünür.
- Metin olmayan değerde `en-GB` metni görünür.
- Anahtar `en-GB` kataloğunda da yoksa anahtarın kendisi görünür.

## Katalog kapıları

`npm test` komutu üç kapıyı da koşar. CI bu komutu her PR'da çalıştırır. Testler `cw_p23.node.test.ts` dosyasındadır.

### Kullanılmayan anahtar

Kodda kullanılmayan anahtar testi düşürür. Test anahtarın adını yazar.

- Kapı `scripts/catalog-gate.mjs` dosyasındadır.
- Kapı kodu TypeScript ayrıştırıcısıyla okur. Yorumdaki anahtar kullanım sayılmaz.
- Katalog, test ve e2e dosyaları da kullanım sayılmaz.
- Koddan bir anahtarı silerseniz anahtarı kataloglardan da silin.

### Çevrilmeyecek adlar

Çevrilmeyecek ad her dilde kaynakla aynı yazılır. Örneğin "corecore" adı Kiril harfle yazılmaz.

- Liste sunucunun terim sözlüğünden gelir.
- `npm run contracts:sync` komutu sözlüğü `contracts/glossary.json` dosyasına kopyalar.
- Sözlük henüz yoksa test "AI Studio" adını denetler.
- Kurallar `terms.ts` dosyasındadır.

### Karakter sınırı

Bir anahtara karakter sınırı yazabilirsiniz. Sınır isteğe bağlıdır.

- Sınırlar `limits.ts` dosyasındadır.
- Sınırı aşan çeviri testi düşürür. Test anahtarı, dili ve uzunluğu yazar.
- Değişkenler uzunluğa sayılmaz. Çoğul biçimlerden en uzunu ölçülür.
