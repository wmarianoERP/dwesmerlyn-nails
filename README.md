# D` Wesmerlyn Nails — PWA de Reservas

Aplicación Web Progresiva (PWA) estática y lista para producción para **D` Wesmerlyn Nails** (centro de uñas acrílicas, nail art, manicure profesional y pedicure spa en Santo Domingo, República Dominicana).

Construida en **HTML, CSS y JavaScript vanilla** (sin frameworks pesados), con diseño rosa elegante (`#d6336c` / `#fff5f8`), modo claro/oscuro automático y manual, flujo de reservas en 4 pasos con confirmación por WhatsApp, bloqueo de horarios ocupados, SEO local y soporte offline.

---

## 1. Estructura del proyecto

```text
/
├── index.html               # Página principal, flujo de reservas, SEO, Schema.org y modales
├── styles.css               # Diseño rosa elegante, modo claro/oscuro, móvil primero y WCAG AA
├── app.js                   # Lógica de reservas, calendario RD, validaciones, sync backend y PWA
├── manifest.webmanifest     # Metadatos PWA instalable (Android, escritorio e iOS)
├── sw.js                    # Service Worker (precache, cache-first estáticos, network-first HTML)
├── offline.html             # Página amigable sin conexión con botón directo a WhatsApp
├── admin.html               # Panel privado de agenda (control diario, mensual y export CSV)
├── admin.js                 # Lógica del panel de agenda (Local / Google Sheets / Supabase)
├── robots.txt               # Reglas de rastreo para buscadores
├── sitemap.xml              # Mapa del sitio para SEO local
├── netlify.toml             # Configuración de producción y caché para Netlify
├── vercel.json              # Configuración de producción y caché para Vercel
├── supabase-schema.sql      # Script SQL listo para bloquear horarios ocupados en Supabase
├── google-apps-script.gs    # Script alternativo para guardar citas en Google Sheets + Calendar
├── README.md                # Esta guía
├── images/                  # Fotografías editoriales (puedes sustituirlas por fotos reales del salón)
└── icons/
    ├── icon-192.png         # Ícono PWA 192x192
    ├── icon-512.png         # Ícono PWA 512x512
    ├── icon-maskable-512.png# Ícono adaptativo (maskable) 512x512
    ├── apple-touch-icon.png # Ícono iOS 180x180
    ├── favicon-32.png       # Favicon PNG 32x32
    ├── icon.svg             # Ícono vectorial SVG
    └── og-image.png         # Imagen social 1200x630 (WhatsApp, Facebook, X/Twitter)
```

---

## 2. Configuración antes de subir a producción

### A. Actualizar tu dominio real (SEO y Open Graph)
Antes de publicar con tu dominio definitivo, reemplaza `https://wesmerlynnails.com` por tu dominio real en:
1. `index.html` (`canonical`, `og:url`, `og:image`, `twitter:image` y el bloque `application/ld+json`).
2. `robots.txt` (`Sitemap:`).
3. `sitemap.xml` (`<loc>`).

### B. Activar bloqueo real de horarios ocupados (elige 1 opción)

Por defecto, `app.js` usa `provider: 'local'` para funcionar inmediatamente en pruebas. Para producción (evitar que dos clientas reserven la misma hora desde teléfonos distintos), configura una de estas dos opciones gratuitas en `APP_CONFIG.backend` dentro de `app.js`:

#### Opción 1: Supabase (Recomendada — gratis y rápida)
1. Crea un proyecto gratuito en [supabase.com](https://supabase.com).
2. Ve a **SQL Editor**, pega el contenido de `supabase-schema.sql` y ejecútalo.
   - El script crea la tabla `appointments`, un trigger anti-solapamiento y políticas RLS que permiten consultar **únicamente** horarios ocupados sin exponer datos personales de clientas.
3. Ve a **Project Settings > API** y copia tu **Project URL** y **anon public key**.
4. En `app.js`, actualiza `APP_CONFIG.backend`:
   ```js
   backend: {
     provider: 'supabase',
     supabaseUrl: 'https://TU-PROYECTO.supabase.co',
     supabaseAnonKey: 'TU-ANON-KEY',
     supabaseTable: 'appointments',
     sheetsWebAppUrl: ''
   }
   ```

#### Opción 2: Google Sheets + Google Calendar (Gratis)
1. Crea una hoja nueva en Google Sheets (ej. *"Citas D Wesmerlyn Nails"*).
2. Abre **Extensiones > Apps Script** y pega el contenido de `google-apps-script.gs`.
3. Haz clic en **Implementar > Nueva implementación > Aplicación web**:
   - **Ejecutar como:** Yo
   - **Quién tiene acceso:** Cualquier persona
4. Autoriza los permisos (Google Sheets y Google Calendar) y copia la URL `/exec`.
5. En `app.js`, actualiza `APP_CONFIG.backend`:
   ```js
   backend: {
     provider: 'sheets',
     supabaseUrl: '',
     supabaseAnonKey: '',
     supabaseTable: 'appointments',
     sheetsWebAppUrl: 'https://script.google.com/macros/s/TU-ID/exec'
   }
   ```

### C. Activar Analítica (Google Analytics 4 o Plausible)
En `app.js`, completa uno o ambos campos en `APP_CONFIG.analytics`:
```js
analytics: {
  ga4MeasurementId: 'G-XXXXXXXXXX', // Tu ID de medición de GA4
  plausibleDomain: ''               // O tu dominio en Plausible, ej: 'wesmerlynnails.com'
}
```
Eventos de conversión configurados automáticamente:
- `reserva_iniciada`: al seleccionar un servicio en el paso 1.
- `reserva_confirmada`: al confirmar la cita (incluye servicio, duración, fecha y si requiere depósito).
- `clic_whatsapp`: al tocar el botón de WhatsApp en confirmación, aviso de domingo o pie de página.
- `pwa_instalada`: cuando una clienta instala la app en su dispositivo.

---

## 3. Despliegue gratis con HTTPS

### Opción A: Netlify (incluye `netlify.toml` listo)
1. Crea una cuenta en [app.netlify.com](https://app.netlify.com).
2. **Despliegue rápido (Drag & Drop):**
   - Ve a **Sites > Add new site > Deploy manually** y arrastra toda la carpeta del proyecto.
3. **Despliegue continuo con GitHub (recomendado):**
   - Sube el proyecto a un repositorio en GitHub.
   - En Netlify elige **Import an existing project**, selecciona el repo y deja:
     - **Build command:** *(vacío)*
     - **Publish directory:** `.`
4. Netlify aplicará automáticamente `netlify.toml`, incluyendo:
   - `Cache-Control: no-cache, no-store, must-revalidate` para `/sw.js`.
   - `Content-Type: application/manifest+json` para `/manifest.webmanifest`.
   - Caché de 1 año inmutable para `/icons/*`.
   - Encabezados de seguridad y **HTTPS obligatorio (HSTS)**.

### Opción B: Vercel (incluye `vercel.json` listo)
1. Crea una cuenta en [vercel.com](https://vercel.com).
2. Importa tu repositorio de GitHub o ejecuta `npx vercel --prod` desde la carpeta del proyecto.
3. Selecciona **Framework Preset: Other** y **Output Directory:** `.`.
4. Vercel aplicará automáticamente los headers de `vercel.json` y activará HTTPS gratuito.

---

## 4. Cómo conectar un dominio propio paso a paso

1. Compra tu dominio (ej. `wesmerlynnails.com` o `wesmerlynnails.com.do`) en un registrador como Namecheap, Cloudflare, GoDaddy o NIC.do.
2. **En Netlify:**
   - Entra a tu sitio > **Domain management > Add a domain** y escribe tu dominio (ej. `wesmerlynnails.com`).
   - En el panel DNS de tu registrador, agrega:
     - Registro **A** para `@` apuntando a `75.2.60.5` (IP del balanceador de Netlify).
     - Registro **CNAME** para `www` apuntando a `tu-sitio.netlify.app`.
   - Regresa a Netlify > **HTTPS** y haz clic en **Verify DNS configuration** > **Provision certificate** (Let's Encrypt gratuito y renovación automática).
   - Activa **Force HTTPS** para redirigir todo tráfico HTTP a HTTPS.
3. **En Vercel:**
   - Entra a tu proyecto > **Settings > Domains > Add** y escribe tu dominio.
   - Configura en tu registrador DNS:
     - Registro **A** para `@` apuntando a `76.76.21.21`.
     - Registro **CNAME** para `www` apuntando a `cname.vercel-dns.com`.
   - Vercel emitirá el certificado SSL/HTTPS automáticamente en pocos minutos.

> **Nota:** Si cambias el archivo `sw.js` o `styles.css`/`app.js` en futuras actualizaciones, incrementa `CACHE_VERSION` en `sw.js` (por ejemplo de `v1.0.0` a `v1.0.1`) para que las usuarias reciban el aviso de actualización y se limpien las cachés antiguas.

---

## 5. Cómo verificar la PWA en Chrome DevTools y Lighthouse

### Prueba local antes de subir
Ejecuta un servidor estático local (los Service Workers requieren `localhost` o `HTTPS`):
```powershell
npx serve . -l 3000
```
Abre `http://localhost:3000` en Google Chrome.

### Verificación en Chrome DevTools (`F12`)
1. **Application > Manifest:**
   - Verifica que aparezca `D` Wesmerlyn Nails` (`short_name: Wesmerlyn Nails`), `start_url: /`, `display: standalone`, `theme_color: #d6336c` y los 3 íconos sin advertencias ni errores.
   - Marca la casilla **Show only the minimum safe area for maskable icons** para confirmar que `icon-maskable-512.png` no se recorta.
2. **Application > Service Workers:**
   - Comprueba que `sw.js` esté en estado **activated and is running**.
   - Activa la casilla **Offline**, recarga la página y verifica que la app sigue cargando desde caché.
   - Prueba navegar a `/ruta-inexistente` en modo **Offline** para verificar que aparece `offline.html` con el botón directo de WhatsApp.
3. **Application > Cache Storage:**
   - Verifica que existan `wesmerlyn-static-v1.0.0` (con `index.html`, `styles.css`, `app.js`, `offline.html`, `manifest.webmanifest` e íconos).
4. **Network:**
   - Confirma en producción que `sw.js` responda con `cache-control: no-cache, no-store, must-revalidate`.

### Auditoría con Lighthouse
1. Abre la web desplegada en **HTTPS** en una ventana de **Incógnito** (para evitar interferencias de extensiones).
2. Abre DevTools (`F12`) > pestaña **Lighthouse**.
3. Selecciona **Device: Mobile** y marca **Performance**, **Accessibility**, **Best Practices** y **SEO**.
4. Haz clic en **Analyze page load**.
5. Verifica que todas las categorías superen **90/100**.

---

## 6. Lista de pruebas (QA Checklist)

### Instalación PWA
- [ ] **Android (Chrome):** Aparece el banner/botón **"Instalar app"**. Al instalar, se crea el ícono rosa **DW** en la pantalla de inicio y se abre en modo `standalone` (sin barra de direcciones).
- [ ] **iPhone / iPad (Safari):** Aparece el aviso con instrucciones para iOS. Al tocar **Compartir > Añadir a pantalla de inicio**, el ícono `apple-touch-icon.png` se muestra nítido y la app abre a pantalla completa.
- [ ] **Actualización SW:** Al subir `CACHE_VERSION` en `sw.js`, aparece la barra superior *"Hay una nueva versión disponible de la app"* con botón **Actualizar ahora**.

### Modo Offline
- [ ] Con la app abierta, activa **Modo Avión**: aparece el aviso superior de sin conexión y la navegación por servicios sigue funcionando.
- [ ] Abre una ruta no cacheada (o visita `/offline.html`) sin internet: se muestra la pantalla offline amigable con el botón verde directo a WhatsApp (`wa.me/18495947066`).

### Flujo completo de reserva
- [ ] **Paso 1 (Servicio):** Los 14 servicios muestran sus duraciones exactas (30 a 150 min). Filtros de categoría funcionan correctamente.
- [ ] **Aviso depósito 30%:** Al elegir un servicio de más de 60 min (*Uñas acrílicas completas*, *Retoque acrílico*, *Uñas en gel*, *Polygel* o *Pedicure spa*) aparece el aviso de depósito del 30% en Paso 1, Paso 3 y Paso 4.
- [ ] **Paso 2 (Fecha y Hora):** No permite elegir fechas pasadas ni horarios que terminen después de las 7:00 PM (Lun–Sáb).
- [ ] **Domingos:** Al tocar un domingo en el calendario aparece el aviso *"Domingos: citas especiales bajo reserva"* y el enlace directo a WhatsApp.
- [ ] **Bloqueo de horarios ocupados:** Tras confirmar una cita (ej. 10:00 AM de 150 min), al volver a seleccionar el mismo día los horarios que se solapan (10:00 AM a 12:00 PM) desaparecen automáticamente de la lista.
- [ ] **Paso 3 (Validación y Anti-spam):**
  - Rechaza teléfonos que no empiecen por `809`, `829` u `849`.
  - Valida formato de correo electrónico y casilla obligatoria de Política de Privacidad.
  - Si se llena el campo honeypot oculto (`#client-website`), la solicitud es bloqueada.
- [ ] **Paso 4 (Confirmación y WhatsApp):**
  - Muestra exactamente: *"Hola, [Nombre]. Tu cita en D` Wesmerlyn Nails ha sido confirmada para el día [Fecha] a las [Hora]. Si necesitas realizar algún cambio, contáctanos con anticipación. ¡Te esperamos!"*
  - El botón **Enviar confirmación por WhatsApp** abre `https://wa.me/18495947066` con el resumen precargado.
  - El botón **Guardar en mi calendario** descarga el archivo `.ics` con recordatorio 24 horas antes.
- [ ] **Accesibilidad y Diseño:** El interruptor de **modo claro/oscuro** conserva la preferencia tras recargar; todos los controles son navegables con teclado (`Tab` / `Enter` / `Esc`) y se ven bien en pantallas desde 360px hasta escritorio.
