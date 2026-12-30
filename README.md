# QuranSemantic (v2)

Arsitektur baru Mesin Pencarian Al-Quran dengan fokus **desain konsisten** (Emerald-Teal Design System, Light/Dark mode) dan **keamanan by-default** (Cookie JWT HttpOnly, Double-Submit CSRF, Rate Limiting, Security Headers, FTS5 & `.npz` zero-pickle, RBAC terpusat, dan zero `dangerouslySetInnerHTML`).

## Struktur Monorepo

```text
semantic-new/
├── backend/              # FastAPI + SQLAlchemy 2.0 + Alembic + SQLite FTS5 + NumPy/SciPy
│   ├── alembic/          # Migrasi skema database (0001 initial + 0002 search_settings)
│   ├── app/
│   │   ├── api/v1/       # Router REST API v1 (health, auth, quran, search, admin)
│   │   ├── core/         # Config, database, security, rate limit, middleware, exceptions
│   │   ├── models/       # SQLAlchemy ORM models
│   │   ├── repositories/ # Query database, FTS5 & search_settings
│   │   ├── schemas/      # Pydantic v2 contracts
│   │   └── services/     # lexical, semantic, registry, builder, background job, auth, admin
│   ├── scripts/          # CLI seed_quran.py, seed_admin.py, build_semantic_vectors.py
│   └── tests/            # Pytest suite (unit, security, RBAC, semantic & models)
├── frontend/             # Next.js 15 App Router + TypeScript + Tailwind CSS v4
│   └── src/
│       ├── app/          # /, /search/{lexical,semantic,combination}, /login, /admin/*
│       ├── components/   # UI primitives, layout shell, search & admin modules
│       └── lib/          # Typed API client (CSRF-aware), highlighter aman, export aman
├── data/
│   ├── quran/surah/      # Dataset 114 surah (6.236 ayat + terjemahan ID + Tafsir Kemenag)
│   ├── pretrained/       # (Opsional) Model pretrained lama (idwiki_word2vec, fasttext, glove)
│   ├── semantic.db       # SQLite WAL runtime DB (di-generate saat setup, ignored Git)
│   └── vectors/          # Artefak model .npz + .meta.json (di-generate saat setup, ignored Git)
├── docker-compose.yml
└── .env.example
```

## Fitur Utama

### Halaman Publik
1. **Landing Page (`/`)**: Ringkasan pencarian leksikal cepat + kartu navigasi ke ketiga mode pencarian.
2. **Pencarian Leksikal (`/search/lexical`)**: Mode **Semua Kata (AND)**, **Salah Satu (OR)**, **Frasa Persis**, dan **Regex Aman** (guard anti-ReDoS + timeout) berbasis SQLite FTS5, filter 114 surah, ukuran huruf Arab (Kecil/Normal/Besar), highlight murni React, tombol salin ayat, dan drawer **Tafsir Kemenag RI & Konteks Ayat**.
3. **Pencarian Semantik (`/search/semantic`)**: Model **Word2Vec** (PPMI-SVD), **FastText** (sub-kata karakter 3–5 gram, mendukung kata OOV), **GloVe** (co-occurrence SVD), dan **Ensemble (3 Model)** dengan threshold manual atau adaptif (P75), indikator token/OOV, rincian skor per model, serta ekspor CSV/JSON aman.
4. **Kombinasi Model (`/search/combination`)**: Gabungkan `Word2Vec + FastText`, `Word2Vec + GloVe`, `FastText + GloVe`, atau `Ensemble (3 Model)` dengan pengaturan bobot per model, *voting bonus*, filter irisan/voting, kartu ringkasan per model + jumlah irisan, visualisasi bar skor, dan ekspor CSV/JSON aman.

### Panel Admin (RBAC + CSRF + Audit Log)
1. **Login Admin (`/login`)**: Cookie `HttpOnly` JWT + Double-Submit CSRF (`csrf_token` + `X-CSRF-Token`) + rate limiting.
2. **Dashboard Overview (`/admin`)**: KPI surah/ayat/user/pencarian, status indeks FTS5, status model `.npz`, pencarian terbaru, dan aktivitas keamanan terbaru.
3. **Pengaturan Pencarian (`/admin/search-settings`)**: Atur model semantik default, threshold per model, threshold adaptif, bobot & voting kombinasi, serta batas keamanan (`max_page_size`, `max_regex_length`, `max_regex_scan_seconds`). Perubahan langsung diterapkan ke halaman publik & ditegakkan di backend.
4. **Manajemen Model & Indeks (`/admin/models`)**: Pantau sinkronisasi FTS5 + tombol rebuild, kelola model `.npz` (dimensi, fitur, ukuran file, rebuild per model atau semua di background dengan progress bar & mutex lock, reload dari disk), serta **Uji Cepat Lintas Mesin (Test Bench)**.
5. **Manajemen User (`/admin/users`)**: Tambah user (password min. 10 karakter), ubah role/status aktif, hapus user (proteksi anti-hapus diri sendiri).
6. **Audit Keamanan (`/admin/audit`)**: Log berpaginasi & filterable untuk login, gagal login, perubahan user, perubahan pengaturan, rebuild FTS5, serta rebuild/reload model semantik.

## Cara Menjalankan (Development)

> **Catatan Pertama Kali Clone:** File runtime `data/semantic.db` dan `data/vectors/*.npz` (serta `*.meta.json`) tidak disimpan di Git (lihat `.gitignore`). Pastikan kamu menjalankan langkah inisialisasi database dan model di bawah ini **satu kali** saat pertama kali menjalankan project.

### 1. Backend & Inisialisasi Model Pertama Kali

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

# 1) Jalankan migrasi skema database
.venv/bin/alembic upgrade head

# 2) Import 114 surah (6.236 ayat + Tafsir Kemenag) & bangun indeks SQLite FTS5
.venv/bin/python scripts/seed_quran.py

# 3) Bangun ketiga model semantik zero-pickle (.npz + .meta.json)
#    Menghasilkan word2vec, glove, dan fasttext (128-d, ~15 detik, ~29 MB total) di data/vectors/
.venv/bin/python scripts/build_semantic_vectors.py --target all

# 4) Buat akun admin pertama (minimal 10 karakter password)
.venv/bin/python scripts/seed_admin.py --username admin --email admin@quransemantic.local --password "AdminDev!2026#Semantic"

# 5) Jalankan server backend
.venv/bin/uvicorn app.main:app --reload --port 8000
```

### 2. Frontend (Next.js)

```bash
cd frontend
npm install
npm run dev
```

Akses aplikasi di `http://localhost:3000`. API backend otomatis diproksi melalui `/api/v1/*` sehingga cookie tetap first-party (same-origin).

## Penggunaan & Pemeliharaan Model Semantik

Semua model semantik disimpan sebagai file numerik NumPy (`.npz`) + metadata JSON (`.meta.json`) di `data/vectors/` dan dimuat secara read-only menggunakan `allow_pickle=False`.

- **Rebuild satu model tertentu via CLI** (misalnya hanya `fasttext`):
  ```bash
  cd backend
  .venv/bin/python scripts/build_semantic_vectors.py --target fasttext --source auto
  # Pilihan --target: all | word2vec | fasttext | glove
  # Pilihan --source: auto (pakai pretrained jika ada) | pretrained (wajib) | corpus
  ```
- **Menggunakan Model Pretrained Lama (`data/pretrained/`)**:
  Jika kamu memiliki file model dari proyek lama, tempatkan di folder berikut:
  - `data/pretrained/idwiki_word2vec/idwiki_word2vec_200_new_lower.model` (beserta file `.npy` jika ada, atau `.vec`/`.txt`)
  - `data/pretrained/fasttext/fasttext_model.model` (beserta file `.npy` jika ada, atau `.vec`/`.txt`)
  - `data/pretrained/glove/alquran_vectors.txt` (format teks, langsung siap pakai)

  Konversi file `.model` Gensim menjadi format teks `.vec` aman **satu kali** (karena server utama zero-pickle & Python 3.14):
  ```bash
  cd /home/xymine/code/semantic-new
  ./backend/scripts/convert_legacy_models_docker.sh
  ```
  Setelah `.vec` tersedia, jalankan `scripts/build_semantic_vectors.py --target all --source auto` untuk mengonversinya menjadi `data/vectors/*.npz`. Lihat detail di [data/pretrained/README.md](data/pretrained/README.md).
- **Alternatif lewat Panel Admin (`/admin/models`)**:
  - Jika server dijalankan **sebelum** model dibangun, status model akan tampil **Offline**. Cukup login ke `/admin/models` lalu klik **Rebuild Semua Model** (berjalan aman di latar belakang dengan indikator progres dan otomatis memuat ulang registry saat selesai).
  - Jika kamu baru menjalankan `build_semantic_vectors.py` lewat CLI saat server backend sedang aktif, klik **Muat Ulang dari Disk** di `/admin/models` (atau `/admin`) agar server memakai artefak terbaru tanpa restart.
- **Memverifikasi kesiapan model**:
  - Cek via API publik: `GET http://localhost:8000/api/v1/search/models` (atau `http://localhost:3000/api/v1/search/models`).
  - Uji perbandingan cepat **5 mesin sekaligus** (`Leksikal FTS5`, `Word2Vec`, `FastText`, `GloVe`, `Ensemble`) langsung melalui **Uji Cepat Lintas Mesin (Test Bench)** di halaman `/admin/models`.

## Pengujian & Build

```bash
# Backend tests (23 test cases: keamanan, RBAC/CSRF, leksikal, semantik, kombinasi, settings & models)
cd backend
.venv/bin/pytest -v

# Frontend lint & production build
cd ../frontend
npm run lint
npm run build
```
