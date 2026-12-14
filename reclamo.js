// Excel de reclamos para Quilmes: mismo formato que el de Trade Emcala (copiado de src/js/xlsx-reclamo.js).
'use strict';
const ENCABEZADOS_RECLAMO = ['MES DE CARGA', 'FECHA DE CARGA', 'FECHA EJECUCION', 'POC ID', 'DETALLE TAREA', 'IMAGEN', 'ID Tarea',
    'REFERENTE DE CARGA INFORMACION', '.', 'CHEQUEO POC ID', 'DISTRIBUIDOR', 'SUBREGION', 'REGION', 'COMENTARIO'];
function serialExcelDesdeISO(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    return m ? Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000) + 25569 : null;
}
// ---------- Generador XLSX mínimo con estilos (sin librerías) ----------
// Copia la estructura de "ejemplo template.xlsx": mismos fonts, fills, borde y formatos (numFmt 14 = fecha
// corta, que Excel y openpyxl muestran como mm-dd-yy; numFmt 1 = "0"), mismos índices de estilo por celda.
function xmlEsc(v) {
    return String(v === null || v === undefined ? '' : v)
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const XLSX_ESTILOS_RECLAMO = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
    + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    + '<fonts count="4">'
    + '<font><sz val="11"/><color rgb="FF000000"/><name val="Aptos Narrow"/><family val="2"/></font>'
    + '<font><b/><sz val="9"/><color rgb="FF000000"/><name val="Calibri"/><family val="2"/></font>'
    + '<font><sz val="11"/><color rgb="FF000000"/><name val="Aptos Narrow"/><family val="2"/></font>'
    + '<font><sz val="10"/><color rgb="FF000000"/><name val="Calibri"/><family val="2"/></font>'
    + '</fonts>'
    + '<fills count="7">'
    + '<fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
    + ['FFD0CECE', 'FF8ED973', 'FFFFFF00', 'FF000000', 'FFFFF097'].map(c =>
        `<fill><patternFill patternType="solid"><fgColor rgb="${c}"/><bgColor rgb="FF000000"/></patternFill></fill>`).join('')
    + '</fills>'
    + '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>'
    + '<border><left style="thin"><color indexed="64"/></left><right style="thin"><color indexed="64"/></right><top style="thin"><color indexed="64"/></top><bottom/><diagonal/></border></borders>'
    + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    + '<cellXfs count="14">'
    + '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
    // 1-7: encabezados (1 gris centrado, 2 verde centrado, 3 verde, 4 amarillo, 5 gris, 6 negro, 7 amarillo claro con borde)
    + '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>'
    + '<xf numFmtId="0" fontId="1" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>'
    + '<xf numFmtId="0" fontId="1" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>'
    + '<xf numFmtId="0" fontId="1" fillId="4" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>'
    + '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>'
    + '<xf numFmtId="0" fontId="1" fillId="5" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>'
    + '<xf numFmtId="0" fontId="1" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>'
    // 8 texto, 9 fecha, 10 fecha centrada, 11 (no se usa, como en el modelo), 12 Calibri 10 centrado vertical, 13 número "0"
    + '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
    + '<xf numFmtId="14" fontId="2" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>'
    + '<xf numFmtId="14" fontId="2" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyAlignment="1"><alignment horizontal="center"/></xf>'
    + '<xf numFmtId="11" fontId="2" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>'
    + '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>'
    + '<xf numFmtId="1" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
    + '</cellXfs>'
    + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
    + '<dxfs count="0"/><tableStyles count="0" defaultTableStyle="TableStyleMedium2" defaultPivotStyle="PivotStyleLight16"/>'
    + '</styleSheet>';
// Estilo de cada encabezado (A-N) y de cada celda de datos (A-N), igual que el modelo
const ESTILO_ENCABEZADO_RECLAMO = [1, 1, 2, 2, 3, 3, 4, 5, 6, 7, 7, 7, 7, 7];
const ESTILO_DATO_RECLAMO = [8, 9, 10, 13, 8, 8, 8, 12, 12, 13, 12, 12, 12, 12];
const COLUMNAS_LETRAS = 'ABCDEFGHIJKLMN';

// Devuelve un Uint8Array con el .xlsx del reclamo
function libroReclamo(filas, datos) {
    const compartidas = [];
    const indice = new Map();
    const str = (s) => {
        const k = String(s);
        if (!indice.has(k)) { indice.set(k, compartidas.length); compartidas.push(k); }
        return indice.get(k);
    };
    const celdaTexto = (ref, s, v) => `<c r="${ref}" s="${s}" t="s"><v>${str(v)}</v></c>`;
    const celdaNumero = (ref, s, n) => `<c r="${ref}" s="${s}"><v>${n}</v></c>`;
    const celdaVacia = (ref, s) => `<c r="${ref}" s="${s}"/>`;
    const valorOVacio = (ref, s, v) => (v === null || v === undefined || v === '') ? celdaVacia(ref, s) : celdaTexto(ref, s, v);
    // POC ID como número entero si se puede (formato "0"); si no, como texto
    const pocCelda = (ref, s, v) => {
        const t = String(v === null || v === undefined ? '' : v).trim();
        if (/^\d{1,15}$/.test(t)) return celdaNumero(ref, s, String(parseInt(t, 10)));
        return t ? celdaTexto(ref, s, t) : celdaVacia(ref, s);
    };

    const serialCarga = serialExcelDesdeISO(datos.fechaCarga);
    const partes = [];
    partes.push('<row r="1" spans="1:14" ht="36" customHeight="1">'
        + ENCABEZADOS_RECLAMO.map((h, i) => celdaTexto(COLUMNAS_LETRAS[i] + '1', ESTILO_ENCABEZADO_RECLAMO[i], h)).join('') + '</row>');
    filas.forEach((r, j) => {
        const n = j + 2;
        const ref = (i) => COLUMNAS_LETRAS[i] + n;
        const st = ESTILO_DATO_RECLAMO;
        const serialEjec = serialExcelDesdeISO(r.f);
        const poc = r.poc;
        partes.push(`<row r="${n}" spans="1:14">`
            + celdaTexto(ref(0), st[0], datos.mes)
            + (serialCarga ? celdaNumero(ref(1), st[1], serialCarga) : celdaVacia(ref(1), st[1]))
            + (serialEjec ? celdaNumero(ref(2), st[2], serialEjec) : valorOVacio(ref(2), st[2], r.f))
            + pocCelda(ref(3), st[3], poc)
            + valorOVacio(ref(4), st[4], r.det)
            + valorOVacio(ref(5), st[5], r.foto)
            + valorOVacio(ref(6), st[6], r.id)
            + valorOVacio(ref(7), st[7], datos.referente)
            + celdaVacia(ref(8), st[8])
            + pocCelda(ref(9), st[9], poc)
            + valorOVacio(ref(10), st[10], 'Emcala')
            + valorOVacio(ref(11), st[11], 'GBA NORTE')
            + valorOVacio(ref(12), st[12], 'GBA')
            + celdaVacia(ref(13), st[13])
            + '</row>');
    });
    const ultima = filas.length + 1;
    const hoja = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        + `<dimension ref="A1:N${ultima}"/>`
        + '<sheetViews><sheetView tabSelected="1" workbookViewId="0"/></sheetViews>'
        + '<sheetFormatPr baseColWidth="10" defaultRowHeight="14.4"/>'
        + '<cols><col min="4" max="4" width="15" customWidth="1"/><col min="10" max="10" width="15" customWidth="1"/></cols>'
        + '<sheetData>' + partes.join('') + '</sheetData>'
        + '<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>'
        + '</worksheet>';
    const sst = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        + `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${compartidas.length}" uniqueCount="${compartidas.length}">`
        + compartidas.map(s => `<si><t xml:space="preserve">${xmlEsc(s)}</t></si>`).join('') + '</sst>';
    const archivos = [
        ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            + '<Default Extension="xml" ContentType="application/xml"/>'
            + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            + '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
            + '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>'
            + '</Types>'],
        ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
            + '</Relationships>'],
        ['xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
            + '<bookViews><workbookView/></bookViews>'
            + '<sheets><sheet name="Hoja1" sheetId="1" r:id="rId1"/></sheets></workbook>'],
        ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
            + '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
            + '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>'
            + '</Relationships>'],
        ['xl/worksheets/sheet1.xml', hoja],
        ['xl/styles.xml', XLSX_ESTILOS_RECLAMO],
        ['xl/sharedStrings.xml', sst]
    ];
    return zipSinCompresion(archivos);
}

// ZIP con método STORE (sin compresión) y CRC32 propio
let tablaCRC32 = null;
function crc32(bytes) {
    if (!tablaCRC32) {
        tablaCRC32 = new Uint32Array(256);
        for (let n = 0; n < 256; n++) {
            let c = n;
            for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
            tablaCRC32[n] = c >>> 0;
        }
    }
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) crc = tablaCRC32[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
}

function zipSinCompresion(archivos) {
    const enc = new TextEncoder();
    const d = new Date();
    const horaDos = ((d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2)) & 0xFFFF;
    const fechaDos = (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xFFFF;
    const locales = [];
    const centrales = [];
    let offset = 0;
    archivos.forEach(([nombre, contenido]) => {
        const nb = enc.encode(nombre);
        const datos = enc.encode(contenido);
        const crc = crc32(datos);
        const lh = new DataView(new ArrayBuffer(30));
        lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0, true); lh.setUint16(8, 0, true);
        lh.setUint16(10, horaDos, true); lh.setUint16(12, fechaDos, true); lh.setUint32(14, crc, true);
        lh.setUint32(18, datos.length, true); lh.setUint32(22, datos.length, true);
        lh.setUint16(26, nb.length, true); lh.setUint16(28, 0, true);
        const ch = new DataView(new ArrayBuffer(46));
        ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0, true);
        ch.setUint16(10, 0, true); ch.setUint16(12, horaDos, true); ch.setUint16(14, fechaDos, true); ch.setUint32(16, crc, true);
        ch.setUint32(20, datos.length, true); ch.setUint32(24, datos.length, true); ch.setUint16(28, nb.length, true);
        ch.setUint16(30, 0, true); ch.setUint16(32, 0, true); ch.setUint16(34, 0, true); ch.setUint16(36, 0, true);
        ch.setUint32(38, 0, true); ch.setUint32(42, offset, true);
        locales.push(new Uint8Array(lh.buffer), nb, datos);
        centrales.push(new Uint8Array(ch.buffer), nb);
        offset += 30 + nb.length + datos.length;
    });
    const tamCentral = centrales.reduce((s, b) => s + b.length, 0);
    const fin = new DataView(new ArrayBuffer(22));
    fin.setUint32(0, 0x06054b50, true); fin.setUint16(4, 0, true); fin.setUint16(6, 0, true);
    fin.setUint16(8, archivos.length, true); fin.setUint16(10, archivos.length, true);
    fin.setUint32(12, tamCentral, true); fin.setUint32(16, offset, true); fin.setUint16(20, 0, true);
    const partes = locales.concat(centrales, [new Uint8Array(fin.buffer)]);
    const total = partes.reduce((s, b) => s + b.length, 0);
    const salida = new Uint8Array(total);
    let p = 0;
    partes.forEach(b => { salida.set(b, p); p += b.length; });
    return salida;
}
