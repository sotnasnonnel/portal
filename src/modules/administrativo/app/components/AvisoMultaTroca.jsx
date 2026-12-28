import { useEffect, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { buscarAtivoPorSerie } from '../../../ti/lib/ti';
import { multaDoAtivo } from '../../../ti/lib/multa';
import { fmtDate, money } from '../../../ti/lib/formato';

/**
 * Multa por devolução antecipada na troca de equipamento (ti/troca-equipamentos).
 * Só aparece para quem a RLS de ti_ativos deixa ver o equipamento: a pessoa, os
 * gestores acima dela e o time de TI. Nos outros serviços não mostra nada.
 */
export default function AvisoMultaTroca({ classe, servico, numeroSerie }) {
  const serie = classe === 'ti' && servico === 'troca-equipamentos'
    ? String(numeroSerie || '').trim() : '';
  const [consulta, setConsulta] = useState({ serie: '', ativo: null, erro: '' });

  useEffect(() => {
    if (!serie) return undefined;
    let vivo = true;
    // Espera a pessoa terminar de digitar o número.
    const espera = setTimeout(() => {
      buscarAtivoPorSerie(serie)
        .then((ativo) => { if (vivo) setConsulta({ serie, ativo, erro: '' }); })
        .catch((e) => { if (vivo) setConsulta({ serie, ativo: null, erro: e.message }); });
    }, 400);
    return () => { vivo = false; clearTimeout(espera); };
  }, [serie]);

  // Resposta de outro número de série não vale para o que está na tela.
  if (!serie || consulta.serie !== serie) return null;
  const multa = multaDoAtivo(consulta.ativo);
  if (!multa && !consulta.erro) return null;

  return (
    <div className={`adm-aviso ${consulta.erro || multa.valor > 0 ? 'tom-erro' : 'tom-info'}`} role="status">
      <AlertCircle size={16} aria-hidden="true" />
      <span>
        {consulta.erro || (multa.valor > 0 ? (
          <>
            <strong>Multa por devolução antecipada: {money(multa.valor)}</strong>
            {' '}({consulta.ativo.data_devolucao ? 'devolvido em' : 'se devolver hoje,'} {fmtDate(multa.devolucao)}).
            {' '}O contrato deste equipamento vai até {fmtDate(multa.vencimento)}:
            {' '}{multa.meses === 1 ? 'falta 1 mês' : `faltam ${multa.meses} meses`}.
          </>
        ) : `Sem multa por devolução: o contrato deste equipamento venceu em ${fmtDate(multa.vencimento)}.`)}
      </span>
    </div>
  );
}
