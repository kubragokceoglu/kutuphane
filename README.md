# Kütüphane Yönetim Sistemi (Library Management System)

Bu proje, Kaggle platformundaki **Books Dataset** veri setiyle entegre çalışan, Dockerize edilmiş, web tabanlı dinamik bir Kütüphane Yönetim Sistemidir. Geliştirme aşamasında **FastAPI (Python)**, **PostgreSQL (SQL)**, **Nginx** ve **Vanilla HTML/CSS/JS** teknolojileri kullanılmıştır.

---

## 🚀 Proje Mimarisi ve Teknolojiler

Sistem üç ana Docker konteynerinden oluşur:
1. **Frontend Container (Nginx):** Arayüzü sunar ve API isteklerini arka uç sunucusuna ters proxy (reverse proxy) ile iletir.
2. **Backend Container (FastAPI):** RESTful API uç noktalarını sağlar, iş mantığını yönetir ve veritabanı işlemlerini yürütür.
3. **Database Container (PostgreSQL):** İlişkisel veritabanı yönetim sistemidir.

---

## 🛠️ Temel Özellikler

* **Kullanıcı Yönetimi & Güvenlik:**
  * JWT (JSON Web Token) tabanlı güvenli kimlik doğrulama.
  * bcrypt algoritması ile güvenli şifre hashleme.
  * Rol tabanlı erişim kontrolü (Role-Based Access Control): **Yönetici (Admin)**, **Kütüphaneci (Librarian)** ve **Öğrenci (Student)**.
* **Kitap Kataloğu Entegrasyonu (Kaggle Books Dataset):**
  * İlk çalıştırmada, sistem Kaggle Books veri setini (`book-crossings.zip`) programatik olarak indirir, çıkarır, `;` ayracına göre temizler, hatalı satırları eler ve ilk **5.000 adet** kaliteli kitabı otomatik olarak veritabanına kaydeder (seeding).
  * Kitap başlığı, yazar, yayınevi veya ISBN'e göre filtrelemeli canlı arama.
* **Kitap Yönetimi (CRUD):**
  * Yetkili kullanıcılar (Admin, Librarian) sisteme yeni kitap ekleyebilir, mevcut kitapları güncelleyebilir veya silebilir.
* **Ödünç Alma ve İade Sistemi:**
  * Öğrenciler kütüphanede mevcut olan kitapları (stok > 0) ödünç alabilir. Ödünç süresi varsayılan olarak 14 gündür.
  * Öğrenciler kendi sayfalarından kitapları iade edebilir veya Kütüphaneciler manuel olarak öğrenciler adına iade alabilir.
  * Teslim tarihi geçmiş geciken kitaplar sistemde otomatik olarak takip edilir.
* **Rezervasyon Sistemi:**
  * Kütüphanede kalmayan (tüketilmiş) kitaplar için öğrenciler rezervasyon sırasına girebilir.
  * Aynı kitaba mükerrer (tekrar) rezervasyon yapılması engellenir.
  * Kitap iade edildiğinde veya stok güncellendiğinde rezervasyonlar güncellenir.
* **Raporlama ve Analitik:**
  * **Yönetici Paneli Grafiği:** Aylık ödünç alma istatistiklerini gösteren dinamik SVG sütun grafiği.
  * En çok ödünç alınan (popüler) ilk 10 kitap listesi.
  * En çok kitap okuyan (aktif) ilk 10 kullanıcı listesi.
  * Geciken kitaplar ve gecikme günü detaylı tablosu.

---

## 🔑 Demo Giriş Bilgileri

Sistem ilk ayağa kalktığında test edebilmeniz için varsayılan olarak aşağıdaki kullanıcılar otomatik tanımlanır:

| Rol | Kullanıcı Adı | Şifre | E-posta |
| :--- | :--- | :--- | :--- |
| **Yönetici (Admin)** | `admin` | `admin123` | `admin@kutuphane.com` |
| **Kütüphaneci (Librarian)** | `kutuphaneci` | `lib123` | `kutuphaneci@kutuphane.com` |
| **Öğrenci (Student)** | `ogrenci` | `student123` | `ogrenci@kutuphane.com` |

> *İpucu: Arayüzde yer alan "Kayıt Ol" formunu kullanarak yeni bir Öğrenci hesabı da oluşturabilirsiniz.*

---

## ⚙️ Kurulum ve Çalıştırma Kılavuzu

Projeyi çalıştırmak için bilgisayarınızda **Docker** ve **Docker Compose** yüklü olmalıdır.

1. Proje ana dizinine gidin:
   ```bash
   cd /Users/macbook/Desktop/kütüphane
   ```

2. Tüm servisleri Docker Compose ile derleyip başlatın:
   ```bash
   docker-compose up --build
   ```

3. **Veritabanı Kurulumu ve Veri Yükleme (Seeding):**
   * Backend container'ı ilk çalıştığında PostgreSQL veritabanının hazır olmasını bekler.
   * Bağlantı sağlandıktan sonra tabloları otomatik oluşturur.
   * Ardından Kaggle Books veri setini indirip temizleyerek veritabanına yükler.
   * Bu işlem internet hızınıza bağlı olarak 1-2 dakika sürebilir. Loglarda `Successfully seeded database with books.` mesajını gördüğünüzde sistem tamamen hazır demektir.

4. Tarayıcınızdan uygulamaya erişin:
   * **Web Arayüzü (Frontend):** [http://localhost](http://localhost) veya [http://localhost:80](http://localhost:80)
   * **API Etkileşimli Dokümantasyon (Swagger UI):** [http://localhost:8000/docs](http://localhost:8000/docs)
   * **API Kök Dizin:** [http://localhost:8000/](http://localhost:8000/)

5. Uygulamayı durdurmak için:
   ```bash
   docker-compose down
   ```
   *(Verilerin kaybolmaması için Docker volume'leri yerel diskinizde kalacaktır.)*
