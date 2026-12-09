// Exportação da lista de ativos para Excel, com as colunas da planilha original.
// `xlsx` entra por import dinâmico: pesa e só é usado quando alguém clica.
import { CAMPOS_ATIVO } from './campos';
import { todayISO } from './regras';
import { carregarCadeia, carregarGerentesOrganograma } from './ti';
import { COLUNAS_GESTORES, idsParaCadeia, linhasPorGestor } from './planilhaGestores';

export async function exportarAtivos(ativos, nomeDe) {
  const XLSX = await import('xlsx');
  const cab = [...CAMPOS_ATIVO.map((c) => c.l), 'Nome do responsável'];
  const linhas = ativos.map((a) => [
    ...CAMPOS_ATIVO.map((c) => {
      const v = a[c.k];
      if (v == null || v === '') return null;
      if (c.t === 'money') return Number(v);
      if (c.t === 'date') {
        const [y, m, d] = String(v).slice(0, 10).split('-');
        return `${d}/${m}/${y}`;
      }
      return String(v);
    }),
    a.responsavel && nomeDe(a.responsavel) !== a.responsavel ? nomeDe(a.responsavel) : null,
  ]);
  const ws = XLSX.utils.aoa_to_sheet([cab, ...linhas]);
  ws['!cols'] = cab.map((c) => ({ wch: Math.max(12, Math.min(40, c.length + 4)) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Controle de ativos');
  XLSX.writeFile(wb, `ti-ativos-${todayISO()}.xlsx`);
}

/** Planilha enxuta para os gestores: série, equipamento, responsável, gerentes e valor. */
export async function exportarPorGestor(ativos, pessoas) {
  const [XLSX, organograma] = await Promise.all([import('xlsx'), carregarGerentesOrganograma()]);
  const ids = idsParaCadeia(ativos, pessoas, organograma);
  const cadeias = new Map(await Promise.all(ids.map(async (id) => [id, await carregarCadeia(id)])));
  const linhas = linhasPorGestor(ativos, pessoas, organograma, cadeias);
  const ws = XLSX.utils.aoa_to_sheet([COLUNAS_GESTORES, ...linhas]);
  ws['!cols'] = COLUNAS_GESTORES.map((c, i) => ({
    wch: Math.min(48, Math.max(c.length + 2, ...linhas.map((l) => String(l[i] ?? '').length + 1))),
  }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Ativos por gestor');
  XLSX.writeFile(wb, `ti-ativos-por-gestor-${todayISO()}.xlsx`);
}

/** Transições (tela /ti/transicoes): uma linha por troca, na ordem da tela. */
export async function exportarTransicoes(transicoes) {
  const XLSX = await import('xlsx');
  const data = (v) => {
    const [y, m, d] = String(v || '').slice(0, 10).split('-');
    return y && m && d ? `${d}/${m}/${y}` : null;
  };
  const cab = [
    'Data', 'Tipo', 'Número de série', 'Modelo', 'Descrição', 'Fornecedor',
    'Estava com', 'E-mail de quem estava', 'Passou para', 'E-mail de quem recebeu',
    'Situação anterior', 'Situação nova', 'Observação', 'Registrado por',
  ];
  const linhas = transicoes.map((t) => [
    data(t.data), t.tipo, t.numero_serie, t.modelo, t.descricao, t.fornecedor,
    t.de_nome || t.de_responsavel, t.de_responsavel, t.para_nome || t.para_responsavel, t.para_responsavel,
    t.de_situacao, t.para_situacao, t.obs, t.registrado_por,
  ].map((v) => (v == null || v === '' ? null : String(v))));
  const ws = XLSX.utils.aoa_to_sheet([cab, ...linhas]);
  ws['!cols'] = cab.map((c, i) => ({
    wch: Math.min(48, Math.max(c.length + 2, ...linhas.map((l) => String(l[i] ?? '').length + 1))),
  }));
  ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: linhas.length, c: cab.length - 1 } }) };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Transições');
  XLSX.writeFile(wb, `ti-transicoes-${todayISO()}.xlsx`);
}
