# Metodologi Pengujian Model Semantik & Multi-View (QuranSemantic v2)

Dokumen ini merangkum kondisi aktual ketiga model embedding di sistem QuranSemantic v2, catatan kritis terkait evaluasi query 1 kata, validitas pengujian pada spesifikasi model yang tidak seimbang, serta opsi teknis untuk menyamakan (atau mendekatkan) spesifikasi model demi kebutuhan penelitian.

---

## 1. Kondisi Aktual Korpus & Model Pretrained

Pengukuran aktual dari halaman `/admin/analytics` dan `/admin/models` pada korpus aktif (**6.236 ayat terjemahan Kemenag**, **85.347 total token** dan **6.083 kata unik** setelah penghapusan stopword default 118 kata):

| Model | Dimensi | Kosakata | Sumber & Sifat Korpus | Cakupan Token Korpus | Cakupan Kata Unik | Contoh OOV Teratas |
| --- | ---: | ---: | --- | ---: | ---: | --- |
| **Word2Vec** | 200D | 150.000 | Wikipedia Indonesia (domain umum, non-stem) | `0.9645` | `0.7983` | `mahaperkasa`, `mahabijaksana`, `menzalimi`, `dustakan`, `binasakan` |
| **FastText** | 100D | 36.038 | Korpus Al-Quran (domain spesifik, mencakup seluruh token korpus) | `1.0000` | `1.0000` | Tidak ada (`0`) |
| **GloVe** | 100D | 9.865 | Korpus Al-Quran (*stemmed* / kata dasar) | `0.5464` | `0.2622` | `berkata`, `beriman`, `kepadamu`, `mengetahui`, `tuhanmu` |

Berkas sumber aktif di `data/pretrained/`:
- Word2Vec: `idwiki_word2vec_200_new_lower.vec` (konversi dari `.model`)
- FastText: `fasttext_model.vec` (konversi dari `.model`)
- GloVe: `alquran_vectors.txt`

> **Catatan teknis GloVe:** Karena `alquran_vectors.txt` dilatih dari teks yang telah di-*stem*, hampir separuh (`0.4536`) kemunculan token non-stopword pada terjemahan Kemenag non-stem tidak cocok dengan kamus GloVe.

---

## 2. Evaluasi Menggunakan Query 1 Kata vs Multi-Kata

### Apakah Word2Vec valid diuji dengan query 1 kata?
**Ya.** Secara matematis, vektor query 1 kata ($\vec{q} = \vec{v}_w / \|\vec{v}_w\|$) langsung dibandingkan dengan vektor setiap ayat (hasil *mean pooling* token non-stopword yang dinormalisasi L2) memakai *cosine similarity*. Skenario 1 kata lazim dipakai pada penelitian temu kembali Al-Quran berbasis topik tunggal (*single-term topical retrieval*), misalnya `sabar`, `salat`, `zakat`, `taubat`, dan `riba`.

### Empat keterbatasan bila dataset hanya berisi query 1 kata
1. **Sensitivitas ejaan & OOV bersifat *all-or-nothing*.**
   Jika 1 kata query berbeda ejaan dari korpus atau mengalami OOV, skor langsung anjlok. Contoh nyata di data uji awal sistem: terjemahan Kemenag menggunakan ejaan baku **`salat`**, sedangkan query evaluasi menggunakan **`shalat`**, sehingga F1 Word2Vec pada `"shalat"` (threshold `0.35`) jatuh ke `0.0020`, jauh di bawah `"zakat"` (`0.4444` di GloVe). Pada GloVe *stemmed*, query 1 kata berimbuhan (`kesabaran`, `bersedekah`) akan langsung OOV.
2. **Ambiguitas makna (polisemi) tanpa konteks.**
   Word2Vec, FastText, dan GloVe adalah *static embedding* (satu vektor per kata). Query 1 kata seperti `"jalan"`, `"hari"`, atau `"kembali"` tidak membawa konteks, sehingga sulit membedakan `"jalan Allah"` dari `"berjalan di muka bumi"`.
3. **Ketimpangan panjang query vs ayat (*mean pooling dilution*).**
   Vektor ayat merata-ratakan 10 hingga 50+ token. Ayat panjang cenderung memiliki vektor yang lebih umum sehingga 1 kata query mudah memicu *False Positive* bila threshold tidak dikalibrasi.
4. **Keunggulan FastText dan Multi-View kurang teruji optimal.**
   Pada kata baku yang hadir di kamus ketiga model, performa model tunggal sering berdekatan. Keunggulan sub-kata FastText dan penggabungan Multi-View paling terlihat pada query multi-kata, kata berimbuhan, atau variasi ejaan.

### Rekomendasi Desain Dataset Evaluasi (3 Kategori)

Jangan hapus query 1 kata; kelompokkan benchmark menjadi 3 kategori agar analisis bab hasil lebih tajam:

| Kategori Query | Contoh Query | Fokus Pengujian |
| --- | --- | --- |
| **1. Kata tunggal (topik inti)** | `sabar`, `salat`, `zakat`, `taubat`, `riba`, `sedekah` | Baseline kemiripan konsep tunggal (*topical retrieval*). |
| **2. Frasa 2-3 kata** | `anak yatim`, `orang tua`, `hari kiamat`, `jual beli riba`, `menuntut ilmu` | Komposisi *mean pooling* dan penurunan *False Positive* berkat konteks. |
| **3. Variasi morfologi / kalimat pendek** | `kesabaran menghadapi ujian`, `perintah berbakti kepada orang tua`, `shalat` vs `salat` | Ketahanan terhadap OOV dan imbuhan (keunggulan FastText dan Multi-View). |

---

## 3. Validitas Pengujian pada Spesifikasi Model yang Tidak Seimbang

### Empat variabel perancu (*confounding variables*)
Pada model pretrained aktif saat ini, terdapat 4 faktor yang berbeda secara bersamaan:
1. **Korpus latih:** Wikipedia Indonesia umum (Word2Vec) vs korpus Al-Quran (FastText, GloVe).
2. **Dimensi vektor:** 200D (Word2Vec) vs 100D (FastText, GloVe).
3. **Ukuran kosakata:** 150.000 vs 36.038 vs 9.865.
4. **Preprocessing latih:** non-stem (Word2Vec, FastText) vs *stemmed* (GloVe).

### Klaim yang TIDAK valid
Hindari kesimpulan seperti:
> *"Algoritma Word2Vec secara inheren lebih unggul/lemah dibanding FastText atau GloVe."*

Penguji atau reviewer dapat langsung mematahkan klaim tersebut karena perbedaan skor bisa berasal dari korpus, dimensi, atau *stemming*, bukan semata-mata perbedaan algoritma.

### Klaim yang SAH dan kuat secara ilmiah
Konfigurasi heterogen ini **valid** bila dibingkai sebagai:
> **Evaluasi *Heterogeneous Multi-View Embedding***: menguji apakah penggabungan (Multi-View) tiga representasi pretrained yang memiliki sudut pandang berbeda (*view diversity*: Wikipedia 200D umum + FastText 100D spesifik Al-Quran + GloVe 100D ko-okurensi kata dasar) mampu saling menutupi keterbatasan masing-masing model tunggal.

### Penanganan khusus isu GloVe *stemmed*
Dari 4 variabel di atas, perbedaan *preprocessing* pada GloVe adalah titik paling sensitif untuk dijelaskan:
- **Pendekatan analitik (tanpa ubah kode):** tampilkan tabel cakupan token & top OOV dari `/admin/analytics` untuk mendokumentasikan secara empiris dampak ketidakcocokan *stemming* terhadap GloVe tunggal dan bagaimana Multi-View mengompensasinya.
- **Pendekatan teknis (paling bersih):** terapkan *stemming* konsisten khusus saat encoding GloVe (atau latih ulang berkas vektor GloVe tanpa *stemming*).

---

## 4. Opsi Menyamakan (atau Mendekati) Spesifikasi Model

**Sangat memungkinkan.** Anda dapat memilih salah satu opsi berikut sesuai batas waktu dan kebutuhan publikasi/sidang:

| Opsi | Apa yang Disamakan | Kelebihan | Keterbatasan | Estimasi Effort |
| --- | --- | --- | --- | --- |
| **Opsi 1: Kontrol Internal SVD (`128D`)** *(tersedia langsung di sistem)* | Korpus (terjemahan + Tafsir Kemenag), stopword (dari `/admin/stopwords`), dimensi (`128D`), ukuran kosakata dasar (`15.000` untuk W2V/GloVe). | Nol instalasi/training luar; langsung klik `Sumber: Korpus SVD (128D)` di `/admin/models` dan rebuild. | Bukan algoritma *neural* SGD murni melainkan aproksimasi matriks SVD (PPMI-SVD, weighted co-occurrence SVD, TF-IDF subword SVD). | 1-2 menit |
| **Opsi 2: Mendekatkan Pretrained yang Ada** | Selaraskan GloVe ke non-stem (atau tambahkan stemmer khusus GloVe) dan turunkan dimensi Word2Vec 200D ke 100D (memakai `idwiki_word2vec_100` atau proyeksi SVD/PCA 200D ke 100D). | Mempertahankan kekuatan semantik Wikipedia pada Word2Vec sambil menghilangkan bias dimensi & preprocessing. | Korpus latih Word2Vec (Wikipedia) tetap jauh lebih besar dari korpus Al-Quran pada FastText/GloVe. | Rendah-Sedang |
| **Opsi 3: Latih Ulang Neural Identik di Korpus Al-Quran + Tafsir Kemenag** *(paling ideal untuk perbandingan algoritma)* | Korpus 100% identik (6.236 terjemahan + Tafsir Kemenag), stopword identik, dimensi identik (mis. `100D` atau `200D`), `window=5`, `min_count=2`, jumlah epoch/iterasi sama. | *Apple-to-apple* secara ilmiah; hasil ekspor `.vec`/`.txt` langsung ditempatkan di `data/pretrained/` dan di-ingest via `/admin/models` tanpa mengubah kode backend. | Pengetahuan bahasa umum di luar kosakata terjemahan+tafsir lebih terbatas dibanding model Wikipedia. | 5-15 menit (CPU) |
| **Opsi 4: Tiga Pretrained Wikipedia Seragam** | Ketiga model (Word2Vec, FastText, GloVe) dilatih dari dump Wikipedia Indonesia berdimensi seragam (`100D` atau `300D`). | Perbandingan algoritma paling adil sekaligus cakupan bahasa umum luas. | Butuh dump besar dan waktu/RAM training tinggi (terutama FastText dan GloVe). | Jam-harian |

### Catatan teknis untuk Opsi 3 (Latih Ulang Neural Identik) - SUDAH DITERAPKAN (Paket Penuh)
Skenario B (**Opsi 3, 200D**) sudah dilatih memakai **Paket Penuh** di folder `data/controlled/` dan dapat diaktifkan langsung dari `/admin/models` tanpa menimpa model pretrained Skenario A (`data/pretrained/`).

Hasil training Skenario B (`data/controlled/manifest.json`):
- **Korpus identik** (setelah penghapusan 118 stopword aktif, `keep_orang=True`, tanpa dataset QA evaluasi untuk mencegah *data leakage*): **1.045.786 kalimat**, **13.632.826 token non-stopword**, **44.608 kata kosakata** (`min_count >= 5`):
  - `sqlite:verses.translation_id`: 6.220 kalimat, 85.331 token
  - `sqlite:verses.tafsir_kemenag`: 70.609 kalimat, 781.718 token
  - `training_corpus:01_hadis_9_imam.txt` (`github:edi-mj/hadits-dataset`, 14 kitab hadis, `52 MB`): 265.204 kalimat, 5.109.223 token
  - `training_corpus:02_tafsir_pembanding.txt` (`huggingface:nazimali/quran`, Jalalayn + Muntakhab, `4,8 MB`): 34.342 kalimat, 413.800 token
  - `training_corpus:03_artikel_keislaman.txt` (`huggingface:ramadita/indo-islamic-article`, sampel 20.000 artikel split `train`, `75 MB`): 669.411 kalimat, 7.242.754 token
- **Hyperparameter seragam:** `dim=200`, `window=5`, `min_count=5`, `epochs=15` (Word2Vec/FastText), `glove_epochs=20` (GloVe AdaGrad), `seed=42`.
- **Artefak & waktu latih:**
  - `word2vec.vec`: 44.608 kata, 81,34 MB (`185.24` detik, Gensim skip-gram)
  - `fasttext.vec`: 44.773 kata termasuk 165 token sub-kata ayat, 81,37 MB (`397.24` detik, Gensim skip-gram n-gram 3-5)
  - `glove.txt`: 44.608 kata, 15.545.334 pasangan ko-okurensi, `avg_loss` `0.040070` turun ke `0.013123`, 81,20 MB (`85.39` detik, C99 OpenMP AdaGrad)

Atribusi & metadata lengkap sumber korpus tersimpan di `data/training_corpus/sources_metadata.json`.

### Referensi & Tautan Sumber Korpus Latihan (Skenario B)

Seluruh berkas tambahan diunduh pada **31 Desember 2026** (`2026-12-31T04:30:37Z`) melalui `./backend/scripts/fetch_training_corpus_docker.sh --max-articles 20000 --seed 42`:

| Berkas / Sumber | Tautan Repositori | Cakupan & Kolom yang Diambil | Baris | Token Non-Stopword |
| --- | --- | --- | ---: | ---: |
| Terjemahan & Tafsir Kemenag (`data/semantic.db`) | Basis data internal proyek | `verses.translation_id` + `verses.tafsir_kemenag` (6.236 ayat) | 6.236 ayat | 867.049 |
| `01_hadis_9_imam.txt` (`github:edi-mj/hadits-dataset`) | [github.com/edi-mj/hadits-dataset](https://github.com/edi-mj/hadits-dataset) | 14 kitab hadis (delimiter `;`, kolom `terjemahan`): Al-Mustadrak (673), Musnad Ahmad (26.363), Musnad Syafi'i (1.800), Muwatha Malik (1.595), Shahih Bukhari (7.008), Shahih Ibnu Hibban (2.769), Shahih Ibnu Khuzaimah (1.808), Shahih Muslim (5.362), Sunan Abu Dawud (4.590), Sunan Darimi (3.367), Sunan Daruquthni (4.790), Sunan Ibnu Majah (4.332), Sunan Nasa'i (5.662), Sunan Tirmidzi (3.891) | 74.010 | 5.109.223 |
| `02_tafsir_pembanding.txt` (`huggingface:nazimali/quran`) | [huggingface.co/datasets/nazimali/quran](https://huggingface.co/datasets/nazimali/quran) | Kolom `translation-id-jalalayn` dan `translation-id-muntakhab` (tanpa duplikasi Kemenag) | 11.979 | 413.800 |
| `03_artikel_keislaman.txt` (`huggingface:ramadita/indo-islamic-article`) | [huggingface.co/datasets/ramadita/indo-islamic-article](https://huggingface.co/datasets/ramadita/indo-islamic-article) | Split `train`, kolom `title` + `content`, sampel acak terverifikasi 20.000 dari 45.182 artikel bersih (`seed=42`) | 20.000 | 7.242.754 |

> **Pencegahan *data leakage*:** Dataset evaluasi QA seperti `ramadita/Indo-Islamic-QA` tidak dimasukkan ke dalam korpus latihan.

Untuk memperbarui atau menambah korpus:
1. Tambahkan berkas UTF-8 `.txt` ke `data/training_corpus/` (atau jalankan ulang `./backend/scripts/fetch_training_corpus_docker.sh --max-articles 20000 --seed 42`).
2. Jalankan ulang:
   ```bash
   ./backend/scripts/train_controlled_models_docker.sh --dim 200 --window 5 --min-count 5 --epochs 15 --glove-epochs 20 --seed 42
   ```
3. Buka `/admin/models` lalu klik **Rebuild Skenario B** (atau **Aktifkan Skenario B**).

### Rekomendasi Terbaik: Desain Dua Skenario (*Dual-Scenario Benchmark*)
Kedua skenario kini dapat dijalankan bergantian dari `/admin/models` lalu dibandingkan di `/admin/evaluation-dataset`:
- **Skenario A (Pretrained Heterogen):** memakai model di `data/pretrained/` untuk menguji efektivitas *Heterogeneous Multi-View Embedding* pada kasus nyata.
- **Skenario B (Terkontrol Neural 200D):** memakai model di `data/controlled/` sebagai pembanding *apple-to-apple* (korpus, stopword, dimensi, window, dan seed identik).

Dengan dua skenario ini, Anda dapat menjawab pertanyaan penguji mengenai perbandingan adil antaralgoritma *dan* pertanyaan mengenai manfaat penggabungan representasi lintas domain.

---

## 5. Checklist Operasional di QuranSemantic v2

1. **Kunci daftar stopword terlebih dahulu** di `/admin/stopwords` sebelum melakukan rebuild model agar seluruh artefak `.npz` konsisten.
2. **Periksa berkas sumber aktif dan lakukan rebuild** di `/admin/models` (pastikan mode `auto`, `pretrained`, `controlled`, atau `corpus` sesuai skenario eksperimen).
3. **Verifikasi cakupan kosakata & OOV** di `/admin/analytics` lalu ekspor CSV/JSON untuk tabel spesifikasi pada Bab Metodologi.
4. **Cek ejaan & tetangga kata query** (mis. `shalat` vs `salat`, `sabar` vs `kesabaran`) di `/playground/model-inspector`.
5. **Kelola dataset query & jalankan benchmark massal** di `/admin/evaluation-dataset`, kemudian unduh **Reproducibility Pack** (JSON/CSV/Markdown/LaTeX) yang otomatis menyimpan snapshot threshold, dimensi, dan sumber model.
6. **Gunakan pemformatan metrik yang konsisten:** tampilkan threshold sebagai desimal 2 angka (contoh `0.35`, `0.55`) dan skor cosine/Precision/Recall/F1/cakupan sebagai desimal 4 angka (contoh `0.4444`, `0.9645`).

