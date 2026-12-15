// Trade Emcala: visor de fotos de Bees Vision, indicadores y Liga de Ejecución.
'use strict';
const SERVIDOR = 'https://script.google.com/macros/s/AKfycbx_rtkCck8LqgkXvkvvI72F92vMj9XzhvY68PQvnj9-U-HWa7ADVvI_xf_IDurJeinDGA/exec'; // dirección del servidor (Google Apps Script)
const FOTOS = 'https://beesforcealgotasking.blob.core.windows.net/prod-force-files-ar/';
const POR_PAGINA = 24, VERDE = 0.85, AMARILLO = 0.70; // mismo semáforo que Trade Emcala
const ESTADOS = ['Válida', 'Inválida', 'Justificada', 'Visita inválida', 'Sin realizar'];
const VERSION = '6'; // cambiarla en cada publicación, acá y en index.html: evita que el navegador use archivos viejos
// Mesa: primero la lista de promotores del servidor; si el promotor no está, el Supervisor ID de Bees Vision.
const mesaDe = (id, prom) => (yo.promotores || {})[normal(prom).replace(/\s+/g, ' ').trim()] || yo.mesas[id] || '';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const normal = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
const num = (n) => n.toLocaleString('es-AR', { useGrouping: 'always' });
const pct = (v) => v === null ? '–' : (v * 100).toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' %';
const corta = (iso) => iso ? iso.slice(8) + '/' + iso.slice(5, 7) : '';
const larga = (iso) => corta(iso) + '/' + iso.slice(0, 4);
const nombreMes = (m) => new Date(m + '-15T12:00').toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
const semaforo = (v) => v === null ? '' : v >= VERDE - 1e-9 ? 'verde' : v >= AMARILLO - 1e-9 ? 'amarillo' : 'rojo';

// ---------- Guardado en el navegador ----------
const local = {
  get: (k) => { try { return localStorage.getItem('trade.' + k); } catch { return null; } },
  set: (k, v) => { try { v === null ? localStorage.removeItem('trade.' + k) : localStorage.setItem('trade.' + k, v); } catch { /* modo privado */ } }
};
// Copia de los datos del mes, para que la próxima vez abra al instante. Se borra al salir.
const copia = {
  abrir: () => new Promise((ok, mal) => { const r = indexedDB.open('trade', 1); r.onupgradeneeded = () => r.result.createObjectStore('meses'); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); }),
  async usar(modo, f) { try { const d = await this.abrir(); return await new Promise((ok, mal) => { const t = d.transaction('meses', modo), r = f(t.objectStore('meses')); t.oncomplete = () => { d.close(); ok(r.result); }; t.onerror = () => { d.close(); mal(t.error); }; }); } catch { return null; } },
  leer(k) { return this.usar('readonly', (s) => s.get(k)); },
  guardar(k, v) { return this.usar('readwrite', (s) => s.put(v, k)); },
  borrar() { return this.usar('readwrite', (s) => s.clear()); }
};

// ---------- Servidor ----------
async function pedir(a, datos) {
  const cuerpo = JSON.stringify({ a, s: local.get('sesion'), ...datos });
  let t;
  try {
    t = window.PUENTE_PRUEBA ? await window.PUENTE_PRUEBA(cuerpo) : await (await fetch(SERVIDOR, { method: 'POST', body: cuerpo })).text();
    t = JSON.parse(t);
  } catch { throw new Error('No hay conexión con el servidor. Probá de nuevo.'); }
  if (t.error === 'sesion') { local.set('sesion', null); await copia.borrar(); mostrarIngreso('La sesión venció. Entrá de nuevo.'); throw new Error(''); }
  if (t.error === 'ocupado') throw new Error('El servidor está ocupado. Probá en unos segundos.');
  if (t.error === 'permiso') throw new Error('Tu usuario no puede hacer eso.');
  return t;
}

let yo = null, meses = {}, mes = '', filas = [], marcas = {}, vista = 'fotos', visibles = [], pagina = 0, invitacion = '';
let orden = { c: 'p', d: -1 };
const vacios = () => ({ estado: 'sin', sup: new Set(), prom: new Set(), pil: new Set(), vari: new Set(), det: new Set(), clas: new Set(), desde: '', hasta: '', q: '' });
let F = vacios();
const FILTROS = [['sup', 'Supervisor'], ['prom', 'Promotor'], ['pil', 'Pilar'], ['vari', 'Variable de la liga'], ['det', 'Tarea'], ['clas', 'Clasificación']];
const CLASES = { R: 'Reclamar', I: 'Invalidar', '': 'Sin clasificar' };

// ---------- Ingreso ----------
function mostrarIngreso(mensaje, crear) {
  $('espera').hidden = $('app').hidden = true; $('ingreso').hidden = false;
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  invitacion = crear ? crear.inv : '';
  $('ing-ayuda').textContent = crear ? 'Hola ' + crear.nom + '. Tu usuario es «' + crear.u + '». Creá tu contraseña, de 8 caracteres o más.' : '';
  $('ing-usuario').hidden = !!crear; $('ing-repetir').hidden = !crear;
  if (crear) $('u').value = crear.u;
  $('p1').autocomplete = crear ? 'new-password' : 'current-password';
  $('ing-boton').textContent = crear ? 'Crear contraseña y entrar' : 'Entrar';
  $('ing-error').textContent = mensaje || '';
  $(crear ? 'p1' : 'u').focus();
}
$('ver-clave').onchange = (e) => { $('p1').type = $('p2').type = e.target.checked ? 'text' : 'password'; };
$('ingreso').onsubmit = async (e) => {
  e.preventDefault();
  const p = $('p1').value, err = (t) => { $('ing-error').textContent = t; };
  if (invitacion && p.length < 8) return err('La contraseña tiene que tener 8 caracteres o más.');
  if (invitacion && p !== $('p2').value) return err('Las dos contraseñas no son iguales.');
  if (!invitacion && (!$('u').value.trim() || !p)) return err('Escribí tu usuario y tu contraseña.');
  err(''); $('ing-boton').disabled = true;
  try {
    const r = await pedir(invitacion ? 'crear' : 'entrar', invitacion ? { inv: invitacion, p } : { u: $('u').value, p });
    if (!r.ok) return err({ datos: 'El usuario o la contraseña no son correctos.', espera: 'Hubo varios intentos fallidos. Probá de nuevo en 15 minutos.', ya: 'Ese link ya se usó. Entrá con tu usuario y contraseña.' }[r.error] || 'No se pudo entrar. Pedile un link nuevo a Nacho.');
    local.set('sesion', r.s); history.replaceState(null, '', location.pathname + location.search);
    $('p1').value = $('p2').value = '';
    await entrar(r);
  } catch (x) { if (x.message) err(x.message); } finally { $('ing-boton').disabled = false; }
};

async function entrar(r) {
  yo = r; meses = r.meses;
  $('ingreso').hidden = true; $('espera').hidden = false; $('espera').textContent = 'Cargando las tareas…';
  document.body.classList.toggle('admin', r.rol === 'admin');
  document.querySelectorAll('.solo-admin').forEach((x) => { x.hidden = r.rol !== 'admin'; });
  $('menu-boton').textContent = r.nom;
  const lista = Object.keys(meses).sort().reverse();
  $('mes').innerHTML = lista.map((m) => `<option value="${m}">${esc(nombreMes(m))}</option>`).join('');
  $('mes').hidden = lista.length < 2;
  if (!lista.includes(mes)) mes = lista[0] || '';
  $('mes').value = mes;
  await abrirMes();
  $('espera').hidden = true; $('app').hidden = false;
  if (r.rol !== 'admin') canal = CANALES.find((c) => Object.keys((meses[mes]?.liga?.[c === 'on' ? 'on' : 'bv']?.d || {})[c] || {}).length) || 'kt'; // abre en el canal de su mesa
  pintar();
}

async function abrirMes() {
  filas = []; marcas = {}; F = { ...vacios(), estado: F.estado }; pagina = 0;
  const m = meses[mes];
  $('corte').textContent = m ? 'Datos al ' + corta(m.hasta) : '';
  avisar(m ? '' : yo.rol === 'admin' ? 'Todavía no hay datos. Tocá tu nombre, arriba a la derecha, y después «Cargar datos».' : 'Todavía no hay datos cargados.');
  if (!m) return;
  let d = await copia.leer(yo.u + mes);
  if (!d || d.v !== m.v) {
    d = await pedir('datos', { mes });
    if (!d.ok) { avisar('No se pudieron abrir los datos del mes.'); return; }
    copia.guardar(yo.u + mes, d);
  } else pedir('datos', { mes, soloMarcas: true }).then((r) => { if (r.ok) { marcas = { ...r.marcas, ...pendientes() }; pintar(); } }).catch(() => {});
  marcas = { ...d.marcas, ...pendientes() };
  for (const p of d.paquetes) if (p) for (const t of p.t) {
    const D = p.d, c = D.cli[t[3]], x = { id: t[0], f: p.mes + '-' + String(t[1]).padStart(2, '0'), prom: D.prom[t[2]], sup: p.sup, poc: c[0], cod: c[1], razon: c[2], dom: c[3], loc: c[4], sub: c[5], frec: c[6],
      pil: D.pil[t[4]], vari: D.vari[t[5]], det: D.det[t[6]], marca: D.mar[t[7]], canal: D.can[t[8]], e: t[9], mot: t[10] < 0 ? '' : D.mot[t[10]], foto: t[11] && (/^https?:/.test(t[11]) ? t[11] : FOTOS + t[11]) };
    x.b = normal([x.det, x.cod, x.razon, x.dom, x.loc, x.prom, x.vari, x.marca, x.poc, x.id, x.sup].join(' | '));
    filas.push(x);
  }
  filas.sort((a, b) => a.f < b.f ? -1 : a.f > b.f ? 1 : 0);
}

// ---------- Filtros ----------
const clase = (x) => marcas[x.id] || '';
const enVisor = (x) => x.foto && (x.e === 0 || x.e === 1); // las visitas inválidas nunca van al visor
const enEstado = (x) => enVisor(x) && (F.estado === 'todas' || x.e === (F.estado === 'val' ? 0 : 1));
function filtrar(menos) {
  const q = normal(F.q).split(/\s+/).filter(Boolean), fotos = vista === 'fotos';
  const sets = ['sup', 'prom', 'pil', 'vari', 'det'].filter((k) => k !== menos && F[k].size);
  return filas.filter((x) => {
    if (fotos && (menos === 'estado' ? !enVisor(x) : !enEstado(x))) return false;
    for (const k of sets) if (!F[k].has(x[k])) return false;
    if (F.desde && x.f < F.desde || F.hasta && x.f > F.hasta) return false;
    if (fotos && menos !== 'clas' && F.clas.size && !F.clas.has(clase(x))) return false;
    for (const p of q) if (!x.b.includes(p)) return false;
    return true;
  });
}
function pintarFiltros() {
  const fotos = vista === 'fotos', m = meses[mes] || {};
  document.querySelectorAll('.solo-fotos').forEach((x) => { x.hidden = !fotos; });
  const base = fotos ? filtrar('estado') : [], n = { sin: 0, val: 0, todas: base.length };
  base.forEach((x) => { n[x.e ? 'sin' : 'val']++; });
  $('estado').innerHTML = [['sin', 'Sin validar'], ['val', 'Validadas'], ['todas', 'Todas']].map(([k, t]) => `<button type="button" data-estado="${k}" aria-pressed="${F.estado === k}">${t} ${num(n[k])}</button>`).join('');
  const activos = FILTROS.filter(([k]) => F[k].size && (fotos || k !== 'clas')).length + (F.desde || F.hasta ? 1 : 0);
  $('selectores').innerHTML = FILTROS.filter(([k]) => (k !== 'sup' || yo.rol === 'admin') && (k !== 'clas' || fotos)).map(([k, t]) => {
    const s = F[k], uno = s.size === 1 ? [...s][0] : null;
    return `<button type="button" class="selector${s.size ? ' con' : ''}" data-filtro="${k}" aria-haspopup="true"><span>${esc(!s.size ? t : s.size === 1 ? (k === 'clas' ? CLASES[uno] : uno) : t + ': ' + s.size)}</span></button>`;
  }).join('') + `<div class="fechas"><label for="desde">Del</label><input type="date" id="desde" min="${m.desde || ''}" max="${m.hasta || ''}" value="${F.desde}"><label for="hasta">al</label><input type="date" id="hasta" min="${m.desde || ''}" max="${m.hasta || ''}" value="${F.hasta}"></div>`
    + (activos || F.q ? '<button type="button" class="quitar" data-quitar>Quitar filtros</button>' : '');
  $('abrir-filtros').textContent = 'Filtros' + (activos ? ' (' + activos + ')' : '');
}
function cambio() { pagina = 0; pintar(); }
let demora;
$('q').oninput = (e) => { clearTimeout(demora); demora = setTimeout(() => { F.q = e.target.value; cambio(); }, 200); };
$('estado').onclick = (e) => { const b = e.target.closest('[data-estado]'); if (b) { F.estado = b.dataset.estado; cambio(); } };
$('abrir-filtros').onclick = (e) => { const a = $('selectores').classList.toggle('abierto'); e.target.setAttribute('aria-expanded', a); };
$('selectores').onchange = (e) => { if (e.target.type === 'date') { F[e.target.id] = e.target.value; cambio(); } };
$('selectores').onclick = (e) => {
  if (e.target.closest('[data-quitar]')) { F = { ...vacios(), estado: F.estado }; $('q').value = ''; return cambio(); }
  const b = e.target.closest('[data-filtro]'); if (b) abrirLista(b);
};

// Lista desplegable de un filtro: se puede buscar adentro y marcar varias
let listaDe = '';
function abrirLista(boton) {
  const k = boton.dataset.filtro, L = $('lista');
  if (listaDe === k) return cerrarLista();
  listaDe = k;
  const n = new Map(); filtrar(k).forEach((x) => { const v = k === 'clas' ? clase(x) : x[k]; n.set(v, (n.get(v) || 0) + 1); });
  F[k].forEach((v) => { if (!n.has(v)) n.set(v, 0); });
  const ops = k === 'clas' ? Object.keys(CLASES).reverse() : [...n.keys()].sort((a, b) => a.localeCompare(b, 'es'));
  L.innerHTML = (ops.length > 8 ? `<div class="l-cab"><input type="search" placeholder="Buscar ${k === 'det' ? 'una tarea por su nombre' : 'en la lista'}" aria-label="Buscar en la lista"></div>` : '')
    + '<ul>' + ops.map((v, i) => `<li><label><input type="checkbox" value="${i}"${F[k].has(v) ? ' checked' : ''}><span>${esc(k === 'clas' ? CLASES[v] : v)}</span><b>${num(n.get(v) || 0)}</b></label></li>`).join('') + '</ul>'
    + '<div class="l-pie"><button type="button" data-l="todas">Marcar las que se ven</button><button type="button" data-l="nada">Desmarcar</button><button type="button" data-l="listo">Listo</button></div>';
  L.hidden = false;
  const r = boton.getBoundingClientRect(); L.style.left = Math.max(8, Math.min(r.left, innerWidth - L.offsetWidth - 8)) + 'px'; L.style.top = r.bottom + scrollY + 4 + 'px';
  const lis = [...L.querySelectorAll('li')], marcar = (li, si) => { const c = li.querySelector('input'); c.checked = si; si ? F[k].add(ops[c.value]) : F[k].delete(ops[c.value]); };
  L.oninput = (e) => { if (e.target.type === 'search') { const q = normal(e.target.value).split(/\s+/).filter(Boolean); lis.forEach((li, i) => { const t = normal(ops[i]); li.hidden = !q.every((p) => t.includes(p)); }); } };
  L.onchange = (e) => { if (e.target.type === 'checkbox') { marcar(e.target.closest('li'), e.target.checked); cambio(); } };
  L.onclick = (e) => {
    const a = e.target.dataset.l; if (!a) return;
    if (a === 'listo') return cerrarLista();
    if (a === 'todas') lis.forEach((li) => { if (!li.hidden) marcar(li, true); }); else lis.forEach((li) => marcar(li, false));
    cambio();
  };
  const b = L.querySelector('input[type=search]'); if (b && innerWidth > 760) b.focus();
}
function cerrarLista() { if (!listaDe) return; const b = document.querySelector(`[data-filtro="${listaDe}"]`); listaDe = ''; $('lista').hidden = true; if (b) b.focus(); }
document.addEventListener('pointerdown', (e) => {
  if (listaDe && !e.target.closest('#lista') && !e.target.closest('[data-filtro]')) cerrarLista();
  if (!$('menu').hidden && !e.target.closest('.der')) abrirMenu(false);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { cerrarLista(); abrirMenu(false); } });

// ---------- Pantallas ----------
function pintar() {
  document.querySelectorAll('[data-vista]').forEach((b) => { b.dataset.vista === vista ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); });
  ['fotos', 'indicadores', 'liga'].forEach((v) => { $('v-' + v).hidden = vista !== v; }); $('filtros').hidden = vista === 'liga';
  if (vista === 'liga') return pintarLiga();
  pintarFiltros();
  visibles = filtrar();
  vista === 'fotos' ? pintarFotos() : pintarRanking();
}
document.querySelector('nav').onclick = (e) => { const b = e.target.closest('[data-vista]'); if (b && b.dataset.vista !== vista) { cerrarLista(); vista = b.dataset.vista; pagina = 0; pintar(); scrollTo(0, 0); } };

const cliente = (x) => x.cod + (x.razon ? ' · ' + x.razon : '');
const botones = (x) => yo.rol === 'admin' && x.e === 1 ? ['R', 'I'].map((c) => `<button type="button" data-marca="${c}" aria-pressed="${clase(x) === c}">${CLASES[c]}</button>`).join('') : '';
const sello = (x) => x.e === 0 ? '<span class="sello">Validada</span>' : clase(x) ? `<span class="sello ${clase(x)}">${clase(x) === 'R' ? 'Para reclamar' : 'Invalidada'}</span>` : '';
const foto = (x, mini) => `<button type="button" class="img${mini ? ' mini' : ''}" data-ver="${x.id}" aria-label="Ver la foto en grande"><img src="${esc(x.foto)}" loading="lazy" decoding="async" alt="">${mini ? '' : sello(x)}</button>`;

function pintarFotos() {
  const total = Math.max(1, Math.ceil(visibles.length / POR_PAGINA)); pagina = Math.min(pagina, total - 1);
  $('cuenta').innerHTML = `<b>${num(visibles.length)}</b> ${visibles.length === 1 ? 'foto' : 'fotos'}`;
  const r = filas.filter((x) => x.e === 1 && clase(x) === 'R').length;
  $('reclamo').hidden = yo.rol !== 'admin' || !r; $('reclamo').textContent = 'Descargar reclamo (' + num(r) + ')';
  $('galeria').querySelectorAll('img').forEach((i) => { i.removeAttribute('src'); }); // corta las que estaban bajando
  $('galeria').innerHTML = visibles.slice(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA).map((x) => `<article class="foto ${clase(x)}" data-id="${x.id}">${foto(x)}<div class="dato"><h3>${esc(x.prom)}</h3><p>${larga(x.f)} · ${esc(cliente(x))}</p><p>${esc(x.dom)}</p><p class="tarea">${esc(x.det)}</p></div>${botones(x) ? '<div class="marcas">' + botones(x) + '</div>' : ''}</article>`).join('')
    || '<p class="vacio">No hay fotos con estos filtros.</p>';
  $('paginas').innerHTML = total > 1 ? `<button type="button" data-pag="-1"${pagina ? '' : ' disabled'}>‹ Anterior</button><span>${pagina + 1} de ${num(total)}</span><button type="button" data-pag="1"${pagina < total - 1 ? '' : ' disabled'}>Siguiente ›</button>` : '';
}
$('paginas').onclick = (e) => { const b = e.target.closest('[data-pag]'); if (b) { pagina += +b.dataset.pag; pintarFotos(); scrollTo(0, 0); } };
document.addEventListener('error', (e) => { if (e.target.tagName === 'IMG' && e.target.getAttribute('src') && e.target.closest('.img')) e.target.closest('.img').classList.add('falla'); }, true);
document.addEventListener('click', (e) => {
  const v = e.target.closest('[data-ver]');
  if (v) {
    if (v.classList.contains('falla')) { const i = v.querySelector('img'), s = i.src; v.classList.remove('falla'); i.removeAttribute('src'); i.loading = 'eager'; i.src = s; return; }
    return abrirVisor(v.closest('#detalle') ? det.filas.filter((x) => x.foto) : visibles, v.dataset.ver);
  }
  const m = e.target.closest('.marcas [data-marca]'); if (m) marcar(m.closest('[data-id]').dataset.id, m.dataset.marca);
  if (e.target.closest('[data-cerrar]')) e.target.closest('dialog').close();
});
document.querySelectorAll('dialog').forEach((d) => d.addEventListener('click', (e) => { if (e.target === d) d.close(); }));

// ---------- Clasificación ----------
const pendientes = () => JSON.parse(local.get('marcas.' + mes) || '{}');
let guardar;
function marcar(id, c) {
  const nueva = marcas[id] === c ? '' : c; marcas[id] = nueva;
  local.set('marcas.' + mes, JSON.stringify({ ...pendientes(), [id]: nueva }));
  clearTimeout(guardar); guardar = setTimeout(enviarMarcas, 1200);
  const a = $('galeria').querySelector(`[data-id="${CSS.escape(id)}"]`), x = filas.find((y) => y.id === id);
  if (a && !F.clas.size) { a.className = 'foto ' + nueva; a.querySelector('.marcas').innerHTML = botones(x); a.querySelector('.sello')?.remove(); a.querySelector('.img').insertAdjacentHTML('beforeend', sello(x)); }
  if ($('visor').open) pintarMarcasVisor(); else if (F.clas.size) pintar();
  const r = filas.filter((y) => y.e === 1 && clase(y) === 'R').length; $('reclamo').hidden = !r; $('reclamo').textContent = 'Descargar reclamo (' + num(r) + ')';
}
async function enviarMarcas() {
  const m = mes, cambios = pendientes(); if (!Object.keys(cambios).length) return;
  try {
    const r = await pedir('marcar', { mes: m, cambios }); if (!r.ok) throw new Error('No se guardó la clasificación.');
    const quedan = JSON.parse(local.get('marcas.' + m) || '{}'); Object.keys(cambios).forEach((k) => { if (quedan[k] === cambios[k]) delete quedan[k]; });
    local.set('marcas.' + m, Object.keys(quedan).length ? JSON.stringify(quedan) : null);
  } catch (x) { if (x.message) avisito(x.message + ' Queda en este equipo y se reintenta solo.'); clearTimeout(guardar); guardar = setTimeout(enviarMarcas, 20000); }
}

// ---------- Visor ----------
const V = { l: [], i: 0, z: 1, x: 0, y: 0, p: new Map() };
function abrirVisor(lista, id) { V.l = lista; V.i = Math.max(0, lista.findIndex((x) => x.id === id)); if (!$('visor').open) $('visor').showModal(); verFoto(); }
function verFoto() {
  const x = V.l[V.i], fila = (t, v) => v ? `<dt>${t}</dt><dd>${esc(v)}</dd>` : '';
  $('v-error').hidden = true; $('v-img').hidden = false; $('v-img').removeAttribute('src'); $('v-img').src = x.foto; zoom(1, true);
  $('v-pos').textContent = `Foto ${num(V.i + 1)} de ${num(V.l.length)}`;
  $('v-datos').innerHTML = `<h2>${esc(x.prom)}</h2><p>${larga(x.f)} · <span class="est e${x.e}">${ESTADOS[x.e]}</span></p><p class="tarea">${esc(x.det)}</p><dl>${fila('Cliente', cliente(x))}${fila('Domicilio', [x.dom, x.loc].filter(Boolean).join(', '))}${fila('Subcanal', x.sub)}${fila('Visita', x.frec)}${fila('Variable', x.vari)}${fila('Pilar', x.pil)}${yo.rol === 'admin' ? fila('Supervisor', x.sup) : ''}${fila('ID de tarea', x.id)}</dl>`;
  $('v-datos').scrollTop = 0; $('v-ant').disabled = !V.i; $('v-sig').disabled = V.i >= V.l.length - 1; pintarMarcasVisor();
  const s = V.l[V.i + 1]; if (s) new Image().src = s.foto;
}
function pintarMarcasVisor() { $('v-marcas').innerHTML = botones(V.l[V.i]); }
function pasar(n) { if (V.l[V.i + n]) { V.i += n; verFoto(); } }
$('v-ant').onclick = () => pasar(-1); $('v-sig').onclick = () => pasar(1);
$('v-marcas').onclick = (e) => { const b = e.target.closest('[data-marca]'); if (b) marcar(V.l[V.i].id, b.dataset.marca); };
$('v-img').onerror = (e) => { if (e.target.getAttribute('src')) { e.target.hidden = true; $('v-error').hidden = false; } };
$('visor').onclose = () => { $('v-img').removeAttribute('src'); if (vista === 'fotos') { if (F.clas.size) pintar(); $('galeria').querySelector(`[data-ver="${CSS.escape(V.l[V.i].id)}"]`)?.focus(); } };
$('visor').onkeydown = (e) => {
  if (e.ctrlKey || e.metaKey) return; const k = e.key.toLowerCase(), x = V.l[V.i];
  if (k === 'arrowright') pasar(1); else if (k === 'arrowleft') pasar(-1); else if (k === '+') zoom(V.z * 1.4); else if (k === '-') zoom(V.z / 1.4);
  else if ((k === 'r' || k === 'i') && yo.rol === 'admin' && x.e === 1) marcar(x.id, k.toUpperCase());
};
function zoom(z, centrar, cx = 0, cy = 0) {
  const r = $('v-marco').getBoundingClientRect(), n = Math.min(8, Math.max(1, z)), k = n / V.z;
  V.x = centrar ? 0 : cx - (cx - V.x) * k; V.y = centrar ? 0 : cy - (cy - V.y) * k; V.z = n;
  const mx = r.width * (n - 1) / 2, my = r.height * (n - 1) / 2; V.x = Math.max(-mx, Math.min(mx, V.x)); V.y = Math.max(-my, Math.min(my, V.y));
  $('v-img').style.transform = `translate(${V.x}px,${V.y}px) scale(${n})`; $('v-pct').textContent = Math.round(n * 100) + '%';
}
const centro = (e) => { const r = $('v-marco').getBoundingClientRect(); return [e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2]; };
document.querySelector('.v-zoom').onclick = (e) => { const n = e.target.dataset.zoom; if (n) n === '0' ? zoom(1, true) : zoom(n > 0 ? V.z * 1.4 : V.z / 1.4); };
$('v-marco').addEventListener('wheel', (e) => { e.preventDefault(); zoom(V.z * (e.deltaY < 0 ? 1.2 : 1 / 1.2), false, ...centro(e)); }, { passive: false });
$('v-marco').ondblclick = (e) => { if (!e.target.closest('.v-zoom')) V.z > 1 ? zoom(1, true) : zoom(2.5, false, ...centro(e)); };
$('v-marco').onpointerdown = (e) => { if (e.target.closest('.v-zoom')) return; V.p.set(e.pointerId, [e.clientX, e.clientY]); V.ini = e.clientX; $('v-marco').setPointerCapture(e.pointerId); };
$('v-marco').onpointermove = (e) => {
  const a = V.p.get(e.pointerId); if (!a) return; const otro = [...V.p].find(([k]) => k !== e.pointerId);
  if (otro) { const d0 = Math.hypot(a[0] - otro[1][0], a[1] - otro[1][1]), d1 = Math.hypot(e.clientX - otro[1][0], e.clientY - otro[1][1]); if (d0) zoom(V.z * d1 / d0, false, ...centro({ clientX: (e.clientX + otro[1][0]) / 2, clientY: (e.clientY + otro[1][1]) / 2 })); V.ini = null; }
  else if (V.z > 1) { V.x += e.clientX - a[0]; V.y += e.clientY - a[1]; zoom(V.z); }
  V.p.set(e.pointerId, [e.clientX, e.clientY]);
};
$('v-marco').onpointerup = $('v-marco').onpointercancel = (e) => { // en el celular, deslizar pasa de foto
  if (V.p.delete(e.pointerId) && e.type === 'pointerup' && e.pointerType === 'touch' && V.z === 1 && V.ini !== null && Math.abs(e.clientX - V.ini) > 60) pasar(e.clientX < V.ini ? 1 : -1);
};

// ---------- Indicadores ----------
// Cuenta como Bees Vision: todas las enviadas van al total, y las justificadas y las visitas inválidas bajan el %.
const COLS = [['n', 'Enviadas', null], ['0', 'Válidas', 0], ['1', 'Inválidas', 1], ['2', 'Justificadas', 2], ['3', 'Visitas inválidas', 3]];
function acumular(lista, nombre, sup) { const a = { nombre, sup, n: lista.length, 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 }; lista.forEach((x) => a[x.e]++); a.p = a.n ? a[0] / a.n : null; return a; }
function ranking() {
  const g = new Map(); visibles.forEach((x) => { const k = x.prom + '|' + x.sup; g.has(k) ? g.get(k).push(x) : g.set(k, [x]); });
  const r = [...g.values()].map((l) => acumular(l, l[0].prom, l[0].sup));
  return r.sort((a, b) => (orden.c === 'nombre' ? a.nombre.localeCompare(b.nombre, 'es') : a[orden.c] - b[orden.c]) * orden.d || b.n - a.n || a.nombre.localeCompare(b.nombre, 'es'));
}
function periodo() { const m = meses[mes] || {}; return `Del ${corta(F.desde || m.desde)} al ${corta(F.hasta || m.hasta)}`; }
function textoFiltros() {
  const p = FILTROS.filter(([k]) => k !== 'clas' && F[k].size).map(([k, t]) => t + ': ' + (F[k].size > 3 ? F[k].size + ' elegidas' : [...F[k]].join(', ')));
  if (F.q) p.push('Búsqueda: ' + F.q); return p.join(' · ');
}
function pintarRanking() {
  if (!meses[mes]) { $('periodo').textContent = ''; $('ranking').innerHTML = ''; $('nota').textContent = ''; return; }
  const r = ranking(), t = acumular(visibles, yo.rol === 'admin' ? 'Total' : 'Total de la mesa', '');
  const angosta = innerWidth <= 760; // en el celular el % va al lado del nombre
  const orden2 = (nombre, resto, p) => nombre + (angosta ? p + resto : resto + p);
  const cab = (c, n) => `<th scope="col"${orden.c === c ? ` aria-sort="${orden.d < 0 ? 'descending' : 'ascending'}"` : ''}><button type="button" data-orden="${c}">${n}</button></th>`;
  const tr = (a, cl) => `<tr class="${cl}">` + orden2(`<th scope="row">${esc(a.nombre)}${a.sup && yo.rol === 'admin' ? `<small>${esc(a.sup)}</small>` : ''}</th>`, COLS.map(([k, n, e]) => a[k] ? `<td><button type="button" data-e="${e ?? ''}" data-p="${esc(a.sup ? a.nombre : '')}" data-s="${esc(a.sup)}" aria-label="${n} de ${esc(a.nombre)}: ${a[k]}">${num(a[k])}</button></td>` : '<td class="cero">0</td>').join(''), `<td class="pct ${semaforo(a.p)}">${pct(a.p)}</td>`) + '</tr>';
  $('periodo').innerHTML = `<b>Ranking de promotores</b><br>${periodo()}`;
  $('ranking').innerHTML = '<thead><tr>' + orden2(cab('nombre', 'Promotor'), COLS.map(([k, n]) => cab(k, n)).join(''), cab('p', '% de validación')) + '</tr></thead><tbody>' + tr(t, 'total') + r.map((a) => tr(a, '')).join('') + '</tbody>';
  $('nota').textContent = 'Se cuenta como Bees Vision: las justificadas y las visitas inválidas bajan el porcentaje.' + (t[4] ? ` Hay ${num(t[4])} ${t[4] === 1 ? 'tarea enviada' : 'tareas enviadas'} sin realizar, que también ${t[4] === 1 ? 'cuenta' : 'cuentan'} como no ${t[4] === 1 ? 'válida' : 'válidas'}.` : '');
}
$('ranking').onclick = (e) => {
  const o = e.target.closest('[data-orden]'), b = e.target.closest('[data-e]');
  if (o) { const c = o.dataset.orden; orden = orden.c === c ? { c, d: -orden.d } : { c, d: c === 'nombre' ? 1 : -1 }; pintarRanking(); $('ranking').querySelector(`[data-orden="${c}"]`).focus(); }
  if (b) abrirDetalle(b.dataset);
};

const det = { filas: [], titulo: '', sub: '', n: 0 };
function abrirDetalle({ e, p, s }) {
  mostrarDetalle(visibles.filter((x) => (e === '' || x.e === +e) && (!p || x.prom === p && x.sup === s)).reverse(), (e === '' ? 'Enviadas' : COLS[+e + 1][1]) + ' · ' + (p || 'Todos los promotores'), periodo(), e, !p);
}
function mostrarDetalle(lista, titulo, sub, e, todos) { // todos: muestra el promotor de cada tarea
  det.filas = lista; det.titulo = titulo; det.e = e; det.todos = todos; det.liga = !!todos && e === '' && titulo.startsWith('Inválidas');
  det.sub = `${num(det.filas.length)} ${det.filas.length === 1 ? 'tarea' : 'tareas'} · ${sub}`;
  $('d-titulo').textContent = det.titulo; $('d-sub').textContent = det.sub; $('d-lista').innerHTML = ''; det.n = 0; masDetalle();
  $('detalle').showModal(); $('d-lista').scrollTop = 0;
}
function masDetalle() {
  const l = det.filas.slice(det.n, det.n += 60);
  $('d-lista').querySelector('.mas')?.remove();
  $('d-lista').insertAdjacentHTML('beforeend', l.map((x) => `<div class="item">${x.foto ? foto(x, true) : ''}<div><h3>${esc(cliente(x))}</h3><p>${esc([x.dom, x.loc].filter(Boolean).join(', '))}</p><p class="tarea">${esc(x.det)}</p><p>${larga(x.f)} · ${esc(x.vari)}${det.todos ? ' · ' + esc(x.prom) : ''}${det.e === '' ? ` · <span class="est e${x.e}">${ESTADOS[x.e]}</span>` : ''}${x.mot ? ` · <span class="est e2">${esc(x.mot)}</span>` : ''}</p></div></div>`).join('')
    + (det.n < det.filas.length ? `<button type="button" class="sec mas">Ver más (quedan ${num(det.filas.length - det.n)})</button>` : ''));
}
$('d-lista').onclick = (e) => { if (e.target.closest('.mas')) masDetalle(); };
$('detalle').onclose = () => { $('d-lista').querySelectorAll('img').forEach((i) => i.removeAttribute('src')); };

// ---------- Liga de Ejecución ----------
// Puntos = suma de (validadas ÷ enviadas × lo que vale cada variable). Una variable sin tareas suma 0. Semáforo de Trade Emcala: 80 y 60.
const CANALES = ['kt', 'pm', 'bv', 'on'];
let canal = 'kt', mesaSel = ''; // mesaSel: la mesa elegida para filtrar los promotores
const puntos = (v) => v.toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const semLiga = (v) => Math.round(v) >= 80 ? 'verde' : Math.round(v) >= 60 ? 'amarillo' : 'rojo';
const parteLiga = () => (meses[mes]?.liga || {})[canal === 'on' ? 'on' : 'bv'];
function ligaDe(nombre, mesa, listas) {
  const R = yo.reglas[canal].v, v = R.map((r, i) => listas.reduce((s, l) => [s[0] + l[i][0], s[1] + l[i][1], l[i][2] ? s[2].concat(l[i][2]) : s[2]], [0, 0, []]));
  return { nombre, mesa, v, p: R.reduce((s, r, i) => s + (v[i][0] ? v[i][1] / v[i][0] * r[1] : 0), 0) };
}
function tablasLiga() {
  const D = parteLiga()?.d[canal] || {}, orden = (a, b) => b.p - a.p || a.nombre.localeCompare(b.nombre, 'es');
  const mesas = Object.keys(D).filter(Boolean).map((m) => ligaDe(m, '', Object.values(D[m]))).sort(orden);
  if (yo.rol === 'admin' && mesas.length) mesas.unshift(ligaDe('Emcala', '', Object.values(D).flatMap(Object.values)));
  const sel = D[mesaSel] ? mesaSel : '', proms = Object.keys(D).filter((m) => m && (!sel || m === sel)).flatMap((m) => Object.keys(D[m]).map((p) => ligaDe(p, m, [D[m][p]]))).sort(orden);
  return { mesas, proms, sel, total: sel ? mesas.find((a) => a.nombre === sel) : mesas[0] };
}
function pintarLiga() {
  const L = parteLiga(), { mesas, proms, sel, total } = tablasLiga();
  $('canales').innerHTML = CANALES.map((c) => `<button type="button" data-canal="${c}" aria-pressed="${c === canal}">${esc(yo.reglas[c].t)}</button>`).join('');
  $('l-corte').innerHTML = `<b>Liga ${esc(yo.reglas[canal].t)}</b>` + (L ? '<br>Datos al ' + corta(L.corte) : '');
  $('l-captura').hidden = !mesas.length;
  const falta = canal === 'on' ? 'la plana de BEES Force' : 'la PI del Programa de Mercado';
  const tabla = (t, l) => `<div class="desliza"><table><thead><tr><th scope="col">${t}</th><th scope="col">Puntos</th></tr></thead><tbody>${l.map((a) => `<tr class="${a.nombre === 'Emcala' ? 'total' : ''}${t === 'Mesa' && (a.nombre === sel || !sel && a.nombre === 'Emcala') && mesas.length > 1 ? ' elegida' : ''}"><th scope="row">${t === 'Mesa' && mesas.length > 1 ? `<button type="button" class="l-mesa" data-filtro="${a.nombre === 'Emcala' ? '' : esc(a.nombre)}" aria-pressed="${a.nombre === sel}">${esc(a.nombre)}</button>` : esc(a.nombre)}${a.mesa && yo.rol === 'admin' && !sel ? `<small>${esc(a.mesa)}</small>` : ''}</th><td><button type="button" data-liga="${esc(a.nombre)}" data-mesa="${esc(a.mesa)}" class="${semLiga(a.p)}" aria-label="${esc(a.nombre)}: ${puntos(a.p)} puntos. Ver por variable">${puntos(a.p)}</button></td></tr>`).join('')}</tbody></table></div>`;
  $('l-tablas').innerHTML = mesas.length ? tabla('Mesa', mesas) + tabla('Promotor', proms)
    : `<p class="vacio">${!L && meses[mes] && yo.rol === 'admin' ? `Falta cargar ${falta} de ${esc(nombreMes(mes))}. Tocá tu nombre, arriba a la derecha, y después «Cargar datos».` : 'Todavía no hay resultados de este canal.'}</p>`;
  $('l-vars').innerHTML = total ? `<h2>Variables · ${esc(total.nombre)}</h2>` + tablaVars(total) : '';
  $('l-nota').textContent = mesas.length ? (mesas.length > 1 ? 'Tocá el nombre de una mesa para ver solo sus promotores y sus variables. ' : '') + 'Tocá un puntaje para ver de qué variables sale. Las variables sin tareas suman 0.' : '';
}
$('canales').onclick = (e) => { const b = e.target.closest('[data-canal]'); if (b) { canal = b.dataset.canal; pintarLiga(); $('canales').querySelector(`[data-canal="${canal}"]`).focus(); } };
// Una variable por fila: enviadas, validadas, % de validación y los puntos que aporta.
function tablaVars(a) {
  const R = yo.reglas[canal].v, n = (x) => x.toLocaleString('es-AR', { maximumFractionDigits: 1 });
  return `<div class="desliza"><table class="l-detalle l-vars"><thead><tr><th scope="col">Variable</th><th scope="col">Enviadas</th><th scope="col">Validadas</th><th scope="col">Inválidas</th><th scope="col">%<span class="largo"> de validación</span></th><th scope="col">Puntos</th></tr></thead><tbody>${R.map((r, i) => {
    const [e, v, ids] = a.v[i], inv = canal === 'on' ? Math.round(e - v) : ids.length; return `<tr><th scope="row">${esc(r[0])}<small>vale ${r[1]}</small></th>` + (e ? `<td>${n(e)}</td><td>${n(v)}</td><td>${inv && canal !== 'on' ? `<button type="button" class="l-inv" data-inv="${i}" aria-label="Ver las ${inv} tareas no válidas de ${esc(r[0])}">${n(inv)}</button>` : n(inv)}</td><td class="${semLiga(v / e * 100)}"><b>${(v / e * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 })} %</b></td><td>${puntos(v / e * r[1])}</td>` : '<td class="cero">0</td><td class="cero">0</td><td class="cero">0</td><td class="cero">Sin tareas</td><td class="cero">0</td>') + '</tr>'; }).join('')}</tbody></table></div><p class="nota">${canal === 'on' ? 'ON REG sale de la plana de BEES Force, que no trae las tareas una por una: las inválidas se ven en la plana.' : 'Tocá las inválidas para ver la lista de tareas con su foto. Incluyen las justificadas, las visitas inválidas y las sin realizar.'}${canal === 'pm' ? ' En los adheridos se cuentan clientes de la PI, no tareas (1 si está negociado y cumplió todo, y medio si cumplió una parte); sus inválidas son las tareas del PM que no se validaron.' : ''}</p>`;
}
$('l-vars').onclick = (e) => {
  const b = e.target.closest('[data-inv]'); if (!b) return;
  const { total } = tablasLiga(), i = +b.dataset.inv, ids = new Set(total.v[i][2]);
  mostrarDetalle(filas.filter((x) => ids.has(x.id)).sort((a, b) => a.e - b.e || (a.f < b.f ? 1 : a.f > b.f ? -1 : 0)), // primero las inválidas (con foto), después justificadas, visitas inválidas y sin realizar
     'Inválidas · ' + yo.reglas[canal].v[i][0] + ' · ' + total.nombre, `Liga ${yo.reglas[canal].t} · ${nombreMes(mes)}`, '', true);
};
$('l-tablas').onclick = (e) => {
  const f = e.target.closest('[data-filtro]'); if (f) { mesaSel = mesaSel === f.dataset.filtro ? '' : f.dataset.filtro; pintarLiga(); $('l-tablas').querySelector(`[data-filtro="${CSS.escape(mesaSel)}"]`)?.focus(); return; }
  const b = e.target.closest('[data-liga]'); if (!b) return;
  const T = tablasLiga(), a = (b.dataset.mesa ? T.proms : T.mesas).find((x) => x.nombre === b.dataset.liga && x.mesa === b.dataset.mesa), R = yo.reglas[canal].v;
  dialogo(a.nombre, `<p>Liga ${esc(yo.reglas[canal].t)}: <b class="${semLiga(a.p)}">${puntos(a.p)} puntos</b></p><div class="desliza"><table class="l-detalle"><thead><tr><th scope="col">Variable</th><th scope="col">Validadas</th><th scope="col">Puntos</th></tr></thead><tbody>${R.map((r, i) => {
    const [n, v] = a.v[i]; return `<tr><th scope="row">${esc(r[0])}<small>vale ${r[1]}</small></th>` + (n ? `<td>${v.toLocaleString('es-AR')} de ${num(n)}</td><td class="${semLiga(v / n * 100)}"><b>${puntos(v / n * r[1])}</b></td>` : '<td class="cero">Sin tareas</td><td class="cero">0</td>') + '</tr>'; }).join('')}</tbody></table></div>${canal === 'pm' ? '<p class="nota">En los adheridos se cuentan clientes de la PI: 1 si está negociado y cumplió todo, y medio si cumplió una parte.</p>' : ''}`);
};

// ---------- Capturas ----------
function dibujar(titulo, subs, cols, datos) { // cols: [título, ancho, izquierda]; datos: [[texto, color, negrita]]
  const E = 2, M = 24, c = document.createElement('canvas'), g = c.getContext('2d'), W = cols.reduce((s, x) => s + x[1], 0) + M * 2, letra = (b, t) => { g.font = (b ? '600 ' : '') + t + 'px "Segoe UI",Roboto,Arial,sans-serif'; };
  const partir = (t, w) => { const l = ['']; String(t).split(' ').forEach((p) => { const j = (l[l.length - 1] + ' ' + p).trim(); g.measureText(j).width <= w ? l[l.length - 1] = j : l.push(p); }); return l; };
  letra(false, 15); const sub = subs.filter(Boolean).flatMap((s) => partir(s, W - M * 2));
  const fs = datos.map((f) => f.map((x, i) => { letra(x[2], 15); return partir(x[0], cols[i][1] - 16); })), alto = fs.map((f) => Math.max(...f.map((l) => l.length)) * 20 + 14);
  const y0 = 62 + sub.length * 22, H = y0 + 40 + alto.reduce((s, x) => s + x, 0) + M; c.width = W * E; c.height = H * E; g.scale(E, E); g.textBaseline = 'middle';
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.fillStyle = '#12355B'; letra(true, 22); g.fillText(titulo, M, 34);
  letra(false, 15); g.fillStyle = '#566372'; sub.forEach((s, i) => g.fillText(s, M, 62 + i * 22));
  const celda = (ls, i, x, y, h) => { g.textAlign = cols[i][2] ? 'left' : 'right'; ls.forEach((t, k) => g.fillText(t, cols[i][2] ? x + 8 : x + cols[i][1] - 8, y + h / 2 + (k - (ls.length - 1) / 2) * 20)); };
  g.fillStyle = '#12355B'; g.fillRect(M, y0, W - M * 2, 40); g.fillStyle = '#fff'; letra(true, 14); let x = M; cols.forEach((k, i) => { celda([k[0]], i, x, y0, 40); x += k[1]; });
  let y = y0 + 40; datos.forEach((f, n) => { if (n % 2) { g.fillStyle = '#F3F6F9'; g.fillRect(M, y, W - M * 2, alto[n]); } x = M; f.forEach((d, i) => { g.fillStyle = d[1] || '#16202B'; letra(d[2], 15); celda(fs[n][i], i, x, y, alto[n]); x += cols[i][1]; }); y += alto[n]; });
  return c;
}
async function copiar(lienzo, nombre) {
  const png = new Promise((ok) => lienzo.toBlob(ok, 'image/png'));
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]); avisito('Captura copiada. Pegala con Ctrl + V.'); }
  catch { bajar(await png, nombre + '.png'); avisito('El navegador no dejó copiar, así que se descargó la imagen.'); }
}
function bajar(blob, nombre) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); }
const COLOR = { verde: '#1B6B3A', amarillo: '#8A5A00', rojo: '#B3261E', '': '#16202B' };
function lienzoRanking() {
  const f = (a, b) => [[a.nombre, '', true], ...COLS.map(([k]) => [num(a[k]), '', b]), [pct(a.p), COLOR[semaforo(a.p)], true]];
  return dibujar('Ranking de promotores', [periodo() + ' · ' + nombreMes(mes), textoFiltros()], [['Promotor', 230, true], ['Enviadas', 100], ['Válidas', 100], ['Inválidas', 100], ['Justificadas', 115], ['Visitas inválidas', 145], ['% de validación', 140]], [f(acumular(visibles, 'Total'), true), ...ranking().map((a) => f(a))]);
}
function lienzoDetalle() {
  const mot = det.filas.some((x) => x.mot), todos = det.todos;
  return dibujar(det.titulo, [det.sub, det.liga ? '' : textoFiltros()], [['Fecha', 70, true], ...(todos ? [['Promotor', 170, true]] : []), ['Cliente', 230, true], ['Domicilio', 200, true], ['Tarea', 420, true], ...(mot ? [['Motivo', 200, true]] : []), ...(det.e === '' ? [['Estado', 130, true]] : [])],
    det.filas.map((x) => [[corta(x.f)], ...(todos ? [[x.prom]] : []), [cliente(x), '', true], [x.dom], [x.det], ...(mot ? [[x.mot]] : []), ...(det.e === '' ? [[ESTADOS[x.e]]] : [])]));
}
function lienzoLiga() {
  const { mesas: todas, proms, sel, total } = tablasLiga(), mesas = sel ? todas.filter((a) => a.nombre === sel) : todas, f = (a) => [[a.nombre, '', true], [a.mesa], [puntos(a.p), COLOR[semLiga(a.p)], true]];
  const a = dibujar('Liga ' + yo.reglas[canal].t + (sel ? ' · ' + sel : ''), ['Datos al ' + corta(parteLiga().corte) + ' · ' + nombreMes(mes)], [['Mesa y promotor', 260, true], ['Supervisor', 220, true], ['Puntos', 90]], [...mesas.map((a) => { const x = f(a); x[1] = [a.nombre === 'Emcala' ? '' : 'Total de la mesa']; return x; }), ...proms.map(f)]);
  const R = yo.reglas[canal].v, n = (x) => x.toLocaleString('es-AR', { maximumFractionDigits: 1 });
  const vars = dibujar('Variables · ' + total.nombre, [], [['Variable', 300, true], ['Enviadas', 100], ['Validadas', 100], ['% de validación', 140], ['Puntos', 90]], R.map((r, i) => {
    const [e, v] = total.v[i]; return [[r[0] + ' (vale ' + r[1] + ')', '', true], [n(e)], [n(v)], e ? [n(v / e * 100) + ' %', COLOR[semLiga(v / e * 100)], true] : ['Sin tareas'], [e ? puntos(v / e * r[1]) : '0']]; }));
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = Math.max(a.width, vars.width); c.height = a.height + vars.height;
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(a, 0, 0); g.drawImage(vars, 0, a.height); return c;
}
$('l-captura').onclick = () => copiar(lienzoLiga(), 'Liga ' + yo.reglas[canal].t + ' ' + parteLiga().corte);
$('captura').onclick = () => { if (visibles.length) copiar(lienzoRanking(), 'Ranking de promotores ' + meses[mes].hasta); else avisito('No hay tareas con estos filtros.'); };
$('d-captura').onclick = () => { if (det.filas.length > 100) avisito('Son ' + num(det.filas.length) + ' tareas y no entran en una imagen. Filtrá hasta dejar 100 o menos.'); else copiar(lienzoDetalle(), det.titulo.replace(/[^\p{L}\d ]+/gu, '')); };

// ---------- Avisos, menú y carga ----------
function avisar(t) { $('aviso').hidden = !t; $('aviso').textContent = t; }
let reloj;
function avisito(t) { const x = $('toast'); x.textContent = t; if (x.matches(':popover-open')) x.hidePopover(); x.showPopover(); clearTimeout(reloj); reloj = setTimeout(() => x.hidePopover(), 4500); }
function abrirMenu(si) { $('menu').hidden = !si; $('menu-boton').setAttribute('aria-expanded', si); }
$('menu-boton').onclick = () => abrirMenu($('menu').hidden);
$('menu').onclick = (e) => { const a = e.target.dataset.menu; if (!a) return; abrirMenu(false); ({ cargar: dialogoCargar, usuarios: dialogoUsuarios, salir })[a](); };
$('mes').onchange = async (e) => { mes = e.target.value; $('q').value = ''; $('espera').hidden = false; $('app').hidden = true; try { await abrirMes(); } catch (x) { if (!x.message) return; avisar(x.message); } $('espera').hidden = true; $('app').hidden = false; pintar(); };
async function salir() { await enviarMarcas(); pedir('salir').catch(() => {}); local.set('sesion', null); await copia.borrar(); yo = null; filas = visibles = det.filas = []; mes = ''; vista = 'fotos'; $('q').value = ''; ['galeria', 'ranking', 'd-lista', 'v-datos', 'selectores', 'g-cuerpo', 'l-tablas'].forEach((i) => { $(i).innerHTML = ''; }); mostrarIngreso(); }
function dialogo(titulo, html) { $('g-titulo').textContent = titulo; $('g-cuerpo').innerHTML = html; if (!$('dialogo').open) $('dialogo').showModal(); return $('g-cuerpo'); }
const traer = (archivo) => new Promise((ok, mal) => { const s = document.createElement('script'); s.src = archivo + '?v=' + VERSION; s.onload = ok; s.onerror = () => mal(new Error('No se pudo abrir esa parte de la app. Revisá la conexión.')); document.head.append(s); });

function dialogoCargar() {
  const m = meses[mes];
  const c = dialogo('Cargar datos', `<p>Elegí uno o varios archivos. La app los reconoce sola y reemplaza a los que estaban.</p><dl class="archivos">${[['Base de Bees Vision', m && 'al ' + corta(m.hasta), 'Fotos, indicadores y Liga'], ['PI del Programa de Mercado', m?.pi && num(m.pi.n) + ' clientes', mes ? 'Liga. Se guarda para ' + nombreMes(mes) : 'Liga. Cargá antes la base'], ['Plana de BEES Force (.csv)', m?.liga?.on && 'al ' + corta(m.liga.on.corte), 'Liga ON REG'], ['Maestro de clientes', yo.maestro && 'del ' + corta(yo.maestro.fecha), 'Nombres y domicilios']].map(([t, v, p]) => `<div><dt>${t}<small>${esc(p)}</small></dt><dd class="${v ? '' : 'falta'}">${esc(v || 'Falta')}</dd></div>`).join('')}</dl><label class="soltar">Elegir archivos o arrastrarlos acá<input type="file" accept=".xlsx,.csv" multiple></label><p id="c-estado" role="status"></p>`);
  const z = c.querySelector('.soltar'), i = c.querySelector('input');
  i.onchange = () => cargar([...i.files]);
  z.ondragover = (e) => { e.preventDefault(); z.classList.add('encima'); }; z.ondragleave = () => z.classList.remove('encima');
  z.ondrop = (e) => { e.preventDefault(); z.classList.remove('encima'); cargar([...e.dataTransfer.files]); };
}
async function cargar(archivos) {
  const di = (t, mal) => { const e = $('c-estado'); e.textContent = t; e.className = mal ? 'error' : ''; };
  try {
    if (typeof Lectura === 'undefined') await traer('lectura.js');
    di('Leyendo…'); const l = []; for (const a of archivos) l.push([a, await Lectura.reconocer(a)]);
    const turno = ['maestro', 'base', 'pi', 'plana']; l.sort((a, b) => turno.indexOf(a[1].tipo) - turno.indexOf(b[1].tipo));
    const hecho = [], rehacer = new Set(); let clientes = null;
    const dia = (a) => { const f = new Date(a.lastModified); return new Date(f - f.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
    const guardar = async (a, datos, que) => { const r = await pedir(a, datos); if (!r.ok) throw new Error('No se pudo guardar ' + que + '.'); yo = { ...yo, ...r }; meses = r.meses; };
    for (const [a, x] of l) {
      if (x.tipo === 'maestro') {
        di('Leyendo el maestro. Puede tardar unos segundos…'); const m = await Lectura.maestro(x); clientes = m.clientes; di('Guardando el maestro…');
        await guardar('subirMaestro', { clientes: JSON.stringify(m.clientes), n: m.n, fecha: dia(a) }, 'el maestro'); hecho.push('Maestro: ' + num(m.n) + ' clientes.');
      } else if (x.tipo === 'pi') {
        if (!mes) throw new Error('Primero cargá la base de Bees Vision del mes.');
        di('Leyendo la PI…'); const m = await Lectura.pi(x); await guardar('subirPi', { mes, pi: JSON.stringify(m.clientes), n: m.n, fecha: dia(a) }, 'la PI');
        rehacer.add(mes); hecho.push(`PI de ${nombreMes(mes)}: ${num(m.n)} clientes.`);
      } else if (x.tipo === 'plana') {
        di('Leyendo la plana. Puede tardar unos segundos…'); const m = await Lectura.plana(x, mesaDe, yo.reglas), ya = meses[m.mes]?.liga?.on;
        if (!meses[m.mes]) throw new Error(`Primero cargá la base de Bees Vision de ${nombreMes(m.mes)}.`);
        if (ya && ya.corte > m.corte && !confirm(`La plana que está cargada llega al ${corta(ya.corte)} y esta llega al ${corta(m.corte)}. ¿La reemplazo igual?`)) continue;
        await guardar('subirLiga', { mes: m.mes, parte: 'on', corte: m.corte, d: m.d }, 'la plana'); hecho.push(`Plana de ${nombreMes(m.mes)}: ${num(m.n)} tareas de ON, al ${corta(m.corte)}.`);
      } else {
        clientes ||= (await pedir('maestro')).clientes;
        di('Leyendo la base…'); const ms = await Lectura.base(x, clientes, mesaDe);
        for (const [k, M] of Object.entries(ms)) {
          const ya = meses[k]; if (ya && ya.hasta > M.hasta && !confirm(`La base de ${nombreMes(k)} que está cargada llega al ${corta(ya.hasta)} y esta llega al ${corta(M.hasta)}. ¿La reemplazo igual?`)) continue;
          di('Guardando ' + nombreMes(k) + '…'); await guardar('subir', { mes: k, desde: M.desde, hasta: M.hasta, filas: M.filas, paquetes: M.paquetes }, 'la base'); mes = k; rehacer.add(k);
          hecho.push(`${nombreMes(k)}: ${num(M.filas)} tareas, del ${corta(M.desde)} al ${corta(M.hasta)}.` + (M.sinMaestro.length ? ` ${num(M.sinMaestro.length)} clientes no están en el maestro y salen sin nombre ni domicilio.` : ''));
        }
      }
    }
    const elegido = mes;
    for (const k of rehacer) if (meses[k].pi) { // la Liga se calcula acá, con todas las mesas, y se guarda el resultado
      di('Calculando la Liga de ' + nombreMes(k) + '…'); mes = k; await abrirMes(); clientes ||= (await pedir('maestro')).clientes;
      await guardar('subirLiga', { mes: k, parte: 'bv', corte: meses[k].hasta, d: Lectura.liga(filas, (await pedir('pi', { mes: k })).pi, clientes, yo.reglas) }, 'la Liga');
    }
    mes = elegido; await entrar(yo); dialogoCargar(); di(hecho.length ? 'Listo. ' + hecho.join(' ') : 'No se cambió nada.');
  } catch (x) { if (x.message) di(x.message, true); }
}
async function dialogoUsuarios() {
  const c = dialogo('Usuarios', '<p>Buscando…</p>');
  const ver = (l) => {
    c.innerHTML = l.map((u) => `<div class="us"><div><b>${esc(u.nom)}</b> (${esc(u.u)})<small>${u.listo ? 'Ya creó su contraseña' : 'Falta que cree su contraseña'}</small></div>${u.listo ? (u.u === yo.u ? '' : `<button type="button" class="sec" data-blanquear="${u.u}">Blanquear</button>`) : `<button type="button" class="sec" data-link="${esc(u.link)}">Copiar link</button>`}</div>`).join('') + '<p class="nota">El link sirve una sola vez, para crear la contraseña. Mandáselo a cada uno por privado.</p>';
    c.onclick = async (e) => {
      const d = e.target.dataset;
      if (d.link) { try { await navigator.clipboard.writeText(d.link); avisito('Link copiado.'); } catch { prompt('Copiá el link:', d.link); } }
      if (d.blanquear && confirm('¿Blanquear la contraseña de ' + d.blanquear + '? Va a tener que crear una nueva con otro link.')) try { ver((await pedir('blanquear', { u: d.blanquear })).usuarios); } catch (x) { avisito(x.message); }
    };
  };
  try { ver((await pedir('usuarios')).usuarios); } catch (x) { c.innerHTML = `<p class="error">${esc(x.message)}</p>`; }
}
$('reclamo').onclick = async () => {
  const l = filas.filter((x) => x.e === 1 && clase(x) === 'R'), hoy = new Date(), iso = new Date(hoy - hoy.getTimezoneOffset() * 6e4).toISOString();
  const M = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];
  const c = dialogo('Descargar reclamo', `<p>${num(l.length)} ${l.length === 1 ? 'foto marcada' : 'fotos marcadas'} para reclamar en ${nombreMes(mes)}.</p><form><div class="campos"><label>Mes de carga<select name="mes">${M.map((m, i) => `<option${i === +mes.slice(5) - 1 ? ' selected' : ''}>${m}</option>`).join('')}</select></label><label>Fecha de carga<input type="date" name="fecha" required value="${iso.slice(0, 10)}"></label></div><button class="pri">Descargar Excel</button></form>`);
  c.querySelector('form').onsubmit = async (e) => {
    e.preventDefault(); const f = new FormData(e.target);
    try {
      if (typeof libroReclamo === 'undefined') await traer('reclamo.js');
      bajar(new Blob([libroReclamo(l, { mes: f.get('mes'), fechaCarga: f.get('fecha'), referente: yo.referente })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `Reclamos_Fotos_${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}_${iso.slice(11, 16).replace(':', '-')}.xlsx`);
      $('dialogo').close();
    } catch (x) { avisito(x.message); }
  };
};

matchMedia('(max-width:760px)').addEventListener('change', () => { if (yo && vista === 'indicadores') pintarRanking(); });

// ---------- Arranque ----------
(async () => {
  const inv = location.hash.slice(1);
  try {
    if (/^[a-z]+-\w+$/.test(inv)) { const r = await pedir('crear', { inv }); return r.ok ? mostrarIngreso('', { inv, u: r.u, nom: r.nom }) : mostrarIngreso(r.error === 'ya' ? 'Ese link ya se usó. Entrá con tu usuario y contraseña.' : 'El link no sirve. Pedile uno nuevo a Nacho.'); }
    if (!local.get('sesion')) return mostrarIngreso();
    const r = await pedir('ver'); await entrar(r); enviarMarcas();
  } catch (x) { if (x.message) { $('espera').hidden = false; $('espera').textContent = x.message; } }
})();
