import crypto from 'node:crypto';
import { metric } from '@vercel/functions';
import {
  buildSheetRow,
  DEFAULT_SPREADSHEET_ID,
  TARGET_SHEET_NAME,
  validateSubmission,
} from '../lib/recruitment.js';

function jsonResponse(body, status = 200) {
  return Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
    },
  });
}

function getBackendMode(env = process.env) {
  if (env.GOOGLE_APPS_SCRIPT_URL?.trim()) {
    return 'apps_script';
  }
  if (env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() && env.GOOGLE_PRIVATE_KEY?.trim()) {
    return 'sheets_api';
  }
  return 'none';
}

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

async function fetchGoogleAccessToken(serviceAccountEmail, rawPrivateKey, fetchImpl = fetch) {
  const privateKey = rawPrivateKey.replace(/\\n/g, '\n');
  const now = Math.floor(Date.now() / 1000);

  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claimSet = base64UrlEncode(
    JSON.stringify({
      iss: serviceAccountEmail,
      scope: 'https://www.googleapis.com/auth/spreadsheets',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    }),
  );

  const unsignedJwt = `${header}.${claimSet}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsignedJwt);
  const signature = base64UrlEncode(signer.sign(privateKey));
  const assertion = `${unsignedJwt}.${signature}`;

  const tokenRes = await fetchImpl('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  const tokenData = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(`Google OAuth gagal (${tokenRes.status}): ${tokenData.error_description || tokenData.error || 'unknown'}`);
  }

  return tokenData.access_token;
}

async function appendViaSheetsApi(record, env = process.env, fetchImpl = fetch) {
  const spreadsheetId = env.GOOGLE_SPREADSHEET_ID?.trim() || DEFAULT_SPREADSHEET_ID;
  const accessToken = await fetchGoogleAccessToken(
    env.GOOGLE_SERVICE_ACCOUNT_EMAIL.trim(),
    env.GOOGLE_PRIVATE_KEY,
    fetchImpl,
  );

  const range = encodeURIComponent(`${TARGET_SHEET_NAME}!A:N`);
  const endpoint = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`;

  const appendRes = await fetchImpl(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      values: [buildSheetRow(record)],
    }),
  });

  if (!appendRes.ok) {
    const errText = await appendRes.text();
    throw new Error(`Google Sheets API error (${appendRes.status}): ${errText.slice(0, 300)}`);
  }

  return appendRes.json();
}

async function appendViaAppsScript(record, env = process.env, fetchImpl = fetch) {
  const scriptUrl = env.GOOGLE_APPS_SCRIPT_URL.trim();
  const secret = env.GOOGLE_APPS_SCRIPT_SECRET?.trim() || '';

  const res = await fetchImpl(scriptUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...record,
      secret,
      sheetName: TARGET_SHEET_NAME,
    }),
    redirect: 'follow',
  });

  const rawText = await res.text();
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error(`Respon Apps Script bukan JSON valid (status ${res.status}): ${rawText.slice(0, 200)}`);
  }

  if (!res.ok || parsed?.ok !== true) {
    throw new Error(parsed?.error || `Apps Script gagal dengan status ${res.status}`);
  }

  return parsed;
}

export async function handleSubmission(request, { env = process.env, fetchImpl = fetch } = {}) {
  const startedAt = performance.now();
  const backend = getBackendMode(env);
  let outcome = 'success';
  let kelas = 'unknown';

  try {
    let payload;
    try {
      payload = await request.json();
    } catch {
      outcome = 'validation_error';
      return jsonResponse({ ok: false, message: 'Body request harus berupa JSON yang valid.' }, 400);
    }

    const validation = validateSubmission(payload);
    if (!validation.ok) {
      outcome = 'validation_error';
      return jsonResponse(
        {
          ok: false,
          message: 'Mohon periksa kembali data yang Anda masukkan.',
          errors: validation.errors,
        },
        400,
      );
    }

    if (validation.honeypot) {
      outcome = 'honeypot';
      return jsonResponse({
        ok: true,
        regCode: 'LB-2026-0000',
        kelas: 'Jurnalis',
        nama: 'Peserta',
      });
    }

    const record = validation.data;
    kelas = record.kelas;

    if (backend === 'none') {
      outcome = 'config_error';
      return jsonResponse(
        {
          ok: false,
          code: 'SHEETS_NOT_CONFIGURED',
          message: 'Integrasi Google Sheets belum dikonfigurasi di server. Atur GOOGLE_APPS_SCRIPT_URL atau kredensial Service Account di Environment Variables Vercel.',
        },
        503,
      );
    }

    if (backend === 'apps_script') {
      await appendViaAppsScript(record, env, fetchImpl);
    } else {
      await appendViaSheetsApi(record, env, fetchImpl);
    }

    return jsonResponse(
      {
        ok: true,
        regCode: record.regCode,
        kelas: record.kelas,
        nama: record.nama.replace(/^'/, ''),
        timestamp: record.timestamp,
      },
      201,
    );
  } catch (error) {
    outcome = 'upstream_error';
    console.error('Recruitment submission failed:', error);
    return jsonResponse(
      {
        ok: false,
        message: 'Gagal menyimpan data ke spreadsheet. Silakan coba lagi beberapa saat.',
      },
      502,
    );
  } finally {
    metric('recruitment.submission', 1, { outcome, kelas, backend });
    metric('recruitment.duration_ms', Math.round(performance.now() - startedAt), { outcome, backend });
  }
}

export async function GET() {
  const backend = getBackendMode(process.env);
  return jsonResponse({
    ok: true,
    configured: backend !== 'none',
    backend,
    spreadsheetId: process.env.GOOGLE_SPREADSHEET_ID?.trim() || DEFAULT_SPREADSHEET_ID,
  });
}

export async function POST(request) {
  return handleSubmission(request);
}
