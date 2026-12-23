'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const readProjectFile = (relPath) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

function loadAppContext(overrides = {}) {
  const noop = () => {};
  const elements = new Map();
  const fakeEl = () => ({
    hidden: false,
    disabled: false,
    value: '',
    textContent: '',
    innerHTML: '',
    dataset: {},
    style: {},
    classList: { add: noop, remove: noop, toggle: noop },
    setAttribute: noop,
    removeAttribute: noop,
    addEventListener: noop,
    querySelector: () => null,
    querySelectorAll: () => [],
    appendChild: noop,
    focus: noop,
    reset: noop
  });

  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, fakeEl());
    return elements.get(id);
  };

  const localStore = {};
  const ctx = vm.createContext({
    console,
    Date,
    Intl,
    Math,
    Number,
    String,
    Array,
    Object,
    Set,
    Map,
    JSON,
    URLSearchParams,
    encodeURIComponent,
    setTimeout,
    clearTimeout,
    requestAnimationFrame: (fn) => fn(),
    navigator: {
      onLine: overrides.onLine !== undefined ? overrides.onLine : true,
      userAgent: 'node-test',
      platform: 'Win32',
      maxTouchPoints: 0
    },
    location: { origin: 'https://dwesmerlynnails.netlify.app', search: '' },
    localStorage: {
      getItem: (k) => (k in localStore ? localStore[k] : null),
      setItem: (k, v) => { localStore[k] = String(v); },
      removeItem: (k) => { delete localStore[k]; }
    },
    sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    matchMedia: () => ({ matches: false }),
    document: {
      documentElement: { getAttribute: () => 'light', setAttribute: noop },
      body: { style: {}, appendChild: noop },
      head: { appendChild: noop },
      getElementById: getEl,
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: () => fakeEl(),
      addEventListener: noop
    },
    addEventListener: noop
  });
  ctx.window = ctx;
  ctx._elements = elements;
  ctx._localStore = localStore;

  vm.runInContext(readProjectFile('config.js'), ctx, { filename: 'config.js' });
  vm.runInContext(readProjectFile('app.js'), ctx, { filename: 'app.js' });
  return ctx;
}

function loadAdminContext() {
  const noop = () => {};
  const elements = new Map();
  const fakeEl = () => ({
    hidden: false,
    disabled: false,
    value: '',
    textContent: '',
    innerHTML: '',
    dataset: {},
    style: {},
    classList: { add: noop, remove: noop, toggle: noop },
    setAttribute: noop,
    removeAttribute: noop,
    addEventListener: noop,
    querySelector: () => null,
    querySelectorAll: () => [],
    appendChild: noop,
    focus: noop,
    select: noop,
    reset: noop
  });
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, fakeEl());
    return elements.get(id);
  };

  const ctx = vm.createContext({
    console,
    Date,
    Intl,
    Math,
    Number,
    String,
    Array,
    Object,
    Set,
    Map,
    JSON,
    encodeURIComponent,
    setInterval: () => 1,
    clearInterval: noop,
    navigator: { onLine: true },
    localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    document: {
      documentElement: { getAttribute: () => 'light', setAttribute: noop },
      body: { style: {}, appendChild: noop },
      getElementById: getEl,
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: () => fakeEl(),
      addEventListener: noop
    },
    addEventListener: noop
  });
  ctx.window = ctx;
  ctx._elements = elements;

  vm.runInContext(readProjectFile('config.js'), ctx, { filename: 'config.js' });
  vm.runInContext(readProjectFile('admin.js'), ctx, { filename: 'admin.js' });
  return ctx;
}

function getFutureDateStr(targetDow, minDaysAhead = 2) {
  const rd = new Date(Date.now() - 4 * 60 * 60 * 1000);
  const base = new Date(Date.UTC(rd.getUTCFullYear(), rd.getUTCMonth(), rd.getUTCDate() + minDaysAhead));
  while (targetDow !== null && base.getUTCDay() !== targetDow) {
    base.setUTCDate(base.getUTCDate() + 1);
  }
  const y = base.getUTCFullYear();
  const m = String(base.getUTCMonth() + 1).padStart(2, '0');
  const d = String(base.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function loadAppsScriptHarness(configuredPin = 'ClaveFuerte#2026', remainingEmailQuota = 100) {
  const rows = [[
    'Código', 'Fecha', 'InicioMin', 'DuraciónMin', 'Hora',
    'Servicio', 'Cliente', 'Teléfono', 'Correo', 'Notas',
    'Depósito30%', 'DomingoEspecial', 'Estado', 'CreadoEn', 'DepósitoPagado', 'EventoCalendarId',
    'BancoAbono', 'ReferenciaAbono', 'ComprobanteUrl'
  ]];
  const calendarEvents = new Map();
  const sentEmails = [];
  const driveFiles = [];
  let nextEventId = 1;
  const cacheStore = {};

  const sheetMock = {
    getDataRange: () => ({ getValues: () => rows.map((r) => [...r]) }),
    appendRow: (row) => rows.push([...row]),
    getRange: (rowNum, colNum) => ({
      setValue: (val) => {
        rows[rowNum - 1][colNum - 1] = val;
      }
    })
  };

  const calMock = {
    createEvent: (title, startDate, endDate, opts) => {
      const id = `ev_${nextEventId++}`;
      const evObj = {
        id,
        title,
        startDate,
        endDate,
        opts,
        reminders: [],
        addPopupReminder: (m) => evObj.reminders.push(m),
        getId: () => id,
        deleteEvent: () => { calendarEvents.delete(id); }
      };
      calendarEvents.set(id, evObj);
      return evObj;
    },
    getEventById: (id) => calendarEvents.get(id) || null
  };

  const ctx = vm.createContext({
    console,
    Date,
    Math,
    Number,
    String,
    Array,
    Object,
    Set,
    JSON,
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (k === 'ADMIN_PIN' ? configuredPin : null)
      })
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => cacheStore[k] || null,
        put: (k, v) => { cacheStore[k] = v; },
        remove: (k) => { delete cacheStore[k]; }
      })
    },
    LockService: {
      getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} })
    },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({
        getSheetByName: () => sheetMock,
        insertSheet: () => sheetMock
      })
    },
    CalendarApp: {
      getCalendarById: () => calMock
    },
    DriveApp: {
      getFoldersByName: () => ({
        hasNext: () => true,
        next: () => ({
          getName: () => 'Comprobantes D Wesmerlyn Nails',
          createFile: (blob) => {
            const id = `file_${driveFiles.length + 1}`;
            const url = `https://drive.google.com/file/d/${id}/view`;
            driveFiles.push({ id, url, blob });
            return { getUrl: () => url };
          }
        })
      }),
      createFolder: () => ({ getName: () => 'Comprobantes D Wesmerlyn Nails', createFile: () => ({ getUrl: () => '' }) })
    },
    MailApp: {
      getRemainingDailyQuota: () => remainingEmailQuota,
      sendEmail: (opts) => sentEmails.push(opts)
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (txt) => ({
        _text: txt,
        setMimeType() { return this; },
        getContent() { return this._text; }
      })
    },
    Utilities: {
      formatDate: (d) => d.toISOString().slice(0, 10),
      base64Decode: (b64) => Array.from(Buffer.from(String(b64), 'base64')),
      newBlob: (bytes, mime, name) => ({ bytes, mime, name })
    }
  });

  vm.runInContext(readProjectFile('google-apps-script.gs'), ctx, { filename: 'google-apps-script.gs' });

  const parseOut = (out) => JSON.parse(out.getContent());
  return { ctx, rows, calendarEvents, sentEmails, driveFiles, cacheStore, parseOut };
}

test('config.js expone dominio, WhatsApp y catálogo de 14 servicios válidos', () => {
  const ctx = loadAppContext();
  assert.equal(ctx.DW_CONFIG.salonEmail, 'pbelkisbetania@gmail.com');
  assert.equal(ctx.DW_CONFIG.siteUrl, 'https://dwesmerlynnails.netlify.app');
  assert.equal(ctx.DW_CONFIG.siteHost, 'dwesmerlynnails.netlify.app');
  assert.equal(ctx.DW_CONFIG.whatsappNumber, '18495029986');
  assert.equal(ctx.DW_SERVICES.length, 14);
  assert.equal(ctx.DW_SERVICES.filter((s) => s.featured).length, 3);
  assert.ok(Array.isArray(ctx.DW_TESTIMONIALS) && ctx.DW_TESTIMONIALS.length >= 3);

  const ids = new Set();
  for (const s of ctx.DW_SERVICES) {
    assert.ok(s.id && s.name && s.duration > 0);
    assert.ok(!ids.has(s.id), `Servicio duplicado: ${s.id}`);
    ids.add(s.id);
    assert.ok(fs.existsSync(path.join(ROOT, s.image.slice(1))), `Imagen faltante: ${s.image}`);
  }
});

test('app.js: detección de solapamientos (hasOverlap)', () => {
  const ctx = loadAppContext();
  const existing = [{ startMin: 600, duration: 90 }]; // 10:00 - 11:30

  assert.equal(ctx.hasOverlap(600, 60, existing), true, 'Mismo inicio debe solapar');
  assert.equal(ctx.hasOverlap(570, 60, existing), true, '9:30-10:30 solapa con 10:00');
  assert.equal(ctx.hasOverlap(660, 45, existing), true, '11:00-11:45 solapa con 11:30');
  assert.equal(ctx.hasOverlap(540, 60, existing), false, '9:00-10:00 contiguo antes NO solapa');
  assert.equal(ctx.hasOverlap(690, 60, existing), false, '11:30-12:30 contiguo después NO solapa');
});

test('app.js: validación y formato de teléfonos de República Dominicana', () => {
  const ctx = loadAppContext();
  assert.equal(ctx.normalizeDominicanPhone('8095551234'), '(809) 555-1234');
  assert.equal(ctx.normalizeDominicanPhone('1-829-555-9876'), '(829) 555-9876');
  assert.equal(ctx.normalizeDominicanPhone('(849) 502-9986'), '(849) 502-9986');
  assert.equal(ctx.normalizeDominicanPhone('800-555-1234'), null, 'Prefijo 800 inválido');
  assert.equal(ctx.normalizeDominicanPhone('809-555-123'), null, 'Falta un dígito');
  assert.equal(ctx.normalizeDominicanPhone(''), null);
});

test('app.js: utilidades de formato, escape HTML y enlaces', () => {
  const ctx = loadAppContext();
  assert.equal(ctx.formatDuration(45), '45 min');
  assert.equal(ctx.formatDuration(60), '1 h (60 min)');
  assert.equal(ctx.formatDuration(150), '2 h 30 min (150 min)');
  assert.equal(ctx.formatTime12h(540), '9:00 AM');
  assert.equal(ctx.formatTime12h(720), '12:00 PM');
  assert.equal(ctx.formatTime12h(1140), '7:00 PM');
  assert.equal(ctx.escapeHtml('<script>"\'&'), '&lt;script&gt;&quot;&#39;&amp;');
  assert.equal(ctx.isSundayDate('2026-12-20'), true);
  assert.equal(ctx.isSundayDate('2026-12-21'), false);
  assert.ok(ctx.buildWhatsAppUrl('Hola').startsWith('https://wa.me/18495029986?text='));
  assert.equal(ctx.buildBookingChangeUrl('DW-4K9P'), 'https://dwesmerlynnails.netlify.app/?cita=DW-4K9P');
});

const SAMPLE_PROOF_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==';

test('google-apps-script.gs: reserva pública endurecida, abono obligatorio en Drive y protección PII', () => {
  const { ctx, rows, calendarEvents, sentEmails, driveFiles, parseOut } = loadAppsScriptHarness();
  const mondayDate = getFutureDateStr(1, 2);
  const sundayDate = getFutureDateStr(0, 2);
  const pastDate = '2020-01-15';
  const farFutureDate = getFutureDateStr(null, 90);

  // Sin comprobante ni referencia debe rechazar (regla obligatoria: sin abono no se agenda)
  const noProofRes = parseOut(ctx.doPost({
    postData: {
      contents: JSON.stringify({
        code: 'DW-NOPR',
        date: mondayDate,
        startMin: 600,
        duration: 90,
        timeLabel: '10:00 AM',
        serviceId: 'unas-gel',
        serviceName: 'Uñas en gel',
        name: 'Ana',
        phone: '(809) 555-1234',
        email: 'ana@correo.com'
      })
    }
  }));
  assert.equal(noProofRes.ok, false);
  assert.equal(noProofRes.error, 'DEPOSIT_PROOF_REQUIRED');
  assert.equal(rows.length, 1, 'No debe crear fila si falta el comprobante de abono');

  // Intento de reserva pública con comprobante manipulando status y depositPaid + formula injection en nombre
  const createRes = parseOut(ctx.doPost({
    postData: {
      contents: JSON.stringify({
        code: 'DW-A1B2',
        date: mondayDate,
        startMin: 600,
        duration: 90,
        timeLabel: '10:00 AM',
        serviceId: 'unas-gel',
        serviceName: 'Uñas en gel',
        name: '=HYPERLINK("http://evil")',
        phone: '(809) 555-1234',
        email: 'ana@correo.com',
        notes: '+1+1',
        depositBank: 'Banreservas',
        depositReference: 'REF849201',
        proofDataUrl: SAMPLE_PROOF_DATA_URL,
        proofFileName: 'comprobante.png',
        proofMimeType: 'image/png',
        status: 'completed',
        depositPaid: true
      })
    }
  }));

  assert.equal(createRes.ok, true);
  assert.equal(createRes.code, 'DW-A1B2');
  assert.equal(createRes.status, 'pending_deposit', 'Debe quedar pendiente hasta aprobación en /admin.html');
  assert.equal(createRes.calendarCreated, false, 'No crea evento en Calendar hasta aprobar abono');
  assert.equal(createRes.proofSaved, true);
  assert.equal(createRes.emailSent, true);
  assert.equal(driveFiles.length, 1, 'Comprobante guardado en Google Drive');
  assert.equal(rows.length, 2);
  assert.equal(rows[1][1], `'${mondayDate}`, 'Fecha guardada como texto para evitar desfase de zona horaria en Sheets');
  assert.equal(rows[1][6], '\'=HYPERLINK("http://evil")', 'Formula injection neutralizada en nombre');
  assert.equal(rows[1][9], "'+1+1", 'Formula injection neutralizada en notas');
  assert.equal(rows[1][10], 'Sí', 'Requiere abono');
  assert.equal(rows[1][12], 'pending_deposit', 'Status forzado a pending_deposit en reserva pública');
  assert.equal(rows[1][14], 'No', 'depositPaid forzado a No en reserva pública');
  assert.equal(rows[1][16], 'Banreservas');
  assert.equal(rows[1][17], 'REF849201');
  assert.ok(rows[1][18].startsWith('https://drive.google.com/'), 'URL de comprobante en Drive guardada');

  // Verificar correos automáticos (aviso de verificación al salón con enlace Drive + solicitud a clienta)
  assert.equal(sentEmails.length, 2);
  assert.equal(sentEmails[0].to, 'pbelkisbetania@gmail.com');
  assert.ok(sentEmails[0].subject.includes('DW-A1B2'));
  assert.ok(sentEmails[0].body.includes('https://drive.google.com/'), 'Correo al salón incluye enlace a comprobante en Drive');
  assert.ok(sentEmails[0].body.includes('REF849201'));
  assert.equal(sentEmails[1].to, 'ana@correo.com');
  assert.equal(sentEmails[1].replyTo, 'pbelkisbetania@gmail.com');
  assert.ok(sentEmails[1].body.includes('https://dwesmerlynnails.netlify.app/?cita=DW-A1B2'));
  assert.ok(sentEmails[1].body.includes('RD$500'), 'Correo a clienta debe detallar monto de abono');
  assert.ok(sentEmails[0].body.includes('RD$500'), 'Correo al salón debe detallar estado de abono');

  // Admin aprueba el abono -> confirma cita, crea evento en Google Calendar (hora RD) y envía correo final a clienta
  const approveRes = parseOut(ctx.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'admin_update',
        pin: 'ClaveFuerte#2026',
        code: 'DW-A1B2',
        status: 'confirmed',
        depositPaid: true
      })
    }
  }));
  assert.equal(approveRes.ok, true);
  assert.equal(rows[1][12], 'confirmed');
  assert.equal(rows[1][14], 'Sí');
  const ev = calendarEvents.get(rows[1][15]);
  assert.ok(ev, 'Evento de Calendar creado al aprobar abono');
  assert.equal(ev.startDate.toISOString(), `${mondayDate}T14:00:00.000Z`);
  assert.equal(ev.endDate.toISOString(), `${mondayDate}T15:30:00.000Z`);
  assert.equal(sentEmails.length, 3, 'Debe enviar correo final de confirmación al aprobar el abono');
  assert.equal(sentEmails[2].to, 'ana@correo.com');
  assert.ok(sentEmails[2].subject.includes('Abono verificado'));

  // doGet público no debe exponer PII
  const slotsRes = parseOut(ctx.doGet({ parameter: { date: mondayDate } }));
  assert.equal(slotsRes.ok, true);
  assert.deepEqual(slotsRes.bookings, [{ startMin: 600, duration: 90 }]);

  // Solapamiento rechazado
  const overlapRes = parseOut(ctx.doPost({
    postData: {
      contents: JSON.stringify({
        code: 'DW-C3D4',
        date: mondayDate,
        startMin: 660,
        duration: 60,
        timeLabel: '11:00 AM',
        serviceName: 'Manicure spa',
        name: 'Laura',
        phone: '(829) 555-0000',
        depositBank: 'BHD',
        depositReference: 'REF9999',
        proofDataUrl: SAMPLE_PROOF_DATA_URL
      })
    }
  }));
  assert.equal(overlapRes.ok, false);
  assert.equal(overlapRes.code, 'SLOT_TAKEN');

  // Fuera de horario rechazado (Lun-Sáb > 7:00 PM)
  const lateRes = parseOut(ctx.doPost({
    postData: {
      contents: JSON.stringify({
        code: 'DW-LATE',
        date: mondayDate,
        startMin: 1080,
        duration: 120,
        timeLabel: '6:00 PM',
        serviceName: 'Polygel',
        name: 'Laura',
        phone: '(829) 555-0000',
        depositBank: 'BHD',
        depositReference: 'REF9999',
        proofDataUrl: SAMPLE_PROOF_DATA_URL
      })
    }
  }));
  assert.equal(lateRes.ok, false);
  assert.equal(lateRes.error, 'OUT_OF_BUSINESS_HOURS');

  // Horario especial de domingo (10:00 AM - 4:00 PM): 9:00 AM rechazado, 10:00 AM aceptado
  const earlySunRes = parseOut(ctx.doPost({
    postData: {
      contents: JSON.stringify({
        code: 'DW-SUN1',
        date: sundayDate,
        startMin: 540,
        duration: 60,
        timeLabel: '9:00 AM',
        serviceName: 'Manicure spa',
        name: 'Laura',
        phone: '(829) 555-0000',
        depositBank: 'BHD',
        depositReference: 'REF9999',
        proofDataUrl: SAMPLE_PROOF_DATA_URL
      })
    }
  }));
  assert.equal(earlySunRes.ok, false);
  assert.equal(earlySunRes.error, 'OUT_OF_BUSINESS_HOURS');

  // Código duplicado DW-A1B2 genera automáticamente uno único
  const dupCodeSunRes = parseOut(ctx.doPost({
    postData: {
      contents: JSON.stringify({
        code: 'DW-A1B2',
        date: sundayDate,
        startMin: 600,
        duration: 60,
        timeLabel: '10:00 AM',
        serviceName: 'Manicure spa',
        name: 'Carmen',
        phone: '(849) 555-3333',
        depositBank: 'Banco Popular',
        depositReference: 'POP12345',
        proofDataUrl: SAMPLE_PROOF_DATA_URL
      })
    }
  }));
  assert.equal(dupCodeSunRes.ok, true);
  assert.notEqual(dupCodeSunRes.code, 'DW-A1B2', 'Debe generar un código único si hay colisión');

  // Rechazar fecha pasada, fuera de horizonte, fecha calendario inválida, duración manipulada y honeypot
  const pastRes = parseOut(ctx.doPost({
    postData: {
      contents: JSON.stringify({
        code: 'DW-PAST', date: pastDate, startMin: 600, duration: 60,
        timeLabel: '10:00 AM', serviceName: 'Manicure spa', name: 'Ana', phone: '(809) 555-1234',
        depositReference: 'REF1234', proofDataUrl: SAMPLE_PROOF_DATA_URL
      })
    }
  }));
  assert.equal(pastRes.error, 'PAST_DATE');

  const farRes = parseOut(ctx.doPost({
    postData: {
      contents: JSON.stringify({
        code: 'DW-FAR1', date: farFutureDate, startMin: 600, duration: 60,
        timeLabel: '10:00 AM', serviceName: 'Manicure spa', name: 'Ana', phone: '(809) 555-1234',
        depositReference: 'REF1234', proofDataUrl: SAMPLE_PROOF_DATA_URL
      })
    }
  }));
  assert.equal(farRes.error, 'OUT_OF_BOOKING_HORIZON');

  const badDateRes = parseOut(ctx.doPost({
    postData: {
      contents: JSON.stringify({
        code: 'DW-BAD1', date: '2026-02-31', startMin: 600, duration: 60,
        timeLabel: '10:00 AM', serviceName: 'Manicure spa', name: 'Ana', phone: '(809) 555-1234',
        depositReference: 'REF1234', proofDataUrl: SAMPLE_PROOF_DATA_URL
      })
    }
  }));
  assert.equal(badDateRes.error, 'INVALID_DATA');

  const badDurRes = parseOut(ctx.doPost({
    postData: {
      contents: JSON.stringify({
        code: 'DW-BAD2', date: mondayDate, startMin: 780, duration: 300,
        timeLabel: '1:00 PM', serviceName: 'Manicure spa', name: 'Ana', phone: '(809) 555-1234',
        depositReference: 'REF1234', proofDataUrl: SAMPLE_PROOF_DATA_URL
      })
    }
  }));
  assert.equal(badDurRes.error, 'INVALID_SERVICE');

  const botRes = parseOut(ctx.doPost({
    postData: {
      contents: JSON.stringify({
        code: 'DW-BOT1', date: mondayDate, startMin: 780, duration: 60,
        timeLabel: '1:00 PM', serviceName: 'Manicure spa', name: 'Bot', phone: '(809) 555-1234',
        website: 'https://spam.example'
      })
    }
  }));
  assert.equal(botRes.error, 'INVALID_DATA');
});

test('google-apps-script.gs: protege cuota de MailApp y catálogo sincronizado con config.js', () => {
  const appCtx = loadAppContext();
  const { ctx, sentEmails, parseOut } = loadAppsScriptHarness('Secret#99', 5);
  const tuesdayDate = getFutureDateStr(2, 2);

  // Verificar sincronía 1:1 del catálogo entre config.js y google-apps-script.gs
  const gsServices = vm.runInContext('OFFICIAL_SERVICES', ctx);
  assert.equal(gsServices.length, appCtx.DW_SERVICES.length);
  for (const svc of appCtx.DW_SERVICES) {
    const match = gsServices.find((g) => g.id === svc.id);
    assert.ok(match, `Falta servicio ${svc.id} en google-apps-script.gs`);
    assert.equal(match.duration, svc.duration, `Duración distinta para ${svc.id}`);
    assert.equal(match.name, svc.name, `Nombre distinto para ${svc.id}`);
  }

  // Con cuota baja (5 <= 10), solo envía correo al salón y omite el de la clienta
  const res = parseOut(ctx.doPost({
    postData: {
      contents: JSON.stringify({
        code: 'DW-QUOT',
        date: tuesdayDate,
        startMin: 600,
        duration: 45,
        timeLabel: '10:00 AM',
        serviceName: 'Manicure clásico',
        name: 'Rosa',
        phone: '(809) 555-7777',
        email: 'rosa@correo.com',
        depositBank: 'Banreservas',
        depositReference: 'REF5555',
        proofDataUrl: SAMPLE_PROOF_DATA_URL
      })
    }
  }));
  assert.equal(res.ok, true);
  assert.equal(sentEmails.length, 1);
  assert.equal(sentEmails[0].to, 'pbelkisbetania@gmail.com');
});

test('google-apps-script.gs: admin POST, rate-limit y reactivación con control de solapamiento', () => {
  const { ctx, rows, calendarEvents, parseOut } = loadAppsScriptHarness('Secret#99');
  const wednesdayDate = getFutureDateStr(3, 2);
  const wednesdayMonth = wednesdayDate.slice(0, 7);

  // Admin crea cita manual 1 (10:00 - 11:30) -> nace confirmada con evento en Calendar
  parseOut(ctx.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'admin_create',
        pin: 'Secret#99',
        code: 'DW-1001',
        date: wednesdayDate,
        startMin: 600,
        duration: 90,
        timeLabel: '10:00 AM',
        serviceName: 'Retoque acrílico',
        name: 'Sofía',
        phone: '(809) 555-1111'
      })
    }
  }));
  const firstEventId = rows[1][15];
  assert.ok(calendarEvents.has(firstEventId));

  // Admin lista por POST
  const listRes = parseOut(ctx.doPost({
    postData: { contents: JSON.stringify({ action: 'admin_list', month: wednesdayMonth, pin: 'Secret#99' }) }
  }));
  assert.equal(listRes.ok, true);
  assert.equal(listRes.bookings.length, 1);
  assert.equal(listRes.bookings[0].code, 'DW-1001');

  // Admin cancela cita 1 -> borra evento de Calendar
  const cancelRes = parseOut(ctx.doPost({
    postData: { contents: JSON.stringify({ action: 'admin_update', pin: 'Secret#99', code: 'DW-1001', status: 'cancelled' }) }
  }));
  assert.equal(cancelRes.ok, true);
  assert.equal(calendarEvents.has(firstEventId), false);

  // Otra clienta toma el mismo horario (10:30 - 11:30) con comprobante
  const book2 = parseOut(ctx.doPost({
    postData: {
      contents: JSON.stringify({
        code: 'DW-1002',
        date: wednesdayDate,
        startMin: 630,
        duration: 60,
        timeLabel: '10:30 AM',
        serviceName: 'Manicure spa',
        name: 'Elena',
        phone: '(849) 555-2222',
        depositBank: 'Qik',
        depositReference: 'QIK2222',
        proofDataUrl: SAMPLE_PROOF_DATA_URL
      })
    }
  }));
  assert.equal(book2.ok, true);

  // Intentar reactivar DW-1001 debe fallar con SLOT_TAKEN
  const restoreFail = parseOut(ctx.doPost({
    postData: { contents: JSON.stringify({ action: 'admin_update', pin: 'Secret#99', code: 'DW-1001', status: 'confirmed' }) }
  }));
  assert.equal(restoreFail.ok, false);
  assert.equal(restoreFail.code, 'SLOT_TAKEN');

  // Cancelar DW-1002 y ahora reactivar DW-1001 -> debe recrear evento en Calendar
  parseOut(ctx.doPost({
    postData: { contents: JSON.stringify({ action: 'admin_update', pin: 'Secret#99', code: 'DW-1002', status: 'cancelled' }) }
  }));
  const restoreOk = parseOut(ctx.doPost({
    postData: { contents: JSON.stringify({ action: 'admin_update', pin: 'Secret#99', code: 'DW-1001', status: 'confirmed' }) }
  }));
  assert.equal(restoreOk.ok, true);
  assert.ok(rows[1][15] && calendarEvents.has(rows[1][15]), 'Evento recreado en Calendar al reactivar');

  // 5 intentos fallidos disparan bloqueo
  for (let i = 0; i < 5; i++) {
    const r = parseOut(ctx.doPost({
      postData: { contents: JSON.stringify({ action: 'admin_list', pin: 'incorrecto' }) }
    }));
    assert.equal(r.error, 'UNAUTHORIZED');
  }
  const locked = parseOut(ctx.doPost({
    postData: { contents: JSON.stringify({ action: 'admin_list', pin: 'Secret#99' }) }
  }));
  assert.equal(locked.error, 'TOO_MANY_ATTEMPTS');
});

test('app.js: bloquea falsas confirmaciones offline cuando hay backend remoto configurado', async () => {
  const ctx = loadAppContext({ onLine: false });
  const futureDate = getFutureDateStr(1, 2);

  await assert.rejects(
    () => vm.runInContext(`BookingStorage.createBooking(${JSON.stringify({
      code: 'DW-OFF1',
      serviceId: 'manicure-spa',
      serviceName: 'Manicure spa',
      duration: 60,
      date: futureDate,
      startMin: 600,
      timeLabel: '10:00 AM',
      name: 'María',
      phone: '(809) 555-1234',
      email: 'maria@correo.com',
      notes: '',
      requiresDeposit: false,
      isSunday: false,
      status: 'confirmed'
    })})`, ctx),
    (err) => err && err.code === 'OFFLINE_REMOTE_REQUIRED'
  );
  assert.equal(ctx._localStore.dw_bookings_v1, undefined, 'No debe guardar reserva falsa local sin conexión');
});

test('admin.js: KPI "Citas hoy" estable al cambiar de mes, alertas próximas y CSV seguro', () => {
  const ctx = loadAdminContext();
  const today = vm.runInContext('getDominicanToday()', ctx);
  const nextMonthYear = today.month === 12 ? today.year + 1 : today.year;
  const nextMonthIdx = today.month % 12;
  const nextMonthDate = `${nextMonthYear}-${String(nextMonthIdx + 1).padStart(2, '0')}-15`;

  // Simular que hoy tiene 2 citas activas + 1 cancelada, pero estamos viendo el mes siguiente (1 cita)
  vm.runInContext(`
    state.viewYear = ${nextMonthYear};
    state.viewMonth = ${nextMonthIdx};
    state.currentMonthBookings = [
      { code: 'DW-T1', date: '${today.dateStr}', startMin: 600, duration: 60, status: 'confirmed', requiresDeposit: false, depositPaid: false },
      { code: 'DW-T2', date: '${today.dateStr}', startMin: 720, duration: 90, status: 'completed', requiresDeposit: true, depositPaid: true },
      { code: 'DW-T3', date: '${today.dateStr}', startMin: 840, duration: 60, status: 'cancelled', requiresDeposit: false, depositPaid: false }
    ];
    state.monthBookings = [
      { code: 'DW-N1', date: '${nextMonthDate}', startMin: 600, duration: 90, status: 'confirmed', requiresDeposit: true, depositPaid: false }
    ];
    renderKpis();
  `, ctx);

  assert.equal(ctx._elements.get('kpi-today').textContent, '2', 'KPI hoy debe seguir mostrando 2 aunque se vea otro mes');
  assert.equal(ctx._elements.get('kpi-month').textContent, '1');
  assert.equal(ctx._elements.get('kpi-deposits').textContent, '1');

  // Exportación CSV con BOM UTF-8 y protección contra Formula Injection
  const csv = vm.runInContext(`buildCsvContent([{
    code: 'DW-CSV1',
    date: '${today.dateStr}',
    startMin: 600,
    duration: 60,
    timeLabel: '10:00 AM',
    serviceName: 'Manicure spa',
    name: '=SUM(A1:A2)',
    phone: '(809) 555-1234',
    email: 'a@b.com',
    requiresDeposit: false,
    depositPaid: false,
    isSunday: false,
    status: 'confirmed',
    notes: '+cmd|" /C calc"!A0'
  }])`, ctx);

  assert.ok(csv.startsWith('\uFEFF'), 'CSV debe iniciar con UTF-8 BOM para Excel');
  assert.ok(csv.includes('"\'=SUM(A1:A2)"'), 'Formula injection neutralizada en columna nombre del CSV');
  assert.ok(csv.includes('"\'+cmd|"" /C calc""!A0"'), 'Formula injection y comillas escapadas en notas del CSV');
});

test('app.js y admin.js: cálculo de abonos (fijo/porcentaje) y detección de plazo vencido', () => {
  const appCtx = loadAppContext();
  // Modo por defecto: monto fijo RD$500 obligatorio para TODOS los servicios
  const depLong = vm.runInContext(`calculateDepositInfo({ duration: 150, priceRD: 0 })`, appCtx);
  const depShort = vm.runInContext(`calculateDepositInfo({ duration: 45, priceRD: 0 })`, appCtx);
  assert.equal(depLong.required, true);
  assert.equal(depLong.amount, 500);
  assert.equal(depLong.label, 'RD$500');
  assert.equal(depShort.required, true, 'Todos los servicios requieren abono obligatorio');
  assert.equal(vm.runInContext(`isProofRequiredForService({ duration: 45 })`, appCtx), true);

  // Modo over_threshold y porcentaje con priceRD
  const depPct = vm.runInContext(`
    APP_CONFIG.deposit.mode = 'percentage';
    APP_CONFIG.deposit.appliesTo = 'over_threshold';
    ({
      short: calculateDepositInfo({ duration: 45, priceRD: 1500 }),
      long: calculateDepositInfo({ duration: 90, priceRD: 1500 })
    });
  `, appCtx);
  assert.equal(depPct.short.required, false);
  assert.equal(depPct.long.required, true);
  assert.equal(depPct.long.amount, 450);
  assert.equal(depPct.long.label, 'RD$450 (30%)');

  // Admin: detección de abono vencido (> 2 h sin pago)
  const adminCtx = loadAdminContext();
  const nowMs = Date.UTC(2026, 11, 22, 18, 0, 0);
  const threeHoursAgo = new Date(nowMs - 3 * 60 * 60 * 1000).toISOString();
  const oneHourAgo = new Date(nowMs - 1 * 60 * 60 * 1000).toISOString();

  assert.equal(
    vm.runInContext(`isDepositOverdue({ requiresDeposit: true, depositPaid: false, status: 'confirmed', createdAt: '${threeHoursAgo}' }, ${nowMs})`, adminCtx),
    true,
    'Cita con >2h sin abono debe marcarse como vencida'
  );
  assert.equal(
    vm.runInContext(`isDepositOverdue({ requiresDeposit: true, depositPaid: false, status: 'confirmed', createdAt: '${oneHourAgo}' }, ${nowMs})`, adminCtx),
    false,
    'Cita reciente (<2h) no está vencida'
  );
  assert.equal(
    vm.runInContext(`isDepositOverdue({ requiresDeposit: true, depositPaid: true, status: 'confirmed', createdAt: '${threeHoursAgo}' }, ${nowMs})`, adminCtx),
    false,
    'Cita con abono pagado nunca está vencida'
  );
});

test('Integridad del proyecto: HTML/DOM, assets, SW, JSON y cero residuos', () => {
  // JSON válidos
  JSON.parse(readProjectFile('manifest.webmanifest'));
  JSON.parse(readProjectFile('vercel.json'));

  // Sintaxis válida de todos los JS
  for (const f of ['config.js', 'app.js', 'admin.js', 'sw.js', 'google-apps-script.gs']) {
    new vm.Script(readProjectFile(f), { filename: f });
  }

  // Coincidencia de IDs DOM
  for (const [htmlFile, jsFile] of [['index.html', 'app.js'], ['admin.html', 'admin.js']]) {
    const html = readProjectFile(htmlFile);
    const js = readProjectFile(jsFile);
    const htmlIds = new Set([...html.matchAll(/\bid=["']([^"']+)["']/g)].map((m) => m[1]));
    const jsIds = [...js.matchAll(/getElementById\(["']([^"']+)["']\)/g)].map((m) => m[1]);
    const missing = jsIds.filter((id) => !htmlIds.has(id));
    assert.deepEqual(missing, [], `IDs faltantes en ${htmlFile}`);
  }

  // Precache SW existe en disco y no hace skipWaiting automático en install
  const swTxt = readProjectFile('sw.js');
  const precacheMatch = swTxt.match(/PRECACHE_ASSETS\s*=\s*\[([\s\S]*?)\]/);
  assert.ok(precacheMatch, 'PRECACHE_ASSETS definido en sw.js');
  const assets = [...precacheMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  for (const asset of assets) {
    if (asset === '/') continue;
    assert.ok(fs.existsSync(path.join(ROOT, asset.slice(1))), `Asset faltante en SW: ${asset}`);
  }
  const installBlock = swTxt.match(/addEventListener\('install'[\s\S]*?\}\);/);
  assert.ok(installBlock && !installBlock[0].includes('skipWaiting'), 'SW no debe llamar skipWaiting en install');

  // HTML higiene: lightbox sin src="" vacío, botón en footer y config.js versionado (evita caché vieja en SW)
  const indexHtml = readProjectFile('index.html');
  const adminHtml = readProjectFile('admin.html');
  assert.equal(/id="lightbox-image"[^>]*src=""/.test(indexHtml), false, 'lightbox-image no debe tener src="" vacío');
  assert.ok(indexHtml.includes('id="btn-open-change-footer"'), 'Footer debe incluir botón para modificar/cancelar cita');
  assert.ok(indexHtml.includes('/config.js?v='), 'index.html debe cargar config.js versionado');
  assert.ok(adminHtml.includes('/config.js?v='), 'admin.html debe cargar config.js versionado');
  assert.ok(indexHtml.includes('id="testimonials-grid"'), 'index.html debe incluir sección de testimonios editoriales');
  assert.ok(indexHtml.includes('class="ticket-card"'), 'index.html debe incluir Tarjeta de Cita Digital en Paso 4');
  assert.ok(indexHtml.includes('id="conf-deposit-box"'), 'index.html debe incluir caja de instrucciones de abono en Paso 4');
  assert.ok(indexHtml.includes('id="step3-deposit-gate"'), 'index.html debe incluir bloque obligatorio de abono en Paso 3');
  assert.ok(indexHtml.includes('id="deposit-proof-file"'), 'index.html debe incluir carga de comprobante en Paso 3');
  assert.ok(adminHtml.includes('data-status-filter="pending_deposit"'), 'admin.html debe incluir filtro Por aprobar');

  // Cero residuos del dominio con typo o teléfono temporal
  const files = [
    'index.html', 'admin.html', 'offline.html', 'config.js', 'app.js', 'admin.js',
    'sw.js', 'manifest.webmanifest', 'robots.txt', 'sitemap.xml',
    'netlify.toml', 'vercel.json', 'README.md', 'google-apps-script.gs', 'supabase-schema.sql'
  ];
  for (const f of files) {
    const txt = readProjectFile(f);
    assert.equal(/dwesmerlybnails/i.test(txt), false, `Residuo dwesmerlybnails en ${f}`);
    assert.equal(/594[- ]?7066/.test(txt), false, `Residuo 594-7066 en ${f}`);
  }
});
