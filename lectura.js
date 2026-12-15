// Lee los archivos que carga Nacho (base de Bees Vision, maestro, PI y plana) y arma los datos por supervisor y la Liga.
// Sin librerías: abre el .xlsx con lo que ya trae el navegador. Solo se baja cuando se toca «Cargar datos».
'use strict';
const Lectura = (() => {
  const FOTOS = 'https://beesforcealgotasking.blob.core.windows.net/prod-force-files-ar/';
  const BASE = ['Fecha', 'Promotor', 'Supervisor ID', 'POC ID', 'Canal Agrupado', 'Pilar de la Liga', 'Variable de la Liga', 'Marca Familia',
    'ID Tarea', 'Detalle Tarea', 'Completada', 'Validada', 'Justificacion', 'Justificacion Motivo', 'Visita Valida', 'TaskImageUrl'];
  const MAESTRO = ['Cliente', 'Razon social', 'Domicilio', 'Descripcion localidad', 'Descripcion subcanal', 'Fuerza de venta 1 Dias de visita', 'Fuerza de venta 1 Descripcion personal comercial'];
  const PI = [['POC ID', 'POCS ID DE CENSO H1'], ['TIER'], ['NEGOCIADO CZA'], ['NEGOCIADO GASEOSAS'], ['NEGOCIADO AGUAS'], ['ABOVE CORE', 'PLAN ABOVE CORE']];
  const PLANA = ['COD_DDC_WH', 'CANAL_AGRUPADO', 'DIA', 'PROMOTOR', 'SUPERVISOR_ID', 'TAREA', 'CANTIDAD_TAREAS', 'TAREAS_VALIDADAS', 'VARIABLE_DE_LA_LIGA'];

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

  // ---------- La plana de BEES Force es un .csv grande: se lee de a pedazos ----------
  function campos(l) {
    const f = []; let i = 0;
    while (i <= l.length) {
      if (l[i] === '"') {
        let v = ''; i++;
        for (;;) { const j = l.indexOf('"', i); if (j < 0) { v += l.slice(i); i = l.length; break; } v += l.slice(i, j); if (l[j + 1] === '"') { v += '"'; i = j + 2; } else { i = j + 1; break; } }
        f.push(v); const c = l.indexOf(',', i); if (c < 0) break; i = c + 1;
      } else { const c = l.indexOf(',', i); if (c < 0) { f.push(l.slice(i)); break; } f.push(l.slice(i, c)); i = c + 1; }
    }
    return f;
  }
  async function lineas(archivo, alDato) {
    const r = archivo.stream().pipeThrough(new TextDecoderStream()).getReader(); let resto = '', abierta = '';
    const una = (l) => { l = abierta ? abierta + '\n' + l : l; if (l.split('"').length % 2 === 0) { abierta = l; return; } abierta = ''; if (l) return alDato(l.replace(/\r$/, '')); };
    for (;;) {
      const x = await r.read(), p = (resto + (x.value || '')).split('\n'); resto = x.done ? '' : p.pop();
      for (const l of p) if (una(l) === false) { r.cancel(); return; }
      if (x.done) return;
    }
  }

  async function hojas(zip) { // en el orden en que se ven en el Excel
    const todas = Object.keys(zip.partes).filter((n) => /^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort();
    if (!zip.partes['xl/workbook.xml'] || !zip.partes['xl/_rels/workbook.xml.rels']) return todas;
    const rel = {}; for (const m of (await zip.todo('xl/_rels/workbook.xml.rels')).matchAll(/<(?:\w+:)?Relationship\s[^>]*>/g)) rel[/\sId="([^"]+)"/.exec(m[0])?.[1]] = /\sTarget="([^"]+)"/.exec(m[0])?.[1];
    const l = [...(await zip.todo('xl/workbook.xml')).matchAll(/<(?:\w+:)?sheet\s[^>]*>/g)].map((m) => rel[/\sr:id="([^"]+)"/.exec(m[0])?.[1]]).filter(Boolean).map((t) => t[0] === '/' ? t.slice(1) : 'xl/' + t);
    return [...new Set([...l.filter((n) => todas.includes(n)), ...todas])];
  }

  async function reconocer(archivo) {
    if (/\.csv$/i.test(archivo.name)) {
      let enc; await lineas(archivo, (l) => { enc = campos(l.replace(/^\uFEFF/, '')).map((c) => c.trim()); return false; });
      const cols = PLANA.map((c) => (enc || []).indexOf(c)), faltan = PLANA.filter((_, i) => cols[i] < 0);
      if (faltan.length) throw new Error('«' + archivo.name + '» no parece la plana de BEES Force. Le faltan: ' + faltan.join(', ') + '.');
      return { tipo: 'plana', archivo, cols };
    }
    const zip = await abrir(archivo);
    let comp = [];
    if (zip.partes['xl/sharedStrings.xml']) {
      const t = await zip.todo('xl/sharedStrings.xml');
      comp = Array.from(t.matchAll(/<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>|<(?:\w+:)?si\/>/g), (m) => {
        let s = ''; (m[1] || '').replace(/<(?:\w+:)?rPh[\s\S]*?<\/(?:\w+:)?rPh>/g, '').replace(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g, (_, x) => { s += x; });
        return texto(s);
      });
    }
    for (const hoja of await hojas(zip)) {
      let enc = null, k = 0, p = null;
      await recorrer(zip, hoja, comp, (f) => { enc ||= f; k++; const c = PI.map((t) => f.findIndex((e) => t.includes(normal(e)))); if (c.every((i) => i >= 0)) p = { fila: k, cols: c }; return p || k >= 8 ? false : undefined; });
      if (p) return { tipo: 'pi', zip, hoja, comp, cols: p.cols, salto: p.fila };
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
    throw new Error('No reconozco «' + archivo.name + '». Tiene que ser la base de Bees Vision, el maestro de clientes, la PI o la plana de BEES Force.');
  }

  async function leer(x, alDato) {
    let salto = x.salto || 1;
    await recorrer(x.zip, x.hoja, x.comp, (f) => { if (salto) { salto--; return; } alDato(x.cols.map((c) => f[c])); });
  }

  /** Maestro reducido: { cliente: [razón social, domicilio, localidad, subcanal, días de visita, promotor] } */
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
  async function base(x, clientes, mesaDe) { // mesaDe(supervisorId, promotor) → mesa
    const meses = {}, vistos = new Set();
    await leer(x, (f) => {
      const [fec, prom, supId, poc, canal, pilar, variable, marca, id, det, comp, val, jus, motivo, visita, foto] = f;
      const ident = limpio(id), iso = fecha(fec);
      if (!ident || !iso || vistos.has(ident)) return;
      vistos.add(ident);
      const mes = iso.slice(0, 7), M = meses[mes] ||= { desde: iso, hasta: iso, filas: 0, faltan: new Set(), p: {} };
      if (iso < M.desde) M.desde = iso; if (iso > M.hasta) M.hasta = iso;
      M.filas++;
      const sup = mesaDe(limpio(supId), prom) || 'SIN SUPERVISOR';
      const P = M.p[sup] ||= { d: { prom: [], pil: [], vari: [], det: [], mar: [], can: [], mot: [], cli: [] }, i: {}, t: [] };
      const ix = (k, v, dato) => { const m = P.i[k] ||= new Map(); let n = m.get(v); if (n === undefined) { m.set(v, n = P.d[k].length); P.d[k].push(dato === undefined ? v : dato()); } return n; };
      const dato = (v) => limpio(v) || '(sin dato)', p = limpio(poc);
      const cod = /^181652\d{8}$/.test(p) ? parseInt(p.slice(6), 10) : parseInt(p.replace(/\D/g, '').slice(-8), 10) || 0;
      const c = clientes[cod]; if (!c) M.faltan.add(cod);
      const e = estado(comp, val, jus, visita), u = limpio(foto);
      P.t.push([ident, +iso.slice(8), ix('prom', limpio(prom) || 'N/A'), ix('cli', p, () => [p, cod].concat(c ? c.slice(0, 5) : ['', '', '', '', ''])), ix('pil', dato(pilar)), ix('vari', dato(variable)),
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

  /** PI → { POC: [tier, cerveza, gaseosas, aguas, above core] }, solo los clientes de Emcala */
  async function pi(x) {
    const m = {}, si = (v) => normal(v) === 'SI' ? 1 : 0; let n = 0;
    await leer(x, (f) => { const p = limpio(f[0]).replace(/\D/g, ''); if (!/^181652\d{8}$/.test(p) || m[p]) return; n++; m[p] = [normal(f[1]), si(f[2]), si(f[3]), si(f[4]), si(f[5])]; });
    if (!n) throw new Error('La PI no tiene clientes de Emcala.');
    return { clientes: m, n };
  }

  // Cada variable: [enviadas, validadas, ids de las tareas no válidas (para listarlas en la app)]
  const sumar = (d, mesa, prom, n, i, env, val, ids) => { const a = ((d[mesa] ||= {})[prom] ||= Array.from({ length: n }, () => [0, 0]))[i]; a[0] += env; a[1] += val; if (ids && ids.length) (a[2] ||= []).push(...ids); };

  /** Liga K+T, AS PM y AS BV. filas: las tareas del mes de todas las mesas. → { canal: { mesa: { promotor: [[enviadas, validadas]…] } } } */
  function liga(filas, clientesPI, clientes, R) {
    const d = { kt: {}, pm: {}, bv: {} }, ix = {}, dePI = new Map(), mesaDe = new Map(), mesas = new Set(), codigos = new Map();
    for (const c in d) { ix[c] = new Map(); R[c].v.forEach((v, i) => { if (Array.isArray(v[2])) v[2].forEach((t) => ix[c].set(t, i)); }); }
    const codigo = (t) => { if (!codigos.has(t)) { const n = normal(t).replace(/["']/g, ''); codigos.set(t, (R.cod.find((c) => c.slice(1).every((p) => n.includes(p))) || [''])[0]); } return codigos.get(t); };
    for (const x of filas) {
      const p = clientesPI[x.poc], c = p ? 'pm' : { 'K+T': 'kt', AS: 'bv' }[normal(x.canal)];
      if (p) (dePI.get(x.poc) || dePI.set(x.poc, []).get(x.poc)).push(x);
      if (!c) continue;
      const i = ix[c].get(normal(x.vari));
      if (i !== undefined) sumar(d[c], x.sup, x.prom, R[c].v.length, i, 1, x.e === 0 ? 1 : 0, x.e === 0 ? null : [x.id]);
      if (i !== undefined || p && codigo(x.det)) { mesas.add(x.sup); mesaDe.set(normal(x.prom), [x.sup, x.prom]); }
    }
    const grupo = { CZA: new Set([...R.req.A, ...R.req.B, ...R.req.AC]), GAS: new Set(R.req.GAS), AGU: new Set(R.req.AGU) };
    // Adheridos: todos los clientes de la PI, en la mesa y el promotor de su última visita; sin tareas, los del maestro
    for (const [poc, [tier, cza, gas, agu, ac]] of Object.entries(clientesPI)) {
      const l = dePI.get(poc) || [], hechas = new Set(l.filter((x) => x.e === 0).map((x) => codigo(x.det)).filter(Boolean)), punto = {};
      const negocio = (neg, req) => { const n = req.filter((q) => hechas.has(q)).length; return neg && n === req.length ? 1 : neg || n ? 0.5 : 0; };
      punto.CZA = R.req[tier] && (tier === 'A' || tier === 'B') ? negocio(cza, R.req[tier].concat(ac ? R.req.AC : [])) : cza || [...hechas].some((h) => /^(CZA|AC)_/.test(h)) ? 0.5 : 0;
      punto.GAS = negocio(gas, R.req.GAS); punto.AGU = negocio(agu, R.req.AGU);
      let mesa = '', prom = '';
      if (l.length) {
        const ult = l.reduce((a, x) => x.f > a ? x.f : a, ''), n = new Map();
        l.filter((x) => x.f === ult).forEach((x) => { const m = n.get(x.sup) || [0]; m[0]++; m[1] = x.prom; n.delete(x.sup); n.set(x.sup, m); });
        for (const [s, m] of n) if (!mesa || m[0] >= n.get(mesa)[0]) { mesa = s; prom = m[1]; }
      } else { const c = clientes[+poc.slice(6)], m = c && mesaDe.get(normal(c[5])); if (m) [mesa, prom] = m; }
      if (!mesas.has(mesa)) mesa = prom = '';
      R.pm.v.forEach((v, i) => { if (!Array.isArray(v[2])) sumar(d.pm, mesa, prom, R.pm.v.length, i, 1, punto[v[2]], l.filter((x) => x.e !== 0 && grupo[v[2]].has(codigo(x.det))).map((x) => x.id)); });
    }
    return d;
  }

  // Variable de ON REG de una fila de la plana (el orden es el de las reglas)
  function variableON(v, t) {
    if (v.includes('SIN INVASI') || v === 'EDF PLANOGRAMA CZA' || v === 'EDF PLANOGRAMA NABS') return 0;
    if (v.includes('MEGA BRAND') || /MEGA BRAND|CZA DULCE|FLYING FISH/.test(t)) return 1;
    if (v === 'COMBO CZA') return 2;
    if (v === 'SKU POR POC') return 3;
    if (v.includes('BALANCED')) return 4;
    if (v === 'CARTA NABS') return 5;
    return v === 'COMBO NABS' || t.includes('ON|PROMO') && t.includes('NABS') ? 6 : -1;
  }
  /** Plana → { mes, corte, n, d: { on: { mesa: { promotor: … } } } }. Solo Emcala, canal REF. */
  async function plana(x, mesaDe, R) {
    const l = [], meses = {}; let primera = true;
    await lineas(x.archivo, (t) => {
      if (primera) { primera = false; return; }
      if (!t.includes('181652')) return;
      const c = campos(t), [di, canal, dia, prom, sup, tarea, env, val, vari] = x.cols.map((i) => limpio(c[i]));
      if (di !== '181652' || canal !== 'REF' || !/^\d{8}$/.test(dia)) return;
      const i = variableON(normal(vari), normal(tarea)), mes = dia.slice(0, 4) + '-' + dia.slice(4, 6);
      const M = meses[mes] ||= { n: 0, corte: '' }; M.n++; if (dia > M.corte) M.corte = dia;
      if (i >= 0) l.push([mes, mesaDe(sup, prom) || 'REF', prom || 'N/A', i, +env || 0, +val || 0]);
    });
    const mes = Object.keys(meses).sort((a, b) => meses[b].n - meses[a].n)[0];
    if (!mes) throw new Error('La plana no tiene tareas de Emcala del canal REF.');
    const d = { on: {} }; let n = 0;
    for (const [m, mesa, prom, i, env, val] of l) if (m === mes) { n += env; sumar(d.on, mesa, prom, R.on.v.length, i, env, Math.min(env, val)); }
    const c = meses[mes].corte; return { mes, corte: c.slice(0, 4) + '-' + c.slice(4, 6) + '-' + c.slice(6), n, d };
  }
  return { reconocer, maestro, base, pi, liga, plana };
})();
