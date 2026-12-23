/**
 * Google Apps Script — Backend gratuito con Google Sheets + Google Calendar
 * para D` Wesmerlyn Nails (compatible con index.html y admin.html).
 *
 * Cómo configurar de forma segura:
 * 1. Crea una hoja de cálculo en Google Sheets llamada "Citas D Wesmerlyn Nails".
 * 2. Abre Extensiones > Apps Script y pega este archivo.
 * 3. Configura tu clave privada de administradora en:
 *    Configuración del proyecto > Propiedades del script > Añadir propiedad:
 *    - Propiedad: ADMIN_PIN
 *    - Valor: una clave fuerte (ej. 8+ caracteres alfanuméricos)
 *    (Opcionalmente puedes cambiar ADMIN_PIN_FALLBACK abajo si no usas Propiedades del script,
 *     pero NUNCA dejes el valor por defecto en producción).
 * 4. Haz clic en Implementar > Administrar implementaciones > Editar (o Nueva implementación):
 *    - Tipo: Aplicación web
 *    - Ejecutar como: Yo
 *    - Quién tiene acceso: Cualquier persona
 * 5. Copia la URL resultante (/exec) y pégala en sheetsWebAppUrl en config.js,
 *    con provider: 'sheets'.
 */

const SHEET_NAME = 'Citas';
const CALENDAR_ID = 'primary'; // Calendario principal de la cuenta Google que despliega este script (pbelkisbetania@gmail.com)
const TIMEZONE = 'America/Santo_Domingo'; // UTC-04:00 (sin horario de verano)
const RD_UTC_OFFSET = '-04:00';
const ADMIN_PIN_FALLBACK = 'CAMBIAR_PIN_SEGURO'; // Preferir ScriptProperties -> ADMIN_PIN

const SALON_NAME = 'D` Wesmerlyn Nails';
const SALON_EMAIL = 'pbelkisbetania@gmail.com';
const SALON_WHATSAPP = '18495029986';
const SALON_WHATSAPP_DISPLAY = '(849) 502-9986';
const SITE_URL = 'https://dwesmerlynnails.netlify.app';
const SEND_EMAIL_NOTIFICATIONS = true;
const DEPOSIT_FIXED_AMOUNT_RD = 500;
const DEPOSIT_HOLD_HOURS = 2;
const DEPOSIT_APPLIES_TO_ALL = true;          // true = todos los servicios requieren abono obligatorio
const REQUIRE_PROOF_BEFORE_BOOKING = true;    // true = bloquea reserva pública sin referencia + comprobante
const PROOF_FOLDER_NAME = 'Comprobantes D Wesmerlyn Nails';
const MAX_PROOF_BYTES = 3 * 1024 * 1024;      // 3 MB máximo tras compresión en navegador

const MAX_AUTH_ATTEMPTS = 5;
const AUTH_LOCKOUT_SECONDS = 600; // 10 minutos
const PUBLIC_RATE_LIMIT_MAX = 20;
const PUBLIC_RATE_LIMIT_WINDOW_SECONDS = 600; // 10 minutos
const BOOKING_HORIZON_DAYS = 60;
const SLOT_INTERVAL_MINUTES = 30;
const ALLOWED_STATUSES = { pending_deposit: true, confirmed: true, completed: true, cancelled: true };

// Catálogo oficial sincronizado con config.js (duración en minutos)
const OFFICIAL_SERVICES = [
  { id: 'acrilicas-completas', name: 'Uñas acrílicas completas', duration: 150 },
  { id: 'retoque-acrilico', name: 'Retoque acrílico', duration: 90 },
  { id: 'unas-gel', name: 'Uñas en gel', duration: 90 },
  { id: 'polygel', name: 'Polygel', duration: 120 },
  { id: 'manicure-clasico', name: 'Manicure clásico', duration: 45 },
  { id: 'manicure-spa', name: 'Manicure spa', duration: 60 },
  { id: 'pedicure-clasico', name: 'Pedicure clásico', duration: 60 },
  { id: 'pedicure-spa', name: 'Pedicure spa', duration: 75 },
  { id: 'decoracion-nail-art', name: 'Decoración nail art', duration: 45 },
  { id: 'diseno-personalizado', name: 'Diseño personalizado', duration: 60 },
  { id: 'piedras-cristales', name: 'Piedras y cristales', duration: 30 },
  { id: 'reparacion-unas', name: 'Reparación de uñas', duration: 30 },
  { id: 'retiro-acrilico', name: 'Retiro de acrílico', duration: 45 },
  { id: 'esmaltado-semipermanente', name: 'Esmaltado semipermanente', duration: 45 }
];

function findOfficialService(serviceId, serviceName) {
  const cleanId = String(serviceId || '').trim();
  const cleanName = String(serviceName || '').trim().toLowerCase();
  if (cleanId) {
    const byId = OFFICIAL_SERVICES.find((s) => s.id === cleanId);
    if (byId) return byId;
  }
  if (cleanName) {
    return OFFICIAL_SERVICES.find((s) => s.name.toLowerCase() === cleanName) || null;
  }
  return null;
}

function checkPublicBookingRateLimit() {
  try {
    const cache = CacheService.getScriptCache();
    const key = 'public_booking_burst_count';
    const count = Number(cache.get(key) || '0');
    if (count >= PUBLIC_RATE_LIMIT_MAX) {
      return false;
    }
    cache.put(key, String(count + 1), PUBLIC_RATE_LIMIT_WINDOW_SECONDS);
  } catch (_) {}
  return true;
}

function getConfiguredAdminPin() {
  try {
    const propPin = PropertiesService.getScriptProperties().getProperty('ADMIN_PIN');
    if (propPin && String(propPin).trim() !== '') {
      return String(propPin).trim();
    }
  } catch (_) {}
  return String(ADMIN_PIN_FALLBACK || '').trim();
}

function timingSafeEqual(a, b) {
  const sa = String(a || '');
  const sb = String(b || '');
  let diff = sa.length ^ sb.length;
  const maxLen = Math.max(sa.length, sb.length);
  for (let i = 0; i < maxLen; i++) {
    const ca = i < sa.length ? sa.charCodeAt(i) : 0;
    const cb = i < sb.length ? sb.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0 && sa.length > 0;
}

function verifyAdminPinWithRateLimit(providedPin) {
  const cache = CacheService.getScriptCache();
  const attemptsKey = 'admin_auth_failed_attempts';
  const failedCount = Number(cache.get(attemptsKey) || '0');

  if (failedCount >= MAX_AUTH_ATTEMPTS) {
    return { ok: false, error: 'TOO_MANY_ATTEMPTS' };
  }

  const expectedPin = getConfiguredAdminPin();
  if (!expectedPin || expectedPin === 'CAMBIAR_PIN_SEGURO') {
    return { ok: false, error: 'ADMIN_PIN_NOT_CONFIGURED' };
  }

  if (!timingSafeEqual(providedPin, expectedPin)) {
    cache.put(attemptsKey, String(failedCount + 1), AUTH_LOCKOUT_SECONDS);
    return { ok: false, error: 'UNAUTHORIZED' };
  }

  cache.remove(attemptsKey);
  return { ok: true };
}

/**
 * Protege contra Formula Injection en Google Sheets (=, +, -, @, tab, CR).
 */
function sanitizeSheetText(value, maxLen) {
  let str = String(value == null ? '' : value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim();
  if (maxLen && str.length > maxLen) {
    str = str.slice(0, maxLen);
  }
  if (/^[=+\-@\t\r]/.test(str)) {
    str = "'" + str;
  }
  return str;
}

function stripFormulaPrefix(value) {
  const str = String(value == null ? '' : value);
  return str.startsWith("'") ? str.slice(1) : str;
}

function isValidDateStr(str) {
  const s = String(str || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const parts = s.split('-').map(Number);
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return (
    d.getUTCFullYear() === parts[0] &&
    d.getUTCMonth() === parts[1] - 1 &&
    d.getUTCDate() === parts[2]
  );
}

function getDominicanNowInfo() {
  // República Dominicana es UTC-04:00 fijo todo el año (sin DST)
  const rd = new Date(Date.now() - 4 * 60 * 60 * 1000);
  const y = rd.getUTCFullYear();
  const m = String(rd.getUTCMonth() + 1).padStart(2, '0');
  const d = String(rd.getUTCDate()).padStart(2, '0');
  return {
    dateStr: `${y}-${m}-${d}`,
    minutesOfDay: rd.getUTCHours() * 60 + rd.getUTCMinutes()
  };
}

function addDaysToDateStr(dateStr, days) {
  const parts = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + days));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function generateUniqueBookingCode(rows, preferredCode) {
  const existing = new Set();
  for (let i = 1; i < rows.length; i++) {
    existing.add(stripFormulaPrefix(rows[i][0]).toUpperCase());
  }

  const candidate = String(preferredCode || '').trim().toUpperCase();
  if (/^DW-[A-Z0-9]{4,8}$/.test(candidate) && !existing.has(candidate)) {
    return candidate;
  }

  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 50; attempt++) {
    let suffix = '';
    for (let j = 0; j < 4; j++) {
      suffix += chars[Math.floor(Math.random() * chars.length)];
    }
    const nextCode = `DW-${suffix}`;
    if (!existing.has(nextCode)) return nextCode;
  }
  return `DW-${String(Date.now()).slice(-6)}`;
}

function buildDominicanDate(dateStr, minutesOfDay) {
  const hh = String(Math.floor(minutesOfDay / 60)).padStart(2, '0');
  const mm = String(minutesOfDay % 60).padStart(2, '0');
  return new Date(`${dateStr}T${hh}:${mm}:00${RD_UTC_OFFSET}`);
}

function getOrCreateSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow([
      'Código', 'Fecha', 'InicioMin', 'DuraciónMin', 'Hora',
      'Servicio', 'Cliente', 'Teléfono', 'Correo', 'Notas',
      'Depósito30%', 'DomingoEspecial', 'Estado', 'CreadoEn', 'DepósitoPagado', 'EventoCalendarId',
      'BancoAbono', 'ReferenciaAbono', 'ComprobanteUrl'
    ]);
  }
  return sheet;
}

function getOrCreateProofFolder() {
  if (typeof DriveApp === 'undefined') return null;
  const folders = DriveApp.getFoldersByName(PROOF_FOLDER_NAME);
  if (folders.hasNext()) {
    return folders.next();
  }
  return DriveApp.createFolder(PROOF_FOLDER_NAME);
}

/**
 * Guarda la captura o PDF del comprobante en una carpeta privada de Google Drive.
 * Solo la dueña autenticada en Google Drive puede abrir el enlace.
 */
function saveDepositProofToDrive(bookingCode, proofDataUrl, proofFileName, proofMimeType) {
  if (!proofDataUrl || typeof DriveApp === 'undefined' || typeof Utilities === 'undefined') {
    return { ok: false, url: '', error: 'DRIVE_UNAVAILABLE' };
  }
  try {
    let base64 = String(proofDataUrl).trim();
    let mime = String(proofMimeType || '').trim().toLowerCase();

    const dataUrlMatch = base64.match(/^data:([a-zA-Z0-9.+/-]+);base64,(.+)$/);
    if (dataUrlMatch) {
      mime = dataUrlMatch[1].toLowerCase();
      base64 = dataUrlMatch[2];
    }

    const allowedMimes = {
      'image/jpeg': 'jpg',
      'image/jpg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'application/pdf': 'pdf'
    };
    const ext = allowedMimes[mime];
    if (!ext) {
      return { ok: false, url: '', error: 'INVALID_PROOF_TYPE' };
    }

    const bytes = Utilities.base64Decode(base64);
    if (!bytes || bytes.length === 0 || bytes.length > MAX_PROOF_BYTES) {
      return { ok: false, url: '', error: 'PROOF_TOO_LARGE' };
    }

    const folder = getOrCreateProofFolder();
    if (!folder) return { ok: false, url: '', error: 'DRIVE_FOLDER_ERROR' };

    const safeName = `Comprobante_${bookingCode}_${Date.now()}.${ext}`;
    const blob = Utilities.newBlob(bytes, mime, safeName);
    const file = folder.createFile(blob);
    return { ok: true, url: file.getUrl(), error: '' };
  } catch (err) {
    console.error('[Wesmerlyn] Error guardando comprobante en Drive:', err && err.message ? err.message : err);
    return { ok: false, url: '', error: 'DRIVE_SAVE_ERROR' };
  }
}

function formatCellDate(value) {
  return value instanceof Date
    ? Utilities.formatDate(value, TIMEZONE, 'yyyy-MM-dd')
    : stripFormulaPrefix(value);
}

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function hasOverlapInRows(rows, dateStr, reqStart, reqDuration, ignoreRowIndex) {
  const reqEnd = reqStart + reqDuration;
  for (let i = 1; i < rows.length; i++) {
    if (i === ignoreRowIndex) continue;
    const r = rows[i];
    const rowDate = formatCellDate(r[1]);
    const status = String(r[12] || 'confirmed');
    if (rowDate === dateStr && status !== 'cancelled') {
      const bStart = Number(r[2]);
      const bEnd = bStart + Number(r[3]);
      if (reqStart < bEnd && reqEnd > bStart) {
        return true;
      }
    }
  }
  return false;
}

function createCalendarEventForBooking(booking) {
  try {
    const cal = CalendarApp.getCalendarById(CALENDAR_ID);
    if (!cal) {
      console.error('[Wesmerlyn] Calendario no encontrado:', CALENDAR_ID);
      return '';
    }
    const startDate = buildDominicanDate(booking.date, booking.startMin);
    const endDate = new Date(startDate.getTime() + booking.duration * 60000);
    const ev = cal.createEvent(
      `${booking.serviceName} — ${booking.name}`,
      startDate,
      endDate,
      {
        description:
          `Código: ${booking.code}\nClienta: ${booking.name}\nTeléfono: ${booking.phone}\nCorreo: ${booking.email || 'No indicado'}\n` +
          `Depósito 30%: ${booking.requiresDeposit ? 'Sí' : 'No'}\nNotas: ${booking.notes || 'Ninguna'}`
      }
    );
    ev.addPopupReminder(1440); // 24 horas antes
    ev.addPopupReminder(60);   // 1 hora antes
    return ev.getId();
  } catch (err) {
    console.error('[Wesmerlyn] Error creando evento en Calendar:', err && err.message ? err.message : err);
    return '';
  }
}

function deleteCalendarEventById(eventId) {
  if (!eventId) return;
  try {
    const cal = CalendarApp.getCalendarById(CALENDAR_ID);
    const ev = cal && cal.getEventById(String(eventId));
    if (ev) ev.deleteEvent();
  } catch (_) {}
}

function isValidEmailAddress(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || '').trim());
}

function normalizePhoneDigitsForWa(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 10) return '1' + digits;
  if (digits.length === 11 && digits.startsWith('1')) return digits;
  return digits;
}

/**
 * Envía notificación al salón (SALON_EMAIL) y correo de confirmación a la clienta.
 * Fallos de cuota o permisos nunca interrumpen el guardado de la cita.
 */
function sendBookingEmails(booking) {
  const result = { ownerSent: false, clientSent: false };
  if (!SEND_EMAIL_NOTIFICATIONS || typeof MailApp === 'undefined') return result;

  const changeUrl = `${SITE_URL}/?cita=${encodeURIComponent(booking.code)}`;
  const adminUrl = `${SITE_URL}/admin.html`;
  const clientWaDigits = normalizePhoneDigitsForWa(booking.phone);
  const clientWaLink = clientWaDigits ? `https://wa.me/${clientWaDigits}` : '';
  const isPendingApproval = booking.status === 'pending_deposit';

  // 1. Aviso inmediato al correo oficial del salón (pbelkisbetania@gmail.com)
  if (isValidEmailAddress(SALON_EMAIL)) {
    try {
      const ownerSubject = isPendingApproval
        ? `⏳ Verificar abono (${booking.code}): ${booking.serviceName} — ${booking.name}`
        : `Nueva cita (${booking.code}): ${booking.serviceName} — ${booking.name}`;
      const ownerBody = [
        isPendingApproval
          ? `Se ha recibido una nueva solicitud de cita con comprobante de abono en ${SALON_NAME} (pendiente de tu aprobación):`
          : `Se ha registrado una nueva cita en ${SALON_NAME}:`,
        '',
        `• Código: ${booking.code}`,
        `• Estado: ${isPendingApproval ? 'PENDIENTE DE VERIFICAR ABONO' : 'Confirmada'}`,
        `• Servicio: ${booking.serviceName} (${booking.duration} min)`,
        `• Fecha: ${booking.date}${booking.isSunday ? ' (Domingo — cita especial)' : ''}`,
        `• Hora: ${booking.timeLabel}`,
        `• Clienta: ${booking.name}`,
        `• Teléfono: ${booking.phone}${clientWaLink ? ` (${clientWaLink})` : ''}`,
        `• Correo: ${booking.email || 'No indicado'}`,
        `• Abono para separar: ${booking.requiresDeposit ? (booking.depositPaid ? `Sí — RD$${DEPOSIT_FIXED_AMOUNT_RD} (aprobado)` : `Sí — RD$${DEPOSIT_FIXED_AMOUNT_RD} (por verificar)`) : 'No aplica'}`,
        booking.depositBank ? `• Banco reportado: ${booking.depositBank}` : '',
        booking.depositReference ? `• Referencia bancaria: ${booking.depositReference}` : '',
        booking.depositProofUrl ? `• Ver comprobante en Drive: ${booking.depositProofUrl}` : '',
        `• Notas: ${booking.notes || 'Ninguna'}`,
        '',
        isPendingApproval
          ? `Revisa el comprobante y aprueba o rechaza la cita en 1 clic aquí: ${adminUrl}`
          : `Gestionar en el Panel de Agenda: ${adminUrl}`
      ].filter((line, idx, arr) => !(line === '' && arr[idx - 1] === '')).join('\n');

      MailApp.sendEmail({
        to: SALON_EMAIL,
        subject: ownerSubject,
        body: ownerBody,
        name: SALON_NAME,
        replyTo: isValidEmailAddress(booking.email) ? booking.email : SALON_EMAIL
      });
      result.ownerSent = true;
    } catch (err) {
      console.error('[Wesmerlyn] Error enviando correo al salón:', err && err.message ? err.message : err);
    }
  }

  // 2. Correo automático para la clienta (protegiendo cuota diaria de Gmail para el salón)
  let remainingQuota = 100;
  try {
    if (typeof MailApp.getRemainingDailyQuota === 'function') {
      remainingQuota = Number(MailApp.getRemainingDailyQuota());
    }
  } catch (_) {}

  if (
    remainingQuota > 10 &&
    isValidEmailAddress(booking.email) &&
    booking.email.toLowerCase() !== SALON_EMAIL.toLowerCase()
  ) {
    try {
      const clientSubject = isPendingApproval
        ? `Solicitud recibida — verificando abono (${booking.code}) | ${SALON_NAME}`
        : `Confirmación de tu cita (${booking.code}) — ${SALON_NAME}`;
      const clientBody = [
        `Hola, ${booking.name}.`,
        '',
        isPendingApproval
          ? `Recibimos tu solicitud de cita y tu comprobante de abono en ${SALON_NAME}. En cuanto verifiquemos la transferencia te enviaremos la confirmación definitiva:`
          : `Tu cita en ${SALON_NAME} ha sido confirmada:`,
        '',
        `• Código de reserva: ${booking.code}`,
        `• Servicio: ${booking.serviceName} (${booking.duration} min)`,
        `• Fecha: ${booking.date}${booking.isSunday ? ' (Cita especial de domingo — confirmar por WhatsApp)' : ''}`,
        `• Hora: ${booking.timeLabel}`,
        booking.requiresDeposit
          ? `• Abono reportado: RD$${DEPOSIT_FIXED_AMOUNT_RD}${booking.depositBank ? ` (${booking.depositBank}` : ''}${booking.depositReference ? ` · Ref. ${booking.depositReference}` : ''}${booking.depositBank ? ')' : ''} — descontable del total.`
          : '',
        '',
        'Políticas importantes:',
        '- Tolerancia de 15 minutos de cortesía.',
        '- Cambios o cancelaciones con al menos 12 horas de anticipación (tu abono se conserva al reprogramar a tiempo).',
        '',
        `Si necesitas modificar o cancelar tu cita, usa tu enlace personal: ${changeUrl}`,
        `WhatsApp del salón: ${SALON_WHATSAPP_DISPLAY} (https://wa.me/${SALON_WHATSAPP})`,
        '',
        isPendingApproval ? 'Gracias por tu preferencia.' : '¡Te esperamos!',
        SALON_NAME
      ].filter((line, idx, arr) => !(line === '' && arr[idx - 1] === '')).join('\n');

      MailApp.sendEmail({
        to: booking.email,
        subject: clientSubject,
        body: clientBody,
        name: SALON_NAME,
        replyTo: SALON_EMAIL
      });
      result.clientSent = true;
    } catch (err) {
      console.error('[Wesmerlyn] Error enviando correo a la clienta:', err && err.message ? err.message : err);
    }
  }

  return result;
}

/**
 * Envía correo definitivo a la clienta cuando la administradora aprueba el abono en /admin.html.
 */
function sendDepositApprovedEmail(booking) {
  if (!SEND_EMAIL_NOTIFICATIONS || typeof MailApp === 'undefined') return false;
  if (!isValidEmailAddress(booking.email) || booking.email.toLowerCase() === SALON_EMAIL.toLowerCase()) {
    return false;
  }
  try {
    const changeUrl = `${SITE_URL}/?cita=${encodeURIComponent(booking.code)}`;
    const body = [
      `Hola, ${booking.name}.`,
      '',
      `¡Tu abono de RD$${DEPOSIT_FIXED_AMOUNT_RD} ha sido verificado! Tu cita en ${SALON_NAME} queda 100% confirmada:`,
      '',
      `• Código de reserva: ${booking.code}`,
      `• Servicio: ${booking.serviceName} (${booking.duration} min)`,
      `• Fecha: ${booking.date}`,
      `• Hora: ${booking.timeLabel}`,
      booking.depositReference ? `• Referencia verificada: ${booking.depositReference}` : '',
      '',
      'Recuerda nuestra tolerancia de 15 minutos y cambios con al menos 12 horas de anticipación.',
      `Enlace para gestionar cambios: ${changeUrl}`,
      `WhatsApp del salón: ${SALON_WHATSAPP_DISPLAY} (https://wa.me/${SALON_WHATSAPP})`,
      '',
      '¡Te esperamos!',
      SALON_NAME
    ].filter((line, idx, arr) => !(line === '' && arr[idx - 1] === '')).join('\n');

    MailApp.sendEmail({
      to: booking.email,
      subject: `✓ Abono verificado — Cita confirmada (${booking.code}) | ${SALON_NAME}`,
      body,
      name: SALON_NAME,
      replyTo: SALON_EMAIL
    });
    return true;
  } catch (err) {
    console.error('[Wesmerlyn] Error enviando correo de abono aprobado:', err && err.message ? err.message : err);
    return false;
  }
}

/**
 * Ejecuta esta función manualmente desde el editor de Apps Script (botón ▶ Ejecutar)
 * para autorizar permisos de Sheets + Calendar + Drive + MailApp, verificar ADMIN_PIN
 * y enviar un correo de prueba a SALON_EMAIL.
 */
function probarPermisosYCorreo() {
  const sheet = getOrCreateSheet();
  const cal = CalendarApp.getCalendarById(CALENDAR_ID);
  const folder = getOrCreateProofFolder();
  const propPin = PropertiesService.getScriptProperties().getProperty('ADMIN_PIN');
  const effectivePin = getConfiguredAdminPin();
  const quota = typeof MailApp.getRemainingDailyQuota === 'function' ? MailApp.getRemainingDailyQuota() : 'N/D';

  console.log('[Diagnóstico] Hoja activa:', sheet.getName(), '| Filas:', sheet.getLastRow());
  console.log('[Diagnóstico] Calendario:', cal ? cal.getName() : 'NO ENCONTRADO');
  console.log('[Diagnóstico] Carpeta Drive de comprobantes:', folder ? folder.getName() : 'NO DISPONIBLE');
  console.log('[Diagnóstico] ADMIN_PIN en Propiedades del script:', propPin ? `CONFIGURADO (${String(propPin).trim().length} caracteres)` : 'NO CONFIGURADO');
  console.log('[Diagnóstico] PIN efectivo listo:', effectivePin && effectivePin !== 'CAMBIAR_PIN_SEGURO' ? 'SÍ' : 'NO');
  console.log('[Diagnóstico] Cuota restante de MailApp hoy:', quota);

  MailApp.sendEmail({
    to: SALON_EMAIL,
    subject: `Prueba de notificaciones — ${SALON_NAME}`,
    body: `Hola,\n\nSi recibes este correo, los permisos de Google Sheets, Google Calendar, Google Drive (comprobantes de abono) y Gmail (MailApp) están activos correctamente para ${SALON_NAME}.\n\nPanel de Agenda: ${SITE_URL}/admin.html`,
    name: SALON_NAME
  });
  console.log('[Diagnóstico] Correo de prueba enviado a:', SALON_EMAIL);
}

/**
 * Ejecuta esta función manualmente si el acceso admin se bloqueó tras 5 intentos fallidos.
 */
function reiniciarBloqueoAdmin() {
  CacheService.getScriptCache().remove('admin_auth_failed_attempts');
  console.log('[Diagnóstico] Contador de intentos fallidos reiniciado.');
}

/**
 * GET público: únicamente devuelve horarios ocupados para una fecha (sin PII ni acciones admin).
 */
function doGet(e) {
  const params = (e && e.parameter) || {};
  const dateParam = String(params.date || '');
  if (!isValidDateStr(dateParam)) {
    return jsonOut({ ok: true, bookings: [] });
  }

  const sheet = getOrCreateSheet();
  const rows = sheet.getDataRange().getValues();
  const bookings = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const rowDate = formatCellDate(r[1]);
    const status = String(r[12] || 'confirmed');
    if (rowDate === dateParam && status !== 'cancelled') {
      bookings.push({
        startMin: Number(r[2]),
        duration: Number(r[3])
      });
    }
  }
  return jsonOut({ ok: true, bookings });
}

function handleAdminList(rows, data) {
  const auth = verifyAdminPinWithRateLimit(data.pin);
  if (!auth.ok) {
    return jsonOut({ ok: false, error: auth.error });
  }

  const monthFilter = String(data.month || ''); // 'YYYY-MM' (opcional)
  const items = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const dateStr = formatCellDate(r[1]);
    if (monthFilter && !dateStr.startsWith(monthFilter)) continue;
    items.push({
      code: stripFormulaPrefix(r[0]),
      date: dateStr,
      startMin: Number(r[2] || 0),
      duration: Number(r[3] || 0),
      timeLabel: stripFormulaPrefix(r[4]),
      serviceName: stripFormulaPrefix(r[5]),
      name: stripFormulaPrefix(r[6]),
      phone: stripFormulaPrefix(r[7]),
      email: stripFormulaPrefix(r[8]),
      notes: stripFormulaPrefix(r[9]),
      requiresDeposit: String(r[10]) === 'Sí' || r[10] === true,
      isSunday: String(r[11]) === 'Sí' || r[11] === true,
      status: String(r[12] || 'confirmed'),
      createdAt: String(r[13] || ''),
      depositPaid: String(r[14]) === 'Sí' || r[14] === true,
      depositBank: stripFormulaPrefix(r[16] || ''),
      depositReference: stripFormulaPrefix(r[17] || ''),
      depositProofUrl: stripFormulaPrefix(r[18] || '')
    });
  }
  return jsonOut({ ok: true, bookings: items });
}

function handleAdminUpdate(sheet, rows, data) {
  const auth = verifyAdminPinWithRateLimit(data.pin);
  if (!auth.ok) {
    return jsonOut({ ok: false, error: auth.error });
  }

  const targetCode = String(data.code || '').trim();
  if (!targetCode) {
    return jsonOut({ ok: false, error: 'INVALID_CODE' });
  }

  for (let i = 1; i < rows.length; i++) {
    if (stripFormulaPrefix(rows[i][0]) === targetCode) {
      const currentStatus = String(rows[i][12] || 'confirmed');
      const nextStatus = data.status ? String(data.status) : null;

      if (nextStatus && !ALLOWED_STATUSES[nextStatus]) {
        return jsonOut({ ok: false, error: 'INVALID_STATUS' });
      }

      // Al reactivar una cita cancelada, verificar solapamiento antes de confirmar
      if (nextStatus === 'confirmed' && currentStatus === 'cancelled') {
        const rowDate = formatCellDate(rows[i][1]);
        const rowStart = Number(rows[i][2]);
        const rowDuration = Number(rows[i][3]);
        if (hasOverlapInRows(rows, rowDate, rowStart, rowDuration, i)) {
          return jsonOut({ ok: false, code: 'SLOT_TAKEN', error: 'SLOT_TAKEN' });
        }
      }

      if (nextStatus) {
        sheet.getRange(i + 1, 13).setValue(nextStatus);
        if (nextStatus === 'cancelled' && rows[i][15]) {
          deleteCalendarEventById(rows[i][15]);
          sheet.getRange(i + 1, 16).setValue('');
        } else if (nextStatus === 'confirmed' && (currentStatus === 'cancelled' || currentStatus === 'pending_deposit') && !rows[i][15]) {
          const approvedBooking = {
            code: stripFormulaPrefix(rows[i][0]),
            date: formatCellDate(rows[i][1]),
            startMin: Number(rows[i][2]),
            duration: Number(rows[i][3]),
            timeLabel: stripFormulaPrefix(rows[i][4]),
            serviceName: stripFormulaPrefix(rows[i][5]),
            name: stripFormulaPrefix(rows[i][6]),
            phone: stripFormulaPrefix(rows[i][7]),
            email: stripFormulaPrefix(rows[i][8]),
            notes: stripFormulaPrefix(rows[i][9]),
            requiresDeposit: String(rows[i][10]) === 'Sí' || rows[i][10] === true,
            depositReference: stripFormulaPrefix(rows[i][17] || '')
          };
          const newEventId = createCalendarEventForBooking(approvedBooking);
          if (newEventId) {
            sheet.getRange(i + 1, 16).setValue(newEventId);
          }
          if (currentStatus === 'pending_deposit') {
            sendDepositApprovedEmail(approvedBooking);
          }
        }
      }

      if (typeof data.depositPaid === 'boolean') {
        sheet.getRange(i + 1, 15).setValue(data.depositPaid ? 'Sí' : 'No');
      }
      return jsonOut({ ok: true });
    }
  }
  return jsonOut({ ok: false, error: 'NOT_FOUND' });
}

function validateAndCreateBooking(sheet, rows, data, isAdminAction) {
  if (!isAdminAction) {
    if (data.website && String(data.website).trim() !== '') {
      return jsonOut({ ok: false, error: 'INVALID_DATA' });
    }
    if (!checkPublicBookingRateLimit()) {
      return jsonOut({ ok: false, error: 'TOO_MANY_REQUESTS' });
    }
  }

  const dateStr = String(data.date || '').trim();
  let reqStart = Number(data.startMin);
  let reqDuration = Number(data.duration);
  const name = sanitizeSheetText(data.name, 80);
  const phone = sanitizeSheetText(data.phone, 30);
  const email = sanitizeSheetText(data.email || '', 120);
  let serviceName = sanitizeSheetText(data.serviceName, 80);
  const requestedCode = sanitizeSheetText(data.code, 20);
  const timeLabel = sanitizeSheetText(data.timeLabel, 20);
  const notes = sanitizeSheetText(data.notes || '', 300);

  if (!isValidDateStr(dateStr) || !serviceName || !name || !phone) {
    return jsonOut({ ok: false, error: 'INVALID_DATA' });
  }
  if (!Number.isInteger(reqStart) || reqStart < 480 || reqStart > 1200) {
    return jsonOut({ ok: false, error: 'INVALID_TIME' });
  }
  if (!Number.isInteger(reqDuration) || reqDuration <= 0 || reqDuration > 360) {
    return jsonOut({ ok: false, error: 'INVALID_DURATION' });
  }

  const isSunday = buildDominicanDate(dateStr, 720).getUTCDay() === 0;

  if (!isAdminAction) {
    // Validar catálogo oficial y duración exacta del servicio
    const official = findOfficialService(data.serviceId, stripFormulaPrefix(serviceName));
    if (!official || reqDuration !== official.duration) {
      return jsonOut({ ok: false, error: 'INVALID_SERVICE' });
    }
    serviceName = sanitizeSheetText(official.name, 80);

    // Validar rango de fechas (hoy hasta +60 días en hora RD)
    const nowRD = getDominicanNowInfo();
    const maxDateStr = addDaysToDateStr(nowRD.dateStr, BOOKING_HORIZON_DAYS);
    if (dateStr < nowRD.dateStr) {
      return jsonOut({ ok: false, error: 'PAST_DATE' });
    }
    if (dateStr > maxDateStr) {
      return jsonOut({ ok: false, error: 'OUT_OF_BOOKING_HORIZON' });
    }

    // Validar intervalo de 30 min y margen mínimo de 30 min para citas del mismo día
    if (reqStart % SLOT_INTERVAL_MINUTES !== 0) {
      return jsonOut({ ok: false, error: 'INVALID_TIME' });
    }
    if (dateStr === nowRD.dateStr && reqStart < nowRD.minutesOfDay + 30) {
      return jsonOut({ ok: false, error: 'PAST_TIME' });
    }

    // Validar horario laboral: Lun-Sáb 9:00 AM - 7:00 PM | Domingos especiales 10:00 AM - 4:00 PM
    const openMin = isSunday ? 600 : 540;
    const closeMin = isSunday ? 960 : 1140;
    if (reqStart < openMin || reqStart + reqDuration > closeMin) {
      return jsonOut({ ok: false, error: 'OUT_OF_BUSINESS_HOURS' });
    }
  }

  if (hasOverlapInRows(rows, dateStr, reqStart, reqDuration, -1)) {
    return jsonOut({ ok: false, code: 'SLOT_TAKEN', error: 'SLOT_TAKEN' });
  }

  const uniqueCode = generateUniqueBookingCode(rows, stripFormulaPrefix(requestedCode));
  const requiresDeposit = DEPOSIT_APPLIES_TO_ALL || reqDuration > 60;
  const depositBank = sanitizeSheetText(data.depositBank || '', 60);
  const depositReference = sanitizeSheetText(data.depositReference || '', 60);
  let depositProofUrl = '';

  // Regla obligatoria: en reservas públicas, si el abono es requerido, NO se agenda sin referencia + comprobante
  if (!isAdminAction && requiresDeposit && REQUIRE_PROOF_BEFORE_BOOKING) {
    const cleanRef = stripFormulaPrefix(depositReference);
    if (cleanRef.length < 4 || !data.proofDataUrl) {
      return jsonOut({ ok: false, code: 'DEPOSIT_PROOF_REQUIRED', error: 'DEPOSIT_PROOF_REQUIRED' });
    }
    const savedProof = saveDepositProofToDrive(
      uniqueCode,
      data.proofDataUrl,
      data.proofFileName,
      data.proofMimeType
    );
    if (!savedProof.ok) {
      return jsonOut({ ok: false, code: savedProof.error, error: savedProof.error });
    }
    depositProofUrl = savedProof.url;
  }

  // En creación pública con comprobante obligatorio, queda 'pending_deposit' hasta aprobación en /admin.html
  const status = (!isAdminAction && requiresDeposit && REQUIRE_PROOF_BEFORE_BOOKING)
    ? 'pending_deposit'
    : 'confirmed';
  const depositPaid = isAdminAction ? Boolean(data.depositPaid) : false;

  const cleanBooking = {
    code: uniqueCode,
    date: dateStr,
    startMin: reqStart,
    duration: reqDuration,
    timeLabel: stripFormulaPrefix(timeLabel),
    serviceName: stripFormulaPrefix(serviceName),
    name: stripFormulaPrefix(name),
    phone: stripFormulaPrefix(phone),
    email: stripFormulaPrefix(email),
    notes: stripFormulaPrefix(notes),
    requiresDeposit,
    depositPaid,
    depositBank: stripFormulaPrefix(depositBank),
    depositReference: stripFormulaPrefix(depositReference),
    depositProofUrl,
    isSunday,
    status
  };

  // Solo crear evento en Calendar inmediatamente si la cita ya nace confirmada (ej. manual del admin)
  const calendarEventId = status === 'confirmed' ? createCalendarEventForBooking(cleanBooking) : '';

  sheet.appendRow([
    uniqueCode,
    "'" + dateStr,
    reqStart,
    reqDuration,
    timeLabel,
    serviceName,
    name,
    phone,
    email,
    notes,
    requiresDeposit ? 'Sí' : 'No',
    isSunday ? 'Sí' : 'No',
    status,
    new Date().toISOString(),
    depositPaid ? 'Sí' : 'No',
    calendarEventId,
    depositBank,
    depositReference,
    depositProofUrl
  ]);

  const emailStatus = sendBookingEmails(cleanBooking);

  return jsonOut({
    ok: true,
    code: cleanBooking.code,
    status: cleanBooking.status,
    calendarCreated: Boolean(calendarEventId),
    emailSent: Boolean(emailStatus && emailStatus.ownerSent),
    proofSaved: Boolean(depositProofUrl)
  });
}

function doPost(e) {
  let data;
  try {
    data = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (_) {
    return jsonOut({ ok: false, error: 'INVALID_JSON' });
  }

  // Lectura admin no necesita bloquear escritura larga, pero validamos PIN por POST (nunca en URL)
  if (data.action === 'admin_list') {
    const sheet = getOrCreateSheet();
    const rows = sheet.getDataRange().getValues();
    return handleAdminList(rows, data);
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = getOrCreateSheet();
    const rows = sheet.getDataRange().getValues();

    if (data.action === 'admin_update') {
      return handleAdminUpdate(sheet, rows, data);
    }

    if (data.action === 'admin_create') {
      const auth = verifyAdminPinWithRateLimit(data.pin);
      if (!auth.ok) {
        return jsonOut({ ok: false, error: auth.error });
      }
      return validateAndCreateBooking(sheet, rows, data, true);
    }

    return validateAndCreateBooking(sheet, rows, data, false);
  } finally {
    lock.releaseLock();
  }
}
