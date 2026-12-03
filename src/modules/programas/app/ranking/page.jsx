import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { AlertCircle, ClipboardCheck, Loader2, Trophy } from 'lucide-react';
import { useAuth } from '../../../../contexts/AuthContext';
import { ehAdminProgramas } from '../../../../config/programas';
import { REGRAS_INOVACAO } from '../../../../config/programasTermos';
import { listarIdeias } from '../../lib/ideias';
import {
  MAX_CRITERIOS, MAX_REQUISITOS, NOTA_MAXIMA, PONTOS_POSICAO, PONTOS_REQUISITO, PRAZO_RELATORIO, REQUISITOS, calcularFinanceiro, fmtPontos, calcularTempo, listarFichas, montarRanking,
  notaFacilidade, situacaoFicha, validarFicha,
} from '../../lib/roi';
import ValidarFichaModal from '../components/ValidarFichaModal';

const CRITERIOS_PREMIACAO = REGRAS_INOVACAO.secoes.find((s) => s.titulo === 'Critérios de premiação');

/**
 * Ranking do Programa de Inovação 2026 — a pontuação que sai das fichas de ROI.
 *
 * Só da equipe de Inovação (admin do módulo): o ranking mostra as fichas de
 * todo mundo, e quem participa vê só o que é seu (Campo de Ideias e a própria
 * ficha). O banco barra igual (supabase_migration_programas_roi_so_admin.sql).
 * Três listas, porque são três
 * perguntas diferentes:
 *   classificação     -> quem está ganhando (só ficha validada e elegível)
 *   fora do ranking   -> o que ainda falta para cada ficha entrar
 *   sem ficha         -> iniciativa ainda sem ficha (é obrigatória; ideia não tem)
 *
 * A equipe de Inovação (admin do módulo) valida pelas duas primeiras tabelas.
 */

const pct = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 });
const data = (iso) => (iso ? new Date(iso).toLocaleDateString('pt-BR') : '—');
const ordinal = (n) => (n ? `${n}º` : '—');

// Fora do ranking, o que espera a equipe vem primeiro: é a fila de quem valida.
const ORDEM = { pendente: 0, incompleta: 1, recusada: 2, nao_elegivel: 3 };

function Criterio({ valor, pos, pontos }) {
  return (
    <>
      <span className="pg-roi-valor">{valor}</span>
      <span className="pg-motivo">{ordinal(pos)} · {fmtPontos(pontos)} pt{pontos === 1 ? '' : 's'}</span>
    </>
  );
}

export default function Ranking() {
  const { user, modules } = useAuth();
  const [registros, setRegistros] = useState([]);
  const [fichas, setFichas] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [validando, setValidando] = useState(null);   // { ficha, registro }

  const souAdmin = ehAdminProgramas(modules);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro('');
    try {
      const [r, f] = await Promise.all([listarIdeias(), listarFichas()]);
      setRegistros(r);
      setFichas(f);
    } catch (e) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => { if (souAdmin) carregar(); }, [carregar, souAdmin]);

  const ranking = useMemo(() => montarRanking(registros, fichas), [registros, fichas]);

  // Só iniciativa tem ficha (ver lib/roi.js); uma ficha antiga de ideia não aparece.
  const porIdeia = useMemo(
    () => new Map(registros.filter((r) => r.tipo === 'iniciativa').map((r) => [r.id, r])),
    [registros]
  );
  const noRanking = useMemo(() => new Set(ranking.map((i) => i.id)), [ranking]);

  const foraDoRanking = useMemo(() => fichas
    .filter((f) => !noRanking.has(f.id) && porIdeia.has(f.ideia_id))
    .map((f) => ({ ficha: f, registro: porIdeia.get(f.ideia_id), situacao: situacaoFicha(f) }))
    .sort((a, b) => (ORDEM[a.situacao.valor] ?? 9) - (ORDEM[b.situacao.valor] ?? 9)
      || a.registro.numero - b.registro.numero),
  [fichas, noRanking, porIdeia]);

  const semFicha = useMemo(() => {
    const comFicha = new Set(fichas.map((f) => f.ideia_id));
    return registros
      .filter((r) => r.tipo === 'iniciativa' && !comFicha.has(r.id))
      .sort((a, b) => a.numero - b.numero);
  }, [registros, fichas]);

  const aguardando = foraDoRanking.filter((i) => i.situacao.valor === 'pendente').length;

  const salvarParecer = async (valores) => {
    const nova = await validarFicha(validando.ficha, valores, user.id);
    setFichas((atual) => atual.map((f) => (f.id === nova.id ? nova : f)));
    setValidando(null);
  };

  const acaoValidar = (ficha, registro) => souAdmin && (
    <td className="col-acoes">
      <button
        type="button" className="pg-icone-acao"
        onClick={() => setValidando({ ficha, registro })}
        title="Validar ficha" aria-label={`Validar ficha de ${registro.titulo}`}
      >
        <ClipboardCheck size={16} />
      </button>
    </td>
  );

  if (!souAdmin) return <Navigate to="/programas/ideias" replace />;

  return (
    <div className="pg-page pg-page-wide">
      <h1 className="pg-title"><Trophy size={24} /> Ranking</h1>
      <p className="pg-sub">
        Programa de Inovação 2026 — a pontuação de cada solução pela ficha de ROI. Fichas até {PRAZO_RELATORIO}.
      </p>

      {erro && <div className="pg-aviso tom-erro"><AlertCircle size={16} /> {erro}</div>}

      {carregando ? (
        <div className="pg-vazio"><Loader2 size={20} className="pg-spin" /> Carregando…</div>
      ) : (
        <>
          <p className="pg-resumo pg-roi-resumo">
            <strong>{ranking.length}</strong> no ranking
            <span> · {aguardando} aguardando validação · {semFicha.length} iniciativa(s) sem ficha</span>
          </p>

          {/* Texto literal das regras do programa (o mesmo do popup do Campo de
              Ideias). A conta abaixo, em "Classificação", segue roi.js. */}
          {CRITERIOS_PREMIACAO && (
            <div className="pg-card">
              <h2 className="pg-card-tit">{CRITERIOS_PREMIACAO.titulo}</h2>
              <p className="pg-campo-dica">{CRITERIOS_PREMIACAO.intro}</p>
              <ul className="pg-regras">
                {CRITERIOS_PREMIACAO.itens.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </div>
          )}

          <div className="pg-card">
            <h2 className="pg-card-tit">Classificação</h2>
            <p className="pg-campo-dica">
              Pontuação de 0 a {NOTA_MAXIMA}. Em cada critério, 1º lugar leva {fmtPontos(PONTOS_POSICAO[1])} pontos,
              2º leva {fmtPontos(PONTOS_POSICAO[2])} e 3º leva {fmtPontos(PONTOS_POSICAO[3])} — máximo de{' '}
              {fmtPontos(MAX_CRITERIOS)}. Somam-se até {fmtPontos(MAX_REQUISITOS)} pontos dos requisitos
              avaliados pela equipe de Inovação ({fmtPontos(PONTOS_REQUISITO)} por requisito atendido):
              continuidade garantida, aplicado em mais de uma obra, não tem iniciativas semelhantes já
              implementadas e resolve o problema da obra. Os três
              primeiros no total são os vencedores. Empate no total: prevalece quem mais engajou no Campo de Ideias.
            </p>

            {ranking.length === 0 ? (
              <div className="pg-vazio pg-roi-vazio">
                Nenhuma ficha validada ainda. Entram aqui as fichas completas, com workshop da PHD, depois da
                validação da equipe de Inovação.
              </div>
            ) : (
              <div className="pg-tabela-scroll">
                <table className="pg-tabela">
                  <thead>
                    <tr>
                      <th>Pos.</th>
                      <th className="col-titulo">Solução</th>
                      <th>Autor · setor</th>
                      <th>Redução de custo</th>
                      <th>Redução de tempo</th>
                      <th>Facilidade</th>
                      <th>Requisitos</th>
                      <th>Pontos</th>
                      {souAdmin && <th className="col-acoes">Ações</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {ranking.map((i) => (
                      <tr key={i.id} className={i.posicao <= 3 ? 'pg-roi-podio' : ''}>
                        <td><span className="pg-roi-pos">{ordinal(i.posicao)}</span></td>
                        <td className="col-titulo">
                          <Link className="pg-link" to={`/programas/ideias/${i.registro.id}/roi`}>
                            #{i.registro.numero} — {i.registro.titulo}
                          </Link>
                          {i.desempatado && (
                            <span className="pg-motivo">
                              Empate no total, desempatado pelo engajamento ({i.engajamento} registro(s) no Campo de Ideias).
                            </span>
                          )}
                          {i.empateAberto && (
                            <span className="pg-motivo">Empate também no engajamento: a equipe de Inovação decide.</span>
                          )}
                        </td>
                        <td>{i.registro.autorNome || '—'} · {i.registro.setor}</td>
                        <td className="num">
                          <Criterio valor={i.custo === null ? 'n.a.' : pct.format(i.custo)} pos={i.pos.custo} pontos={i.pontos.custo} />
                        </td>
                        <td className="num">
                          <Criterio valor={pct.format(i.tempo)} pos={i.pos.tempo} pontos={i.pontos.tempo} />
                        </td>
                        <td className="num">
                          <Criterio valor={`${i.facilidade}/8`} pos={i.pos.facilidade} pontos={i.pontos.facilidade} />
                        </td>
                        <td className="num">
                          <span className="pg-roi-valor">{i.requisitos.atendidos}/{REQUISITOS.length}</span>
                          <span className="pg-motivo">
                            {i.requisitos.avaliados
                              ? `${fmtPontos(i.requisitos.nota)} pt${i.requisitos.nota === 1 ? '' : 's'}`
                              : 'Falta avaliar'}
                          </span>
                        </td>
                        <td className="num"><strong className="pg-roi-total">{fmtPontos(i.total)}</strong></td>
                        {acaoValidar(i.ficha, i.registro)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {foraDoRanking.length > 0 && (
            <div className="pg-card">
              <h2 className="pg-card-tit">Fichas fora do ranking</h2>
              <p className="pg-campo-dica">
                {souAdmin
                  ? 'Valide pelo ícone da linha. Só ficha completa e com workshop entra no ranking.'
                  : 'Fichas em preenchimento, esperando a equipe de Inovação ou sem workshop da PHD.'}
              </p>
              <div className="pg-tabela-scroll">
                <table className="pg-tabela">
                  <thead>
                    <tr>
                      <th className="col-titulo">Solução</th>
                      <th>Autor · setor</th>
                      <th>Redução de custo</th>
                      <th>Redução de tempo</th>
                      <th>Facilidade</th>
                      <th>Situação</th>
                      {souAdmin && <th className="col-acoes">Ações</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {foraDoRanking.map(({ ficha, registro, situacao }) => {
                      const fin = calcularFinanceiro(ficha);
                      const tempo = calcularTempo(ficha);
                      const fac = notaFacilidade(ficha);
                      return (
                        <tr key={ficha.id}>
                          <td className="col-titulo">
                            <Link className="pg-link" to={`/programas/ideias/${registro.id}/roi`}>
                              #{registro.numero} — {registro.titulo}
                            </Link>
                            {situacao.valor === 'recusada' && ficha.parecer && (
                              <span className="pg-motivo">{ficha.parecer}</span>
                            )}
                          </td>
                          <td>{registro.autorNome || '—'} · {registro.setor}</td>
                          <td className="num">{fin.estado !== 'ok' ? '—' : fin.reducao === null ? 'n.a.' : pct.format(fin.reducao)}</td>
                          <td className="num">{tempo.estado === 'ok' ? pct.format(tempo.reducao) : '—'}</td>
                          <td className="num">{fac.completa ? `${fac.nota}/8` : '—'}</td>
                          <td><span className={`pg-badge ${situacao.tom}`}>{situacao.label}</span></td>
                          {acaoValidar(ficha, registro)}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {semFicha.length > 0 && (
            <div className="pg-card">
              <h2 className="pg-card-tit">Iniciativas sem ficha de ROI</h2>
              <p className="pg-campo-dica">
                Toda iniciativa do Campo de Ideias precisa da ficha preenchida por quem a registrou.
              </p>
              <div className="pg-tabela-scroll is-alta">
                <table className="pg-tabela">
                  <thead>
                    <tr>
                      <th className="col-titulo">Solução</th>
                      <th>Autor · setor</th>
                      <th className="col-curta">Registro</th>
                      <th className="col-acoes" aria-label="Ação" />
                    </tr>
                  </thead>
                  <tbody>
                    {semFicha.map((r) => (
                      <tr key={r.id}>
                        <td className="col-titulo">#{r.numero} — {r.titulo}</td>
                        <td>{r.autorNome || '—'} · {r.setor}</td>
                        <td className="num">{data(r.criado_em)}</td>
                        <td className="col-acoes">
                          {r.autor_id === user?.id && (
                            <Link className="pg-btn pg-btn-primary pg-btn-sm" to={`/programas/ideias/${r.id}/roi`}>
                              Preencher
                            </Link>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {validando && (
        <ValidarFichaModal
          ficha={validando.ficha}
          registro={validando.registro}
          onFechar={() => setValidando(null)}
          onValidar={salvarParecer}
        />
      )}
    </div>
  );
}
