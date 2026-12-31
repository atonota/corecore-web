# Kayıt formu

Form, kayıt türünde tanımlanan bölümleri kullanır. Her başlıklı bölüm, görünür başlığıyla adlandırılır.
Başlıksız bölüm, boş başlık göstermez.

Hata metni, alanın hemen altında görünür. Açıklama varsa hata metninden sonra gelir.
Alan, hata metnine `aria-describedby` ile bağlanır. Hatalı alan `aria-invalid` alır.
Kullanıcı alanı değiştirince o alanın hata mesajı kalkar.

Gönderim başarısız olunca canlı bölge hata sayısını bildirir.
Canlı bölge, ekran okuyucuya değişen metni bildirir.
Form, ilk hatalı alanın sekmesini ve bölümünü açar.
Ardından odak, o alana gider. Aynı gönderim yeniden yapılırsa duyuru tekrarlanır.
Odak aktarımı, sekmenin görünmesini bekler. Bu bekleme, hareket süresine bağlı değildir.

Formun başlığı `title` özelliğiyle verilebilir.
Gönderim düğmesinin yazısı `saveActionLabel` özelliğiyle verilebilir.
Bu özellikler verilmezse önceki başlık ve düğme yazısı korunur.
Salt okunur kayıt, form gönderimiyle kaydedilemez.

## Renk alanı ve telefon başlığı

Renk kodu `#` ile başlar. Sonra altı karakter gelir.
Bu karakterler 0 ile 9 arasındaki rakamlar ve A ile F arasındaki harflerdir.
Örneğin `#00aacc` geçerli bir renk kodudur.
Kullanıcı yeni bir kod yazınca form, kaydetmeden önce kodu denetler.
Kod geçersizse form hatayı gösterir. Kullanıcı kodu düzeltip yeniden kaydedebilir.
Kullanıcı eski rengi değiştirmezse form diğer alanları kaydetmesine izin verir.

1. Tab tuşuyla renk düğmesine gidin.
2. Enter veya Boşluk tuşuyla seçiciyi açın.
3. Renk kodunu yazın.
4. Escape tuşuyla renk düğmesine dönün.

Telefonda kayıt yolu sayfayla birlikte kayar. Kayıt başlığı üst şeridin altında kalır.
Kayıt adı uzarsa kullanıcı başlıkta aşağı kayabilir. “Kaydet” düğmesi görünür kalır.

## Yeni kayıt bilgileri

Form, yeni kayıtta bazı alanları önceden doldurabilir.
Bu bilgiyi formu kullanan uygulama verir.
Uygulama, adaptörde `getNewRecordContext` yöntemini tanımlar.
Yöntem her kayıt türü için çalışabilir.

Yöntem şu üç bilgiyi döner:

- `values`: alan adı ve değeri.
- `sources`: değerin geldiği kayıt türü. Örneğin `Employee`.
- `readOnly`: kullanıcının değiştiremeyeceği alanlar. Örneğin hesaplanan bakiye.

Bu tip kayıt görünümüne aittir. Tip, hiçbir sunucu ucuna bağlı değildir.
Ortak adaptör `createDocumentRecordAdapter` bu yöntemi tanımlamaz.
Bu yüzden form sunucuya ön bilgi isteği göndermez.
Yöntem yoksa form, alanları boş açar.

Form, yalnız alan tanımında bulunan bilgileri doldurur.
Kaynağı veya değeri eksik alan boş kalır.
Türkçe ekranda bakiye `8,5 gün` gibi yazılır.
Gerçek sıfır bakiye ekranda `0 gün` olur.
Birim ve sayı biçimi yalnız gösterimde kullanılır.
Sistem, eski başvurudan bakiye kopyalamaz.
Hesaplanan bakiye değiştirilemez. Form bu değeri kaydetme isteğine eklemez.

Dolan alanın altında kaynak notu görünür.
Alan, nota `aria-describedby` ile bağlanır.
Kullanıcı alanı değiştirince kaynak notu kalkar.
Kullanıcı eski değeri tekrar yazsa da not geri gelmez.
Kullanıcı değişiklikleri geri alırsa sistemin kaynak notu yeniden görünür.
Form kaydedilince yeni kayıt kaynak notları kalkar.

Geçersiz sunucu yanıtında form hata gösterir.
Kullanıcı bu ekrandan yeniden deneyebilir.
Ön bilgi isteğinde ağ veya erişim hatası olursa form açılır.
Kişinin adı ve bakiyesi boş kalır. Kaynak notları görünmez.
Ön bilgi isteğindeki 417 hatasında da form açılır.
401 yanıtı oturumun dolduğunu bildirirse mevcut giriş ekranı korunur.
Böylece kullanıcı, süresi dolmuş oturumla form doldurmaz.
Formun alan tanımları alınamazsa mevcut hata ekranı korunur.
Kayıt değişince bekleyen istek iptal edilir.
Geciken yanıt, yeni kaydı değiştirmez.

## Görünüm

Form, Outfit yazı tipini kullanır. Renkler ve ölçüler merkezi tokenlardan gelir.
Token, ortak kullanılan tasarım değeridir.
Hata rengi, ortak `danger` tokenından gelir.
Düğme renkleri, ortak `primary` tokenından gelir.
Kaydedilmemiş değişiklik yazısı, gövde metni rengini kullanır.
Telefonda kontrol yüksekliği en az 48 CSS px olur.
En küçük metin 14 CSS px olur. Gövde metni 16 CSS px olur.
Klavye odağı alt çizgiyle gösterilir. Odaklanınca alanın çevresindeki kenarlık renk değiştirmez.
Bölümlerde dekoratif gölge kullanılmaz.

## Deneme ekranı

İzin formu, onaylı taslaktaki bölüm adlarını kullanır.
Deneme verileri `harness/leaveFixture.ts` dosyasındadır. Ekranda yalnız örnek kişi bilgisi bulunur.
Bu ekran canlı sunucuya bağlanmaz. Deneme ekranı üretim paketine girmez.

Ekranın yolu şöyledir:

```text
/src/views/record/harness/?scenario=leave
```

Yeni kayıt bilgilerini deneyen ekranın yolu şöyledir:

```text
/src/views/record/harness/?scenario=leave-prefill
```

Bu ekran, ortak API istemcisini sahte bir istemciyle değiştirir.
Ekran, üretimde kullanılan yanıt denetimini çalıştırır.
Adrese `&context=empty` eklenirse bilgiler boş gelir.
Adrese `&context=zero` eklenirse bakiye sıfır gelir.
Adrese `&context=no-allocation` eklenirse izin türü ve bakiye boş gelir.
Bu denemede kişinin adı dolu kalır.
Adrese `&context=network` eklenirse ön bilgi isteği ağ hatası verir.
Adrese `&context=forbidden` eklenirse ön bilgi isteği 403 hatası verir.
Adrese `&context=unauthenticated` eklenirse ön bilgi isteği 401 hatası verir.
Bu son deneme, oturum süresinin dolduğunu bildirmez.
Adrese `&context=validation` eklenirse ön bilgi isteği 417 hatası verir.

## Kontroller

Komutları depo kökünde çalıştırın.

```sh
npm run lint
npm run typecheck
npm test -- --maxWorkers=2
npm run build
E2E_PORT=4286 npm run test:e2e -- src/views/record/e2e --workers=2
npm test -- src/views/record/__tests__/color-field.test.tsx
E2E_PORT=4286 npm run test:e2e -- src/views/record/e2e/color-field.spec.ts src/views/record/e2e/sticky-header-focus.spec.ts --workers=2
```

Bölüm ve hata testleri `__tests__/form-validation.test.tsx` dosyasındadır.
Yeni kayıt testleri `__tests__/prefill.test.tsx` dosyasındadır.
Yeni kayıt tarayıcı testleri `e2e/prefill.spec.ts` dosyasındadır.
Tarayıcı testleri `e2e/form-validation.spec.ts` dosyasındadır.
Testler gerçek sunucu isteklerini engelleyen ortak test düzenini kullanır.
Tarayıcı kapsamı Chromium ve WebKit olur. Firefox çalıştırılmaz.
WebKit sonucu, gerçek Safari sonucu sayılmaz.

Gerçek okurla denenmedi.

## Belge yaşam döngüsü (G-71)

Bazı kayıt türleri onaylanır. Sunucu bunu `is_submittable` alanıyla bildirir.
Alan gelmezse form onay düğmelerini göstermez.

1. Kaydedilmiş ve değişmemiş taslakta "Onayla" düğmesi görünür.
2. Taslakta değişiklik varsa önce "Kaydet" görünür.
3. Onaylı kayıtta "İptal et" düğmesi görünür.
4. İptal edilen kayıtta "Değiştir" düğmesi görünür.

"Onayla" ve "İptal et" önce bir onay penceresi açar.
Kullanıcı "Vazgeç" derse kayıt değişmez.
Onay ve iptal isteği kaydın kendi adresine gider. İstek kaydın `modified` değerini taşır.
"Değiştir" iptal edilen kaydın kopyasını yeni taslak olarak kaydeder.
Yeni taslak `amended_from` alanıyla eski kayda bağlanır.
Kopya oluşunca panel yeni kaydın adresini açar. Geri tuşu iptal edilen kaydı açar.

İşlem sürerken form alanları kilitlenir.
İşlem bitince odak kayıt başlığına gider. Ekran okuyucu sonucu okur.
Dosya yüklenirken "Kaydet" ve "Onayla" bekler. Düğme "Dosya yükleniyor" yazar.
Sunucu 403 dönerse form açık kalır. Form "Bu işlem için yetkiniz yok." yazar.
Kayıt sunucuda değiştiyse ve taslak yoksa form yalnız "Sunucu sürümünü yükle" düğmesini gösterir.

Deneme adresi `?scenario=lifecycle` değeridir. `&result=forbidden` ve `&result=conflict` hata verir.

## Sunucu alan hatası

Sunucu bir değeri reddedebilir. Hata metni ilgili alanın altında görünür.

- `MandatoryError` alan adlarını taşırsa form bu alanları işaretler.
- Sunucu mesajı bir alanın etiketini içerirse mesaj o alanın altına gelir.
- İki alan aynı etiketi taşırsa mesaj genel hata alanında kalır.
- Alan bulunmazsa mesaj yalnız genel hata alanında görünür.
