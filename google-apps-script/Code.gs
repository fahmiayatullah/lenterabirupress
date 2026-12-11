/**
 * Google Apps Script Web App untuk Open Recruitment Lentera Biru 2026
 * Spreadsheet target: Open Recruitment Lentera Biru 2026
 * Tab target: Pendaftar
 *
 * Cara deploy:
 * 1. Buka Google Spreadsheet -> Extensions -> Apps Script
 * 2. Tempel seluruh kode ini ke Code.gs dan simpan
 * 3. (Opsional, disarankan) Project Settings -> Script Properties -> tambah WEBHOOK_SECRET
 * 4. Deploy -> New deployment -> Type: Web app
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Salin Web App URL dan masukkan ke GOOGLE_APPS_SCRIPT_URL di Vercel Environment Variables
 */

const SHEET_NAME = 'Pendaftar';
const HEADERS = [
  'Waktu Daftar',
  'Kode Registrasi',
  'Kelas',
  'Pengalaman',
  'Nama Lengkap',
  'Email',
  'WhatsApp',
  'Instansi / Status',
  'Instagram',
  'Portofolio',
  'Alasan Bergabung',
  'Komitmen',
  'Status Seleksi',
  'Catatan Tim',
];

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function guardFormula(val) {
  const str = String(val || '').trim();
  return /^[=+\-\t\r]/.test(str) ? "'" + str : str;
}

function getOrCreateTargetSheet(ss) {
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function doGet() {
  return jsonOut({
    ok: true,
    service: 'Lentera Biru Open Recruitment Webhook',
    sheet: SHEET_NAME,
  });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);

  try {
    const raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const body = JSON.parse(raw);

    const expectedSecret = PropertiesService.getScriptProperties().getProperty('WEBHOOK_SECRET');
    if (expectedSecret && body.secret !== expectedSecret) {
      return jsonOut({ ok: false, error: 'Unauthorized webhook secret' });
    }

    if (!body.nama || !body.email || !body.kelas || !body.whatsapp) {
      return jsonOut({ ok: false, error: 'Missing required fields' });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = getOrCreateTargetSheet(ss);

    const row = [
      String(body.timestamp || new Date().toISOString()),
      String(body.regCode || ''),
      String(body.kelas || ''),
      String(body.level || 'Pemula (Baru Belajar)'),
      guardFormula(body.nama),
      guardFormula(body.email),
      String(body.whatsapp || ''),
      guardFormula(body.instansi),
      String(body.instagram || ''),
      String(body.portofolio || ''),
      guardFormula(body.motivasi),
      String(body.komitmen || 'Ya'),
      String(body.status || 'Menunggu Review'),
      String(body.catatan || ''),
    ];

    const nextRow = sheet.getLastRow() + 1;
    const range = sheet.getRange(nextRow, 1, 1, row.length);

    // Format kolom teks/nomor WA & Instagram sebagai Plain Text agar angka 0 di depan tidak hilang
    sheet.getRange(nextRow, 7).setNumberFormat('@');
    sheet.getRange(nextRow, 9).setNumberFormat('@');
    range.setValues([row]);

    return jsonOut({
      ok: true,
      row: nextRow,
      regCode: row[1],
    });
  } catch (err) {
    return jsonOut({
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  } finally {
    lock.releaseLock();
  }
}
