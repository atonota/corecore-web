# qwen yönlendirme testi

Bu belge bir altyapı testidir. Amacı, ProPR'ın yeni bir PR'ı
otomatik incelemeye alırken yerel qwen modeline yönlendirip
yönlendirmediğini kanıtlamaktır.

## Neden var

ProPR'ın PR inceleme ve çakışma çözme yükü, kotası dolan modellerden
boş olan yerel modele kaydırıldı. Bu PR, o yönlendirmenin gerçek bir
işte çalıştığını göstermek için açıldı.

## Beklenen

ProPR bu PR'ı gördüğünde otomatik inceleme başlatır. İnceleme en
yüksek öncelikli modele gider. Sıra en üstte yerel qwen modelidir.

## Not

Bu belge ürün içeriği değildir. İnceleme çalıştıktan sonra PR kapatılır
ve dosya ana dala girmez.
