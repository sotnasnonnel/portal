// Arquivos de pagamento da Ajuda de Custo. A Ajuda de Custo é paga como
// recarga do cartão iFood, então um lote gera três arquivos:
//
//   AJUDA_CUSTO_MM_AAAA_TOTVS_RECARGA.txt  títulos no RM (L + U), um por pessoa,
//                                          a pagar ao fornecedor da recarga
//   Recarga MM.AAAA.xlsx                   "Planilha Modelo" do iFood
//   VALIDACAO_VALORES_TXT_MM_AAAA.csv      recarga x L x U por pessoa
//
// O TXT usa o layout fixo do Fechamento PJ (fechamentoPj/lib/layoutRm.js) com
// os campos do arquivo real AJUDA_CUSTO_12_2026_TOTVS_RECARGA.txt: o título é
// da coligada do título para o fornecedor da recarga, o rateio vai 100% para
// o centro de custo da recarga na coligada do rateio, datas em DDMMAA, sem nº
// de documento e sem dados bancários. Os códigos ficam em ac_config.rm e o DP
// edita na tela de Lotes.

import { TAMANHO_L, TAMANHO_U, CONSTANTES_L, CONSTANTES_U } from '../../fechamentoPj/lib/layoutRm.js';
import { colocar, paraCp1252 } from '../../fechamentoPj/lib/totvs.js';

// Marca de ordem de bytes: faz o Excel abrir o CSV em UTF-8.
const BOM = String.fromCharCode(0xfeff);

const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const digitos = (s) => String(s ?? '').replace(/\D/g, '');

/** Parâmetros do TXT de recarga (os do arquivo real de 12/2026). */
export const RM_RECARGA_PADRAO = {
  coligadaTitulo: '1',
  fornecedor: '107',
  coligadaRateio: '2',
  centroCusto: '3.000.120100',
  natureza: '02.02.01.03',
  tipoDocumento: '29',
  contaCaixa: '001',
  serie: '@@@',
  diaVencimento: '2',
  cnpjRecarga: '45.420.053/0001-08',
};

function base(tamanho, constantes) {
  const chars = Array(tamanho).fill(' ');
  constantes.forEach(([pos, txt]) => { for (let i = 0; i < txt.length; i += 1) chars[pos + i] = txt[i]; });
  return chars.join('');
}

const numeroFixo = (valor, casas, tam) => String(Math.round((Number(valor) || 0) * 10 ** casas)).padStart(tam, '0');

// DDMMAA, como no TXT real (e no do PJ).
const ddmmaa = (iso) => (iso ? `${iso.slice(8, 10)}${iso.slice(5, 7)}${iso.slice(2, 4)}` : '');

/** Sem acento e em maiúsculas (o RM recebe cp1252, mas o nome vai limpo). */
export const textoRm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();

const parametros = (rm) => {
  const p = { ...RM_RECARGA_PADRAO };
  Object.entries(rm || {}).forEach(([k, v]) => { if (v !== undefined && v !== null && String(v).trim() !== '') p[k] = String(v).trim(); });
  return p;
};

/** Datas do lote: emissão no dia 1 da competência; vencimento na data prevista ou no dia configurado. */
export function datasLote(lote, rm = {}) {
  const p = parametros(rm);
  const emissao = `${lote.competencia}-01`;
  const vencimento = lote.data_prevista || `${lote.competencia}-${String(Number(p.diaVencimento) || 2).padStart(2, '0')}`;
  return { emissao, vencimento };
}

/** Ordem dos arquivos: alfabética pelo nome, como na planilha do DP. */
const porNome = (a, b) => textoRm(a.colaborador_nome).localeCompare(textoRm(b.colaborador_nome), 'pt-BR');

/** O que falta para o item entrar no TXT (lista vazia = pronto). */
export function pendenciasTxt(l) {
  return Number(l.valor) > 0 ? [] : ['valor maior que zero'];
}

/** O que falta para o item entrar na planilha de recarga. `dados` = { cpf, data_nascimento }. */
export function pendenciasRecarga(l, dados = {}) {
  const faltas = [];
  if (digitos(dados.cpf ?? l.concessao?.cpf).length !== 11) faltas.push('CPF');
  if (!dados.data_nascimento) faltas.push('data de nascimento');
  if (!(Number(l.valor) > 0)) faltas.push('valor maior que zero');
  return faltas;
}

/**
 * TXT de recarga (L + U por pessoa). Devolve
 * { conteudo, bytes, prontos, pendentes: [{ nome, faltas }], total }.
 */
export function gerarTxtRecarga({ lote, lancamentos, rm = {} }) {
  const p = parametros(rm);
  const colL = String(p.coligadaTitulo).padStart(4, '0');
  const colU = String(p.coligadaRateio).padStart(4, '0');
  const fornecedor = digitos(p.fornecedor).padStart(7, '0').slice(-7);
  const { emissao, vencimento } = datasLote(lote, rm);
  const saida = [];
  const pendentes = [];
  const prontos = [];

  [...lancamentos].sort(porNome).forEach((l) => {
    const faltas = pendenciasTxt(l);
    if (faltas.length) pendentes.push({ nome: l.colaborador_nome, faltas });
    else prontos.push(l);
  });

  prontos.forEach((l) => {
    const historico = textoRm(`AJUDA DE CUSTO ${l.colaborador_nome}`);
    let L = base(TAMANHO_L, CONSTANTES_L);
    L = colocar(L, 4, 11, colL + fornecedor);
    L = colocar(L, 33, 2, String(p.tipoDocumento).padStart(2, '0'), 'direita', '0');
    L = colocar(L, 283, 6, ddmmaa(vencimento));
    L = colocar(L, 289, 6, ddmmaa(emissao));
    L = colocar(L, 301, 6, ddmmaa(vencimento));
    L = colocar(L, 458, 10, p.contaCaixa);
    L = colocar(L, 468, 18, numeroFixo(l.valor, 4, 18), 'direita', '0');
    L = colocar(L, 1566, 6, ddmmaa(emissao));
    L = colocar(L, 1576, 1, '0');
    L = colocar(L, 1581, 3, p.serie);
    L = colocar(L, 1589, 255, historico);
    saida.push(L);

    let U = base(TAMANHO_U, CONSTANTES_U);
    U = colocar(U, 1, 16, colU + p.centroCusto);
    U = colocar(U, 30, 18, numeroFixo(l.valor, 2, 18), 'direita', '0');
    U = colocar(U, 48, 255, historico);
    U = colocar(U, 303, 12, (`00${p.natureza}`).slice(-12));
    saida.push(U);
  });

  const conteudo = saida.length ? `${saida.join('\r\n')}\r\n` : '';
  return {
    conteudo,
    bytes: paraCp1252(conteudo),
    prontos: prontos.length,
    pendentes,
    total: round2(prontos.reduce((s, l) => s + Number(l.valor || 0), 0)),
  };
}

/** Lê de volta o TXT: valor do L e do U por nome (do histórico). */
export function lerTxtRecarga(conteudo) {
  const porNomeTxt = new Map();
  const pegar = (nome) => {
    if (!porNomeTxt.has(nome)) porNomeTxt.set(nome, { L: 0, U: 0 });
    return porNomeTxt.get(nome);
  };
  String(conteudo || '').split('\r\n').forEach((linha) => {
    if (linha.startsWith('L')) {
      const nome = linha.slice(1589, 1844).trim().replace(/^AJUDA DE CUSTO /, '');
      pegar(nome).L += Number(linha.slice(468, 486)) / 10000;
    } else if (linha.startsWith('U')) {
      const nome = linha.slice(48, 303).trim().replace(/^AJUDA DE CUSTO /, '');
      pegar(nome).U += Number(linha.slice(30, 48)) / 100;
    }
  });
  return porNomeTxt;
}

const cpfFormatado = (cpf) => {
  const d = digitos(cpf);
  return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : String(cpf || '');
};

export const CABECALHO_RECARGA = [
  'CNPJ\n(obrigatório)', 'Nome\n(obrigatório)', 'CPF\n(obrigatório)', 'Data de nascimento\n(obrigatório)',
  'Email\n(opcional)', 'Celular\n(opcional)', 'Centro de custo\n(opcional)', 'Convenção Coletiva\n(opcional)',
  'Grupo de entrega\n(opcional)', 'Matricula\n(opcional)', 'Filtro para relatorio de recarga\n(opcional)',
  'Refeição (Aderente ao PAT)\n(opcional)', 'Alimentação (Aderente ao PAT)\n(opcional)', 'Livre\n(opcional)',
  'Alimentação + Refeição (Não aderente ao PAT)\n(opcional)',
];

/**
 * Linhas da "Planilha Modelo" do iFood: CNPJ, nome, CPF, nascimento e o valor
 * na coluna Livre. `dados` = Map(lancamento_id -> { cpf, data_nascimento }).
 * Devolve { linhas (sem o cabeçalho), pendentes, total }.
 */
export function linhasRecarga({ lancamentos, dados = new Map(), rm = {} }) {
  const p = parametros(rm);
  const pendentes = [];
  const linhas = [];
  let total = 0;
  [...lancamentos].sort(porNome).forEach((l) => {
    const d = dados.get(l.id) || {};
    const faltas = pendenciasRecarga(l, d);
    if (faltas.length) pendentes.push({ nome: l.colaborador_nome, faltas });
    const nasc = d.data_nascimento ? new Date(`${d.data_nascimento}T12:00:00`) : null;
    linhas.push([p.cnpjRecarga, textoRm(l.colaborador_nome), cpfFormatado(d.cpf ?? l.concessao?.cpf), nasc,
      null, null, null, null, null, null, null, null, null, round2(l.valor), null]);
    total += Number(l.valor) || 0;
  });
  return { linhas, pendentes, total: round2(total) };
}

/** CSV de validação: recarga x TXT L x TXT U por pessoa. */
export function gerarValidacao({ lancamentos, txt }) {
  const lido = lerTxtRecarga(txt);
  const recarga = new Map();
  lancamentos.forEach((l) => {
    const nome = textoRm(l.colaborador_nome);
    recarga.set(nome, round2((recarga.get(nome) || 0) + Number(l.valor || 0)));
  });
  const nomes = [...new Set([...recarga.keys(), ...lido.keys()])].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const br = (v) => round2(v).toFixed(2).replace('.', ',');
  let divergentes = 0;
  const linhas = nomes.map((nome) => {
    const r = recarga.get(nome) || 0;
    const t = lido.get(nome) || { L: 0, U: 0 };
    const ok = Math.abs(r - t.L) < 0.005 && Math.abs(r - t.U) < 0.005;
    if (!ok) divergentes += 1;
    return [nome, br(r), br(t.L), br(t.U), ok ? 'OK' : 'DIVERGENTE'].join(';');
  });
  return {
    conteudo: `${BOM}${['Colaborador;Recarga (R$);TXT L (R$);TXT U (R$);Conferência', ...linhas].join('\n')}\n`,
    divergentes,
  };
}

/** Nomes dos três arquivos (os mesmos do DP). */
export function nomesArquivos(competencia) {
  const mm = competencia.slice(5, 7);
  const aaaa = competencia.slice(0, 4);
  return {
    txt: `AJUDA_CUSTO_${mm}_${aaaa}_TOTVS_RECARGA.txt`,
    recarga: `Recarga ${mm}.${aaaa}.xlsx`,
    validacao: `VALIDACAO_VALORES_TXT_${mm}_${aaaa}.csv`,
  };
}

/** SHA-256 do conteúdo, para registrar o que foi baixado. */
export async function hashConteudo(conteudo) {
  const bytes = typeof conteudo === 'string' ? new TextEncoder().encode(conteudo) : conteudo;
  const buf = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
