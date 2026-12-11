# Open Recruitment — Lentera Biru 2026

Website pendaftaran Open Recruitment **Lentera Biru** (Kelas Jurnalis & Kelas Desain Grafis) yang terintegrasi langsung ke **Google Sheets** melalui Vercel Serverless Function (`/api/submit`), siap di-push ke **GitHub** dan di-deploy ke **Vercel**.

## Google Spreadsheet Target

- **Judul**: `Open Recruitment Lentera Biru 2026`
- **ID**: `1eDvBC_L9s8onVP-T8FsG5KPOpH7Au-skaJRApyo417w`
- **URL**: <https://docs.google.com/spreadsheets/d/1eDvBC_L9s8onVP-T8FsG5KPOpH7Au-skaJRApyo417w/edit>
- **Tab**:
  - `Pendaftar` — menampung data pendaftar (`Waktu Daftar`, `Kode Registrasi`, `Kelas`, `Pengalaman`, `Nama Lengkap`, `Email`, `WhatsApp`, `Instansi / Status`, `Instagram`, `Portofolio`, `Alasan Bergabung`, `Komitmen`, `Status Seleksi`, `Catatan Tim`).
  - `Ringkasan` — ringkasan otomatis jumlah pendaftar per kelas, pengalaman, dan status seleksi.

## Struktur Proyek

```text
├── index.html                  # Website utama (Beranda, Silabus, Formulir)
├── api/
│   └── submit.js               # Vercel Function POST /api/submit -> Google Sheets
├── lib/
│   └── recruitment.js          # Validasi, sanitasi, & formatter baris spreadsheet
├── google-apps-script/
│   └── Code.gs                 # Script Web App untuk ditempel di Google Sheets
├── tests/
│   └── submit.test.js          # Unit & integration test Node.js
├── package.json
├── vercel.json
└── .env.example
```

## Cara Menghubungkan ke Google Sheets

Backend `/api/submit` mendukung dua metode (pilih salah satu):

### Opsi 1 — Google Apps Script Web App *(Paling Praktis)*
1. Buka spreadsheet [Open Recruitment Lentera Biru 2026](https://docs.google.com/spreadsheets/d/1eDvBC_L9s8onVP-T8FsG5KPOpH7Au-skaJRApyo417w/edit).
2. Klik menu **Extensions → Apps Script**.
3. Hapus isi default dan tempel seluruh kode dari `google-apps-script/Code.gs`, lalu simpan.
4. *(Opsional)* Di **Project Settings → Script Properties**, tambahkan `WEBHOOK_SECRET` dengan token acak.
5. Klik **Deploy → New deployment → Web app**:
   - **Execute as**: `Me`
   - **Who has access**: `Anyone`
6. Salin URL Web App (`https://script.google.com/macros/s/.../exec`), lalu tambahkan di Vercel Environment Variables:
   - `GOOGLE_APPS_SCRIPT_URL` = URL Web App tersebut
   - `GOOGLE_APPS_SCRIPT_SECRET` = nilai `WEBHOOK_SECRET` (jika diatur)

### Opsi 2 — Google Sheets API (Service Account)
Jika menggunakan Google Cloud Service Account:
1. Bagikan (Share) Google Spreadsheet ke email Service Account sebagai **Editor**.
2. Set Environment Variables berikut di Vercel:
   - `GOOGLE_SPREADSHEET_ID` = `1eDvBC_L9s8onVP-T8FsG5KPOpH7Au-skaJRApyo417w`
   - `GOOGLE_SERVICE_ACCOUNT_EMAIL`
   - `GOOGLE_PRIVATE_KEY`

## Pengujian Lokal

```bash
npm install
npm test
```

## Deploy ke GitHub & Vercel

1. Hubungkan repository lokal ke GitHub:
   ```bash
   git remote add origin <URL_REPO_GITHUB_ANDA>
   git push -u origin main
   ```
2. Import repository di Vercel (atau deploy via Vercel CLI / plugin), atur Environment Variables di atas, lalu deploy ulang agar website aktif penuh.
