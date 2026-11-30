#!/usr/bin/env node
// ============================================================================
// Carga do histórico do Clockify (equipe do Bruno Azevedo, 2022-2026) para a
// Gestão de Horas do portal.
//
// COMO RODAR
//   1. Pegue a chave `service_role` em Supabase > Project Settings > API Keys
//      do projeto do PORTAL (bogsuuhrgvopzgcceoqz) e ponha no .env.local:
//
//        SUPABASE_SERVICE_ROLE_KEY=...
//
//      Ela ignora a RLS, então NÃO vai para o bundle nem para o git — o
//      .env.local já está no .gitignore. Confira antes de colar.
//
//   2. Ensaio (não escreve nada, diz o que faria):
//        node scripts/importar-clockify.mjs
//
//   3. Valendo:
//        node scripts/importar-clockify.mjs --aplicar
//
//   Refazer do zero (apaga o que esta carga inseriu e insere de novo):
//        node scripts/importar-clockify.mjs --aplicar --refazer
//
// O QUE ELE FAZ, em três fases
//   1. Cria como colaborador INATIVO quem apontou no Clockify e não existe no
//      cadastro. O nome sai do prefixo do e-mail ("cristiane.lobo" ->
//      "CRISTIANE LOBO"), que é tudo que a planilha dá: o cadastro usa nome
//      completo, então estes ficam pela metade até o DP completar. A carga não
//      inventa sobrenome.
//   2. Cria como projeto ARQUIVADO a obra que não existe em horas_projetos.
//      São contratos encerrados; arquivado é o que os mantém fora de todo
//      seletor de projeto do portal, servindo só para o histórico ter nome.
//   3. Insere os apontamentos, marcados com `origem` — é isso que torna a
//      carga reversível (`delete ... where origem = ...`) e o que distingue
//      hora importada de hora apontada por gente.
//
// O QUE ELE DEIXA DE FORA, e por quê
//   - Linha sem e-mail (2.628): horas_apontamentos.colaborador_id é NOT NULL.
//     Não há como saber de quem é a hora.
//   - Linha a partir de 14/08/2026 (3.152): é quando a equipe começou a apontar
//     no portal de verdade. Importar em cima duplicaria o que já foi lançado à
//     mão. Esse é o CORTE abaixo — se alguém apagar os apontamentos reais e
//     quiser o histórico completo, é aqui que se mexe.
//   - Linha repetida na origem (47): mesma pessoa, mesmo início E mesmo fim.
//   - Linha de duração zero (6): o Clockify deixa gravar 00:00:00, e
//     horas_apontamentos tem CHECK (fim > inicio). Play e stop em seguida não é
//     hora trabalhada.
//
// Conferido em 30/11/2026: 49.009 linhas nas planilhas -> 43.176 inseríveis.
// ============================================================================

import { createRequire } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const require = createRequire(import.meta.url);
const XLSX = require('xlsx');

const ANOS = ['2022', '2023', '2024', '2025', '2026'];
const CORTE = '2026-08-14';
const ORIGEM = 'clockify-2022-2026';
const GERENCIA = 'a905f944-a9e7-42e4-8302-c015752e714a'; // Equipe BRUNO ALBERTO AZEVEDO
const LOTE = 1000;

// Brasil não tem horário de verão desde 2019, então -03 vale para 2022-2026
// inteiro. Se voltar, uma carga nova precisa olhar isto de novo.
const FUSO = '-03:00';

const aplicar = process.argv.includes('--aplicar');
const refazer = process.argv.includes('--refazer');

// id de mentira usado só no ensaio, para contar a fase 3 como se as fases 1 e 2
// já tivessem rodado. Nunca chega ao banco: o ensaio sai antes de inserir.
const ENSAIO = '00000000-0000-0000-0000-000000000000';

// ---- credenciais ----------------------------------------------------------

function doEnvLocal(chave) {
  if (process.env[chave]) return process.env[chave];
  if (!existsSync('.env.local')) return null;
  for (const linha of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
    const m = new RegExp(`^\\s*${chave}\\s*=\\s*(.*)$`).exec(linha);
    if (m) return m[1].trim().replace(/^["']|["']$/g, '');
  }
  return null;
}

// Conecta só quando o banco é necessário: ler as planilhas e mostrar o funil
// não precisa de credencial, e é o que a pessoa quer ver primeiro.
function conectar() {
  const url = doEnvLocal('VITE_SUPABASE_URL');
  const key = doEnvLocal('SUPABASE_SERVICE_ROLE_KEY');
  if (!url) {
    console.error('\nFalta VITE_SUPABASE_URL no .env.local.');
    process.exit(1);
  }
  if (!key) {
    console.error([
      '',
      'Para seguir, falta SUPABASE_SERVICE_ROLE_KEY no .env.local.',
      '',
      'A carga escreve em horas_apontamentos de uma equipe inteira, o que a RLS',
      'só permite a quem administra a área. A chave service_role ignora a RLS e',
      'resolve isso sem precisar de um login.',
      '',
      'Pegue em: Supabase > Project Settings > API Keys > service_role',
      'do projeto do portal, e acrescente a linha ao .env.local',
      '(que já está no .gitignore — confira antes de colar).',
    ].join('\n'));
    process.exit(1);
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

// ---- leitura das planilhas ------------------------------------------------

/** "31/12/2022" ou "2022-12-31" -> "2022-12-31". O Clockify exporta no formato da conta. */
function isoData(txt) {
  const s = String(txt || '').trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}

function hora(txt) {
  const s = String(txt || '').trim();
  if (!/^\d{1,2}:\d{2}(:\d{2})?$/.test(s)) return null;
  const completo = s.length === 5 ? `${s}:00` : s;
  return completo.length === 7 ? `0${completo}` : completo;
}

const vazioNulo = (v) => String(v || '').trim() || null;

function lerPlanilhas() {
  const linhas = [];
  const vistas = new Set();
  const fora = { semEmail: 0, depoisDoCorte: 0, semHorario: 0, repetida: 0, duracaoZero: 0 };

  for (const ano of ANOS) {
    const arquivo = `${ano}.xlsx`;
    if (!existsSync(arquivo)) {
      console.error(`Não achei ${arquivo} na raiz do projeto.`);
      process.exit(1);
    }
    const wb = XLSX.readFile(arquivo);
    const aba = wb.Sheets['Detailed Report'];
    if (!aba) {
      console.error(`${arquivo} não tem a aba "Detailed Report" — é export do Clockify?`);
      process.exit(1);
    }
    // raw:false pega o TEXTO da célula. Com cellDates o xlsx converte o serial
    // do Excel aplicando fuso e devolve datas com 03:00:28 de resto.
    for (const l of XLSX.utils.sheet_to_json(aba, { defval: '', raw: false })) {
      const email = String(l['E-mail'] || '').trim().toLowerCase();
      if (!email) { fora.semEmail++; continue; }

      const di = isoData(l['Data de início']);
      const hi = hora(l['Hora de início']);
      const hf = hora(l['Hora de término']);
      if (!di || !hi || !hf) { fora.semHorario++; continue; }
      if (di >= CORTE) { fora.depoisDoCorte++; continue; }

      const df = isoData(l['Data de término']) || di;
      const inicio = `${di}T${hi}${FUSO}`;
      const fim = `${df}T${hf}${FUSO}`;

      // horas_apontamentos tem CHECK (fim > inicio). O Clockify deixa gravar
      // duração 00:00:00 — play e stop em seguida —, e isso não é apontamento:
      // são 6 linhas em 49 mil. Comparar texto basta porque o fuso é o mesmo
      // nas duas pontas e o formato é fixo.
      if (`${df}T${hf}` <= `${di}T${hi}`) { fora.duracaoZero++; continue; }

      const chave = `${email}|${inicio}|${fim}`;
      if (vistas.has(chave)) { fora.repetida++; continue; }
      vistas.add(chave);

      linhas.push({
        email,
        projeto: String(l['Projeto'] || '').trim(),
        descricao: vazioNulo(l['Descrição']),
        inicio,
        fim,
        sigla: vazioNulo(l['Grupo']),
        tarefa: vazioNulo(l['Tarefa']),
        etiqueta: vazioNulo(l['Etiqueta']),
      });
    }
  }
  return { linhas, fora };
}

// ---- utilidades -----------------------------------------------------------

const checar = (erro, oque) => {
  if (erro) { console.error(`\nFalhou em ${oque}: ${erro.message}`); process.exit(1); }
};

const chaveNome = (s) => String(s || '').trim().toUpperCase();

/** Nome a partir do e-mail: "cristiane.lobo@..." -> "CRISTIANE LOBO". */
const nomeDoEmail = (email) =>
  email.split('@')[0].replace(/[._]+/g, ' ').trim().toUpperCase();

// Lê tudo de uma tabela em páginas: o PostgREST tem teto de linhas por
// resposta, e horas_projetos/colaboradores já passam de mil.
async function lerTudo(tabela, colunas) {
  const out = [];
  const PAGINA = 1000;
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await db.from(tabela).select(colunas).range(de, de + PAGINA - 1);
    checar(error, `ler ${tabela}`);
    out.push(...(data || []));
    if (!data || data.length < PAGINA) return out;
  }
}

// ---- execução -------------------------------------------------------------

console.log(`\n=== Carga Clockify -> Gestão de Horas ${aplicar ? '(VALENDO)' : '(ensaio)'} ===\n`);

const { linhas, fora } = lerPlanilhas();
console.log('Planilhas lidas:');
console.log(`  a inserir                     : ${linhas.length}`);
console.log(`  fora, sem e-mail              : ${fora.semEmail}`);
console.log(`  fora, de ${CORTE} em diante : ${fora.depoisDoCorte}`);
console.log(`  fora, sem data/hora           : ${fora.semHorario}`);
console.log(`  fora, repetida na origem      : ${fora.repetida}`);
console.log(`  fora, duração zero            : ${fora.duracaoZero}`);

const db = conectar();

// Fase 0 — carga anterior.
const { count: jaTem, error: eConta } = await db
  .from('horas_apontamentos')
  .select('id', { count: 'exact', head: true })
  .eq('origem', ORIGEM);
checar(eConta, 'contar a carga anterior');

if (jaTem > 0 && !refazer) {
  console.log(`\nJá existem ${jaTem} apontamentos com origem "${ORIGEM}".`);
  console.log('Rode com --refazer para apagá-los e inserir de novo, ou reverta à mão:');
  console.log(`  delete from public.horas_apontamentos where origem = '${ORIGEM}';`);
  process.exit(0);
}
if (jaTem > 0 && refazer) {
  console.log(`\n--refazer: apagando os ${jaTem} apontamentos da carga anterior…`);
  if (aplicar) {
    const { error } = await db.from('horas_apontamentos').delete().eq('origem', ORIGEM);
    checar(error, 'apagar a carga anterior');
  }
}

// Fase 1 — pessoas.
const colabs = await lerTudo('colaboradores', 'id, email');
const porEmail = new Map(colabs.filter((c) => c.email).map((c) => [c.email.toLowerCase(), c.id]));
const emailsNaPlanilha = [...new Set(linhas.map((l) => l.email))];
const pessoasNovas = emailsNaPlanilha.filter((e) => !porEmail.has(e));

console.log(`\nFase 1 — pessoas: ${emailsNaPlanilha.length} na planilha, ${pessoasNovas.length} a criar (inativas).`);
pessoasNovas.forEach((e) => console.log(`  + ${nomeDoEmail(e)}  <${e}>`));

if (aplicar && pessoasNovas.length) {
  const { data, error } = await db.from('colaboradores').insert(
    pessoasNovas.map((e) => ({
      nome: nomeDoEmail(e), email: e, ativo: false, horas_gerencia_id: GERENCIA,
    })),
  ).select('id, email');
  checar(error, 'criar as pessoas');
  for (const c of data) porEmail.set(c.email.toLowerCase(), c.id);
} else if (!aplicar) {
  // No ensaio, finge que criou: sem isto a fase 3 contaria as linhas destas
  // pessoas como descartadas e o ensaio mentiria sobre o que a carga faz.
  for (const e of pessoasNovas) porEmail.set(e, ENSAIO);
}

// Fase 2 — projetos.
const projetos = await lerTudo('horas_projetos', 'id, nome, criado_em');
const porProjeto = new Map();
// Nome repetido existe (ASCE-CT02-SUMA, CIVM-CT01-PLAN, BEMI-CT05-IBIM têm duas
// linhas cada): fica com o mais antigo, de forma determinística.
for (const p of [...projetos].sort((a, b) => String(a.criado_em).localeCompare(String(b.criado_em)))) {
  const k = chaveNome(p.nome);
  if (!porProjeto.has(k)) porProjeto.set(k, p.id);
}
const projetosNaPlanilha = [...new Set(linhas.map((l) => l.projeto).filter(Boolean))];
const projetosNovos = projetosNaPlanilha.filter((p) => !porProjeto.has(chaveNome(p)));

console.log(`\nFase 2 — projetos: ${projetosNaPlanilha.length} na planilha, ${projetosNovos.length} a criar (arquivados).`);

if (aplicar && projetosNovos.length) {
  for (let i = 0; i < projetosNovos.length; i += LOTE) {
    const { data, error } = await db.from('horas_projetos').insert(
      projetosNovos.slice(i, i + LOTE).map((nome) => ({
        nome, gerencia_id: GERENCIA, cor: '#64748b', arquivado: true,
      })),
    ).select('id, nome');
    checar(error, 'criar os projetos');
    for (const p of data) porProjeto.set(chaveNome(p.nome), p.id);
  }
} else if (!aplicar) {
  for (const p of projetosNovos) porProjeto.set(chaveNome(p), ENSAIO);
}

// Fase 3 — apontamentos.
// duracao_ms NÃO vai: é coluna gerada (fim - inicio), o banco calcula.
const prontos = [];
const semPessoa = new Set();
for (const l of linhas) {
  const colaboradorId = porEmail.get(l.email);
  if (!colaboradorId) { semPessoa.add(l.email); continue; }
  prontos.push({
    colaborador_id: colaboradorId,
    gerencia_id: GERENCIA,
    projeto_id: porProjeto.get(chaveNome(l.projeto)) ?? null,
    descricao: l.descricao,
    inicio: l.inicio,
    fim: l.fim,
    sigla: l.sigla,
    tarefa: l.tarefa,
    etiqueta: l.etiqueta,
    origem: ORIGEM,
  });
}

const semProjeto = prontos.filter((p) => !p.projeto_id).length;
console.log(`\nFase 3 — apontamentos: ${prontos.length} a inserir.`);
if (semProjeto) console.log(`  ${semProjeto} sem projeto_id (projeto não resolvido).`);
if (semPessoa.size) console.log(`  ${semPessoa.size} e-mail(s) sem pessoa, linhas descartadas: ${[...semPessoa].join(', ')}`);

if (!aplicar) {
  console.log('\nEnsaio: nada foi escrito. Rode com --aplicar para valer.\n');
  process.exit(0);
}

let feitos = 0;
for (let i = 0; i < prontos.length; i += LOTE) {
  const lote = prontos.slice(i, i + LOTE);
  const { error } = await db.from('horas_apontamentos').insert(lote);
  checar(error, `inserir o lote ${Math.floor(i / LOTE) + 1}`);
  feitos += lote.length;
  process.stdout.write(`\r  ${feitos}/${prontos.length} inseridos…`);
}

console.log(`\n\nPronto: ${feitos} apontamentos com origem "${ORIGEM}".`);
console.log('Para reverter:');
console.log(`  delete from public.horas_apontamentos where origem = '${ORIGEM}';\n`);
