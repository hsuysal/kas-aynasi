# Kas aynası

Canlı sürüm: https://hsuysal.github.io/kas-aynasi/

Kamerayla çalışan 3B kas anatomisi uygulaması. Sunucu kodu yoktur; klasörü HTTPS veren herhangi bir statik barındırmaya (ör. GitHub Pages) koymak yeterlidir.
Bilgisayarda denemek için: `python3 -m http.server 8000`, sonra `http://localhost:8000`. (Dosyaya çift tıklayarak açılmaz.)

- `app.js` arayüz ve çizim, `rig.js` kamera noktalarından kemik ve açı hesabı, `data.js` kas bilgileri ve kas–eklem ilişkileri
- `data/` 3B modeller, `model/` MediaPipe takip modelleri, `lib/` three.js ve MediaPipe
- `hazirlik/model_hazirla.py` BodyParts3D ağlarından `data/` üreten betik (içindeki yollar düzenlenmelidir)

## Sınırlar
Kas boyu eklem açılarından nitel olarak tahmin edilir (0–100, kişiye göre kalibre değildir). EMG, kuvvet veya aktivasyon ölçülmez.

## Lisans
3B modeller: BodyParts3D, © The Database Center for Life Science, CC BY-SA 2.1 Japan; sadeleştirilip iskelete bağlandı, `data/` aynı lisansla paylaşılmalıdır.
three.js: MIT. MediaPipe: Apache 2.0.
