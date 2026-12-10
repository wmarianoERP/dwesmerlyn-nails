/**
 * Google Apps Script — Backend gratuito con Google Sheets + Google Calendar
 * para D` Wesmerlyn Nails (compatible con index.html y admin.html).
 *
 * Cómo usar:
 * 1. Crea una hoja de cálculo en Google Sheets llamada "Citas D Wesmerlyn Nails".
 * 2. Abre Extensiones > Apps Script y pega este archivo.
 * 3. Cambia ADMIN_PIN abajo por tu clave privada (ej. '4829').
 * 4. Haz clic en Implementar > Nueva implementación > Aplicación web:
 *    - Ejecutar como: Yo
 *    - Quién tiene acceso: Cualquier persona
 * 5. Copia la URL resultante y pégala en sheetsWebAppUrl en app.js y admin.js,
 *    y cambia provider: 'sheets'.
 */

const SHEET_NAME = 'Citas';
const CALENDAR_ID = 'primary'; // O el ID de un calendario específico de Google Calendar
const TIMEZONE = 'America/Santo_Domingo';
const ADMIN_PIN = '2026'; // ¡Cambia este PIN por tu clave secreta antes de publicar!

function getOrCreateSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow([
      'Código', 'Fecha', 'InicioMin', 'DuraciónMin', 'Hora',
      'Servicio', 'Cliente', 'Teléfono', 'Correo', 'Notas',
      'Depósito30%', 'DomingoEspecial', 'Estado', 'CreadoEn', 'DepósitoPagado', 'EventoCalendarId'
    ]);
  }
  return sheet;
}

function formatCellDate(value) {
  return value instanceof Date
    ? Utilities.formatDate(value, TIMEZONE, 'yyyy-MM-dd')
    : String(value || '');
}

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  const params = (e && e.parameter) || {};
  const action = params.action || 'slots';
  const sheet = getOrCreateSheet();
  const rows = sheet.getDataRange().getValues();

  // Modo Admin: listar citas completas de un mes (requiere ADMIN_PIN)
  if (action === 'admin_list') {
    if (String(params.pin || '') !== String(ADMIN_PIN)) {
      return jsonOut({ ok: false, error: 'UNAUTHORIZED' });
    }
    const monthFilter = String(params.month || ''); // 'YYYY-MM' (opcional)
    const items = [];
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      const dateStr = formatCellDate(r[1]);
      if (monthFilter && !dateStr.startsWith(monthFilter)) continue;
      items.push({
        code: String(r[0] || ''),
        date: dateStr,
        startMin: Number(r[2] || 0),
        duration: Number(r[3] || 0),
        timeLabel: String(r[4] || ''),
        serviceName: String(r[5] || ''),
        name: String(r[6] || ''),
        phone: String(r[7] || ''),
        email: String(r[8] || ''),
        notes: String(r[9] || ''),
        requiresDeposit: String(r[10]) === 'Sí' || r[10] === true,
        isSunday: String(r[11]) === 'Sí' || r[11] === true,
        status: String(r[12] || 'confirmed'),
        createdAt: String(r[13] || ''),
        depositPaid: String(r[14]) === 'Sí' || r[14] === true
      });
    }
    return jsonOut({ ok: true, bookings: items });
  }

  // Modo Público: solo devuelve horarios ocupados (sin datos personales)
  const dateParam = String(params.date || '');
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

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const data = JSON.parse(e.postData.contents);
    const sheet = getOrCreateSheet();
    const rows = sheet.getDataRange().getValues();

    // Acción Admin: actualizar estado o depósito pagado
    if (data.action === 'admin_update') {
      if (String(data.pin || '') !== String(ADMIN_PIN)) {
        return jsonOut({ ok: false, error: 'UNAUTHORIZED' });
      }
      for (let i = 1; i < rows.length; i++) {
        if (String(rows[i][0]) === String(data.code)) {
          if (data.status) {
            sheet.getRange(i + 1, 13).setValue(String(data.status));
            // Si se cancela desde admin.html, eliminar también el evento en Google Calendar
            if (String(data.status) === 'cancelled' && rows[i][15]) {
              try {
                const cal = CalendarApp.getCalendarById(CALENDAR_ID);
                const ev = cal && cal.getEventById(String(rows[i][15]));
                if (ev) ev.deleteEvent();
              } catch (_) {}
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

    // Acción Estándar: crear nueva cita verificando solapamiento
    const reqStart = Number(data.startMin);
    const reqEnd = reqStart + Number(data.duration);

    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      const rowDate = formatCellDate(r[1]);
      const status = String(r[12] || 'confirmed');
      if (rowDate === data.date && status !== 'cancelled') {
        const bStart = Number(r[2]);
        const bEnd = bStart + Number(r[3]);
        if (reqStart < bEnd && reqEnd > bStart) {
          return jsonOut({ ok: false, code: 'SLOT_TAKEN' });
        }
      }
    }

    // Crear evento automático en Google Calendar con recordatorios 24h y 1h antes
    let calendarEventId = '';
    try {
      const cal = CalendarApp.getCalendarById(CALENDAR_ID);
      if (cal) {
        const [y, m, d] = data.date.split('-').map(Number);
        const startDate = new Date(y, m - 1, d, Math.floor(reqStart / 60), reqStart % 60);
        const endDate = new Date(startDate.getTime() + Number(data.duration) * 60000);
        const ev = cal.createEvent(
          `${data.serviceName} — ${data.name}`,
          startDate,
          endDate,
          {
            description:
              `Código: ${data.code}\nClienta: ${data.name}\nTeléfono: ${data.phone}\nCorreo: ${data.email || 'No indicado'}\n` +
              `Depósito 30%: ${data.requiresDeposit ? 'Sí' : 'No'}\nNotas: ${data.notes || 'Ninguna'}`
          }
        );
        ev.addPopupReminder(1440); // 24 horas antes
        ev.addPopupReminder(60);   // 1 hora antes
        calendarEventId = ev.getId();
      }
    } catch (_) {}

    sheet.appendRow([
      data.code,
      data.date,
      reqStart,
      Number(data.duration),
      data.timeLabel,
      data.serviceName,
      data.name,
      data.phone,
      data.email || '',
      data.notes || '',
      data.requiresDeposit ? 'Sí' : 'No',
      data.isSunday ? 'Sí' : 'No',
      data.status || 'confirmed',
      new Date().toISOString(),
      data.depositPaid ? 'Sí' : 'No',
      calendarEventId
    ]);

    return jsonOut({ ok: true, code: data.code });
  } finally {
    lock.releaseLock();
  }
}
