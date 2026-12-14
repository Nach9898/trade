// Lee los Excel que carga Nacho (base de Bees Vision y maestro de clientes) y arma los datos por supervisor.
// Sin librerías: abre el .xlsx con lo que ya trae el navegador. Solo se baja cuando se toca «Cargar datos».
'use strict';
const Lectura = (() => {
  const FOTOS = 'https://beesforcealgotasking.blob.core.windows.net/prod-force-files-ar/';
  const BASE = ['Fecha', 'Promotor', 'Supervisor ID', 'POC ID', 'Canal Agrupado', 'Pilar de la Liga', 'Variable de la Liga', 'Marca Familia',
    'ID Tarea', 'Detalle Tarea', 'Completada', 'Validada', 'Justificacion', 'Justificacion Motivo', 'Visita Valida', 'TaskImageUrl'];
  const MAESTRO = ['Cliente', 'Razon social', 'Domicilio', 'Descripcion localidad', 'Descripcion subcanal', 'Fuerza de venta 1 Dias de visita'];

  const normal = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
  const limpio = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  const texto = (s) => s.indexOf('&') < 0 ? s : s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (t, c) =>
    c[0] === '#' ? String.fromCodePoint(c[1] === 'x' || c[1] === 'X' ? parseInt(c.slice(2), 16) : +c.slice(1)) : (ENT[c] ?? t));

  // ---------- El .xlsx es un zip ----------
  async function abrir(archivo) {
    const cola = new DataView(await archivo.slice(Math.max(0, archivo.size - 66000)).arrayBuffer());
    let i = cola.byteLength - 22;
    while (i >= 0 && cola.getUint32(i, true) !== 0x06054b50) i--;
    if (i < 0) throw new Error('El archivo no es un Excel (.xlsx) o está dañado.');
    const tam = cola.getUint32(i + 12, true), ini = cola.getUint32(i + 16, true), n = cola.getUint16(i + 10, true);
    const d = new DataView(await archivo.slice(ini, ini + tam).arrayBuffer()), partes = {}, td = new TextDecoder();
    for (let p = 0, k = 0; k < n; k++) {
      const ln = d.getUint16(p + 28, true), nombre = td.decode(new Uint8Array(d.buffer, p + 46, ln));
      partes[nombre] = { metodo: d.getUint16(p + 10, true), tam: d.getUint32(p + 20, true), pos: d.getUint32(p + 42, true) };
      p += 46 + ln + d.getUint16(p + 30, true) + d.getUint16(p + 32, true);
    }
    const flujo = async (nombre) => {
      const e = partes[nombre], h = new DataView(await archivo.slice(e.pos, e.pos + 30).arrayBuffer());
      const desde = e.pos + 30 + h.getUint16(26, true) + h.getUint16(28, true);
      let s = archivo.slice(desde, desde + e.tam).stream();
      if (e.metodo === 8) s = s.pipeThrough(new DecompressionStream('deflate-raw'));
      return s.pipeThrough(new TextDecoderStream());
    };
    const todo = async (nombre) => { let t = ''; const r = (await flujo(nombre)).getReader(); for (;;) { const x = await r.read(); if (x.done) return t; t += x.value; } };
    return { partes, flujo, todo };
  }

  const columna = (ref) => { let n = 0; for (let i = 0; i < ref.length; i++) { const c = ref.charCodeAt(i); if (c < 65) break; n = n * 26 + c - 64; } return n - 1; };

  // Recorre una hoja de a pedazos, sin tenerla entera en memoria. alFila(celdas) devuelve false para cortar.
  async function recorrer(zip, hoja, compartidos, alFila) {
    const reCelda = /<(?:\w+:)?c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g, r = (await zip.flujo(hoja)).getReader();
    let resto = '';
    const fila = (xml) => {
      const f = []; let m, sig = 0; reCelda.lastIndex = 0;
      while ((m = reCelda.exec(xml))) {
        const at = m[1] || '', ref = /\sr="([A-Z]+)/.exec(at), tipo = /\st="(\w+)"/.exec(at), col = ref ? columna(ref[1]) : sig;
        sig = col + 1;
        if (!m[2]) continue;
        if (tipo && tipo[1] === 'inlineStr') { let t = ''; m[2].replace(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g, (_, x) => { t += x; }); f[col] = texto(t); continue; }
        const v = /<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/.exec(m[2]);
        if (!v) continue;
        const t = tipo ? tipo[1] : 'n';
        f[col] = t === 's' ? compartidos[+v[1]] : t === 'b' ? v[1] === '1' : t === 'n' ? +v[1] : texto(v[1]);
      }
      return f;
    };
    for (;;) {
      const x = await r.read();
      if (x.done) return;
      resto += x.value;
      let desde = 0, m; const fin = /<\/(?:\w+:)?row>/g;
      while ((m = fin.exec(resto))) {
        if (alFila(fila(resto.slice(desde, m.index))) === false) { r.cancel(); return; }
        desde = fin.lastIndex;
      }
      resto = resto.slice(desde);
    }
  }

  async function reconocer(archivo) {
    const zip = await abrir(archivo);
    let comp = [];
    if (zip.partes['xl/sharedStrings.xml']) {
      const t = await zip.todo('xl/sharedStrings.xml');
      comp = Array.from(t.matchAll(/<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>|<(?:\w+:)?si\/>/g), (m) => {
        let s = ''; (m[1] || '').replace(/<(?:\w+:)?rPh[\s\S]*?<\/(?:\w+:)?rPh>/g, '').replace(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g, (_, x) => { s += x; });
        return texto(s);
      });
    }
    for (const hoja of Object.keys(zip.partes).filter((n) => /^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort()) {
      let enc = null;
      await recorrer(zip, hoja, comp, (f) => { enc = f; return false; });
      const donde = (cols) => cols.map((c) => (enc || []).findIndex((e) => normal(e) === normal(c)));
      const b = donde(BASE), m = donde(MAESTRO);
      if (b[8] >= 0) {
        const faltan = BASE.filter((_, i) => b[i] < 0);
        if (faltan.length) throw new Error('A la base le faltan estas columnas: ' + faltan.join(', ') + '.');
        return { tipo: 'base', zip, hoja, comp, cols: b };
      }
      if (m[0] >= 0 && m[1] >= 0) {
        const faltan = MAESTRO.filter((_, i) => m[i] < 0);
        if (faltan.length) throw new Error('Al maestro le faltan estas columnas: ' + faltan.join(', ') + '.');
        return { tipo: 'maestro', zip, hoja, comp, cols: m };
      }
    }
    throw new Error('No reconozco «' + archivo.name + '». Tiene que ser la base de Bees Vision o el maestro de clientes.');
  }

  async function leer(x, alDato) {
    let primera = true;
    await recorrer(x.zip, x.hoja, x.comp, (f) => { if (primera) { primera = false; return; } alDato(x.cols.map((c) => f[c])); });
  }

  /** Maestro reducido: { cliente: [razón social, domicilio, localidad, subcanal, días de visita] } */
  async function maestro(x) {
    const m = {}; let n = 0;
    await leer(x, (f) => { const c = parseInt(f[0], 10); if (!c) return; if (!m[c]) n++; m[c] = f.slice(1).map(limpio); });
    return { clientes: m, n };
  }

  const uno = (v) => v === 1 || v === '1' || v === true;
  const verdadero = (v) => uno(v) || (typeof v === 'string' && /^(VERDADERO|TRUE)$/i.test(v.trim()));
  function fecha(v) {
    if (typeof v === 'number') return new Date(Math.round((Math.floor(v) - 25569) * 864e5)).toISOString().slice(0, 10);
    let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(v || '');
    if (m) return m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
    m = /^\d{4}-\d{2}-\d{2}/.exec(v || '');
    return m ? m[0] : '';
  }
  // 0 válida · 1 inválida (con foto, Bees Vision no la validó) · 2 justificada · 3 visita inválida · 4 sin realizar
  function estado(comp, val, jus, visita) {
    if (!verdadero(visita)) return 3;
    if (uno(comp)) return uno(val) ? 0 : uno(jus) ? 4 : 1;
    return uno(jus) ? 2 : 4;
  }

  /** Base → { mes: { desde, hasta, filas, sinMaestro, paquetes: { supervisor: texto JSON } } } */
  async function base(x, clientes, mesas) {
    const meses = {}, vistos = new Set();
    await leer(x, (f) => {
      const [fec, prom, supId, poc, canal, pilar, variable, marca, id, det, comp, val, jus, motivo, visita, foto] = f;
      const ident = limpio(id), iso = fecha(fec);
      if (!ident || !iso || vistos.has(ident)) return;
      vistos.add(ident);
      const mes = iso.slice(0, 7), M = meses[mes] ||= { desde: iso, hasta: iso, filas: 0, faltan: new Set(), p: {} };
      if (iso < M.desde) M.desde = iso; if (iso > M.hasta) M.hasta = iso;
      M.filas++;
      const sup = mesas[limpio(supId)] || 'SIN SUPERVISOR';
      const P = M.p[sup] ||= { d: { prom: [], pil: [], vari: [], det: [], mar: [], can: [], mot: [], cli: [] }, i: {}, t: [] };
      const ix = (k, v, dato) => { const m = P.i[k] ||= new Map(); let n = m.get(v); if (n === undefined) { m.set(v, n = P.d[k].length); P.d[k].push(dato === undefined ? v : dato()); } return n; };
      const dato = (v) => limpio(v) || '(sin dato)', p = limpio(poc);
      const cod = /^181652\d{8}$/.test(p) ? parseInt(p.slice(6), 10) : parseInt(p.replace(/\D/g, '').slice(-8), 10) || 0;
      const c = clientes[cod]; if (!c) M.faltan.add(cod);
      const e = estado(comp, val, jus, visita), u = limpio(foto);
      P.t.push([ident, +iso.slice(8), ix('prom', limpio(prom) || 'N/A'), ix('cli', p, () => [p, cod].concat(c || ['', '', '', '', ''])), ix('pil', dato(pilar)), ix('vari', dato(variable)),
        ix('det', dato(det)), ix('mar', limpio(marca)), ix('can', limpio(canal)), e, e === 2 ? ix('mot', dato(motivo).replace(/\.$/, '')) : -1,
        /^https?:/i.test(u) ? (u.startsWith(FOTOS) ? u.slice(FOTOS.length) : u) : '']);
    });
    const sal = {};
    for (const [mes, M] of Object.entries(meses)) {
      const paquetes = {};
      for (const [s, P] of Object.entries(M.p)) paquetes[s] = JSON.stringify({ mes, sup: s, d: P.d, t: P.t });
      sal[mes] = { desde: M.desde, hasta: M.hasta, filas: M.filas, sinMaestro: [...M.faltan], paquetes };
    }
    if (!Object.keys(sal).length) throw new Error('La base no tiene tareas con fecha.');
    return sal;
  }
  return { reconocer, maestro, base };
})();
