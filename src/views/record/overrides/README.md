# Doctype özelleştirmeleri

Bu klasör, kayıt formunun kaçış kapısıdır.
Form alanları normalde sunucudan gelen tanımla çizilir.
Bir doctype için özel alan gerekirse buraya bir dosya ekleyin.

1. Dosyanın adını doctype adından türetin. Örnek: `expense-claim.tsx`.
2. Dosya varsayılan olarak bir `RecordOverride` nesnesi verir.
3. Nesnenin `doctype` alanı doctype adını tam taşır. Örnek: `Expense Claim`.
4. `fields` nesnesinde her alan adı için bir çizici yazın.

Form, görünürlük, zorunluluk ve salt okunur kurallarını yine kendisi uygular.
Çizici yalnız alanın kutusunu değiştirir. Etiket, yardım ve hata metni korunur.
Çizici `a11y.controlId` değerini kutunun `id` özniteliğine verir.

Aynı doctype iki dosyada yazılırsa uygulama açılmaz.
Tipler `src/views/record/overrides.ts` dosyasındadır.
