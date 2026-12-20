# Güvenlik incelemesi · Aralık 2026 (prod öncesi)

Üç ayrı inceleme yapıldı: Claude (govulncheck, staticcheck, `-race` testleri ve hedefli kod okuma),
grok CLI ve agy CLI (Gemini Neon). grok ve agy salt okunur çalıştı; dosyalara dokunmadıkları kontrol edildi.
Bulgular kodda tek tek doğrulandı, düzeltildi ve ayrı bir test sunucusunda saldırı senaryolarıyla denendi.
Düzeltmeler: commit `6ed7b71` (ve öncesinde aynı gün `f16c176`).

Her madde: **nerede**, **nasıl istismar edilebiliyordu**, **ne yapıldı**.

## Kritik

### 1. Google ile girişte hesap ele geçirme
- **Nerede:** `google.go`, Google girişinde e-postaya göre hesap eşleştirme.
- **İstismar:** Saldırgan kurbanın e-postasıyla şifreli bir hesap açar (e-posta doğrulanmıyordu). Kurban
  sonradan "Google ile devam et" dediğinde sistem onu sessizce saldırganın hesabına bağlar. Saldırgan
  şifresiyle girip kurbanın her şeyini okur.
- **Düzeltme:** Aynı e-postada şifreli bir hesap varsa Google girişi bağlama yapmıyor; "önce e-posta ve
  şifrenle giriş yap" diyor.

### 2. `ADMIN_EMAILS` ile admin olma
- **Nerede:** `auth.go` `ensureAdmin`.
- **İstismar:** `ADMIN_EMAILS` içindeki adres henüz kayıtlı değilse, saldırgan o adresle şifreli hesap açar
  ve anında admin olur: tüm üyeler, canvaslar, SMTP/Google ayarları onun eline geçer.
- **Düzeltme:** `ADMIN_EMAILS` artık yalnızca Google'ın doğruladığı (Google ile giriş yapmış) hesaplara
  uygulanıyor.

## Yüksek

### 3. Şifre değişince eski oturumların açık kalması
- **Nerede:** `auth.go` oturum çerezi (`setSession`, `currentUser`), `account.go` şifre değiştirme.
- **İstismar:** Çerezi çalınan biri, kurban şifresini değiştirse ya da admin hesabı kapatsa da 30 gün
  boyunca girmeye devam eder.
- **Düzeltme:** Her hesapta bir oturum sayacı (`Epoch`) var ve çerez imzasına giriyor. Şifre değişince ya da
  hesap kapatılınca sayaç artıyor, diğer tüm tarayıcılar çıkış yapmış oluyor; mevcut tarayıcı açık kalıyor.

### 4. Canvas şifresinin herkesçe denenebilmesi
- **Nerede:** `hub.go` `unlockCanvas`.
- **İstismar:** Canvas kimliğini bilen herkes (o canvasa girme izni olmasa bile) şifreyi sınırsızca
  deneyebiliyor, ayrıca canvasın var olup olmadığını öğrenebiliyordu.
- **Düzeltme:** Şifre yalnızca o canvasa zaten girebilecek biri için kontrol ediliyor; diğerleri
  "Canvas bulunamadı" alıyor.

### 5. Görüntüleyenin yabancıları kapalı canvasa davet etmesi
- **Nerede:** `auth.go` `makeInvite`, `inviteGrant`.
- **İstismar:** Sahip canvası "yalnızca davetliler" yapar. Bir görüntüleyen davet bağlantısı üretip
  dışarıdan birine verir; o kişi üye olur. Davet, davet eden çıkarıldıktan sonra da çalışıyordu. Ayrıca
  giriş zorunlu sunucularda her üye siteye davet üretebiliyordu (davetle kayıt kuralı delinir).
- **Düzeltme:** Canvas daveti için düzenleme yetkisi gerekiyor; davet eden yetkisini kaybedince davet
  geçersiz. Siteye davet yalnızca adminlerde.

### 6. Yayınlanan bölümün başka sayfaların kartlarını sızdırması
- **Nerede:** `publish.go` `inSection`.
- **İstismar:** Çok sayfalı bir canvasta 1. sayfadaki bir bölüm yayınlanır. Aynı koordinatlardaki 2. sayfa
  kartları (ör. özel notlar) ve dosyaları da herkese açık yayın sayfasında görünür.
- **Düzeltme:** Yalnızca bölümle aynı sayfadaki kartlar yayına giriyor.

### 7. Bileşenle başka canvaslara yazma
- **Nerede:** `components.go` `compApply`, `compDelete`, `compCreate`.
- **İstismar:** Bir canvastan çıkarılan biri, kendi bileşenini güncelleyerek o canvastaki örnekleri
  (kilitli kartlar dahil) değiştirmeye devam edebiliyordu. `compDelete` sunucudaki tüm canvasları yeniden
  yayınlıyordu (yük). Misafirler bileşen oluşturabiliyordu.
- **Düzeltme:** Güncelleme yalnızca kişinin hâlâ düzenleyebildiği canvaslara ve kilitsiz kartlara gidiyor;
  silme yalnızca değişen canvasları yeniliyor; misafirler bileşen oluşturamıyor.

### 8. Kilit altında bcrypt ile sunucuyu dondurma
- **Nerede:** `account.go` e-posta değiştirme.
- **İstismar:** Yanlış şifreyle art arda e-posta değiştirme isteği, her seferinde bcrypt + bekleme süresini
  genel hesap kilidi altında çalıştırıyordu; tüm girişler ve istekler bekliyordu.
- **Düzeltme:** Şifre kontrolü kilit dışında yapılıyor.

### 9. Sınırsız büyüme
- **Nerede:** `board.go` (`write`, `create`), tüm JSON API'leri.
- **İstismar:** Bir düzenleyici ya da misafir, betikle dev kart metinleri ve sınırsız kart üretip
  belleği ve veritabanını doldurabiliyordu; girişte yüzlerce MB'lık JSON gönderilebiliyordu.
- **Düzeltme:** Başlık 300, gövde 20.000 karakter, yapılacak listesi 1000 madde, canvas başına 5000 kart.
  JSON istek gövdeleri 1 MB ile sınırlı.

## Orta

### 10. Açık yönlendirme
- **Nerede:** `static/auth.js` ve `google.go` `safeNext` (`next=` parametresi).
- **İstismar:** `/login?next=/\kotu.com` ya da araya sekme karakteri konmuş bir adres; tarayıcı bunu
  `//kotu.com` diye yorumlar ve girişten sonra kullanıcıyı sahte siteye götürür (oltalama).
- **Düzeltme:** Yalnızca bu sitedeki yollar kabul ediliyor; `//`, ters bölü ve kontrol karakterleri reddediliyor.

### 11. Clickjacking ve eksik güvenlik başlıkları
- **Nerede:** `main.go`.
- **İstismar:** Uygulama başka bir siteye görünmez bir çerçeveyle gömülüp sahibine "sil" gibi düğmelere
  tıklatılabiliyordu. Tam adresler (canvas kimliği, davet kodu) Referer ile dışarı sızabiliyordu.
- **Düzeltme:** Her yanıtta `X-Frame-Options: DENY` (yayın sayfaları `/p/` hariç), `nosniff` ve
  `Referrer-Policy: strict-origin-when-cross-origin`.

### 12. Proxy arkasında `Secure` olmayan çerezler
- **Nerede:** `auth.go`, `google.go`, `trial.go`.
- **İstismar:** HTTPS'i bir proxy sonlandırınca çerezler `Secure` işaretsiz gidiyordu; HTTP üzerinden
  çalınabilirdi.
- **Düzeltme:** `X-Forwarded-Proto: https` geldiğinde de `Secure` işaretleniyor.

### 13. Girişte hesap var/yok bilgisinin sızması
- **Nerede:** `auth.go` `login`.
- **İstismar:** Var olan hesapta bcrypt çalıştığı için yanıt daha uzun sürüyordu; "hesap kapatılmış"
  mesajı şifresiz görünüyordu. E-posta listesi çıkarılıp şifre denemesi yapılabilirdi.
- **Düzeltme:** Her zaman bir bcrypt çalışıyor (test: 492 ms ve 493 ms); "kapatılmış" yalnızca doğru
  şifreyle söyleniyor.

### 14. Yedek geri yüklemede sıra hatası
- **Nerede:** `backup.go` `restoreCanvas`.
- **İstismar:** Yetki kontrolünden önce yedek dosyası okunup ayrıştırılıyordu: yetkisiz biri disk/CPU
  harcatabilir ve yedeklerin varlığını öğrenebilirdi.
- **Düzeltme:** Önce yetki, sonra dosya.

### 15. `/account` sayfasında kaçırılmamış ad
- **Nerede:** `static/account.js`.
- **İstismar:** Hesap adına HTML yazılırsa hesap sayfasında çalışırdı (kendi hesabında XSS).
- **Düzeltme:** Etiketler `esc()` ile kaçırılıyor.

## Düşük ve hata düzeltmeleri
- Şifreler bcrypt'in okuduğu 72 baytla sınırlandı (uzun şifrelerin çakışması önlendi).
- Yayın anahtarı karşılaştırması sabit süreli (`hmac.Equal`).
- Son admin hesabını silince yine bir admin kalıyor.
- "Erişimin yok" ekranı açılırken çöküyordu; görüntüleyenler canvası listeden çıkaramıyordu. İkisi düzeldi.
- Testlerde veritabanı yokken kayıt zamanlayıcısının çökmesi giderildi.

## Açık kalanlar (prod öncesi önerilen)
1. **Bağımlılıklar:** Go 1.27.4, `golang.org/x/net` v0.51.0 ve `quic-go` v0.59.0'da 11 bilinen açık var
   (çoğu HTTP/2 ve HTTP/3 kaynaklı bellek/DoS). Go 1.27.5, x/net v0.64.0 ve quic-go v0.59.1'e geçilmeli.
2. **Dosya erişimi:** `/uploads` ve `/files` canvas yetkisini kontrol etmiyor. Dosya adları rastgele
   (128 bit) ve tahmin edilemez, ama bir adres sızarsa şifreli canvasın dosyası açılabilir.
3. **Hız sınırı:** Giriş, `/try`, şifre denemeleri ve yüklemelerde IP başına sınır yok; depolama kotası
   gösteriliyor ama uygulanmıyor.
4. **Açık bağlantılar:** Kapatılan bir hesabın zaten açık olan canvas bağlantısı, sayfa yenilenene kadar sürüyor.
5. **İlk admin:** Boş sunucuya ilk kaydolan admin olur; prod'a çıkar çıkmaz ilk hesabı kendin aç.
6. **CSP:** Uygulama sayfalarında İçerik Güvenlik Politikası yok (ikinci savunma hattı).
7. **`PUBLIC_URL`:** Prod'da mutlaka ayarlanmalı; yoksa davet bağlantıları isteğin Host başlığından kuruluyor.
