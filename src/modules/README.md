# Panel modülleri

Bu klasör on sayfanın kayıtlarını ve ekranlarını içerir.
Kabuk, `moduleRegistrations` listesini okur.
Kabuk, seçilen sayfanın `load()` işlevini çağırır.
Sayfa kodu ancak bu çağrıyla yüklenir.

`ModuleProvider` siteyi, hesabı ve ortak istemciyi alır.
Hesap değişince sağlayıcı ekran durumunu sıfırlar.
Bekleyen okuma ve yazma istekleri iptal edilir.
İptal, sunucunun yazmayı geri aldığı anlamına gelmez.
Ekranlar yazmayı kendiliğinden yinelemez.

## Ekran metinleri

Modül metinleri ortak ileti kataloğundadır. Katalog `src/app/locale/messages/` klasöründedir.

- İngilizce metin `en-GB.ts` dosyasındadır. Türkçe metin `tr.ts` dosyasındadır.
- Anahtar `modules.` ile başlar. Örnek anahtar: `modules.settings.save`.
- Bileşen metni `useMessage()` ile okur. Örnek: `m('modules.settings.save')`.
- Dil, dil bağlamından gelir. `ModuleProvider` dili seçmez.
- Bir dilin kataloğu yoksa metin İngilizce görünür. Örneğin `de-DE` seçilince İngilizce metin görünür.
- Değer alan metin ICU biçimindedir. Örnek: `m('modules.users.removed', { role })`.
- Cümle parçalardan kurulmaz. Her cümle katalogda tam yazılır.

Fatura, veri aktarımı, model sağlayıcı ve bağlı hesap metinleri henüz kendi dosyalarındadır.

## Bağlantılar

- Hesap ekranı doğrulanmış profil bilgisini gösterir.
- Hesap silme bağlantısı Press üzerindeki `/account-deletion` sayfasını açar.
- Press kendi oturumunu ve güvenlik belirtecini kullanır.
- Press kimliği yeniden doğrular ve silme onayı alır.
- Panel başka köke silme isteği göndermez.
- İzin işlemleri okunan `modified` değerini değiştirmeden gönderir.
- Yapay zekâ onayı, açılan önerinin farkını ve özet değerini kullanır.
- Sunucu işlemi reddederse ekran başarı göstermez.
- Sunucu sonucu bilinmiyorsa ekran yeniden yazmayı önermez.
- Erişim açıklaması sunucunun kararını gösterir.

## Yapay zekâ sağlayıcıları

Sayfa `/administration/ai-providers` adresindedir. Sayfa Yönetim bölümünün alt sayfasıdır.

- Sayfa kayıtlı bağlantıları listeler. Her satırda durum ve son deneme zamanı görünür.
- "API ekle" formu sunucu kataloğundan çizilir. Kodda sağlayıcı listesi yoktur.
- Sunucu kataloğu 403 dönerse "API ekle" düğmesi görünmez. Rol denetimini sunucu yapar.
- Sır alanı maskelidir. Kaydettikten sonra sır ekranda ve durumda tutulmaz.
- Kayıt sonucu belirsiz kalabilir. Örneğin istek zaman aşımına uğrar. Bu durumda sayfa sır alanlarını temizler. Öteki alanlar formda kalır.
- Bazı sağlayıcıların zorunlu sır alanı vardır. Örnek: Anthropic. Bu sağlayıcılarda yönetici sırrı yeniden yazmadan ikinci kayıt isteği gitmez.
- Bazı sağlayıcıların sır alanı yoktur. Örnek: Ollama. Bu sağlayıcılarda belirsiz sonuçtan sonra "Kaydet" düğmesi yeniden çalışır. Sayfa bu durumda listeyi yeniden okur. Yönetici yeniden kaydetmeden önce bağlantıyı listede aramalıdır. Ekrandaki ileti de bunu söyler.
- Sunucu 409 yanıtı verirse kayıt yapılmamıştır. Bu durumda sır formda kalır. Yönetici biraz bekleyip yeniden kaydedebilir.
- "Kaydet" ve "Bağlantıyı dene" ayrı adımlardır. Deneme sırasında düğme bekler.
- Denemede 429 yanıtı "Çok sık denendi" iletisiyle görünür. Kayıtta aynı yanıt "Çok sık kaydedildi" iletisiyle görünür.
- Kayıt yanıtı bazen gelmez. Örneğin zaman aşımında ya da 5xx yanıtında yanıt gelmez. Sunucu kaydı yazmış olabilir. Bu durumda ekran "İşlem sonucu bilinmiyor" der ve listeyi yeniden okur. Ekran "yeniden deneyin" demez, çünkü her kayıt yeni bir bağlantı açar.
- Kayıttan sonra odak "Bağlantıyı dene" düğmesine gider. Form kapanınca odak "API ekle" düğmesine döner.
- Kayıt sürerken alanlar salt okunur kalır. Açılır listeler açılmaz. İkinci kayıt isteği gitmez (CW-P75).
- Bekleyen kayıt, kayıt sonucu ve belirsiz sonuç bağlantının adını, sağlayıcısını ve hesabını gösterir.
- Kayıt sonucu ile bağlantı denemesi ayrı iletilerdir. Kayıttan sonra "Bağlantı henüz denenmedi." iletisi ayrı satırda görünür.
- Kayıt sürerken formu kapatabilirsiniz. Eski kaydın yanıtı yalnız listeyi yeniler. Yeni taslağı silmez ve onun başarısı gibi görünmez.
- Tarayıcı testi kaydı `saglayici-kayit-bekler` ve `saglayici-kayit-belirsiz` senaryolarıyla bekletir. Test kaydı `/__mock/saglayici/birak` ucuyla bırakır.
- Sağlayıcı uçları `src/api/provider-client.ts` dosyasındadır. Bu dosya ilk yüke girmez. Modül istemcisi onu `aiProviders()` çağrısında yükler.
- Ekran metinleri `ai-providers/messages.ts` dosyasındadır.

## Kimlik

Sayfa `/identity` adresindedir. Kod `identity/` klasöründedir.

- Tarayıcı yalnız kendi sitesini çağırır. Kimlik hizmetini sitenin sunucusu çağırır.
- Uçlar `platform_core.api.identity_console` altındadır. Sözleşme `platform_core-identity-console.openapi.json` dosyasıdır.
- Menü sayfayı bayi hesaplarına göstermez. Diğer yetki kararlarını sunucu verir. Sunucu 403 dönerse sayfa veri göstermez.
- `can_manage` değeri `false` ise sayfa yazma eylemlerini göstermez.
- Kurum değişince eski veri ekrandan kalkar. Geç gelen eski yanıt ekrana yazılmaz.
- Yazma sonucu bilinmiyorsa sayfa listeyi yeniden okur. Sayfa yazmayı yinelemez.
- Kimlik hizmeti kaydı geç yazabilir. Bu yüzden sayfa dönüş adresi ve davet listesini 8 saniye sonra bir kez daha okur. Kayıt listedeyse sayfa başarıyı bildirir. Kayıt listede yoksa kişi yeniden ekleyebilir. Kişi beklerken aynı değeri yeniden gönderemez, başka bir değeri gönderebilir. Değer değişse de sayfa listeyi yine okur.
- Kimlik hizmeti davet edilen kişiye e-posta gönderir. E-posta kabul adresini taşır. Hizmet e-postayı gönderemezse yeni daveti de kaydetmez. Sunucu nedeni hata türünde yazar ve sayfa her neden için ayrı metin gösterir. Yanıttaki `email_queued` alanı yeni e-postanın gidip gitmediğini söyler. Alan boşsa sayfa e-posta sözü vermez. Listedeki `email_failed` alanı gidemeyen e-postayı gösterir.
- Dönüş adresi eklemek ve davet etmek yeni bir giriş ister. Giriş 300 saniyeden eskiyse sunucu kayıt yapmaz.
- Bu durumda sayfa "Yeniden giriş yap" bağlantısını gösterir. Bağlantı yalnız bu sitenin giriş adresini açar.
- Girişten sonra aynı kurum ve uygulama açılır. Numaralar dönüş yolunda durur. Sayfa numarayı yalnız gelen listede varsa kullanır.
- Yazılan değer girişte kaybolmaz. `draft.ts` değeri yalnız tarayıcı sekmesinde tutar. Değer sayfa adresine yazılmaz.
- Sayfa değeri bir kez kullanır ve hemen siler. Başka bir hesap değeri görmez.
- Seçili kurum ve uygulama sayfa adresinde durur. Geri tuşu listeye döner. Yenileme açık uygulamayı korur.
- Davet formunu yalnız kurumun sahibi görür. Sayfa kabul adresini gösterir. Tam adresi sunucu `invitation_url` alanında verir. E-posta kişiye ulaşmazsa sahip bu adresi kişiye kendisi gönderir. Kayıt sonradan listede bulunursa sayfa e-postanın gittiğini söylemez. Alan boşsa sayfa adres göstermez.
- `address.ts` dönüş adresini göndermeden önce denetler. Kural kimlik hizmetinin kuralıyla aynıdır. Son kararı sunucu verir.
- Bir uygulamada en çok 50 dönüş adresi olur.
- Bölüm İngilizce ve Türkçe konuşur. `messages.test.tsx` her metnin iki dilini ve İngilizce sayfaları denetler.
- Sunucu bir sır gönderse bile istemci o alanı ekrana geçirmez.
- Sahte sunucu `src/mocks/identity.ts` dosyasıdır. Durumlar `kimlik-` ile başlayan senaryolarla açılır.

## Özelleştirme

Sayfa `/administration/customization` adresindedir. Sayfa Yönetim bölümünün alt sayfasıdır.

Kurallar AJA-2516 ve AJA-2633 kararlarındadır. Ön uç işi AJA-2534 işidir.

- Kiracı yöneticisi bir belge türü seçer. Sayfa o türün alanlarını listeler.
- "Alan ekle" düğmesi `Custom Field` formunu açar. Belge türü formda kilitlidir.
- Alan adı `custom_` önekiyle gider. Ad boşsa adı sunucu kurar.
- "Yeniden adlandır" ve "Gizle" düğmeleri sunucu uçlarını çağırır.
- Uçlar `set_field_property` ve `list_field_properties` uçlarıdır.
- Ekran `Property Setter` kayıt yoluna yazmaz.
- Hangi alanın değişeceğini sunucu söyler. Ekran sunucunun kararını izler.
- Sunucunun listesinde olmayan alan değiştirilemez.
- Uygulamanın kurduğu alan sistem alanıdır. Bu alanda `is_system_generated` değeri 1 olur.
- Kenar menüsü `list_workspaces` ucundan okunur.
- Menü formunda yalnız iki alan vardır: "Menüde gizle" ve "Sıra".
- Menü kaydı `set_workspace_layout` ucuna gider. Ekran `Workspace` kayıt yoluna yazmaz.
- "Uygulamanın ayarına dön" düğmesi `reset_workspace_layout` ucunu çağırır.
- Operatörün kurduğu sayfa kilitlidir. Bu sayfada düğme yoktur.
- Sunucu bir yazmayı 403 ile reddederse ekran anlaşılır bir hata gösterir.
- Ekran gizlemenin güvenlik ayarı olmadığını yazar.
- Sayfa `Custom Field` ve `Workspace` türlerini okuyabilen kişiye açılır.
- Kapı `Property Setter` okuma iznine bakmaz. Sunucu bu izni yöneticiye vermez.
- Yetkiyi sunucu her istekte yine denetler.
- İstemci `customization/client.ts` dosyasındadır. Bu dosya ilk yüke girmez.
- Uçların sözleşmesi arka uç deposundadır: `contracts/platform_core-customization.openapi.yaml`.
- Bu sözleşme ön uç kopyasına henüz eşitlenmedi. Tipler istemci dosyasında yazılıdır.

## Veri aktarımı

Sayfa `/data-transfer` adresindedir. Sayfa G-97 kaleminin 3. parçasıdır (AJA-2493).

- İçe aktarım Frappe'nin `Data Import` belgesiyle yapılır.
- Kullanıcı önce kayıt türünü seçer. Sonra şablonu indirir.
- Şablonda yalnız yazılabilir alanlar bulunur.
- Kullanıcı dosyayı yükler. Sayfa önce `Data Import` kaydını açar. Sonra dosyayı `File` kaydı olarak ekler.
- Frappe önizlemesi sütunları alanlarla eşler. Kullanıcı eşlemeyi değiştirebilir.
- "Aktarımı başlat" eşlemeyi `template_options` alanına yazar. Sonra aktarımı başlatır.
- Sonuç yalnız "Sonucu göster" düğmesiyle okunur. Sahte ilerleme yoktur.
- Hatalı satırlar "Hata raporu" listesinde satır numarasıyla görünür.
- Dışa aktarım yalnız tanım ucunun verdiği alanları yazar. Tanım ucu yalnız okunabilir alanları verir.
- Sunucu satırda fazladan alan gönderse bile o alan dosyaya yazılmaz. Test `data-transfer/model.test.ts` içindedir.
- Dışa aktarım en çok 5000 kayıt indirir. Fazlası varsa ekran bunu söyler.
- Formül gibi başlayan hücreye başta tek tırnak eklenir. Örnek: `=TOPLA(A1)` değeri `'=TOPLA(A1)` olur.
- "Kişisel verilerim" bölümü KVKK talebini açar. Talep `Personal Data Download Request` kaydıdır.
- Arayüz talebi `platform_core.api.privacy.request_personal_data` ucuyla açar. Gövde boştur.
- Arayüz `/api/resource` yolunu kullanmaz. Frappe panel hesabına bu yolda kayıt açma izni vermez.
- Talep yalnız oturumdaki kullanıcı için açılır. Dosya hazır olunca Frappe e-postayla bağlantı gönderir.
- İstemci `data-transfer/client.ts` dosyasındadır. Bu dosya ilk yüke girmez.

## Panel kapsamı

Sayfa `/administration/coverage` adresindedir. Sayfa Yönetim bölümünün alt sayfasıdır (CW-P157).

- Sayfa sunucunun izin verdiği yolları paneldeki ekran ve işlemlerle karşılaştırır.
- Çekirdek menüler ve dış paketler ayrı listelerde görünür. Paket adı modül listesinden gelir. `frappe` ve `platform_core` bu listede de olsa çekirdek sayılır.
- Her satırın beş durumu vardır: kapsanıyor, karşılığı yok, yetkisiz, kapalı ve sınanmadı.
- Menüdeki DocType bağlantısı yalnız tanım ucu izin verirse kapsanmış sayılır. 403 ve 404 yetkisiz sayılır. Öteki hatalar sınanmadı sayılır.
- DocType dışındaki menü bağlantısının panelde ekranı yoktur. Örneğin `URL` satırı "karşılığı yok" olur. Ayraç satırları ölçülmez.
- Panel bazı türleri menüden atar. Örneğin `Item-Price` adının adresi başka bir türü açar. Bu satır da "karşılığı yok" olur. Kuralı menü ve ölçüm birlikte kullanır: `toShellSidebars` ve `src/shell/menu-groups.ts`.
- Paket ekranı ve işlemi `PANEL_PACKAGE_SURFACES` listesinde kayıtlı değilse "karşılığı yok" olur. Kayıtlı olsa da sunucu kanıtı olmadan "sınanmadı" kalır.
- Site modülü kapattıysa modül satırı "kapalı" olur.
- Menüde satırı olmayan çalışma alanı "karşılığı yok" olur. Menüde satırı olan çalışma alanı bir kez sayılır.
- Sunucu tür tanımını çok büyük olduğu için kısaltırsa satır "karşılığı yok" olur. Liste sayfası bu tanımı hep reddeder.
- Sunucu menüyü çok büyük olduğu için göndermezse sayfa menünün ölçülemediğini yazar. `assertCoverage` hata verir.
- Karşılığı olmayan yollar sayfanın başında ayrıca listelenir. `assertCoverage` bu yollarda hata verir.
- Sınanmayan yol varsa sayfa sayısını yazar. Sayfa bu durumda "her yolun karşılığı var" demez.
- "Yeniden ölç" düğmesi ölçüm sürerken yerinde kalır. Eski sonuç yeni sonuç gelene kadar görünür.
- Yeni ölçüm hata verirse eski sonuç kalır ve sayfa sonucun eski olduğunu yazar. Yetki ya da oturum biterse eski sonuç kalkar.
- Tür sorgularının hiçbiri yanıt almazsa ölçüm hata verir. Bir kısmı yanıt alırsa öteki satırlar "sınanmadı" olur.
- Sayfa kayıt verisi okumaz. Modül listesi, açılış verisi ve tanım ucu yanıtını kullanır.
- Model `app-modules/coverage.ts`, test `src/testing/view_20.test.tsx` dosyasındadır.

## Eksik sözleşmeler

Kaynak, `.pane/backend-ref/backend/contracts/` klasöründeki sözleşmelerdir.
Bu kopyada aşağıdaki kullanıcı ekranları için yeterli sözleşme bulunmuyor:

- Profil düzenleme ve oturum listesi.
- Kullanıcı ve rol yönetimi.
- Site ve plan bilgileri.
- Ayrıntılı yapay zekâ işlem günlüğü.

Kimlik eşitleme uçları, kullanıcı yönetimi yerine kullanılmaz.
Press sözleşmesindeki ek uç listeleri, kullanıcıya açık API tanımı sayılmaz.
Bu ekranlar eksik bağlantıyı açıkça bildirir.
Öneri geçmişi, ayrıntılı işlem günlüğü gibi sunulmaz.
Arka uç sahibi sözleşmeleri tamamlayınca `api-client` sahibi istemciyi bağlar.

## Ortak istemciyi bağlama

`createModuleClient(session.api)` ortak istemciyi modüllere bağlar.
`ModuleProvider` bu istemciyi `client` alanında alır.
`tenant` alanı site kökünü taşır.
`user` alanı Frappe sistemindeki kullanıcı kimliğini taşır.
Bu değer, açılış verisindeki `user.name` alanıyla aynı olmalıdır.
Görünen kişi adı veya Keycloak kimliği burada kullanılmaz.
Kabuk profil bilgisini zaten okuduysa `profile` alanına verebilir.
Böylece profil için ikinci açılış isteği gerekmez.
`mode` alanı örnek veri ile canlı veriyi ayırır.
Sağlayıcı, `AuthGate` içinde kalmalıdır.
`AppProviders` ortak temayı, tasarım değerlerini ve klavye odağını sağlar.
Kabuk, modülleri bu ortak sağlayıcının içinde açmalıdır.
Modüller ortak odak kurallarını kendi içinde yeniden tanımlamaz.

Profil, kabuk başlangıç verisindeki kullanıcıdan okunur.
Okunan kullanıcı adı oturumdaki kullanıcı adıyla uyuşmalıdır.
`accountDeletionStatus` yalnız güvenilir sunucu bilgisini alır.
Bu alan sorgu parametresinden veya tarayıcı deposundan doldurulmaz.
Mevcut sözleşme bu bilgiyi sağlamadığı için kabuk alanı boş bırakır.
Alan dolarsa bekleyen silme durumu gösterilir.
Bu durum tamamlanmış silme anlamına gelmez.
`siteManagerOrigin` verilirse ortak Press adres denetimi çalışır.
`accountSecurityUrl` verilirse adresin kimlik sunucusuna ait olduğu denetlenir.

## Doğrulama

Çalışma dizini depo köküdür.

- `npm test -- src/modules`
- `npm run lint`
- `npm run typecheck`
- `npm run test:e2e`

Türler katı TypeScript ayarlarıyla denetlenir.
Tasarım değerleri ortak tema ve CSS değişkenlerinden gelir.
Tarayıcı kabulü 320 CSS px genişlikten başlar.
Firefox bu projede kapsam dışıdır.

Gerçek okurla denenmedi.
