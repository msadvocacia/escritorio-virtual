// Módulo "Documentos e Edições": guarda documentos (uploads/modelos) e o banco de
// petições, importa .docx/.pdf/.txt/.html para o editor e exporta para Word.
const express = require('express');
const multer = require('multer');
const { getCollection, setCollection } = require('../utils/store');
const { requireAuth, requireRole } = require('../middleware/auth');
const V = require('../utils/visibility');
const H = require('../utils/editorHtml');

const router = express.Router();
router.use(requireAuth, requireRole('master', 'socio', 'associado'));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });
const COLECAO = 'editorDocs';
const KINDS = ['documento', 'peticao'];

const AREAS = [
  'Administrativo', 'Agrário', 'Ambiental', 'Aeronáutico e Marítimo', 'Arbitragem e Mediação', 'Bancário e Financeiro', 'Civil — Contratos',
  'Civil — Obrigações e Responsabilidade Civil', 'Civil — Direitos Reais e Posse', 'Consumidor', 'Constitucional', 'Criminal (Penal)',
  'Digital e Proteção de Dados (LGPD)', 'Eleitoral', 'Empresarial / Societário', 'Execução Penal', 'Execução e Cumprimento de Sentença', 'Família',
  'Imobiliário e Condominial', 'Internacional', 'Juizados Especiais', 'Militar', 'Notarial e Registral', 'Previdenciário', 'Processual Civil (Geral)',
  'Processual Penal', 'Propriedade Intelectual', 'Recursos (Geral)', 'Saúde (Direito Médico e Planos de Saúde)', 'Seguros', 'Servidor Público',
  'Sucessões (Inventário e Testamento)', 'Trabalhista', 'Tributário', 'Urbanístico', 'Concursos Públicos', 'Direitos Humanos', 'Educacional', 'Desportivo',
  'Mandado de Segurança e Remédios Constitucionais', 'Outros',
];
const TIPOS_DOCUMENTO = ['Procuração', 'Contrato', 'Declaração', 'Termo', 'Requerimento', 'Ofício', 'Notificação', 'Recibo', 'Acordo', 'Parecer', 'Outros'];

function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function agora() { return new Date().toISOString(); }
const str = (v, n = 200) => String(v == null ? '' : v).trim().slice(0, n);

function margensValidas(m) {
  const o = {}; const lim = (x, padrao) => { const n = Number(x); return Number.isFinite(n) && n >= 0 && n <= 8 ? Math.round(n * 100) / 100 : padrao; };
  const src = m || {};
  o.esq = lim(src.esq, 3); o.dir = lim(src.dir, 3); o.sup = lim(src.sup, 2.5); o.inf = lim(src.inf, 2.5);
  return o;
}
function montar(body, atual, user) {
  const kind = atual ? atual.kind : (KINDS.includes(body.kind) ? body.kind : 'documento');
  const r = Object.assign({}, atual || { id: uid(), kind, criadoPor: user.id, criadoEm: agora() });
  if (body.titulo !== undefined) r.titulo = str(body.titulo, 200) || 'Sem título';
  if (body.tipo !== undefined) r.tipo = str(body.tipo, 60);
  if (body.area !== undefined) r.area = AREAS.includes(body.area) ? body.area : (kind === 'peticao' ? 'Outros' : '');
  if (body.tipoAcao !== undefined) r.tipoAcao = str(body.tipoAcao, 160);
  if (body.clienteId !== undefined) r.clienteId = str(body.clienteId, 60);
  if (body.processoId !== undefined) r.processoId = str(body.processoId, 60);
  if (body.html !== undefined) {
    const limpo = H.limparHtml(body.html);
    if (limpo.length > 4000000) { const e = new Error('O texto ficou grande demais (limite de 4 MB). Reduza imagens ou divida o documento.'); e.status = 413; throw e; }
    r.html = limpo;
  }
  if (body.margens !== undefined) r.margens = margensValidas(body.margens);
  if (body.baseFonte !== undefined) r.baseFonte = str(body.baseFonte, 60).replace(/[^\w\s-]/g, '');
  if (body.baseTamanho !== undefined) r.baseTamanho = Math.min(72, Math.max(6, Number(body.baseTamanho) || 12));
  if (body.origemNome !== undefined) r.origemNome = str(body.origemNome, 200);
  if (body.fatos !== undefined) r.fatos = String(body.fatos || '').slice(0, 60000);
  if (body.pedidos !== undefined) r.pedidos = String(body.pedidos || '').slice(0, 60000);
  if (body.valorCausa !== undefined) r.valorCausa = str(body.valorCausa, 40);
  if (r.html === undefined) r.html = '<p><br></p>';
  r.atualizadoEm = agora(); r.atualizadoPor = user.id;
  return r;
}
async function visiveis(user) {
  const todos = await getCollection(COLECAO, []);
  if (V.isMaster(user) || V.isSocio(user)) return todos;
  const clientes = await getCollection('clientes', []);
  const ids = new Set(V.clientesVisiveis(user, clientes).map((c) => c.id));
  return todos.filter((d) => !d.clienteId || ids.has(d.clienteId) || d.criadoPor === user.id);
}
const meta = (d) => {
  const { html, ...resto } = d;
  const texto = String(html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  return { ...resto, trecho: texto.slice(0, 160), tamanho: texto.length };
};

router.get('/config', (req, res) => res.json({ areas: AREAS, tiposDocumento: TIPOS_DOCUMENTO }));

router.get('/docs', async (req, res) => {
  const kind = KINDS.includes(req.query.kind) ? req.query.kind : null;
  const lista = (await visiveis(req.user)).filter((d) => !kind || d.kind === kind);
  res.json(lista.map(meta));
});
router.get('/docs/:id', async (req, res) => {
  const d = (await visiveis(req.user)).find((x) => x.id === req.params.id);
  if (!d) return res.status(404).json({ erro: 'Documento não encontrado.' });
  res.json(d);
});
router.post('/docs', async (req, res) => {
  try {
    if (!KINDS.includes(req.body.kind)) return res.status(400).json({ erro: 'Tipo de registro inválido.' });
    const novo = montar(req.body, null, req.user);
    const todos = await getCollection(COLECAO, []);
    todos.push(novo); await setCollection(COLECAO, todos);
    res.json(novo);
  } catch (e) { res.status(e.status || 400).json({ erro: e.message }); }
});
router.put('/docs/:id', async (req, res) => {
  try {
    const permitido = (await visiveis(req.user)).find((x) => x.id === req.params.id);
    if (!permitido) return res.status(404).json({ erro: 'Documento não encontrado.' });
    const todos = await getCollection(COLECAO, []);
    const i = todos.findIndex((x) => x.id === req.params.id);
    todos[i] = montar(req.body, todos[i], req.user);
    await setCollection(COLECAO, todos);
    res.json(todos[i]);
  } catch (e) { res.status(e.status || 400).json({ erro: e.message }); }
});
router.delete('/docs/:id', async (req, res) => {
  const permitido = (await visiveis(req.user)).find((x) => x.id === req.params.id);
  if (!permitido) return res.status(404).json({ erro: 'Documento não encontrado.' });
  if (!(V.isMaster(req.user) || V.isSocio(req.user) || permitido.criadoPor === req.user.id)) return res.status(403).json({ erro: 'Só quem criou o documento (ou sócio/master) pode excluí-lo.' });
  const todos = await getCollection(COLECAO, []);
  await setCollection(COLECAO, todos.filter((x) => x.id !== req.params.id));
  res.json({ ok: true });
});

router.post('/importar', upload.single('arquivo'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ erro: 'Envie um arquivo.' });
    const nome = req.file.originalname || 'documento';
    const ext = (nome.split('.').pop() || '').toLowerCase();
    const titulo = nome.replace(/\.[^.]+$/, '');
    let out;
    if (ext === 'docx') out = H.docxParaHtml(req.file.buffer);
    else if (ext === 'txt') out = { html: H.limparHtml(H.textoParaHtml(req.file.buffer.toString('utf8'))), avisos: [] };
    else if (ext === 'html' || ext === 'htm') out = { html: H.limparHtml(req.file.buffer.toString('utf8')), avisos: ['Arquivos HTML mantêm só formatação básica (scripts e estilos externos são descartados).'] };
    else if (ext === 'pdf') {
      const { PDFParse } = require('pdf-parse');
      const parser = new PDFParse({ data: req.file.buffer });
      let texto = '';
      try { texto = (await parser.getText()).text || ''; } finally { await parser.destroy(); }
      if (!texto.trim()) return res.status(422).json({ erro: 'Não encontrei texto neste PDF (parece ser digitalizado/imagem). Converta para Word ou envie um PDF com texto selecionável.' });
      out = { html: H.limparHtml(H.pdfTextoParaHtml(texto)), avisos: ['PDF: o texto foi extraído, mas a diagramação original (colunas, imagens, cabeçalhos) não é preservada. Confira e ajuste a formatação.'] };
    } else return res.status(415).json({ erro: 'Formato não suportado. Envie .docx, .pdf, .txt ou .html (arquivos .doc antigos: abra no Word e salve como .docx).' });
    res.json({ titulo, ...out, origemNome: nome });
  } catch (e) { res.status(400).json({ erro: 'Não consegui ler este arquivo: ' + e.message }); }
});

router.post('/exportar-doc', (req, res) => {
  const titulo = str(req.body.titulo, 120) || 'Documento';
  const arquivo = titulo.replace(/[^\w\- À-ú]/g, '').trim() || 'Documento';
  const out = H.htmlParaDocWord({ titulo, html: req.body.html, margens: margensValidas(req.body.margens), baseFonte: req.body.baseFonte, baseTamanho: req.body.baseTamanho });
  res.setHeader('Content-Type', 'application/msword; charset=utf-8');
  const ascii = arquivo.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w\-]+/g, '_') || 'Documento';
  res.setHeader('Content-Disposition', `attachment; filename="${ascii}.doc"; filename*=UTF-8''${encodeURIComponent(arquivo)}.doc`);
  res.send('﻿' + out);
});

module.exports = router;
