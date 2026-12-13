# Hat kuralları

İş aracı bu dosyayı başlattığı her işe ekler. Bu kurallar `AGENTS.md` dosyasındaki kurallarla birlikte geçerlidir.

## İşin kaynağı

- Her iş tek bir gereksinim kalemidir. Kalemin kimliği işin başlığında yazar. Örneğin başlıkta "G-73" yazar.
- Yalnız o kalemi yapın. Başka kalemin işini bu işe katmayın.
- Kalemin metni ve kabul ölçütü işin açıklamasındadır. Açıklamada olmayan bir özellik eklemeyin.

## Tek PR

PR, `main` dalına açılan birleştirme isteğidir.

- Bir kalem tek PR ile biter.
- Önce düşen testi yazın. Sonra kodu yazın.
- İnceleme düzeltmesini ve güvenlik düzeltmesini aynı PR'da yapın.
- PR açıklamasına gereksinim satırını yazın. Örnek satır şudur: `Gereksinim: G-73`
- PR açıklamasına yazdığınız testi ve çalıştırdığınız komutları da yazın.
- Her komutun sonucunu `pass`, `fail`, `not_run` ya da `not_applicable` olarak yazın.

## Yeni iş açmayın

- GitHub'da yeni iş kaydı açmayın. Alt görev açmayın. İkinci bir PR açmayın.
- Kapsam dışı bir sorun görürseniz sorunu düzeltmeyin. Sorunu PR açıklamasında "Kapsam dışı bulgular" başlığına yazın.
- İnceleme, test ya da kayıt için ayrı iş istemeyin. Bu adımlar aynı PR'ın parçasıdır.

## Öncelik sırası

1. Önce belirsizliği giderin.
2. Sonra engeli kaldırın.
3. Sonra işin kalanını yapın.

## Belirsizlik

Belirsizlik, cevabı bilinmeyen sorudur. Örneğin iş metni iki biçimde anlaşılabilir.

- Belirsizliği tahminle kapatmayın.
- Cevabı önce iş metninde ve kodda arayın.
- Cevabı bulamazsanız soruyu PR'a yazın. O parçayı yapmayın.

## Engel

Engel, işin istenen biçimde bitmesini durduran şeydir. Örneğin gereken sunucu ucu arka uçta yoktur.

1. Küçültülmüş ya da sahte bir çözüm teslim etmeyin.
2. Yaptığınız yarım değişikliği geri alın.
3. Son mesajınızın son satırını `PROPR_BLOCKED:` ile başlatın.
4. Bu satıra engeli ve gereken şeyi yazın.

Örnek satır şudur:

```text
PROPR_BLOCKED: Kayıt listesi ucu arka uçta yok. İş için bu uç gerekir.
```

## Hat

- Bu depo Panel hattıdır. Hat aynı anda tek PR yürütür.
- Arka uç ayrı bir depodadır. Arka uçta değişiklik zorunluysa bunu engel olarak bildirin.
- Ortak dosyada yalnız kendi satırlarınızı ekleyin.

## Birleştirme ve kimlik

- PR'ı kendiniz birleştirmeyin. `main` dalına doğrudan yazmayın.
- Commit mesajına yapay zekâ imzası ve ortak yazar satırı eklemeyin.
