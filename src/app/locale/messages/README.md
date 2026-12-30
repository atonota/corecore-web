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

## Çevirmen metin düzenleme kipi

Çevirmen metni sayfanın kendi yerinde görür ve düzenler (CW-P21).

- Adrese `?translate=on` yazılınca istemci sunucudan çevirmen oturumunu denetler (`platform_core.api.translation.get_session`).
- Yetkisi olmayan kullanıcıda sunucu `403` döner ve kip açılmaz.
- Kip açılınca her katalog metnine `data-message-key` özniteliği eklenir.
- Metne dokununca alttan açılan pencere katalog anahtarını, `en-GB` kaynak metnini, `metadata.ts` içindeki bağlam notunu ve karakter sınırını gösterir.
- Pencere yerel `<dialog>` öğesidir ve `showModal()` ile açılır. Bu yüzden bildirim ve kayıt pencereleri gibi açık bir pencerenin de üstünde durur. Pencere metinleri `translate-editor.json` dosyasındadır. Bu metinler ve pencere kodu yalnız `?translate=on` ile iner.
- Taslak çeviri `platform_core.api.translation.save_draft` ucuna `status: "draft"` ile gider ve ekran yeni metni hemen gösterir.
- Deneme sunucusunda (`npm run dev:e2e`) `sessionStorage.setItem('atonota.mock-senaryo', 'rol-translator')` yazılıp sayfa `?translate=on` ile açılarak denenir.
- Kip açıkken ekranın altında "Çeviri kipi açık" göstergesi ve "Kipi kapat" düğmesi durur. Sayfada açık bir pencere varsa gösterge o pencerenin sonuna taşınır. Sayfa ve telefon menüsü göstergenin yüksekliği kadar alt boşluk alır. Kip kapanınca odak sayfanın ana içeriğine geçer. Adrese `?translate=off` yazmak da kipi kapatır.
- Kip açıkken metne dokunmak pencereyi açar. Düğmenin ya da menünün asıl işi için pencerede "Asıl eylemi yap" düğmesi vardır. Bu düğme telefonda da çalışır.
- Değişmiş metin Escape, arka plan, kapatma ya da Vazgeç ile hemen silinmez. Pencere önce uyarır. İkinci deneme metni siler.
- Yer tutucunun adı ve türü kaynakla aynı kalmalıdır. Örneğin `plural` biçimi düz değişkene dönerse kayıt yapılmaz.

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
