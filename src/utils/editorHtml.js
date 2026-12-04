// Utilitários do módulo "Documentos e Edições": limpeza do HTML do editor,
// importação (docx / pdf / txt / html) e exportação para Word.
//
// Tudo que vem do navegador ou de um arquivo enviado passa por `limparHtml`
// antes de ser guardado: só ficam as tags e estilos conhecidos (formatação de
// texto, tabelas, imagens embutidas). Scripts, eventos (onclick...), links
// "javascript:" e imagens externas são descartados.
const sanitizeHtml = require('sanitize-html');
const PizZip = require('pizzip');

const COR = [/^#[0-9a-f]{3,8}$/i, /^rgba?\([\d\s,.%]+\)$/i, /^[a-z]{3,20}$/i];
const MEDIDA = [/^(-?\d+(\.\d+)?(pt|px|cm|mm|em|rem|%)?\s*){1,4}$/];
const BORDA = [/^(?!.*url)[\w\s#.,()%-]+$/i];
const ESTILOS = {
  'font-family': [/^[\w\s,'"\-]+$/],
  'font-size': [/^\d+(\.\d+)?(pt|px|em|rem|%)$/],
  'font-weight': [/^(normal|bold|bolder|lighter|[1-9]00)$/],
  'font-style': [/^(normal|italic|oblique)$/],
  'text-decoration': [/^(none|underline|line-through|overline|(underline|line-through)( (underline|line-through))?)$/],
  'text-align': [/^(left|right|center|justify)$/],
  'text-transform': [/^(none|uppercase|lowercase|capitalize)$/],
  color: COR, 'background-color': COR, 'line-height': MEDIDA,
  'margin': MEDIDA, 'margin-top': MEDIDA, 'margin-bottom': MEDIDA, 'margin-left': MEDIDA, 'margin-right': MEDIDA,
  'padding': MEDIDA, 'padding-top': MEDIDA, 'padding-bottom': MEDIDA, 'padding-left': MEDIDA, 'padding-right': MEDIDA,
  'text-indent': MEDIDA, width: MEDIDA, height: MEDIDA, 'vertical-align': [/^(baseline|sub|super|top|middle|bottom)$/],
  border: BORDA, 'border-top': BORDA, 'border-bottom': BORDA, 'border-left': BORDA, 'border-right': BORDA,
  'border-collapse': [/^(collapse|separate)$/], 'border-color': BORDA, 'border-style': BORDA, 'border-width': BORDA,
  'page-break-before': [/^(always|auto|avoid)$/], 'page-break-after': [/^(always|auto|avoid)$/],
};
const IMG_DATA = /^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/;

function limparHtml(html) {
  const bruto = String(html || '').slice(0, 6000000);
  return sanitizeHtml(bruto, {
    allowedTags: ['p', 'div', 'span', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'del', 'sub', 'sup', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
      'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'colgroup', 'col', 'caption', 'a', 'img', 'blockquote', 'hr', 'font'],
    allowedAttributes: {
      '*': ['style', 'align'],
      td: ['colspan', 'rowspan', 'width', 'height', 'valign', 'style', 'align'],
      th: ['colspan', 'rowspan', 'width', 'height', 'valign', 'style', 'align'],
      table: ['border', 'cellpadding', 'cellspacing', 'width', 'style', 'align'],
      col: ['width', 'span', 'style'],
      a: ['href', 'title'],
      img: ['src', 'alt', 'width', 'height', 'style'],
      font: ['face', 'size', 'color', 'style'],
      ol: ['start', 'type', 'style'],
    },
    allowedStyles: { '*': ESTILOS },
    allowedSchemes: ['http', 'https', 'mailto', 'tel'],
    allowedSchemesByTag: { img: ['data'] },
    allowProtocolRelative: false,
    exclusiveFilter: (f) => f.tag === 'img' && !IMG_DATA.test(String(f.attribs.src || '')),
  });
}

function esc(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

/* ------------------------------ TXT / PDF ------------------------------ */
function textoParaHtml(texto) {
  const blocos = String(texto || '').replace(/\r/g, '').split(/\n{2,}/);
  return blocos.map((b) => b.trim()).filter(Boolean)
    .map((b) => `<p style="text-align:justify">${b.split('\n').map(esc).join('<br>')}</p>`).join('');
}
function pdfTextoParaHtml(texto) {
  // pdf-parse devolve uma linha por linha visual: junta as linhas de um mesmo parágrafo
  const linhas = String(texto || '').replace(/\r/g, '').split('\n').map((l) => l.trim());
  const paragrafos = []; let atual = [];
  const fecha = () => { if (atual.length) { paragrafos.push(atual.join(' ')); atual = []; } };
  linhas.forEach((l) => {
    if (!l || /^--\s*\d+\s+of\s+\d+\s*--$/i.test(l)) { fecha(); return; }
    const titulo = l.length < 70 && (l === l.toUpperCase() && /[A-ZÀ-Ú]/.test(l));
    if (titulo) { fecha(); paragrafos.push(l); fecha(); return; }
    atual.push(l);
    if (/[.:;]$/.test(l) && l.length < 60) fecha();
  });
  fecha();
  return paragrafos.map((p) => (p === p.toUpperCase() && p.length < 70 && /[A-ZÀ-Ú]/.test(p)
    ? `<p style="text-align:center"><b>${esc(p)}</b></p>`
    : `<p style="text-align:justify">${esc(p)}</p>`)).join('');
}

/* ------------------------------ DOCX -> HTML ------------------------------ */
function decodificar(t) {
  return t.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);/gi, (m, g) => {
    if (g === 'amp') return '&'; if (g === 'lt') return '<'; if (g === 'gt') return '>'; if (g === 'quot') return '"'; if (g === 'apos') return "'";
    const n = g[1] === 'x' || g[1] === 'X' ? parseInt(g.slice(2), 16) : parseInt(g.slice(1), 10);
    return Number.isFinite(n) ? String.fromCodePoint(Math.min(n, 0x10FFFF)) : m;
  });
}
function lerXml(xml) {
  const raiz = { n: '#', a: {}, c: [], t: '' };
  const pilha = [raiz];
  const re = /<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)|<[^>]*>/g;
  let m;
  while ((m = re.exec(xml))) {
    if (m[5] !== undefined) { const topo = pilha[pilha.length - 1]; topo.t += decodificar(m[5]); continue; }
    if (!m[2]) continue;
    if (m[1]) { if (pilha.length > 1) pilha.pop(); continue; }
    const no = { n: m[2], a: {}, c: [], t: '' };
    const reAttr = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g; let a;
    while ((a = reAttr.exec(m[3] || ''))) no.a[a[1]] = decodificar(a[2] !== undefined ? a[2] : a[3]);
    pilha[pilha.length - 1].c.push(no);
    if (!m[4]) pilha.push(no);
  }
  return raiz;
}
const filho = (no, nome) => (no ? no.c.find((x) => x.n === nome) : undefined);
const filhos = (no, nome) => (no ? no.c.filter((x) => x.n === nome) : []);
const val = (no) => (no ? no.a['w:val'] : undefined);
const ligado = (no) => !!no && !['0', 'false', 'off', 'none'].includes(String(val(no) === undefined ? '1' : val(no)).toLowerCase());
const HIGHLIGHT = { yellow: '#ffff00', green: '#00ff00', cyan: '#00ffff', magenta: '#ff00ff', blue: '#0000ff', red: '#ff0000', darkBlue: '#00008b', darkCyan: '#008b8b', darkGreen: '#006400', darkMagenta: '#8b008b', darkRed: '#8b0000', darkYellow: '#808000', darkGray: '#a9a9a9', lightGray: '#d3d3d3', black: '#000000' };

function docxParaHtml(buffer) {
  const zip = new PizZip(buffer);
  const arq = (nome) => (zip.files[nome] ? zip.files[nome].asText() : null);
  const docXml = arq('word/document.xml');
  if (!docXml) throw new Error('Arquivo .docx inválido.');
  const doc = lerXml(docXml);
  const estilosXml = arq('word/styles.xml');
  const numXml = arq('word/numbering.xml');
  const avisos = [];

  // ---- estilos
  const estilos = {}; let padraoR = null; let estiloPadraoP = null;
  if (estilosXml) {
    const st = lerXml(estilosXml); const raiz = filho(st, 'w:styles') || st;
    const dd = filho(raiz, 'w:docDefaults'); padraoR = dd && filho(filho(dd, 'w:rPrDefault'), 'w:rPr');
    filhos(raiz, 'w:style').forEach((s) => {
      estilos[s.a['w:styleId']] = { tipo: s.a['w:type'], base: val(filho(s, 'w:basedOn')), pPr: filho(s, 'w:pPr'), rPr: filho(s, 'w:rPr'), padrao: s.a['w:default'] === '1' };
      if (s.a['w:type'] === 'paragraph' && s.a['w:default'] === '1') estiloPadraoP = s.a['w:styleId'];
    });
  }
  const cadeia = (id) => { const l = []; let x = id; let g = 0; while (x && estilos[x] && g++ < 12) { l.unshift(estilos[x]); x = estilos[x].base; } return l; };

  // ---- numeração
  const numeracao = { nums: {}, abs: {} };
  if (numXml) {
    const nx = lerXml(numXml); const raiz = filho(nx, 'w:numbering') || nx;
    filhos(raiz, 'w:abstractNum').forEach((a) => {
      const niveis = {};
      filhos(a, 'w:lvl').forEach((l) => { niveis[l.a['w:ilvl']] = { fmt: val(filho(l, 'w:numFmt')) || 'decimal', texto: val(filho(l, 'w:lvlText')) || '', inicio: parseInt(val(filho(l, 'w:start')) || '1', 10), pPr: filho(l, 'w:pPr') }; });
      numeracao.abs[a.a['w:abstractNumId']] = niveis;
    });
    filhos(raiz, 'w:num').forEach((n) => { numeracao.nums[n.a['w:numId']] = val(filho(n, 'w:abstractNumId')); });
  }
  const contadores = {};
  const letras = (n, maiusc) => { let s = ''; let x = n; while (x > 0) { x--; s = String.fromCharCode(97 + (x % 26)) + s; x = Math.floor(x / 26); } return maiusc ? s.toUpperCase() : s; };
  const romano = (n) => { const t = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]; let r = ''; let x = n; t.forEach(([v, s]) => { while (x >= v) { r += s; x -= v; } }); return r; };
  const marcador = (numPr) => {
    const numId = val(filho(numPr, 'w:numId')); const ilvl = val(filho(numPr, 'w:ilvl')) || '0';
    if (!numId || numId === '0') return null;
    const niveis = numeracao.abs[numeracao.nums[numId]]; const nv = niveis && niveis[ilvl]; if (!nv) return { texto: '•', pPr: null };
    const chave = numId + ':' + ilvl; const cont = (contadores[chave] = (contadores[chave] === undefined ? nv.inicio : contadores[chave] + 1));
    Object.keys(contadores).forEach((k) => { const [id, lv] = k.split(':'); if (id === numId && parseInt(lv, 10) > parseInt(ilvl, 10)) delete contadores[k]; });
    if (nv.fmt === 'bullet') return { texto: '•', pPr: nv.pPr };
    const fmt = (n) => ({ decimal: String(n), lowerLetter: letras(n, false), upperLetter: letras(n, true), lowerRoman: romano(n), upperRoman: romano(n).toUpperCase() }[nv.fmt] || String(n));
    const texto = nv.texto.replace(/%(\d)/g, (m2, d) => (parseInt(d, 10) - 1 === parseInt(ilvl, 10) ? fmt(cont) : fmt(contadores[numId + ':' + (parseInt(d, 10) - 1)] || 1)));
    return { texto, pPr: nv.pPr };
  };

  // ---- propriedades efetivas
  const PT = (tw) => Math.round((parseInt(tw, 10) / 20) * 10) / 10;
  const lerR = (rPr, alvo) => {
    if (!rPr) return;
    const b = filho(rPr, 'w:b'); if (b) alvo.b = ligado(b);
    const i = filho(rPr, 'w:i'); if (i) alvo.i = ligado(i);
    const u = filho(rPr, 'w:u'); if (u) alvo.u = val(u) !== 'none';
    const s = filho(rPr, 'w:strike'); if (s) alvo.s = ligado(s);
    const caps = filho(rPr, 'w:caps'); if (caps) alvo.caps = ligado(caps);
    const sz = filho(rPr, 'w:sz'); if (sz) alvo.sz = parseInt(val(sz), 10) / 2;
    const rf = filho(rPr, 'w:rFonts'); if (rf && (rf.a['w:ascii'] || rf.a['w:hAnsi'])) alvo.fonte = rf.a['w:ascii'] || rf.a['w:hAnsi'];
    const cor = filho(rPr, 'w:color'); if (cor && val(cor) && val(cor) !== 'auto') alvo.cor = '#' + val(cor);
    const hl = filho(rPr, 'w:highlight'); if (hl && HIGHLIGHT[val(hl)]) alvo.fundo = HIGHLIGHT[val(hl)];
    const va = filho(rPr, 'w:vertAlign'); if (va) alvo.va = val(va);
  };
  const lerP = (pPr, alvo) => {
    if (!pPr) return;
    const jc = filho(pPr, 'w:jc'); if (jc) alvo.jc = { both: 'justify', distribute: 'justify', left: 'left', start: 'left', right: 'right', end: 'right', center: 'center' }[val(jc)] || alvo.jc;
    const sp = filho(pPr, 'w:spacing');
    if (sp) {
      if (sp.a['w:before'] !== undefined) alvo.antes = PT(sp.a['w:before']);
      if (sp.a['w:after'] !== undefined) alvo.depois = PT(sp.a['w:after']);
      if (sp.a['w:line'] !== undefined) { const l = parseInt(sp.a['w:line'], 10); alvo.linha = (sp.a['w:lineRule'] || 'auto') === 'auto' ? Math.round((l / 240) * 100) / 100 : PT(l) + 'pt'; }
    }
    const ind = filho(pPr, 'w:ind');
    if (ind) {
      const esq = ind.a['w:left'] !== undefined ? ind.a['w:left'] : ind.a['w:start']; if (esq !== undefined) alvo.esq = PT(esq);
      const dir = ind.a['w:right'] !== undefined ? ind.a['w:right'] : ind.a['w:end']; if (dir !== undefined) alvo.dir = PT(dir);
      if (ind.a['w:firstLine'] !== undefined) alvo.primeira = PT(ind.a['w:firstLine']);
      if (ind.a['w:hanging'] !== undefined) alvo.primeira = -PT(ind.a['w:hanging']);
    }
    if (filho(pPr, 'w:pageBreakBefore')) alvo.quebra = true;
  };
  const base = {}; lerR(padraoR, base);
  const estiloNormal = estiloPadraoP && estilos[estiloPadraoP]; if (estiloNormal) lerR(estiloNormal.rPr, base);
  const baseFonte = base.fonte || 'Times New Roman'; const baseTamanho = base.sz || 12;
  const baseP = {}; if (estiloNormal) lerP(estiloNormal.pPr, baseP);

  const propsParagrafo = (pPr) => {
    const p = {}; const r = {};
    const est = val(filho(pPr, 'w:pStyle')) || estiloPadraoP;
    cadeia(est).forEach((e) => { lerP(e.pPr, p); lerR(e.rPr, r); });
    lerP(pPr, p);
    return { p, r };
  };
  const estiloRun = (r) => {
    const css = [];
    if (r.fonte && r.fonte !== baseFonte) css.push(`font-family:'${r.fonte.replace(/[^\w\s-]/g, '')}'`);
    if (r.sz && r.sz !== baseTamanho) css.push(`font-size:${r.sz}pt`);
    if (r.cor) css.push(`color:${r.cor}`);
    if (r.fundo) css.push(`background-color:${r.fundo}`);
    if (r.caps) css.push('text-transform:uppercase');
    return css.join(';');
  };
  const rodaRun = (run, rBase) => {
    const r = { ...rBase };
    const rPr = filho(run, 'w:rPr'); const rs = val(filho(rPr, 'w:rStyle'));
    if (rs) cadeia(rs).forEach((e) => lerR(e.rPr, r));
    lerR(rPr, r);
    let html = '';
    run.c.forEach((x) => {
      if (x.n === 'w:t') html += esc(x.t);
      else if (x.n === 'w:tab') html += '&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;';
      else if (x.n === 'w:br') html += x.a['w:type'] === 'page' ? '<span style="page-break-after:always"></span><br>' : '<br>';
      else if (x.n === 'w:noBreakHyphen') html += '-';
      else if (x.n === 'w:drawing' || x.n === 'w:pict' || x.n === 'mc:AlternateContent') { avisos.imagens = (avisos.imagens || 0) + 1; }
    });
    if (!html) return '';
    const css = estiloRun(r);
    if (css) html = `<span style="${css}">${html}</span>`;
    if (r.va === 'superscript') html = `<sup>${html}</sup>`; else if (r.va === 'subscript') html = `<sub>${html}</sub>`;
    if (r.s) html = `<s>${html}</s>`;
    if (r.u) html = `<u>${html}</u>`;
    if (r.i) html = `<i>${html}</i>`;
    if (r.b) html = `<b>${html}</b>`;
    return html;
  };
  const percorre = (no, rBase) => {
    let html = '';
    no.c.forEach((x) => {
      if (x.n === 'w:r') html += rodaRun(x, rBase);
      else if (['w:hyperlink', 'w:ins', 'w:smartTag', 'w:sdt', 'w:sdtContent', 'w:fldSimple', 'w:customXml'].includes(x.n)) html += percorre(x, rBase);
    });
    return html;
  };
  const paragrafo = (p, dentroDeTabela) => {
    const pPr = filho(p, 'w:pPr'); const { p: pp, r: rr } = propsParagrafo(pPr);
    const mk = marcador(filho(pPr, 'w:numPr'));
    if (mk && mk.pPr) { const extra = {}; lerP(mk.pPr, extra); if (pp.esq === undefined && extra.esq !== undefined) pp.esq = extra.esq; if (pp.primeira === undefined && extra.primeira !== undefined) pp.primeira = extra.primeira; }
    let interior = percorre(p, rr);
    if (mk) interior = `${esc(mk.texto)}&nbsp;&nbsp;` + interior;
    const css = [];
    css.push(`text-align:${pp.jc || baseP.jc || 'left'}`);
    if (pp.antes !== undefined) css.push(`margin-top:${pp.antes}pt`);
    css.push(`margin-bottom:${pp.depois !== undefined ? pp.depois : 0}pt`);
    if (pp.linha !== undefined) css.push(`line-height:${pp.linha}`);
    if (pp.esq) css.push(`margin-left:${pp.esq}pt`);
    if (pp.dir) css.push(`margin-right:${pp.dir}pt`);
    if (pp.primeira) css.push(`text-indent:${pp.primeira}pt`);
    if (pp.quebra) css.push('page-break-before:always');
    return `<p style="${css.join(';')}">${interior || '<br>'}</p>`;
  };
  const tabela = (t) => {
    const tblPr = filho(t, 'w:tblPr'); const bordas = filho(tblPr, 'w:tblBorders');
    const estiloT = val(filho(tblPr, 'w:tblStyle')) || '';
    const comBorda = (bordas && bordas.c.some((b) => !['nil', 'none'].includes(val(b)))) || /grid/i.test(estiloT);
    const linhasN = filhos(t, 'w:tr');
    const grade = linhasN.map((tr) => { let col = 0; return filhos(tr, 'w:tc').map((tc) => { const tcPr = filho(tc, 'w:tcPr'); const span = parseInt(val(filho(tcPr, 'w:gridSpan')) || '1', 10); const vm = filho(tcPr, 'w:vMerge'); const c = { tc, tcPr, col, span, vm: vm ? (val(vm) === 'restart' ? 'restart' : 'cont') : null }; col += span; return c; }); });
    const rowspan = (r, c) => { let n = 1; for (let i = r + 1; i < grade.length; i++) { const x = grade[i].find((y) => y.col === c.col); if (x && x.vm === 'cont') n++; else break; } return n; };
    const largura = (c) => { const w = filho(c.tcPr, 'w:tcW'); return w && w.a['w:type'] === 'dxa' ? `width:${PT(w.a['w:w'])}pt;` : ''; };
    const borda = comBorda ? 'border:1px solid #000;' : '';
    const linhas = grade.map((cells, r) => `<tr>${cells.filter((c) => c.vm !== 'cont').map((c) => {
      const conteudo = filhos(c.tc, 'w:p').map((p) => paragrafo(p, true)).join('') || '<p><br></p>';
      const attrs = `${c.span > 1 ? ` colspan="${c.span}"` : ''}${c.vm === 'restart' ? ` rowspan="${rowspan(r, c)}"` : ''}`;
      return `<td${attrs} style="${borda}${largura(c)}padding:2pt 4pt;vertical-align:top">${conteudo}</td>`;
    }).join('')}</tr>`).join('');
    return `<table style="border-collapse:collapse;width:100%">${linhas}</table><p><br></p>`;
  };
  const corpo = filho(filho(doc, 'w:document'), 'w:body');
  let html = '';
  (corpo ? corpo.c : []).forEach((x) => { if (x.n === 'w:p') html += paragrafo(x); else if (x.n === 'w:tbl') html += tabela(x); });
  // margens da seção (twips -> cm)
  const sect = filho(corpo, 'w:sectPr'); const pg = filho(sect, 'w:pgMar');
  const cm = (tw) => (tw !== undefined ? Math.round((parseInt(tw, 10) / 567) * 100) / 100 : undefined);
  const margens = pg ? { esq: cm(pg.a['w:left']), dir: cm(pg.a['w:right']), sup: cm(pg.a['w:top']), inf: cm(pg.a['w:bottom']) } : null;
  const lista = [];
  if (avisos.imagens) lista.push(`${avisos.imagens} imagem(ns) do arquivo não foram importadas (o editor mantém texto, tabelas e formatação). Insira as imagens novamente, se precisar.`);
  lista.push('Cabeçalho, rodapé e numeração de página do arquivo original não são importados.');
  return { html: limparHtml(html), baseFonte, baseTamanho, margens, avisos: lista };
}

/* ------------------------------ exportação (.doc) ------------------------------ */
function htmlParaDocWord({ titulo, html, margens, baseFonte, baseTamanho }) {
  const m = Object.assign({ esq: 3, dir: 3, sup: 2.5, inf: 2.5 }, margens || {});
  const fonte = String(baseFonte || 'Times New Roman').replace(/[^\w\s-]/g, '');
  const tam = Number(baseTamanho) > 0 ? Number(baseTamanho) : 12;
  return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"><title>${esc(titulo || 'Documento')}</title>
<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->
<style>
@page WordSection1 { size: 21cm 29.7cm; margin: ${m.sup}cm ${m.dir}cm ${m.inf}cm ${m.esq}cm; }
div.WordSection1 { page: WordSection1; }
body { font-family: '${fonte}'; font-size: ${tam}pt; }
p { margin: 0; }
table { border-collapse: collapse; }
</style></head>
<body><div class="WordSection1">${limparHtml(html)}</div></body></html>`;
}

module.exports = { limparHtml, textoParaHtml, pdfTextoParaHtml, docxParaHtml, htmlParaDocWord };
