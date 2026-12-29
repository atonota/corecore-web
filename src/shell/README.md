# Uygulama kabuğu (`src/shell/`)

Bu klasör uygulamanın kabuğudur. Kabukta sidebar, sayfa başlığı ve yönlendirme vardır. Kararlar `design/source/control-size-config.json` dosyasından gelir.

## Telefon kararı: alt çubuk ve çekmece

Telefonda ekranın altında dört düğmeli bir çubuk vardır. Karar model belgesinin 6. bölümündedir (AJA-982b).

Düğmeler sırayla şunlardır:

1. "Bekleyenler": ana sayfayı açar.
2. "Ara": menüyü açar. Komut alanı "Ara" kipine geçer ve odak komut alanına gider.
3. "Asistan": asistan sayfasını açar.
4. "Menü": menüyü açar.

Menü kapanınca odak menüyü açan düğmeye döner. Menü Escape tuşuyla ve "Menüyü kapat" düğmesiyle kapanır.

Sidebar telefonda çekmece olarak kalır. Çekmece masaüstüyle aynı içeriği taşır. İçinde komut alanı, iş grupları ve çalışma alanı seçici vardır. Kimlik şeridindeki "Menüyü aç" düğmesi de aynı çekmeceyi açar.

Yatay telefonda alt çubuk sol kenara geçer. Kararı CSS verir: `(orientation: landscape) and (max-height: 499px)`. React ağacı değişmez. Bu yüzden yön değişince form verisi ve odak korunur. Sol çubuk kabuğun üst kenarından başlar. Kimlik şeridini ve kabuğun üstündeki notu örtmez.

Sanal klavye açılınca alt çubuk gizlenir. Karar `useVirtualKeyboard.ts` dosyasındadır. Görünür alan (`visualViewport`) pencerenin %20'sinden fazla küçülürse klavye açık sayılır. Yakınlaştırma klavye sayılmaz. Cihaz adı ve user-agent kullanılmaz.

Telefonda alt menü sağda açılmaz. Ekranda yer yoktur. Alt menü üst öğenin altında, çekmecenin içinde açılır. Açmak için üst öğeye dokunun. İkinci dokunuş alt menüyü kapatır. Klavye kuralları aynıdır.

## Ne zaman telefon kabuğu açılır

Telefon kabuğu şu sorguyla açılır: `(max-width: 767px), (max-height: 499px)`.

- Genişlik 767 px ya da altındaysa telefon kabuğu açılır.
- Yükseklik 499 px ya da altındaysa da telefon kabuğu açılır. Yatay telefon bu yüzden telefon kabuğunda kalır.
- Tablet ve masaüstü geniş kabuğu kullanır.

Sidebar her iki kabukta aynı DOM yerindedir. Kabuk değişince sidebar yeniden kurulmaz. Bu yüzden yön değişiminde açık panel ve odak korunur.

## Geniş ekran

- Solid varsayılandır. Genişlik 288 px olur.
- Rail isteğe bağlıdır. Genişlik 68 px olur. Anahtar sidebar başlığındadır.
- Rail tercihi tarayıcıda saklanır. Saklama kapalıysa tercih yalnız o oturumda kalır.
- Alt menü sağdaki panelde açılır. Kurallar F1–F6 maddeleridir.

### Geniş ekran parçası

Geniş ekrana özel kod ayrı bir parçadadır. Parçanın klasörü `src/shell/wide/` klasörüdür.

- Parçanın tek girişi `src/shell/wide/index.ts` dosyasıdır.
- Parçada rail anahtarı, sağ alt menü paneli ve kayan zemin vardır.
- Parçanın stilleri `src/shell/wide/wide.css` dosyasındadır.
- Kabuk parçayı yalnız `import()` ile yükler. Yükleyici `layout/wideKit.ts` dosyasıdır.
- Kabuk parçayı yalnız geniş ekranda yükler. Telefon parçayı indirmez.
- Parça gelmeden önce sidebar dolu çizilir. Alt menü tıklama ve klavyeyle menünün içinde açılır.
- Parça yüklenemezse kabuk aynı biçimde çalışır. Uyarı gösterilmez.
- Kabuktaki hiçbir dosya bu klasörü durağan `import` ile almaz. `wide/static-import.node.test.ts` bunu denetler.
- `wide/manifest.node.test.ts` derleme listesini denetler. Geniş parça ilk açılış dosyalarında olmaz.

Alt menü şu yollarla açılır:

1. Fare öğenin üzerine gelir. Panel 60 ms sonra açılır.
2. Klavye odağı öğeye gelir. Panel hemen açılır.
3. Kullanıcı öğeye tıklar ya da dokunur.

Klavye kuralları şunlardır:

- Sağ ok panelin ilk öğesine geçer.
- Aşağı ve yukarı ok panel içinde gezinir.
- Sol ok ya da Escape paneli kapatır. Odak üst öğeye döner.
- Üst öğede Escape paneli kapatır. Odak üst öğede kalır.

## Kayan hover zemini (G1–G3)

Fare menü öğesinin üzerine gelince açık renkli bir zemin belirir. Zemin öğeden öğeye kayar. Süre 200 ms'dir.

- Fare menüye dışarıdan girerse zemin hareketsiz yerleşir.
- Fare menüden çıkarsa zemin yerinde solar.
- Klavye odağı da zemini taşır.

## Sayfa başlığı

Varsayılan çeşit "Araç çubuklu" çeşittir. Kurallar HD1–HD6 ve VT1–VT3 maddeleridir.

Başlık yedi veri durumunu gösterir: normal, canlı, yükleniyor, boş, hata, seçim ve kaydedilmemiş.

Geniş ekranda başlık sabit kalır. Sayfa gövdesi başlığın altında kayar. Gövde kayınca başlığın altında gölge belirir.

Telefonda başlık sayfayla birlikte kayar. Telefon ekranı kısadır. Sabit başlık içeriğin çoğunu kapatırdı. Telefonda yalnız üst çubuk sabittir. Üst çubukta menü düğmesi vardır.

## İçeriğe geç bağlantısı

Kabuğun ilk Tab durağı “İçeriğe geç” bağlantısıdır. Bağlantı yan menüyü atlatır (WCAG 2.4.1).

- Enter tuşu odağı `main` öğesine taşır. Sonraki Tab içeriğin ilk kontrolüne gider.
- Bağlantı adresi ve geçmişi değiştirmez. Bu yüzden çıkış uyarısı açılmaz.
- Bağlantı odakta değilken ekranın dışında durur ve yer kaplamaz.
- `main` yalnız odaktayken `tabindex` taşır. Böylece sayfaya tıklamak `main` öğesine odak vermez.
- Odağı `layout/focusContent.ts` taşır. Destek paylaşımı bandı da aynı yardımcıyı kullanır.
- İçeriğin odak göstergesi, üst kenardaki tek düz çizgidir. Yüksek kontrastta çizgi `CanvasText` rengini alır.
- Menü ya da tam ekran panel açıkken bağlantı çizilmez.

Kod `layout/SkipLink.tsx` dosyasındadır. Tarayıcı testi `e2e/skip-link.spec.ts` dosyasıdır.

### Menüden klavyeyle açılan sayfa

Kullanıcı menüdeki bağlantıya Enter ile basarsa odak yeni sayfanın içeriğine geçer.
Böylece kullanıcı menünün kalan bağlantılarını geçmez.
Aynı kural komut kutusunda ve telefondaki alt çubukta da geçerlidir.

- Odak ancak istenen sayfa gerçekten açılınca taşınır. Taslak sorusu geçişi durdurursa odak içeriğe geçmez.
- Açık sayfanın bağlantısı da odağı içeriğe taşır.
- Kural dar şeritte, sağ alt menüde ve telefon çekmecesinde de geçerlidir.
- Fare, dokunma, yeni sekme ve tarayıcının Geri düğmesi odağı taşımaz.
- Sayfa odağı kendisi verirse kabuk o odağı değiştirmez.
- Grubu açıp kapatan düğme odağı taşımaz.

Kod `layout/MenuFocus.tsx` dosyasındadır. Tarayıcı testi `e2e/menu-focus.spec.ts` dosyasıdır.

Kişi sayfa yüklenirken Tab, ok tuşu ya da fareyle başka yere geçerse odak yeni yerinde kalır.

Komut kutusunda kural iki yolla çalışır:

- Kullanıcı sayfa açan hazır eylem düğmesine klavyeyle basar.
- Kullanıcı arama sonucunu Enter ile açar.

Yalnız arama yapınca sayfa değişmez ve odak arama alanında kalır.
Örnek gösteren hazır eylem sayfa açmaz ve odağı taşımaz.
Alt çubuktaki "Ara" ve "Menü" düğmeleri panel açar. Bu düğmeler odağı içeriğe taşımaz.
"Ara" odağı arama alanına verir. Arama bağlantısı yoksa alan çizilmez ve odak menünün kapatma düğmesine gider.

Bağlantı olmayan bir kontrol sayfa açacaksa `navigate` çağrısından hemen önce `expectPage(adres)` çağırın.
Bu işlev `layout/pageRequest.ts` dosyasındadır. İkinci bir odak düzeneği kurmayın.

## Metin alanının ölçüm kutusu

Kendiliğinden büyüyen metin alanı, boyunu gizli bir kutuyla ölçer. Kutuyu kütüphane sayfaya ekler.
Canlı sunucunun CSP kuralı kutunun satır içi stilini engeller. O zaman kutu görünür ve alan yanlış büyür.
`src/design/textarea-measure.ts` bu stili CSP kuralına uyan yolla yazar. Tarayıcı testi `e2e/textarea-measure.spec.ts` dosyasıdır.

## Rotalar

Rota kaydı `routes.ts` dosyasındadır. Adres yardımcıları `paths.ts` dosyasındadır.

Her iş kendi sayfası için `lazyRoutes` listesine yalnız kendi satırını ekler. Başka işin satırı değiştirilmez. Satırın dört alanı vardır:

1. `path`: react-router yolu.
2. `label`: menü etiketi.
3. `icon`: Phosphor ikonu.
4. `load`: tembel yükleyici. Örnek: `() => import('@/modules/satis/TeklifPage')`.

Kuralın tamamı dosyanın başındaki yorumdadır. `routes.test.ts` biçimi denetler.

`ShellApp` rotaları şu sırayla ekler:

1. `lazyRoutes` satırları.
2. Koleksiyon yolları (`collectionRoutes`). Bu yolların sahibi kabuktur.
3. Bilinmeyen adres için "Sayfa bulunamadı".

Modül sayfaları `src/modules/registry.ts` dosyasındaki `moduleRegistrations` listesinden gelir. Kabuk her kaydı `lazyRoutes` listesine bir satır olarak ekler. Menü etiketi kaydın Türkçe adıdır. Modüller menüde "Asistan" bağlantısından sonra görünür. Sayfa dosyası yalnız sayfa açılınca istenir.

## Panel yolu

Canlıda panel `/panel/` yolunda sunulur. Yerel geliştirme kök yolda çalışır.

- Yolu derleme ayarı belirler: `vite/base-path.ts`. Üretim kipi `/panel/` kullanır. Geliştirme ve e2e kipi `/` kullanır.
- `ATONOTA_BASE` ortam değişkeni varsayılanı ezer. Örnek: `ATONOTA_BASE=/ npm run build`.
- Router `basename` değerini `import.meta.env.BASE_URL` değerinden alır. Rota kayıtları önek yazmaz.
- Kabuk rotalarındaki `/panel/ai` yolu canlıda `/panel/panel/ai` olur. Yol çalışır. Adı sadeleştirmek ayrı bir iştir.
- Uygulama içindeki yol `src/app/base-path.ts` ile bulunur. Örnek: `/panel/atonota-login` için `/atonota-login`.
- Girişten dönüş adresi tarayıcının tam yoludur. Yani canlıda `/panel/` öneki de gider.

## Menü verisi

Menü yalnız açılabilen sayfaları gösterir. Menüyü `nav.ts` dosyası kurar. Sıra şöyledir:

1. Rota kaydındaki parametresiz sayfalar gelir. Modül kayıtları da bu listededir.
2. Sonra sunucunun sidebar grupları gelir. Uygulama girişi grupları `viewData.navigation` alanıyla verir.

Gruplar açılış verisinden (`get_bootstrap`) gelir. Grupta yalnız DocType bağlantıları vardır. Sahte sunucunun açılış verisinde grup yoktur. Bu yüzden sahte sunucuyla menüde grup görünmez.

### Ofis araçları

"Ofis araçları" grubu posta, takvim ve dosyalar gibi ürünleri gösterir. Grup "Yönetim" grubundan önce gelir. Aynı ürünler ana sayfadaki "Açabileceğiniz bölümler" listesinin sonunda da yer alır.

1. Listeyi sunucu verir. İstek `platform_core.api.app_modules.call` ucuna gider. Modül `suite_modules`, eylem `list_products` olur.
2. Uygulama girişi listeyi `viewData.navigation.loadProducts` ile verir. Sayfa bu isteği beklemez. Menü ve ana sayfa aynı yanıtı kullanır.
3. `products.ts` yanıtı denetler. Bilinmeyen ürünü ve güvensiz yolu atar. Yol yalnız aynı sitede olabilir. Örnek: `/mail`. Yolun sonunda basit bir sorgu olabilir. Örnek: `/drive/recent?type=drawing`.
4. Ürün adları ortak katalogdadır. Anahtarlar `shell.products.` ile başlar. Sunucunun gönderdiği başlık gösterilmez.
5. Boş listede ve 403 yanıtında grup görünmez. Panel ileti göstermez.
6. İlk istek ağ hatası veya sunucu hatasıyla düşerse panel "Ofis araçları yüklenemedi." iletisini gösterir. İletinin yanında "Yeniden dene" düğmesi vardır. Düğme yalnız ürün listesini yeniden ister.
7. Sonraki istek düşerse eski grup kalır. Menünün geri kalanı da böyle davranır.
8. "Yönetim" grubu ürün listesini en çok 500 milisaniye bekler. Liste daha geç gelirse ürünler menünün sonuna eklenir. Böylece "Yönetim" bağlantıları yerinden oynamaz.
9. Ürün, panelin dışında ayrı bir sayfadır. Bağlantı düz `<a href>` öğesidir. Tarayıcı sayfayı baştan yükler.

Yeni ürün eklemek için `products.ts`, `productNav.ts` ve iki dil kataloğunu değiştirin. Sahte sunucuda ürünleri `urunler-acik` senaryosu açar. `urunler-gec` listeyi 2 saniye geç verir. `urunler-hata` ilk istekte 500 döndürür.

### Yetki süzgeci (G-94)

Menü, kullanıcının açamadığı sayfayı göstermez. Süzgeç `nav.ts` içindeki `permittedNav` işlevidir.

1. Modül kaydı, sayfanın okuduğu DocType adlarını `requires` alanında yazar. Örneğin "Genel ayarlar" sayfası `PLT Tenant Settings` türünü okur.
2. Kabuk bu türleri `viewData.navigation.loadReadable` ile sunucuya sorar.
3. Uygulama girişi her tür için tanım ucunu (`get_doctype`) çağırır. Sunucu okuma yetkisi yoksa 403 verir.
4. Sunucunun sidebar grupları Frappe'nin izin süzgecinden geçmiştir. Gruptaki türler okunabilir sayılır.
5. Rota bağlantıları ve sunucu grupları aynı süzgeçten geçer. Hızlı eylemler de süzülmüş gruplardan gelir.

Kodda rol adı yoktur. Yetki bilgisi gelmezse menü yetki isteyen sayfayı göstermez.

Kullanıcı sekmeye dönünce kabuk menüyü ve yetkiyi yeniden çeker. İstek düşerse kabuk eski menüyü ve eski yetkiyi korur. Örneğin ağ kesikken sayfa içeriği kalkmaz. Sunucu 500 ya da 429 yanıtı verirse de sayfa içeriği kalkmaz. Kabuk yalnız sunucunun açık ret yanıtını yetki bilgisi sayar. Örneğin 403 yanıtı açık rettir. Kabuk, kullanıcı sekmeye yeniden dönünce bir kez daha dener.

### Bayi menüsü (G-169, G-170)

Bayi rolleri yalnız "Hesap", "Site ve plan" ve "Müşteriler" gruplarını görür. Süzgeç yine `permittedNav` işlevidir.

1. "Müşteriler" sayfası `Reseller Customer Link` türünü ister (`requires`). Bu ad menüde bayi hesabının işaretidir.
2. Kiracı sayfaları aynı adı `excludes` alanında yazar. Bayi bu sayfaları görmez.
3. Kabuk bayi hesabını tanım ucuyla tanımaz. Tanım ucu bu türe bayiye de 403 verir (AJA-945).
4. Kabuk bunun yerine `viewData.navigation.loadAccountKind` işlevini çağırır. İşlev bayi müşteri listesi ucunu (`platform_core.api.reseller.list_customers`) çağırır.
5. Uç 200 dönerse hesap bayi hesabıdır. Boş liste de 200 sayılır. Kabuk o zaman `Reseller Customer Link` adını okunabilir sayar.
6. Uç 403 dönerse hesap kiracı hesabıdır.
7. Başka bir hata gelirse hesap bayi sayılmaz. Kabuk "Hesap türü denetlenemedi" notunu gösterir.
8. Modül sayfası menüyle aynı kuraldan geçer (`moduleAllowed`). Kural kapalıysa sayfada "Bu sayfayı açma yetkiniz yok" notu görünür.
9. Sayfa içindeki yazma düğmeleri rollere bakar (`src/modules/access.ts`). Örneğin "Reseller Assistant" yeni müşteri isteği düğmesini görmez.

Süzgeç yalnız ekranı düzenler. Yetkiyi sunucu her istekte yine denetler.

Canlı menüde uydurma sayı yoktur. Ajan listesi için sunucuda veri yoktur. Bu yüzden canlı menüde ajan bölümü gizlidir. Üst çubuktaki çalışma alanı adı da gizlidir.

Örnek gruplar ve örnek ajanlar yalnız deneme sayfasında görünür. Deneme sayfası `/_demo/shell` adresidir. Bu sayfa yalnız e2e derlemesinde vardır. Flyout, kayan zemin ve bağlantı odağı testleri bu sayfada koşar.

Modül sayfası `ModuleProvider` içinde açılır. Ortamı uygulama girişi `viewData.modules` alanıyla verir. Ortamı `createShellModuleEnvironment` kurar. Bu işlev istemciyi `createModuleClient` ile ortak API istemcisinden yapar. Örnek:

```tsx
<ShellApp
  viewData={{
    modules: createShellModuleEnvironment({ api: session.api, tenant, user }),
  }}
/>
```

`user` değeri Frappe kullanıcı kimliğidir. Bu değer açılış verisindeki `user.name` alanıdır. Ortam verilmezse modül sayfası "Modül bağlantısı kurulmadı" yazar.

Bazı ilk adres parçaları ayrılmıştır: `_demo` ve `panel`. Bu adresler koleksiyon ya da kayıt sayfasına hiçbir zaman düşmez. Örneğin `/_demo/tablo` adresinin satırı yoksa "Sayfa bulunamadı" görünür.

AI Studio satırı `/panel/ai` adresidir. Satır `shellFeatures.aiStudio` ayarının arkasındadır. Ayar açıktır. Yükleyici `src/ai/studio/AiStudioPage.tsx` dosyasını tembel yükler.

Sayfa dosyası yüklenemezse "Sayfa yüklenemedi" görünür. Örneğin ağ kopmuş ya da yeni sürüm yayımlanmış olabilir. "Yeniden dene" düğmesi sayfayı yeniden yükler. Kabuk bu sırada yerinde kalır.

Sayfalar `React.lazy` ile yüklenir. Kabuk hemen çizilir. Sayfa gelene kadar yalnız içerik alanı bekler.

Adres örnekleri şunlardır:

- `/` ana sayfadır.
- `/satis/teklif` bir koleksiyon sayfasıdır.
- `/satis/teklif?gorunum=kanban` aynı sayfanın Kanban görünümüdür.
- `/satis/teklif/TEK-0003` tek kayıt sayfasıdır.

## Görünümler ve veri bağlantısı

Koleksiyonu yalnız `views-collection` işinin `CollectionView` bileşeni çizer. Kabuk kendi tablosunu çizmez.

Liste rotası `/:module/:doctype` adresidir. Bu rota `pages/CollectionRoute.tsx` dosyasını tembel yükler. Dosya önce liste tanımını getirir. Sonra `CollectionView` bileşenini çizer.

Kabuk API istemcisi kurmaz. Veri bağlantısını uygulama girişi verir. Örnek:

```tsx
<ShellApp
  viewData={{
    collection: {
      loadDefinition: ({ module, doctype }, signal) => /* API ile tanımı getir */,
      source: apiCollectionSource,
    },
  }}
/>
```

Bağlantı verilmezse liste sayfası "Veri kaynağı bağlı değil" yazar.

Kayıt rotası için de aynı kural geçerlidir. Uygulama girişi kayıt rotasını `views-record` işinin `RecordView` bileşenine bağlar. Kayıt istekleri oturumun ortak API istemcisinden geçer. Sayfa çerçevesini (`shell-page`, `shell-body`) kabuk çizer. Kayıt bileşeni yalnız içeriği verir. Kayıt bağlantısı yoksa `pages/RecordPage.tsx` örnek formu gösterir. Bu yalnız deneme sayfasında olur.

Liste tablosunda kayıt adı kayda giden bağlantıdır. Adresi kabuk verir: `routes.record(module, doctype, name)`.

## Yan menünün sunucu verisi

Bu bölüm 24 Kasım 2026 Salı günü yazıldı. Canlı panelde örnek veri gösterilmez. Örnek veri yalnız `/_demo/shell` deneme sayfasında görünür.

### Çalışma alanı seçici

- Veri `viewData.workspaces` alanından gelir. Tür `ShellWorkspaceData` türüdür.
- Bu sürümde çalışma alanı oturumun kiracısıdır. Kiracı, oturumun Frappe sitesidir.
- Uygulama girişi adı site adresinden kurar. Örnek: `https://acme.atonota.net` adresi `acme.atonota.net` adını verir.
- Tek çalışma alanı varsa seçici açılır liste değildir. Ad sade görünür ve Tab sırasına girmez.
- Birden çok çalışma alanı varsa seçici açılır liste olur.
- Veri yoksa yalnız logo görünür.

### Hızlı eylemler

- Hızlı eylemler sunucunun sidebar gruplarından gelir. Gruplar Frappe'nin izin süzgecinden geçer.
- Bu yüzden kullanıcının açamadığı sayfa hızlı eylem olmaz.
- En çok 3 eylem görünür. Sayı `QUICK_ACTION_LIMIT` sabitindedir.
- Liste boşsa bölüm çizilmez.

### AI kredisi

- Sayaç `viewData.credit.load` işlevinden okur. Tür `ShellCreditData` türüdür.
- İşlev `null` döndürürse sayaç görünmez. İstek başarısız olursa da sayaç görünmez.
- Bağlantı yoksa sayaç görünmez. Uydurma sayı gösterilmez.

Arka uçta kredi ucu yoktur. Önerilen sözleşme şudur:

- Uç adresi `GET /api/method/platform_core.api.model.get_credit` olur.
- Yanıt örneği `{ "message": { "used": 250, "total": 1000 } }` biçimindedir.
- `used` ve `total` sıfır ya da daha büyük tam sayıdır. `total` sıfırsa sayaç görünmez.
- Kiracının kredisi yoksa yanıt `{ "message": null }` olur.

Bu uç OpenAPI sözleşmesinde yoktur. API istemcisi OpenAPI sözleşmesinden üretilir. Bu yüzden istemciye ve sahte sunucuya elle uç eklenmedi. Uç arka uca eklenince `api-client` işi istemciyi üretir. Sonra uygulama girişi `credit.load` işlevini bağlar.

### AI Studio

- Taşıyıcı `viewData.ai` alanından gelir. Tür `ShellAiData` türüdür.
- Bağlantı yoksa AI Studio "AI Studio bağlantısı kurulmadı" yazar. Sahte ajan çalışmaz.
- Sahte taşıyıcı yalnız e2e derlemesinde açılır. Ekran kaynağı "Sahte sunucu" diye yazar.

### Ana sayfa (Bekleyenler)

Ana sayfa “Bekleyen işiniz yok.” mesajını gösterir.
Kullanıcı mesajın altında açabileceği modülleri görür.
Menü ve ana sayfa aynı yetki kurallarını kullanır.
Kenar çubuğu bekleyen iş sayısını göstermez.

Testler `pages/HomePage.test.tsx`, `cw_p30.test.ts` ve `e2e/cw_p30.spec.ts` dosyalarındadır.

## Yardımcı panel

Yardımcı panelin yeri kabuktadır. Panelin içeriği `ai-studio` işinindir. İçerik `AppShell` bileşenine `assistant` özelliğiyle verilir. İçerik yoksa kısa bir not görünür.

- Kimlik şeridinde "Asistan" düğmesi vardır. Düğme paneli açar ve kapatır.
- Panel tıklama, dokunma, Enter ve Space ile açılır. Fare üstüne gelince panel açılmaz.
- Geniş ekranda panel sağdaki ızgara sütunudur. Genişliği `--shell-assist-w` tokenıdır. Sayfa içeriği daralır, örtülmez.
- Telefon kabuğunda panel alttan tam boy açılan iletişim kutusudur. Geri kalan kabuk etkileşime kapanır.
- Escape ve kapatma düğmesi paneli kapatır. Odak paneli açan düğmeye döner.
- Başka bir düğme de paneli açabilir. Düğme `useAssistPanel()` kancasını kullanır. Örneğin `toggle(e.currentTarget)`. Panel kapanınca odak o düğmeye döner.
- Reduced motion tercihinde panel hareketsiz açılır.

## Odak perdesi yalnız iletişim kutusundadır

Odak perdesini yalnız iletişim kutusu açar. Menü, alt menü paneli, çalışma alanı listesi, yardımcı panel ve sayfa perde açmaz. Telefon çekmecesi kendi arka zeminini kullanır.

## Geçici bağlantılar

`foundation` işi iki parçayı henüz `main` dalına koymadı. Kabuk bu parçaları geçici olarak kendisi kurar.

1. **Tokenlar.** `tokens.ts` değerleri kaynak dosyadan okur. `src/design/` dışa aktarımı gelince `tokens.ts` oradan okuyacak.
2. **Odak perdesi.** `focus-dim/` klasörü D1–D5 kararını uygular. `src/engines/focus-dim/` gelince `useFocusDim` o motoru çağıracak.

3. **Adlı değerler.** `shell.css` dosyasının başında adlı değer bölümü vardır. Kaynakta karşılığı olmayan boşluk, ölçü ve süreler oradadır. `foundation` boşluk ve hareket tokenlarını koyunca bölüm oraya taşınır. Bölüm dışında sabit değer yazılmaz. `shellCss.node.test.ts` bunu denetler.

Bileşenler yalnız `useFocusDim` kancasını ve `shellTokens` nesnesini kullanır. Bu yüzden geçişte bileşen kodu değişmez.

## Kabuk metinleri

Kabuk metinleri ortak katalogdadır. İngilizce metin `src/app/locale/messages/en-GB.ts` dosyasındadır. Türkçe metin `tr.ts` dosyasındadır. Kabuk anahtarları `shell.` ile başlar.

Bileşen metni `useMessage` kancasıyla okur. Böylece dil değişince metin de değişir. Modül düzeyinde metin saklamayın.

Yardımcı panelin örnek akışı `assist/sampleMessages.ts` dosyasındadır. Bu dosya iki dili birlikte taşır. Örnek metin böylece dil kataloğuna yük olmaz.

- `shell-language.test.tsx` İngilizce kabukta Türkçe metin arar.
- `shell-language.node.test.ts` kaynakta tek dilli metin arar.
- `e2e/shell-language.spec.ts` aynı aramayı tarayıcıda yapar.

## Denemeler

Birim testleri `npm test` ile koşar.

Tarayıcı testleri `src/shell/e2e/` klasöründedir. Testler kabuk deneme sayfasında koşar. Deneme sayfası derlenmiş çıktıdır. Geliştirme sunucusu tembel sayfada sayfayı yeniden yüklüyordu. Bu da testleri kararsız yapıyordu.

Kök Playwright ayarı bu klasörün testlerini çalıştırır. `npm run test:e2e -- src/shell/e2e/` komutu kabuk testlerini başlatır.

Matris kök ayarla aynıdır: Chromium ve WebKit, iPhone 13 profili. Firefox koşulmaz.

Deneme sayfası `harness/` klasöründedir. Tema geçicidir. `?tema=acik` adresi açık temayı açar. `?yol=/satis/teklif/TEK-0003` adresi kabuğu bu yolda açar. Deneme sayfasında kayıt bağlantısı yoktur. Bu yüzden kayıt adresi örnek formu çizer. Örnek form testi bu yolu kullanır.

### Rozet ve dokunma alanı

Rozet yazısı merkezi `--color-text` rengini kullanır. Seçili rozetin zemini `--color-tint` rengidir.
Test, saydam zeminleri ve kayan fare üstü zeminini birlikte hesaplar.
Her durumda yazı kontrastı en az 4,5:1 olmalıdır.

Dokunmatik giriş varsa hedef alan `--hit-target` değerini kullanır.
Menü, arama, filtre ve sekmelerin görünen boyutu korunur.
Sekmelerin görünmez dokunma katmanı `::before` üzerindedir.
Ant Design, `::after` katmanını fare üstü görünümü için kullanır.
Görünüm sekmeleri arasındaki boşluk, dokunma alanlarının çakışmasını önler.
Kaydırma kutusundaki boşluk, bu alanların kırpılmasını önler.

`npm run test:e2e -- src/shell/e2e/hit-contrast.spec.ts` komutu bu kuralları sınar.
Test, gerçek dokunma noktalarını ve dış kenardan etkinleşmeyi kontrol eder.
WebKit'in 320 piksel projesinde dokunma ayrıca açılır.
Ekran genişliği tek başına dokunmatik giriş anlamına gelmez.

## Kimlik şeridi ve iş grupları

Kimlik şeridi kiracıyı, ortamı ve kipi gösterir.
Kiracı adı açık çalışma alanından gelir.

Ortam yazısı sunucunun açılış yanıtından gelir. Uygulama sonucu `testSite` alanıyla kabuğa verir.
Beş durum vardır:

| Sunucunun yanıtı                             | `testSite`  | Şeritteki yazı |
| -------------------------------------------- | ----------- | -------------- |
| `environment: "test"`                        | `true`      | “Deneme”       |
| `environment: "live"`                        | `false`     | “Canlı”        |
| Yanıt geldi ama alan yok (eski sunucu)       | `false`     | “Canlı”        |
| Yanıtta tanınmayan bir ad var                | `undefined` | “Doğrulanıyor” |
| Yanıt henüz gelmedi ya da uygulama okuyamadı | `undefined` | “Doğrulanıyor” |

Yanıt geç gelirse kabuk yazıyı düzeltir. İlk istek düşerse kabuk sekmeye dönüşte menüyü yeniden ister. Yazı da bu yanıtla düzelir.
Panel örnek veriyle çalışıyorsa (`modules.mode` değeri `example`) yazı her durumda “Deneme” olur.
`testSite` yalnız yazıyı değiştirir. Sayfaların veri kipi değişmez.
Kabuk ortamı adresten veya derleme türünden tahmin etmez.
Kip, komut alanındaki seçimi gösterir.
Dar menüye geçince kip korunur.

Menü bağlantıları önce mevcut yetki süzgecinden geçer.
`groupNavigation` sonucu iki iş grubuna ayırır.
Gruplar “Bakmak ve onaylamak” ve “Yönetim” adlarını taşır.
Sunucu ürün verirse araya “Ofis araçları” grubu girer.
Boş grup görünmez.
Aynı sayfa yalnız bir kez görünür.
Başka bir işi yapan bağlantı korunur.
Eski açılır menü örnekleri yalnız deneme sayfasında kalır.

Şerit telefonda üstte kalır.
Kabuk şeridin gerçek yüksekliğini ölçer.
Kaydırma payı bu ölçüye uyar.
Böylece şerit klavye odağını örtmez.
Menü bağlantılarında `tabIndex={0}` vardır.
Bu ayar macOS WebKit içinde Tab ile gezinmeyi sağlar.
Odak göstergesini yalnız ortak klavye modu açar.

En küçük kabuk metni 14 px, gövde metni 16 px olur.
Değerler `tokens.ts` dosyasındadır.
Telefon menüsünün bağlantı yüksekliği en az 48 px olur.
Düğmelerin görünmeyen dokunma alanı mevcut ortak kurala uyar.
Menü hareketi ortak simetrik eğriyi kullanır.

İlgili kontroller şu komutlarla çalışır:

```sh
npm run lint
npm run typecheck
npm test
npm run build
E2E_PORT=4199 npm run test:e2e -- src/shell/e2e/identity-navigation.spec.ts
E2E_PORT=4199 npm run test:e2e -- src/shell/e2e src/shell/sidebar/e2e --project=chromium-320 --project=chromium-desktop --project=webkit-320 --project=webkit-desktop --workers=3
```

Kimlik denemesi `identity/harness/` klasöründedir.
Bu deneme gerçek sunucuya bağlanmaz.
Üretim derlemesi bu deneme girişini içermez.
Görsel referans dosyaları bu işte değiştirilmez.

## Yardım kulakçığı (G-137)

Sayfanın sağ kenarında "Yardım" kulakçığı durur. Kulakçık bir düğmedir ve `aria-expanded` taşır.

- Panel sayfa yardımını, sık görevleri ve "Kendi kendine destek modu" anahtarını gösterir.
- Anahtar `role=switch` taşır. Tercih tarayıcıda `atonota.shell.selfHelp` anahtarıyla saklanır.
- Mod açıkken alan ve sayfa yardım işaretleri görünür. Mod kapalıyken işaret çizilmez.
- Alan işareti ekran okuyucuya alan adıyla duyurulur. Örnek: "Başlık alanının yardımı".
- Panel AI panelinin sağ yuvasını kullanır. Genişlik kaynaktaki `aiStudio.layout.right` değeridir.
- Panel yan yana sığmazsa tam ekran çekmece olur. Eşik sidebar, panel ve 600 px okunur içerik toplamıdır.
- Escape paneli kapatır. Odak paneli açan öğeye döner: kulakçık ya da alan işareti.
- Çekmece modunda Escape her yerden kapatır. Sabit modda Escape yalnız odak panelde, paneli açan öğede ya da hiçbir öğede değilken kapatır. Örneğin formdaki açılır listeyi Escape ile kapatmak paneli kapatmaz.
- Panel kodu ilk yüke girmez. Kulakçık ilk kez açılınca panel parçası iner.
- Fare ya da odak kulakçığa gelince indirme önceden başlar.
- Panel inene kadar boş ve gizli bir yer tutucu durur. Böylece `aria-controls` her zaman var olan bir öğeyi gösterir.
- Panel bir kez inince kapalıyken de DOM'da kalır. Böylece yön değişince açık panel, anahtar ve odak korunur.
- Panel `Switch` bileşenini `@/components/controls/Switch` dosyasından alır. Toplu dosya `InputNumber` ve `Radio` parçalarını da pakete sokar.
- Giriş ekranının indirdiği antd modülleri `antd-initial` parçasında toplanır (`vite.config.ts`). Böylece tembel panel giriş parçalarını bölmez.

Bileşen yardımı ve bağlantılar da yapıldı (G-137, G-138).

- Mod açıkken bileşen yardım işareti görünür. Örnek: kayıt formunun başlığındaki işaret.
- Bileşen işareti ekran okuyucuya bileşen adıyla duyurulur. Örnek: "Kayıt formu bileşeninin yardımı".
- Bileşen kimliği yardım kaydındaki `component_id` değeridir. Kayıt formu için değer `record-form` olur.
- Panel bileşen yardımını `getComponentHelp` ucundan okur.
- Alan işareti belge türünü `HelpDoctype` bağlamından alır. Kayıt görünümü bu bağlamı verir.
- Belge türü varsa panel alan yardımını `getFieldHelp` ucundan okur.
- Sunucu yardımı yoksa alan yardımı Frappe alan açıklamasından gelir.
- Panel "Tur", "Belge" ve "Destek talebi" bağlantılarını gösterir.
- Adresler sunucudaki yardım kaydından gelir. Kodda adres yoktur.
- Sunucu bir bağlantıyı vermezse o bağlantı çizilmez. İstek başarısız olursa da bağlantı çizilmez.
- Panel adresi ayrıca denetler (`links.ts`). Yalnız `https` adresi ya da site içi yol kabul edilir.
- Örneğin `javascript:` ile başlayan adres çizilmez.
- Sunucu sözleşmesi `contracts/openapi/platform_core-help.openapi.yaml` dosyasıdır. Sürüm `0.2.0` olur.
- Uygulama girişi bağlantıyı `src/app/view-data.ts` içinde kurar. Kabuk API istemcisi kurmaz.

Alan için yardım yoksa "Yardım iste" düğmesi görünür (AJA-6426).

- Sunucu yardım bulamazsa `none` yanıtı döner. Yanıtta `request_help` işlemi vardır.
- Bu durumda panel "Bu alan için yardım metni yok." yazar. Altında "Yardım iste" düğmesi görünür.
- Düğme yardım panelini kapatır ve asistan panelini açar.
- Asistan kapanınca odak alanın yardım işaretine döner.
- Alan okunamıyorsa (`unavailable`) düğme görünmez.
- Uzun yardım metni dar panelde sarılır. Satırdan uzun sözcük bölünür ve panel taşmaz.

PR #40 incelemesinden sonra şu kurallar eklendi (AJA-2668).

- Panel parçası inmezse kabuk ve form yerinde kalır. Panel kapanır ve içerikte "Yardım yüklenemedi" iletisi görünür. Hata sınırı `help/HelpBoundary.tsx` dosyasıdır.
- Kullanıcı kulakçığa yeniden basınca parça yeniden istenir.
- "Tur", "Belge" ve "Destek talebi" bağlantıları yeni sekmede açılır. Bağlantılar `rel="noopener noreferrer"` taşır. Böylece kullanıcı kaydedilmemiş formunu kaybetmez.
- Site içi yardım yolları bu arayüzün sayfası değildir. Örneğin `/tours/record` yolu sitenin kendi sayfasıdır. Bu yüzden yönlendiriciden geçmez.
- Sayfa değişince panel alan yardımını bırakır ve sayfa yardımına döner. Odak yerinde kalır.
- Panel sabit moddan çekmeceye geçince odak panele taşınır. Örneğin kullanıcı telefonu çevirince bu olur.
- Başarısız yardım isteği saklanmaz. Kullanıcı işareti yeniden açınca istek yeniden gider. Başarılı yanıt saklanır.
- Onay kutusu alanının yardım işareti kutunun yanında durur. Tablo hücresinde işaret çizilmez.
- Kulakçığın görünen genişliği 32 px kalır. Dokunma katmanı `--hit-target` kadar genişler. Sayfa yardım işareti de `--hit-target` kadar yüksektir.

## Çevrimdışı uyarısı, bildirim sayacı ve global arama (G-93)

Bu bölüm 2 Aralık 2026 Çarşamba günü yazıldı. Kaynak iş AJA-6427 kaydıdır.

### Çevrimdışı uyarısı

- Tarayıcının bağlantısı kopunca sayfanın üstünde bir uyarı görünür.
- Bağlantı gelince uyarı kendiliğinden kalkar.
- Uyarı `role="status"` taşır. Ekran okuyucu uyarıyı kullanıcının işini kesmeden okur.
- Kod `src/shell/status/OfflineNotice.tsx` dosyasındadır.

### Okunmamış bildirim sayacı

- Sayaç kimlik şeridinde, asistan düğmesinin yanında durur.
- Sayıyı sunucu verir. Uç `frappe.client.get_count` ucudur. Tür `Notification Log` olur.
- Sunucu yalnız kullanıcının kendi bildirimlerini sayar.
- Sayaç `role="img"` taşır. Adı tam sayıyı söyler. Örnek: "3 okunmamış bildirim".
- Sayı 99'dan büyükse rozet "99+" gösterir. Ad yine tam sayıyı söyler.
- Okunmamış bildirim yoksa sayaç görünmez. İstek başarısız olursa da görünmez.
- Bağlantı geri gelince sayaç sayıyı yeniden okur.

### Global arama

- Komut alanı "Ara" kipindeyse metin global aramaya gider.
- Uç `frappe.utils.global_search.search` ucudur.
- İzin süzgeci sunucuda kalır. Panel sonuçları kendi başına süzmez.
- Panel her sonucun türünü tanım ucuna sorar. Tanım ucu okunamaz tür için 403 verir. Panel bu türün sonucunu göstermez.
- Sonuç kayıt sayfasına bağlantı olur. Türün modülü bilinmezse sonuç düz metin kalır.
- Arama bağlantısı yoksa menüden bir sayfa seçebilirsiniz. Soru ve işlem örnekleri metninizi göndermez.

### Testler

- Birim testleri: `src/shell/status/*.test.tsx`, `src/shell/sidebar/CommandSearch.test.tsx`, `src/app/view-data-search.test.ts`.
- Tarayıcı testi: `src/shell/e2e/status-search.spec.ts`. Arama testi telefon menüsünde koşar.
- Sahte sunucu senaryosu `uc-okunmamis-bildirim` sayacı 3 yapar.
