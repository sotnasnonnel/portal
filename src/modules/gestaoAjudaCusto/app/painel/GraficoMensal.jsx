import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatarMoeda, rotuloMes, ROTA_GESTAO_AJUDA_CUSTO } from '../../../../config/gestaoAjudaCusto';
import { listarHistorico, totaisLancamentos } from '../../lib/dados';
import { serieMensal } from '../../lib/historico';
import { Aviso } from '../components/ui';
import '../historico/historico.css';

const ORIGEM = { planilha: 'Planilha do DP', gestao: 'Gestão de Ajuda de Custo' };

// Total a pagar por mês: a planilha (01–11/2026) e, daí em diante, a gestão.
// Uma barra por mês; rótulo direto só no maior e no último, o resto no hover.
export default function GraficoMensal({ atualizarEm }) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    let cancelado = false;
    Promise.all([listarHistorico(), totaisLancamentos()]).then(
      ([h, l]) => { if (!cancelado) setDados(serieMensal(h, l)); },
      (e) => { if (!cancelado) setErro(e.message); },
    );
    return () => { cancelado = true; };
  }, [atualizarEm]);

  const maximo = useMemo(() => Math.max(1, ...(dados || []).map((d) => d.total)), [dados]);
  if (erro) return <Aviso tipo="erro">{erro}</Aviso>;
  if (!dados?.length) return null;

  const iMaior = dados.findIndex((d) => d.total === maximo);
  const origens = [...new Set(dados.map((d) => d.origem))];

  return (
    <div className="pj-cartao">
      <div className="pj-secao-titulo">
        Total a pagar por mês{' '}
        <Link className="pj-link" to={`${ROTA_GESTAO_AJUDA_CUSTO}/historico`}>ver o histórico</Link>
      </div>
      <div className="ac-graf">
        <div className="ac-graf-area" role="list" aria-label="Total a pagar por mês">
          {dados.map((d, i) => {
            const h = `${Math.round((d.total / maximo) * 100)}%`;
            const rotular = i === iMaior || i === dados.length - 1;
            const texto = `${rotuloMes(d.mes)}: ${formatarMoeda(d.total)} · ${d.qtd} ${d.origem === 'planilha' ? 'linha(s)' : 'lançamento(s)'} · ${ORIGEM[d.origem]}`;
            return (
              <div key={d.mes} className="ac-graf-col" role="listitem" tabIndex={0} aria-label={texto} style={{ '--h': h }}>
                <div className={`ac-graf-barra ${d.origem === 'gestao' ? 'ac-graf-barra--gestao' : ''}`} style={{ height: h }} />
                {rotular && <span className="ac-graf-rot">{formatarMoeda(d.total)}</span>}
                <span className="ac-graf-dica">{texto}</span>
              </div>
            );
          })}
        </div>
        <div className="ac-graf-eixo" aria-hidden="true">
          {dados.map((d) => <span key={d.mes}>{d.mes.slice(5)}/{d.mes.slice(2, 4)}</span>)}
        </div>
        {origens.length > 1 && (
          <div className="ac-graf-legenda">
            {origens.map((o) => (
              <span key={o}><i className={`ac-graf-barra${o === 'gestao' ? ' ac-graf-barra--gestao' : ''}`} />{ORIGEM[o]}</span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
