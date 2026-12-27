# İleti kataloğu

Bu klasör ekran metinlerini tutar. Kaynak katalog `en-GB.ts` dosyasıdır. Varsayılan dil `en-GB` dilidir.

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

## Taslak kataloglar

Dört dilin taslak kataloğu vardır. Bu diller Almanca, Fransızca, İtalyanca ve İspanyolcadır.

| Dil | Katalog | Dil düğmesindeki ad |
| --- | --- | --- |
| Almanca | `de-DE.ts` | Deutsch |
| Fransızca | `fr-FR.ts` | Français |
| İtalyanca | `it-IT.ts` | Italiano |
| İspanyolca | `es-ES.ts` | Español |

Liste `drafts.ts` dosyasındadır. Dil etiketi, dili ve ülkeyi birlikte gösteren koddur. Örneğin `de-DE` Almanya Almancasıdır. Taslak dilin etiketi yalnız `drafts.ts` dosyasında yazılır.

Metni ajan taslak olarak yazdı. Dış çeviri hizmetine istek gitmedi. Metni henüz bir insan incelemedi.

### Taslak işareti

Her taslak katalogda `machine-draft` durumu vardır. Notu “makine taslağı, insan incelemesi bekler” olur. Tanım `review.ts` dosyasındadır.

- İşaret katalogdaki her satırı kapsar. Kritik iletiler de bu kapsamdadır.
- `reviewOf(dil, anahtar)` işlevi bir satırın işaretini verir. Örneğin `reviewOf('fr-FR', 'genui.json.unknownBlock')` taslak işaretini verir.
- `en-GB` ve `tr` kataloğu taslak değildir. Bu kataloglarda işlev `undefined` verir.

### Taslak katalog kuralları

1. Taslak katalog kaynak kataloğun bütün anahtarlarını taşır. Bir anahtar eksikse tip denetimi düşer. Tip denetiminin komutu `npm run typecheck` komutudur.
2. Yer tutucuları kaynakla aynı tutun. Örneğin `{count}` aynen kalır.
3. Ürün adlarını çevirmeyin. Örneğin `AI Studio` aynen kalır.
4. Kaynak katalogdaki her yeni metni dört taslak kataloğa da ekleyin.

### Resmî hitap

Taslak kataloglar okura resmî hitap eder.

- Almancada `Sie` yazın. `du` yazmayın.
- Fransızcada `vous` yazın. `tu` yazmayın.
- İtalyancada `Lei` yazın. `tu` yazmayın.
- İspanyolcada `usted` yazın. `tú` yazmayın.

### Fransızca noktalama

Fransızcada soru ve ünlem işaretinden önce dar bölünmez boşluk vardır. Bu boşluğun kodu `U+202F` kodudur. Kaynak dosyada `\u202F` diye yazılır.

Doğru yazım `congé\u202F?` biçimidir. Düz boşluk ve boşluksuz yazım yanlıştır.

Dar bölünmez boşluk satırı bölmez. Bu yüzden soru işareti tek başına alt satıra düşmez.

### Testler

- `cw_p50.test.ts` dosyası işareti, anahtarları, yer tutucuları, hitabı ve Fransızca boşluğu dener.
- `../e2e/cw_p50.spec.ts` dosyası dil düğmesini, Fransızca soru cümlesini ve 320 CSS px Almanca ekranı dener.

## Kritik iletiler

Kritik ileti, yayından önce her açık dilde bulunması gereken iletidir. Hata, ödeme ve giriş iletileri kritiktir.

Liste `critical-messages.json` dosyasındadır.

- `areas` listesi anahtarın ilk parçasını tutar. Bu alandaki her anahtar kritiktir. Örneğin `payment.card.declined` anahtarı kritiktir.
- `keys` listesi başka alandaki tek anahtarı tutar.
- Fatura hata iletileri `keys` listesindedir. Örneğin `billing.error.name` anahtarı kritiktir.

Yayın testi `critical.test.ts` dosyasıdır. Kritik bir ileti açık bir dilde eksikse test düşer. Kritik olmayan eksik testi düşürmez. O iletide `en-GB` metni görünür.

Test açık dil listesini açılış verisinden okur. Taslak kataloglar bütün anahtarları taşır. Bu yüzden taslak dil yayın testini düşürmez.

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
