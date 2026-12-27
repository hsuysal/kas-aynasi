# Kas ve kemik aynası

Canlı sürüm: https://hsuysal.github.io/kas-aynasi/

Kamerayla çalışan 3B kas ve kemik anatomisi uygulaması. Üstten Kas, Kemik, Düzlem ya da Egzersiz seçilir; ezber kartları ve tanıma testi hepsinde çalışır. Egzersiz bölümünde 13 kas grubu için en az onar fitness egzersizi vardır; agonist, sinerjist, antagonist ve sabitleyici kaslar ayrı renkte gösterilir. Sunucu kodu yoktur; klasörü HTTPS veren herhangi bir statik barındırmaya (ör. GitHub Pages) koymak yeterlidir.
Bilgisayarda denemek için: `python3 -m http.server 8000`, sonra `http://localhost:8000`. (Dosyaya çift tıklayarak açılmaz.)

- `app.js` arayüz ve çizim, `rig.js` kamera noktalarından kemik ve açı hesabı, `data.js` kas bilgileri ve kas–eklem ilişkileri, `bones.js` kemik bilgileri, `moves.js` düzlem, eksen ve hareketler, `exercises.js` egzersizler, kas rolleri ve kaynaklar, `ekipman.js` egzersiz duruşu çözümü ve ekipman çizimi
- `en.js` İngilizce metinler. Site Türkçe açılır; sağ üstteki TR / EN ile değişir, `?lang=en` bağlantısı doğrudan İngilizce açar. Metin ekleyince `node hazirlik/dil_denetim.mjs` eksik çeviriyi bulur
- `data/` 3B modeller, `model/` MediaPipe takip modelleri, `lib/` three.js ve MediaPipe
- `hazirlik/model_hazirla.py` BodyParts3D ağlarından `data/` üreten betik (içindeki yollar düzenlenmelidir)
- `hazirlik/surum.py` dosyalara sürüm numarası ekler; her değişiklikten sonra, yayından önce çalıştırılmalıdır

## Sınırlar
Kas boyu eklem açılarından nitel olarak tahmin edilir (0–100, kişiye göre kalibre değildir). EMG, kuvvet veya aktivasyon ölçülmez. Egzersiz duruşları şematiktir. Kaynağı olan egzersizlerde çalışmanın özetindeki bulgu verilir; ölçülmeyen kasların rolü kasın işlevinden çıkarılmıştır (OpenStax Anatomy and Physiology 2e, Bölüm 11).

## Lisans
© 2026 hsuysal. Tüm hakları saklıdır. Siteyi kullanmak ücretsizdir; özgün kod, metin ve tasarım yazılı izin olmadan kopyalanamaz veya yeniden yayımlanamaz. Ayrıntı: [LICENSE](LICENSE). Aşağıdaki bileşenler bu notun dışındadır, kendi lisanslarına tabidir.

3B modeller: BodyParts3D, © The Database Center for Life Science, CC BY-SA 2.1 Japan; sadeleştirilip iskelete bağlandı, `data/` aynı lisansla paylaşılmalıdır.
three.js: MIT. MediaPipe: Apache 2.0.
