import crypto from 'node:crypto';

export const DEFAULT_SPREADSHEET_ID = '1eDvBC_L9s8onVP-T8FsG5KPOpH7Au-skaJRApyo417w';
export const TARGET_SHEET_NAME = 'Pendaftar';

export const ALLOWED_CLASSES = new Set(['Jurnalis', 'Desain Grafis']);
export const ALLOWED_LEVELS = new Set([
  'Pemula (Baru Belajar)',
  'Menengah',
  'Mahir / Berpengalaman',
]);

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const INSTAGRAM_HANDLE_REGEX = /^[A-Za-z0-9._]{1,30}$/;

function normalizeText(value, maxLength = 500) {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/\s+/g, ' ').slice(0, maxLength);
}

/**
 * Prevents spreadsheet formula injection while preserving normal text.
 * Note: Sheets API calls use valueInputOption=RAW, and Apps Script formats
 * text cells cleanly, so prefixing only active formula prefixes (=, +, -)
 * protects any downstream CSV export without mangling ordinary inputs.
 */
export function guardSpreadsheetFormula(value) {
  if (!value) return '';
  return /^[=+\-\t\r]/.test(value) ? `'${value}` : value;
}

export function normalizeWhatsApp(raw) {
  const cleaned = normalizeText(raw, 30);
  const digits = cleaned.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 16) {
    return { valid: false, value: cleaned, digits };
  }
  // Keep original +62 / 08 format as plain digits or +digits
  const formatted = cleaned.startsWith('+') ? `+${digits}` : digits;
  return { valid: true, value: formatted, digits };
}

export function normalizeInstagram(raw) {
  const trimmed = normalizeText(raw, 60).replace(/^@+/, '');
  if (!trimmed) return { valid: true, value: '' };
  if (!INSTAGRAM_HANDLE_REGEX.test(trimmed)) {
    return { valid: false, value: trimmed };
  }
  return { valid: true, value: `@${trimmed}` };
}

export function normalizePortfolioUrl(raw) {
  const trimmed = normalizeText(raw, 500);
  if (!trimmed) return { valid: true, value: '' };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { valid: false, value: trimmed };
    }
    return { valid: true, value: parsed.toString() };
  } catch {
    return { valid: false, value: trimmed };
  }
}

export function generateRegistrationCode(kelas) {
  const prefix = kelas === 'Jurnalis' ? 'JR' : 'DG';
  const suffix = crypto.randomInt(1000, 10000);
  return `LB-${prefix}-2026-${suffix}`;
}

export function formatJakartaTimestamp(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${map.year}-${map.month}-${map.day} ${map.hour}:${map.minute}:${map.second} WIB`;
}

export function validateSubmission(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, errors: { form: 'Format data tidak valid.' } };
  }

  // Honeypot check: bots often fill hidden fields like "website"
  if (typeof payload.website === 'string' && payload.website.trim().length > 0) {
    return { ok: true, honeypot: true };
  }

  const errors = {};

  const kelas = normalizeText(payload.kelas, 50);
  if (!ALLOWED_CLASSES.has(kelas)) {
    errors.kelas = 'Silakan pilih salah satu kelas (Jurnalis atau Desain Grafis).';
  }

  const rawLevel = normalizeText(payload.level, 50);
  const level = ALLOWED_LEVELS.has(rawLevel) ? rawLevel : 'Pemula (Baru Belajar)';

  const nama = normalizeText(payload.nama, 120);
  if (!nama) {
    errors.nama = 'Nama lengkap wajib diisi.';
  }

  const email = normalizeText(payload.email, 160).toLowerCase();
  if (!EMAIL_REGEX.test(email)) {
    errors.email = 'Masukkan alamat email yang valid.';
  }

  const wa = normalizeWhatsApp(payload.whatsapp);
  if (!wa.valid) {
    errors.whatsapp = 'Masukkan nomor WhatsApp aktif (10–16 digit).';
  }

  const instansi = normalizeText(payload.instansi, 160);
  if (!instansi) {
    errors.instansi = 'Asal instansi atau status wajib diisi.';
  }

  const ig = normalizeInstagram(payload.instagram);
  if (!ig.valid) {
    errors.instagram = 'Username Instagram hanya boleh berisi huruf, angka, titik, atau underscore.';
  }

  const portfolio = normalizePortfolioUrl(payload.portofolio);
  if (!portfolio.valid) {
    errors.portofolio = 'Tautan portofolio harus berupa URL valid (diawali http:// atau https://).';
  }

  const motivasi = typeof payload.motivasi === 'string'
    ? payload.motivasi.trim().replace(/\r\n/g, '\n').slice(0, 300)
    : '';
  if (motivasi.length < 15) {
    errors.motivasi = 'Ceritakan motivasimu minimal 15 karakter.';
  }

  const komitmen = payload.komitmen === true || payload.komitmen === 'true' || payload.komitmen === 'on';
  if (!komitmen) {
    errors.komitmen = 'Kamu perlu menyetujui pernyataan komitmen ini.';
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    honeypot: false,
    data: {
      timestamp: formatJakartaTimestamp(),
      regCode: generateRegistrationCode(kelas),
      kelas,
      level,
      nama: guardSpreadsheetFormula(nama),
      email: guardSpreadsheetFormula(email),
      whatsapp: wa.value,
      instansi: guardSpreadsheetFormula(instansi),
      instagram: ig.value,
      portofolio: portfolio.value,
      motivasi: guardSpreadsheetFormula(motivasi),
      komitmen: 'Ya',
      status: 'Menunggu Review',
      catatan: '',
    },
  };
}

export function buildSheetRow(record) {
  return [
    record.timestamp,
    record.regCode,
    record.kelas,
    record.level,
    record.nama,
    record.email,
    record.whatsapp,
    record.instansi,
    record.instagram,
    record.portofolio,
    record.motivasi,
    record.komitmen,
    record.status,
    record.catatan,
  ];
}
