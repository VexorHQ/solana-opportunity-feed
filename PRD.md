# Product Requirements Document (PRD): Solana Opportunity Feed

## 1. Ringkasan Eksekutif & Tujuan Produk
Web responsif gratis untuk hackathon Solana Perps and Prediction Markets.
Produk menggabungkan feed peluang real-time dari perps Phoenix dan prediction
market Jupiter sebagai alat perbandingan sentimen: posisi trader perps
berbanding probabilitas publik prediction market. Skor arah, kekuatan,
risiko, dan alasan dihitung dengan formula deterministik yang bisa diaudit,
bukan LLM real-time. Definisi sukses: pengguna menemukan peluang yang layak diperiksa
tanpa membuka banyak tab, dan juri melihat demo end-to-end dengan data live.
Submission hackathon tutup 9 Desember 2026 pukul 04.00 WIB.

## 2. Batasan & Lingkup Proyek (Scope & Constraints)
- Pengguna utama: trader aktif Solana serta builder/analis pasar.
- Aksi utama: mencari sinyal peluang.
- Platform: web responsif, gratis untuk hackathon.
- Akses: feed terbuka tanpa login; connect wallet read-only hanya opsional
  tahap akhir bila tidak mengganggu demo.
- Referensi/kompetitor: Phoenix dan Jupiter.
- Di luar MVP: histori panjang, backtest, eksekusi trading, alert
  push/email/Telegram, API publik berbayar.
- Risiko utama: API data tidak stabil, sinyal menyesatkan, keamanan wallet.

## 3. Profil Pengguna Utama (2 Persona)
1. Trader aktif Solana: memakai Phoenix/Jupiter, mengecek pasar berkali-kali
   sehari, hanya peduli peluang yang bisa ditindaklanjuti sekarang. Masalah:
   terlalu banyak tab dan sinyal tanpa konteks risiko.
2. Builder/analis pasar: membangun atau menilai produk perps/prediction,
   butuh bukti sinyal berasal dari data live dan metodologi yang bisa
   diaudit. Masalah: API berubah-ubah dan skor black-box tidak dipercaya.

## 4. User Stories (8 Stories)
- Sebagai trader, saya ingin feed peluang terurut dari perubahan paling
  penting, supaya tidak memindai semua pasar manual.
- Sebagai trader, saya ingin setiap peluang punya label arah, kekuatan, dan
  risiko, supaya bisa memutuskan dalam hitungan detik.
- Sebagai trader, saya ingin memisahkan sinyal perps dan prediction, supaya
  konteksnya tidak tercampur.
- Sebagai trader, saya ingin melihat funding ekstrem, lonjakan open
  interest, dan deviasi mark/oracle, supaya tahu kapan posisi ramai dan rapuh.
- Sebagai trader, saya ingin melihat perubahan probabilitas prediction
  market beserta likuiditasnya, supaya tidak tertipu gerakan harga tipis.
- Sebagai analis, saya ingin melihat timestamp, sumber, dan status
  kesegaran tiap data, supaya sinyal basi langsung terlihat.
- Sebagai analis, saya ingin membuka rincian komponen skor, supaya bisa
  mengaudit kenapa peluang itu muncul.
- Sebagai pengguna, saya ingin connect wallet read-only tanpa tanda tangan
  transaksi, supaya personalisasi tidak membuka risiko dana.

## 5. Prioritas Fitur MVP (Wajib, Bagus Kalau Ada, Nanti Dulu)
Wajib (maksimal 5):
- Feed peluang real-time gabungan perps dan prediction, karena ini nilai
  utama produk.
- Skor sinyal dengan label arah, kekuatan, risiko, dan alasan singkat,
  supaya tidak jadi sinyal buta.
- Detail pasar per item: funding, open interest, mark/oracle untuk perps;
  probabilitas, perubahan harga, dan likuiditas untuk prediction.
- Status sumber data dan timestamp kesegaran, supaya data basi atau API
  gagal terlihat jelas.
- Deep-link langsung ke pasar Phoenix/Jupiter terkait, supaya peluang bisa
  ditindaklanjuti tanpa eksekusi trading di dalam aplikasi.

Bagus kalau ada:
- Filter jenis pasar, kekuatan sinyal, dan tingkat risiko.
- Watchlist lokal untuk pasar favorit.
- Panel metodologi dan rincian komponen skor.
- Connect wallet read-only tanpa tanda tangan transaksi, hanya bila waktu
  tersisa setelah feed dan detail stabil.

Nanti dulu:
- Eksekusi trading dari dalam aplikasi.
- Alert push/email/Telegram.
- Histori panjang dan backtest.
- API publik berbayar.

## 6. Alur Pengguna (Step-by-Step User Flow)
- Pengguna membuka web dan langsung melihat feed peluang tanpa login.
- Sistem mengambil data Phoenix dan Jupiter, menghitung skor, lalu
  mengurutkan peluang terkuat.
- Pengguna memfilter perps/prediction atau membuka detail satu pasar.
- Detail menunjukkan komponen skor, risiko, sumber, dan waktu update.
- Pengguna membuka deep-link pasar terkait di Phoenix/Jupiter untuk
  bertindak di platform asal.
- Bila connect wallet read-only ditambahkan, hanya untuk personalisasi
  lokal; tidak ada tanda tangan atau transaksi.
- Jika API gagal, feed menampilkan status basi/gagal dan data terakhir yang
  valid, bukan angka palsu.

## 7. Daftar Halaman & Detail Konten
- Feed: daftar peluang real-time, filter, status data, tombol deep-link.
- Detail Pasar: metrik lengkap, rincian skor, risiko, tautan ke
  Phoenix/Jupiter.
- Metodologi: rumus skor, batasan sinyal, sumber data, peringatan risiko.

## 8. Rancangan Database (Tabel, Kolom, & Relasi)
- `market_snapshots`: id (PK), source, market_id, market_type,
  metrics_json, captured_at. Snapshot pendek untuk menghitung perubahan.
- `signals`: id (PK), snapshot_id (FK), direction, strength, risk,
  reasons_json, created_at. Many-to-one ke `market_snapshots`.
- `watchlists`: id (PK), wallet_address, market_id, created_at. Hanya bila
  watchlist lintas perangkat dibuat; MVP dapat memakai penyimpanan lokal.
- Tidak menyimpan private key, seed phrase, atau izin transaksi.

## 9. Hasil Review Kritis (Edge Cases, Keamanan & Privasi, Klarifikasi Aturan)
- API Jupiter belum pasti keyless: dokumentasi resmi bertentangan soal API
  key. Perbaikan: uji akses live sebelum menjanjikan data Jupiter; bila
  gagal, tampilkan status sumber tidak tersedia dan jangan mengarang data.
- API Phoenix/Jupiter bisa timeout, rate-limit, atau berubah skema.
  Perbaikan: validasi respons, timeout, retry terbatas, cache snapshot
  terakhir, label basi/gagal yang jelas.
- Sinyal bisa menyesatkan, terutama pasar likuiditas tipis. Perbaikan:
  skor selalu disertai alasan, komponen, risiko, likuiditas, dan peringatan
  bahwa ini bukan rekomendasi finansial.
- Wallet: fitur opsional tahap akhir dan hanya membaca alamat publik.
  Perbaikan: jangan pernah meminta tanda tangan, approval, private key,
  atau seed phrase di MVP.
- Data kosong/duplikat/angka ekstrem: saring nilai tidak valid, deduplikasi
  per pasar, dan jangan menampilkan peluang tanpa metrik minimum.
- Privasi: alamat wallet hanya untuk personalisasi lokal MVP; tidak dikirim
  ke server kecuali fitur watchlist lintas perangkat disetujui terpisah.

## 10. Kriteria Penerimaan (Acceptance Criteria) & Siap Eksekusi
- Feed menampilkan peluang perps dan prediction dari data live yang
  terverifikasi, terurut, dengan arah/kekuatan/risiko/alasan.
- Detail pasar menampilkan metrik wajib per jenis pasar dan komponen skor.
- Setiap item menunjukkan sumber dan timestamp; data basi/gagal berlabel.
- Web responsif di desktop dan HP.
- Deep-link membuka pasar Phoenix/Jupiter yang benar.
- Connect wallet read-only, bila ditambahkan, bekerja tanpa tanda tangan
  transaksi; bila belum aman, fitur tidak ditampilkan.
- Tidak ada eksekusi trading, histori panjang, atau klaim profit.
- Demo, repo, dan materi submission siap sebelum 9 Desember 2026 04.00 WIB;
  submit final tetap butuh checkpoint dan persetujuan eksplisit Junes.

## 11. Revisi Hasil Diskusi Gemini (6 Desember 2026)
- Narasi produk dipertajam menjadi perbandingan sentimen Phoenix vs Jupiter.
- Skor wajib formula deterministik, bukan LLM real-time.
- Deep-link pasar terkait menjadi fitur wajib untuk menutup celah actionability.
- Connect wallet turun dari wajib menjadi opsional tahap akhir.
- Klaim risk-free/hedge ditolak: aset, event, dan likuiditas Phoenix dan
  Jupiter belum tentu sebanding.
