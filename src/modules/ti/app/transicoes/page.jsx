import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight, Download, History, RotateCcw, X,
} from 'lucide-react';
import TableScroll from '../../../../components/UI/TableScroll';
import { useTi } from '../components/TiContext';
import {
  Busca, Chip, Esqueleto, LinhaVazia, PageHead, Pill, Selecao,
} from '../components/Pecas';
import { fmtDate, tomSituacao } from '../../lib/formato';
import { emailChave, norm, uniq } from '../../lib/regras';
import { carregarTransicoes } from '../../lib/ti';
import { exportarTransicoes } from '../../lib/exportar';
import './transicoes.css';

const nomeOu = (nome, email) => nome || email || 'Ninguém';
const equipamento = (t) => (t.modelo || '').trim() || t.tipo || 'Equipamento';
const trocouPessoa = (t) => emailChave(t.de_responsavel) !== emailChave(t.para_responsavel);

/**
 * Transições: com quem cada equipamento esteve e para quem passou, a partir do
 * histórico de movimentações (ti_movimentacoes, pela função ti_transicoes).
 * Veem o time de TI e quem está em TI_VER_TRANSICOES (config/ti.js), que só lê.
 * Os dados não vêm do TiProvider porque, fora do time, a RLS de lá recorta
 * pela equipe da pessoa.
 */
export default function TransicoesTi() {
  const {
    podeEscrever, abrirAtivo, dados, toast,
  } = useTi();
  const [baixando, setBaixando] = useState(false);
  const [linhas, setLinhas] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [tentativa, setTentativa] = useState(0);
  const [q, setQ] = useState('');
  const [tipo, setTipo] = useState('');
  const [soPessoa, setSoPessoa] = useState(true);
  const [visao, setVisao] = useState('tempo');

  useEffect(() => {
    let vivo = true;
    carregarTransicoes()
      .then((d) => { if (vivo) { setLinhas(d); setErro(''); } })
      .catch((e) => { if (vivo) setErro(e.message); })
      .finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [tentativa]);

  const tentarDeNovo = () => { setCarregando(true); setTentativa((n) => n + 1); };

  const filtradas = useMemo(() => {
    const termo = norm(q);
    return linhas.filter((t) => (!soPessoa || trocouPessoa(t))
      && (!tipo || t.tipo === tipo)
      && (!termo || norm([
        t.numero_serie, t.modelo, t.tipo, t.descricao, t.de_nome, t.de_responsavel, t.para_nome, t.para_responsavel,
      ].join(' ')).includes(termo)));
  }, [linhas, q, tipo, soPessoa]);

  // Por equipamento: a corrente de quem teve, da mais antiga para a mais recente.
  const porEquipamento = useMemo(() => {
    const m = new Map();
    for (const t of filtradas) {
      const k = t.ativo_id || t.numero_serie;
      if (!m.has(k)) m.set(k, { chave: k, base: t, passos: [] });
      m.get(k).passos.push(t);
    }
    return [...m.values()].map((g) => ({
      ...g,
      passos: g.passos.sort((a, b) => String(a.data).localeCompare(String(b.data))
        || String(a.criado_em).localeCompare(String(b.criado_em))),
    })).sort((a, b) => String(b.passos.at(-1).data).localeCompare(String(a.passos.at(-1).data)));
  }, [filtradas]);

  const filtrando = !!q || !!tipo || !soPessoa;

  // Baixa o que está na tela, com os filtros valendo.
  const baixar = async () => {
    setBaixando(true);
    try {
      await exportarTransicoes(filtradas);
    } catch (e) {
      toast(`Não foi possível gerar a planilha: ${e.message}`, 'err');
    } finally {
      setBaixando(false);
    }
  };
  const limpar = () => { setQ(''); setTipo(''); setSoPessoa(true); };
  // Só o time de TI abre a ficha: quem só lê não tem o ativo carregado.
  const podeAbrir = (t) => podeEscrever && t.ativo_id && dados.ativos.some((a) => a.id === t.ativo_id);

  const serie = (t) => (podeAbrir(t)
    ? <button type="button" className="ti-link ti-trans-serie" onClick={() => abrirAtivo(t.ativo_id)}>{t.numero_serie}</button>
    : <span className="ti-trans-serie">{t.numero_serie}</span>);

  return (
    <div className="ti-page ti-stack ti-trans">
      <PageHead
        Icon={History}
        titulo="Transições"
        sub="Com quem cada equipamento esteve e para quem passou, pelo histórico de movimentações do portal."
      >
        <button
          type="button"
          className="ti-btn"
          onClick={baixar}
          disabled={carregando || !!erro || baixando || !filtradas.length}
          title={filtrando ? 'Baixa só as transições que os filtros mostram' : undefined}
        >
          <Download size={15} aria-hidden="true" /> {baixando ? 'Gerando…' : 'Baixar planilha'}
        </button>
      </PageHead>

      {erro && (
        <div className="ti-note crit" role="alert">
          <span>{erro}</span>
          <button type="button" className="ti-btn" onClick={tentarDeNovo}><RotateCcw size={15} aria-hidden="true" /> Tentar de novo</button>
        </div>
      )}

      {!erro && (
        <div className="ti-card ti-stack" role="search" aria-label="Filtrar transições">
          <div className="ti-filters">
            <Busca id="tt-busca" valor={q} onChange={setQ} placeholder="Número de série, pessoa ou modelo" />
            <Selecao id="tt-tipo" label="Tipo" opcoes={uniq(linhas.map((t) => t.tipo))} valor={tipo} onChange={setTipo} />
          </div>
          <div className="ti-chips">
            <div role="group" aria-label="Como mostrar" className="ti-trans-grupo">
              <Chip ativo={visao === 'tempo'} onClick={() => setVisao('tempo')}>Linha do tempo</Chip>
              <Chip ativo={visao === 'equip'} onClick={() => setVisao('equip')}>Por equipamento</Chip>
            </div>
            <span className="ti-chip-sep" aria-hidden="true" />
            <Chip ativo={soPessoa} onClick={() => setSoPessoa((v) => !v)}>Só troca de pessoa</Chip>
          </div>
          <div className="ti-trans-res">
            <span aria-live="polite">
              {carregando ? 'Carregando transições…' : (
                <>
                  <b>{filtradas.length}</b> {filtradas.length === 1 ? 'transição' : 'transições'}
                  {' em '}<b>{porEquipamento.length}</b> {porEquipamento.length === 1 ? 'equipamento' : 'equipamentos'}
                </>
              )}
            </span>
            {filtrando && (
              <button type="button" className="ti-btn ti-trans-limpar" onClick={limpar}>
                <X size={14} aria-hidden="true" /> Limpar filtros
              </button>
            )}
          </div>
        </div>
      )}

      {carregando && <Esqueleto />}

      {!carregando && !erro && visao === 'tempo' && (
        <TableScroll className="ti-tbl">
          <table className="ti-t ti-trans-t">
            <caption className="ti-trans-sr">Transições de equipamentos, da mais recente para a mais antiga.</caption>
            <thead>
              <tr>
                <th>Data</th>
                <th>Equipamento</th>
                <th>Estava com</th>
                <th aria-hidden="true" />
                <th>Passou para</th>
                <th>Situação</th>
                <th>Registrado por</th>
              </tr>
            </thead>
            <tbody>
              {filtradas.length ? filtradas.map((t) => (
                <tr key={t.id}>
                  <td className="ti-trans-data">{fmtDate(t.data)}</td>
                  <td>
                    <div className="p">{t.tipo || 'Equipamento'} {serie(t)}</div>
                    <div className="s ti-trans-corta" title={equipamento(t)}>{equipamento(t)}</div>
                  </td>
                  <td>
                    <div className="p">{nomeOu(t.de_nome, t.de_responsavel)}</div>
                    {t.de_nome && <div className="s">{t.de_responsavel}</div>}
                  </td>
                  <td className="ti-trans-seta"><ArrowRight size={15} aria-hidden="true" /><span className="ti-trans-sr">para</span></td>
                  <td>
                    <div className="p">{nomeOu(t.para_nome, t.para_responsavel)}</div>
                    {t.para_nome && <div className="s">{t.para_responsavel}</div>}
                  </td>
                  <td>
                    {t.para_situacao ? <Pill tone={tomSituacao(t.para_situacao)}>{t.para_situacao}</Pill> : <span className="ti-muted">—</span>}
                    {t.de_situacao && t.de_situacao !== t.para_situacao && <div className="s">antes: {t.de_situacao}</div>}
                  </td>
                  <td className="wrap">
                    <div>{t.registrado_por || <span className="ti-muted">—</span>}</div>
                    {t.obs && <div className="s">{t.obs}</div>}
                  </td>
                </tr>
              )) : (
                <LinhaVazia
                  colunas={7}
                  titulo={linhas.length ? 'Nenhuma transição com esses filtros.' : 'Nenhuma transição registrada ainda.'}
                  sub={linhas.length ? ' Mude a busca ou limpe os filtros.' : ' As trocas feitas em Movimentar ativo ou na ficha do ativo aparecem aqui.'}
                />
              )}
            </tbody>
          </table>
        </TableScroll>
      )}

      {!carregando && !erro && visao === 'equip' && (
        porEquipamento.length ? (
          <ul className="ti-trans-equips">
            {porEquipamento.map(({ chave, base, passos }) => (
              <li key={chave} className="ti-card ti-trans-equip">
                <div className="ti-trans-equip-h">
                  <span className="p">{base.tipo || 'Equipamento'} {serie(base)}</span>
                  <span className="s">{equipamento(base)}</span>
                </div>
                <ol className="ti-trans-corrente" aria-label={`Com quem o equipamento ${base.numero_serie} esteve`}>
                  <li>
                    <span className="ti-trans-passo">
                      <span className="ti-trans-pessoa">{nomeOu(passos[0].de_nome, passos[0].de_responsavel)}</span>
                      <span className="ti-trans-quando">até {fmtDate(passos[0].data)}</span>
                    </span>
                  </li>
                  {passos.map((t, i) => (
                    <li key={t.id} className={i === passos.length - 1 ? 'is-atual' : ''}>
                      <ArrowRight size={14} className="ti-trans-corrente-seta" aria-hidden="true" />
                      <span className="ti-trans-passo">
                        <span className="ti-trans-pessoa">{nomeOu(t.para_nome, t.para_responsavel)}</span>
                        <span className="ti-trans-quando">desde {fmtDate(t.data)}</span>
                      </span>
                    </li>
                  ))}
                </ol>
              </li>
            ))}
          </ul>
        ) : (
          <div className="ti-card ti-empty">
            <strong>{linhas.length ? 'Nenhuma transição com esses filtros.' : 'Nenhuma transição registrada ainda.'}</strong>
          </div>
        )
      )}
    </div>
  );
}
