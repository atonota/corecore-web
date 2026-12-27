# Trusted Types: rapor kipinden zorunlu kipe geçiş

Bu koşul G-145 gereksinimine dayanır. Kaynak iş AJA-6875 kaydıdır.

Trusted Types başlığı bugün rapor kipindedir. Başlığın adı `Content-Security-Policy-Report-Only` olur. Tarayıcı bu kipte yazımı engellemez. Tarayıcı yalnız ihlali bildirir.

Başlık şu dört koşul birlikte sağlanınca zorunlu kipe geçer:

1. `tests/e2e/trusted-types.spec.ts` testi CI'daki bütün tarayıcı projelerinde geçer.
2. `tests/e2e/xss.spec.ts` testi CI'daki bütün tarayıcı projelerinde geçer.
3. Paneli sunan katman aynı yönergeyi önce rapor kipinde gönderir. Bu katman `corecore` deposundaki `panel_csp` işlevidir.
4. Deneme ortamında toplanan ihlal raporu sayısı sıfırdır.

Geçiş tek bir sürümde yapılır. Geliştirici şu üç işi aynı PR'da yapar:

1. `vite/security-headers.ts` dosyasında başlığın adını `Content-Security-Policy` yapar.
2. `tests/e2e/trusted-types.spec.ts` ve `vite/security-headers.node.test.ts` testlerini zorunlu başlığı bekleyecek biçimde değiştirir.
3. `panel_csp` işlevine aynı yönergeyi zorunlu olarak ekler.

Zorunlu kipte yeni bir ihlal görülebilir. Bu durumda başlık rapor kipine geri alınır. Sonra ihlalin nedeni düzeltilir.

