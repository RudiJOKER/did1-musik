# Did1 Musik sebagai Aplikasi PWA di Brave

Did1 Musik dapat dipasang sebagai aplikasi (PWA) langsung dari browser Brave, tanpa toko aplikasi.

## Cara memasang

1. Buka https://musik.did1.web.id/ di Brave (Android, Windows, macOS, atau Linux).
2. Tunggu halaman selesai dimuat, lalu muat ulang sekali agar service worker aktif.
3. Ketuk/klik ikon **Install app** di bilah alamat, atau buka menu Brave (☰ / ⋮) lalu pilih **Install Did1 Musik** / **Add to Home screen**.
4. Konfirmasi **Install**. Ikon Did1 Musik muncul di layar utama / daftar aplikasi dan terbuka dalam jendela sendiri (standalone), tanpa bilah alamat.

## Berkas PWA

- `manifest.webmanifest` — nama, ikon, warna tema, dan mode standalone.
- `sw.js` — service worker: halaman diambil network-first (selalu versi terbaru), aset statis di-cache untuk pembukaan offline. Permintaan lintas-origin dan streaming media tidak diintersepsi.
- `icons/icon.svg` — sumber ikon; `icons/icon-192.png`, `icons/icon-512.png`, dan `icons/icon-maskable-512.png` dibuat otomatis oleh workflow `.github/workflows/pwa-icons.yml`.
