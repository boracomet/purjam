package main

import (
	"log"
	"time"
)

// Three example canvases that show PurJam in real use: a student's term, a
// software team's sprint and a creative agency's campaign. They are added
// once on first start (and again from the admin panel if deleted). Every
// person and company in them is made up. They are written in Turkish here and
// shown in their owner's language: a text changed here changes in samples/ too.

type demoBuilder struct {
	b    *BoardState
	t    int64
	last string
}

func newDemo() *demoBuilder {
	return &demoBuilder{b: emptyBoard(), t: nowMs() - 3*24*3600*1000}
}

func (d *demoBuilder) add(c *Card) *Card {
	c.ID = randomID()
	d.t += 7 * 60 * 1000
	c.Time = d.t
	if c.Done == nil {
		c.Done = []bool{}
	}
	if c.Tasks {
		n := 1
		for _, ch := range c.Body {
			if ch == '\n' {
				n++
			}
		}
		for len(c.Done) < n {
			c.Done = append(c.Done, false)
		}
	}
	d.b.Cards = append(d.b.Cards, c)
	d.b.Events = append([]Activity{{c.Time, c.Author, c.Title, "ekledi"}}, d.b.Events...)
	return c
}

func (d *demoBuilder) link(from, to *Card, style string) {
	d.b.Links = append(d.b.Links, &Link{ID: randomID(), From: from.ID, To: to.ID, Style: style})
}

func (d *demoBuilder) section(title string, color int, x, y, w, h float64) *Card {
	return d.add(&Card{Kind: "section", Title: title, Color: color, X: x, Y: y, W: w, H: h, Author: "PurJam"})
}

func (d *demoBuilder) note(who, title, body string, color int, x, y float64) *Card {
	return d.add(&Card{Title: title, Body: body, Color: color, X: x, Y: y, Author: who})
}

func (d *demoBuilder) tasks(who, title, body string, color int, x, y float64, energy, minutes int, done ...int) *Card {
	c := d.add(&Card{Title: title, Body: body, Tasks: true, Color: color, X: x, Y: y, Author: who, Energy: energy, Minutes: minutes})
	for _, i := range done {
		if i < len(c.Done) {
			c.Done[i] = true
		}
	}
	return c
}

func (d *demoBuilder) shape(kind, text string, color int, x, y, w, h float64) *Card {
	return d.add(&Card{Kind: "shape", Shape: kind, Title: text, Color: color, X: x, Y: y, W: w, H: h, Author: "PurJam"})
}

func (d *demoBuilder) doc(who, title string, x, y float64, blocks ...*Block) *Card {
	return d.add(&Card{Kind: "doc", Title: title, X: x, Y: y, Author: who, Blocks: blocks})
}

func (d *demoBuilder) kanban(who, title string, x, y float64, cols ...*KCol) *Card {
	return d.add(&Card{Title: title, X: x, Y: y, Author: who, Cols: cols})
}

func (d *demoBuilder) calendar(who, title string, x, y float64, items ...*CalItem) *Card {
	return d.add(&Card{Kind: "calendar", Title: title, X: x, Y: y, Author: who, Cal: items})
}

func (d *demoBuilder) pin(who, text string, x, y float64) *Card {
	return d.add(&Card{Kind: "pin", Title: cut(text, pinTitle), X: x, Y: y, Author: who,
		Comments: []*Comment{{ID: randomID(), Who: who, Text: text, Time: d.t}}})
}

func (d *demoBuilder) reply(c *Card, who, text string) {
	d.t += 3 * 60 * 1000
	c.Comments = append(c.Comments, &Comment{ID: randomID(), Who: who, Text: text, Time: d.t})
}

func col(name string, items ...string) *KCol {
	c := &KCol{ID: randomID(), Name: name, Items: []*KItem{}}
	for _, t := range items {
		c.Items = append(c.Items, &KItem{ID: randomID(), Text: t})
	}
	return c
}

func h1(s string) *Block    { return &Block{T: "h1", Text: s} }
func h2(s string) *Block    { return &Block{T: "h2", Text: s} }
func p(s string) *Block     { return &Block{T: "p", Text: s} }
func ul(s string) *Block    { return &Block{T: "ul", Text: s} }
func ol(s string) *Block    { return &Block{T: "ol", Text: s} }
func quote(s string) *Block { return &Block{T: "quote", Text: s} }
func code(s string) *Block  { return &Block{T: "code", Text: s} }
func todo(s string, done bool) *Block {
	return &Block{T: "todo", Text: s, Done: done}
}
func table(rows ...[]string) *Block { return &Block{T: "table", Rows: rows} }

func day(n int) string { return time.Now().AddDate(0, 0, n).Format("2006-01-02") }

func cal(n int, at, text string, done bool) *CalItem {
	return &CalItem{ID: randomID(), Date: day(n), Time: at, Text: text, Done: done}
}

/* ---------- students ---------- */

func demoStudent() *Canvas {
	d := newDemo()
	d.section("Bu hafta", 2, 0, 0, 900, 620)
	mat := d.tasks("Ayşe", "Matematik ödevi", "Türev: 12 soru\nİntegral: 8 soru\nYanlışları hocaya sor", 2, 40, 70, 3, 50, 0)
	kim := d.tasks("Ayşe", "Kimya lab raporu", "Grafikleri çiz\nSonuç bölümünü yaz\nKaynakça", 1, 330, 70, 2, 40)
	ing := d.tasks("Ayşe", "İngilizce kelime", "Ünite 7, 30 kelime\nQuizlet'te 2 tur", 3, 620, 70, 1, 15, 0)
	d.note("Ayşe", "Aklımdakiler", "Kütüphane kartını yenile\nSpor salonu saat kaçta açık?\nAnneme doğum günü hediyesi", 0, 40, 350)
	d.note("Ayşe", "Kendime not", "Mükemmel değil, bitmiş olsun.\nTakılırsan 5 dakika ara ver, sonra en küçük adımla başla.", 4, 330, 350)
	d.b.Route = []string{ing.ID, mat.ID, kim.ID}
	d.link(ing, mat, "arrow")
	d.link(mat, kim, "arrow")

	d.calendar("Ayşe", "Sınav ve teslim takvimi", 960, 0,
		cal(2, "10:00", "Kimya lab raporu teslim", false),
		cal(5, "09:30", "Matematik ara sınav", false),
		cal(9, "14:00", "Biyoloji sunumu", false),
		cal(-3, "", "İngilizce quiz", true),
		cal(12, "", "Tarih ödevi", false),
		cal(1, "18:00", "Çalışma grubu (kütüphane)", false),
	)

	d.section("Proje: Biyoloji sunumu", 1, 0, 700, 1300, 380)
	d.kanban("Mert", "Sunum görevleri", 40, 770,
		col("Yapılacak", "Kapak ve içindekiler", "Kaynak listesi"),
		col("Yapılıyor", "Mitoz çizimleri (Mert)", "Mayoz karşılaştırma tablosu (Ayşe)"),
		col("Bitti", "Konuyu seçtik: hücre bölünmesi", "Hocadan onay"),
	)
	pin := d.pin("Mert", "Çizimleri cumaya kadar bitiririm, slaytlara sen yerleştirir misin?", 1000, 760)
	d.reply(pin, "Ayşe", "Olur, cumartesi sabah birlikte prova yapalım.")

	d.doc("Ayşe", "Ders notları: Hücre bölünmesi", 1360, 700,
		h1("Hücre bölünmesi"),
		p("İki tür var: mitoz büyüme ve onarım için, mayoz üreme hücreleri için."),
		h2("Mitozun evreleri"),
		ol("Profaz: kromozomlar görünür hale gelir"),
		ol("Metafaz: kromozomlar ortada dizilir"),
		ol("Anafaz: kardeş kromatitler ayrılır"),
		ol("Telofaz: iki yeni çekirdek oluşur"),
		quote("Sınav ipucu: metafaz = ortada (M = middle)."),
		h2("Tekrar listesi"),
		todo("Mitoz ve mayoz farkları tablosu", true),
		todo("Krossing-over nedir, bir cümleyle", false),
		todo("Geçen yılın 2 sorusunu çöz", false),
	)

	d.section("Çalışma rutini", 4, 960, 1260, 900, 300)
	a := d.shape("pill", "25 dk odaklan", 6, 1000, 1340, 200, 80)
	b := d.shape("circle", "5 dk mola", 5, 1300, 1320, 120, 120)
	c := d.shape("diamond", "4 tur oldu mu?", 3, 1500, 1320, 170, 120)
	e := d.shape("rect", "Uzun mola: 20 dk", 2, 1720, 1340, 120, 80)
	d.link(a, b, "arrow")
	d.link(b, c, "arrow")
	d.link(c, e, "arrow")
	d.link(c, a, "curve")
	return &Canvas{ID: randomID(), Name: sampleName(sampleStudent, "tr"), Sample: sampleStudent, Lang: "tr", Time: nowMs(), Board: d.b}
}

/* ---------- software team ---------- */

func demoSoftware() *Canvas {
	d := newDemo()
	d.section("Sprint 14 · Ödeme akışı v2", 1, 0, 0, 1500, 460)
	d.kanban("Deniz", "Sprint panosu", 40, 70,
		col("Backlog", "Kupon kodu alanı", "Fatura PDF'i e-postayla", "Para birimi seçimi"),
		col("Yapılıyor", "PAY-212 Kart formu doğrulama (Can)", "PAY-215 3D Secure yönlendirme (Elif)"),
		col("İncelemede", "PAY-209 Sepet özeti bileşeni"),
		col("Bitti", "PAY-201 Ödeme sağlayıcı SDK güncellemesi", "PAY-204 Hata mesajları metinleri"),
	)
	d.note("Deniz", "Sprint hedefi", "Kullanıcı kartla ödemeyi 3 adımda bitirsin.\nTerk oranı %18'den %12'ye insin.", 1, 1180, 70)
	pin := d.pin("Elif", "3D Secure dönüşünde sepet boşalıyor, session süresini kontrol edelim mi?", 1150, 360)
	d.reply(pin, "Can", "Evet, cookie SameSite ayarı yüzünden. Yarın sabah bakıyorum.")

	d.doc("Deniz", "Spesifikasyon: Ödeme akışı v2", 0, 640,
		h1("Ödeme akışı v2"),
		p("Amaç: ödeme adımlarını 5'ten 3'e indirmek ve hata mesajlarını anlaşılır yapmak."),
		h2("Kapsam"),
		ul("Tek sayfada adres ve kart bilgisi"),
		ul("Kayıtlı kartla tek tık ödeme"),
		ul("3D Secure dönüşünde sepetin korunması"),
		h2("Kabul kriterleri"),
		todo("Kart numarası yazarken anında doğrulanır", true),
		todo("Hata olursa alan kırmızı olur ve ne yapılacağı yazar", true),
		todo("3D Secure sonrası kullanıcı aynı sayfaya döner", false),
		todo("Mobilde klavye doğru tipte açılır (sayısal)", false),
		h2("API"),
		table([]string{"Uç nokta", "Metot", "Durum"}, []string{"/api/checkout", "POST", "Hazır"}, []string{"/api/checkout/confirm", "POST", "Yapılıyor"}, []string{"/api/cards", "GET", "Hazır"}),
		code("POST /api/checkout\n{ \"cart\": \"c_81f\", \"card\": \"tok_…\", \"save\": true }"),
	)

	d.section("Mimari", 3, 460, 640, 1040, 420)
	web := d.shape("rect", "Web (tarayıcı)", 6, 500, 720, 180, 80)
	api := d.shape("rect", "API (Go + Gin)", 6, 800, 720, 180, 80)
	pg := d.shape("cyl", "Postgres", 5, 1100, 680, 140, 110)
	r2 := d.shape("cyl", "R2 (faturalar)", 4, 1300, 680, 150, 110)
	q := d.shape("pill", "Kuyruk: e-posta", 2, 800, 900, 180, 70)
	psp := d.shape("hex", "Ödeme sağlayıcı", 3, 1100, 880, 170, 110)
	d.link(web, api, "arrow")
	d.link(api, pg, "elbow")
	d.link(api, r2, "elbow")
	d.link(api, q, "arrow")
	d.link(api, psp, "elbow")

	d.section("Retro", 0, 0, 1460, 900, 340)
	d.note("Can", "İyi gitti 🙂", "Pair programming ile kart formu 2 günde bitti.\nCI artık 6 dakika.", 2, 30, 1520)
	d.note("Elif", "Zorladı 😮‍💨", "Tasarım geç geldi.\nTest ortamında ödeme sağlayıcı yavaş.", 3, 320, 1520)
	d.note("Deniz", "Deneyeceğiz 🧪", "Tasarım teslimini sprint başına alalım.\nCuma 15 dk demo.", 1, 610, 1520)

	d.calendar("Deniz", "Sürüm takvimi", 960, 1100,
		cal(0, "10:00", "Günlük toplantı", true),
		cal(1, "10:00", "Günlük toplantı", false),
		cal(3, "15:00", "Sprint demo", false),
		cal(4, "11:00", "Retro", false),
		cal(7, "09:00", "v2.4 sürümü (canary %10)", false),
		cal(9, "09:00", "v2.4 herkese açık", false),
	)
	return &Canvas{ID: randomID(), Name: sampleName(sampleSoftware, "tr"), Sample: sampleSoftware, Lang: "tr", Time: nowMs(), Board: d.b}
}

/* ---------- creative agency ---------- */

func demoAgency() *Canvas {
	d := newDemo()
	d.doc("Zeynep", "Brief: Demlik Kahve · Kış kampanyası", 0, 0,
		h1("Demlik Kahve · Kış kampanyası"),
		p("Müşteri: Demlik Kahve (12 şube). Hedef kitle: 22–35 yaş, şehirde çalışan, sabahları acelesi olan insanlar."),
		h2("Amaç"),
		ul("Kış menüsünü (tarçınlı latte, kestaneli mocha) duyurmak"),
		ul("Uygulamadan sipariş sayısını Ocak'ta %25 artırmak"),
		h2("Teslimler"),
		todo("Ana görsel ve 3 varyasyon", false),
		todo("Instagram: 6 gönderi, 10 hikâye", false),
		todo("Şube içi afiş (50×70)", false),
		todo("15 sn Reels videosu", false),
		quote("Müşteri notu: \"Sıcak ama samimi; kurumsal görünmesin.\""),
		h2("Bütçe ve tarih"),
		table([]string{"Kalem", "Tutar", "Tarih"}, []string{"Çekim", "₺45.000", day(6)}, []string{"Tasarım", "₺60.000", day(10)}, []string{"Medya", "₺120.000", day(14)}),
	)

	d.section("Fikirler · oylama", 1, 440, 0, 940, 600)
	i1 := d.note("Ozan", "“İlk yudum”", "Sabah ilk yudumun yakın plan çekimleri.\nSlogan: \"Kışın ilk yudumu Demlik'te.\"", 0, 480, 70)
	i2 := d.note("Zeynep", "“Şube haritası”", "Şehrin kış haritası, her şube bir sıcak durak.\nUygulamada en yakın şubeyi göster.", 3, 780, 70)
	i3 := d.note("İrem", "“Barista anlatıyor”", "Her şubenin baristası kendi kış tarifini anlatsın.\nReels serisi.", 4, 1080, 70)
	i1.Stamps = []Stamp{{"Zeynep", "👍"}, {"İrem", "❤️"}, {"Burak", "👍"}}
	i2.Stamps = []Stamp{{"Ozan", "⭐"}}
	i3.Stamps = []Stamp{{"Zeynep", "❤️"}, {"Ozan", "🔥"}, {"Burak", "❤️"}, {"Müşteri", "👍"}}
	d.note("Zeynep", "Karar", "Kazanan: “Barista anlatıyor”.\n“İlk yudum” görselleri afişte kullanılacak.", 2, 480, 340)

	d.section("Moodboard ve renkler", 4, 1440, 0, 760, 600)
	d.shape("rect", "#5B3A29\nKahve", 3, 1480, 70, 160, 160)
	d.shape("rect", "#E8C9A0\nKöpük", 4, 1660, 70, 160, 160)
	d.shape("rect", "#C2462E\nTarçın", 2, 1840, 70, 160, 160)
	d.shape("rect", "#F6F1EA\nKağıt", 0, 2020, 70, 140, 160)
	d.note("İrem", "Tipografi", "Başlık: yuvarlak serif, sıcak.\nMetin: sade grotesk.\nEl yazısı yalnızca imza gibi küçük yerlerde.", 0, 1480, 280)
	d.shape("bubble", "Buhar, örgü kazak, buğulu cam, sabah ışığı", 6, 1780, 290, 360, 180)

	d.kanban("Burak", "Teslimler", 0, 700,
		col("Konsept", "Reels senaryosu", "Hikâye şablonları"),
		col("Tasarımda", "Ana görsel v2 (İrem)", "Afiş yerleşimi"),
		col("Müşteri onayında", "Slogan ve metinler"),
		col("Yayında", "Kampanya duyurusu (teaser)"),
	)
	pin := d.pin("Müşteri", "Ana görselde logo biraz daha büyük olabilir mi?", 1280, 720)
	d.reply(pin, "İrem", "Tabii, %15 büyütüp yarın iki seçenek gönderiyorum.")

	d.calendar("Zeynep", "İçerik takvimi", 1400, 700,
		cal(1, "11:00", "Teaser hikâyesi", true),
		cal(3, "09:00", "Çekim günü: Kadıköy şubesi", false),
		cal(5, "12:30", "Gönderi 1: İlk yudum", false),
		cal(7, "19:00", "Reels: Barista anlatıyor #1", false),
		cal(10, "12:30", "Gönderi 2: Kış menüsü", false),
		cal(14, "19:00", "Reels: Barista anlatıyor #2", false),
	)

	d.section("Kullanıcı yolculuğu", 2, 0, 1440, 1360, 300)
	s1 := d.shape("pill", "Reels'i görür", 6, 40, 1530, 190, 80)
	s2 := d.shape("rect", "Profile girer", 6, 300, 1530, 190, 80)
	s3 := d.shape("diamond", "Yakında şube var mı?", 3, 560, 1510, 200, 120)
	s4 := d.shape("rect", "Uygulamadan sipariş", 5, 830, 1530, 200, 80)
	s5 := d.shape("star", "İlk sipariş indirimi", 2, 1100, 1500, 150, 140)
	d.link(s1, s2, "arrow")
	d.link(s2, s3, "arrow")
	d.link(s3, s4, "arrow")
	d.link(s4, s5, "arrow")
	return &Canvas{ID: randomID(), Name: sampleName(sampleAgency, "tr"), Sample: sampleAgency, Lang: "tr", Time: nowMs(), Board: d.b}
}

// addDemoCanvases adds the example canvases that are not there yet and
// reports how many it added. Called with mu held (or before the server starts).
func addDemoCanvases(owner string) int {
	n := 0
	for _, make := range []func() *Canvas{demoStudent, demoSoftware, demoAgency} {
		cv := make()
		cv.Owner, cv.LinkRole, cv.Guests = owner, "off", "off"
		exists := false
		for _, c := range canvases {
			c.markSample()
			if c.Sample == cv.Sample && c.Owner == owner {
				exists = true
			}
		}
		if !exists {
			cv.Board = tidyBoard(cv.Board)
			cv.translate(langFor(owner))
			canvases = append(canvases, cv)
			n++
		}
	}
	return n
}

// seedDemosOnce adds the examples on the first start with this version.
func seedDemosOnce() {
	if _, ok := dbGet("demosSeeded"); ok {
		return
	}
	if n := addDemoCanvases(firstAdmin()); n > 0 {
		log.Printf("%d örnek canvas eklendi", n)
		saveNow()
	}
	dbPut("demosSeeded", []byte("1"))
}
