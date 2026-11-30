import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import SearchSelect from './SearchSelect';
import { listarObrasOrganograma } from '../../services/obrasOrganograma';
import { acharObra, normalizarCodigoObra } from '../../utils/obras';
import './CampoObra.css';

// O campo de obra / cliente / contrato / centro de custo do portal. Lista
// suspensa vinda do organograma, com escape para digitar.
//
// Existe porque o mesmo campo estava escrito oito vezes, metade como texto
// livre: o código do projeto chegava "ADMB-CT27", "Engenharia Digital" ou "N/A"
// no mesmo campo, e nenhum relatório por obra fechava depois.
//
// O escape para digitar NÃO é enfeite e não deve ser removido: obra recém
// fechada que o organograma ainda não publicou, rateio entre obras, centro novo.
// Travar o campo não faz o dado aparecer — faz a pessoa desistir do pedido ou
// escolher a obra errada de propósito, que é pior que um texto livre honesto.
//
// `onChange(codigo, obra)`: `obra` é o registro do organograma quando veio da
// lista, e null quando foi digitado — quem precisa do cliente junto (Mobilização,
// Nova Vaga) lê dele em vez de procurar de novo.

const OUTRA = '__outra__';   // sentinela da opção "digitar"; nunca é gravada

export default function CampoObra({
  value = '',
  onChange,
  id,
  placeholder = 'Selecione a obra…',
  disabled = false,
  ariaLabel,
  erro = '',
}) {
  const [obras, setObras] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [falhou, setFalhou] = useState(false);
  // Escolha explícita de digitar. Separado de `obraDoValor` para não voltar
  // sozinho para a lista enquanto a pessoa digita um código que existe.
  const [digitando, setDigitando] = useState(false);

  useEffect(() => {
    let vivo = true;
    listarObrasOrganograma()
      .then((lista) => { if (vivo) { setObras(lista); setCarregando(false); } })
      .catch(() => { if (vivo) { setFalhou(true); setCarregando(false); } });
    return () => { vivo = false; };
  }, []);

  // A obra do valor gravado. Resolve também quem foi gravado só com o cod_ct
  // ("VALE-CT01" -> "VALE-CT01-GERE"), que é como Frota e Alojamentos pediam o
  // campo antes. Não reescreve o valor: só mostra a obra certa na lista.
  const obraDoValor = acharObra(obras, value);
  const gravadoDiferente = !!obraDoValor
    && normalizarCodigoObra(obraDoValor.codPhd) !== normalizarCodigoObra(value);

  const semLista = falhou || obras.length === 0;
  // Digita quando não há lista, quando a pessoa pediu, ou quando o valor gravado
  // não é nenhuma obra ativa (obra encerrada, texto antigo, rateio).
  const digitavel = semLista || digitando || (!!value.trim() && !obraDoValor);

  if (carregando) {
    return (
      <div className="campo-obra">
        <span className="form-hint campo-obra-carregando">
          <Loader2 size={13} className="animate-spin" /> Carregando as obras do organograma…
        </span>
      </div>
    );
  }

  if (digitavel) {
    return (
      <div className="campo-obra">
        <input
          id={id}
          className={`form-input${erro ? ' error' : ''}`}
          type="text"
          value={value}
          disabled={disabled}
          aria-label={ariaLabel}
          placeholder="Digite o código da obra (ex.: ADMB-CT16-PORT)"
          onChange={(e) => onChange(e.target.value, null)}
        />
        <span className="form-hint campo-obra-dica">
          {falhou
            ? 'Não foi possível ler as obras do organograma — informe o código à mão.'
            : obras.length === 0
              ? 'Nenhuma obra ativa no organograma — informe o código à mão.'
              : 'Código digitado à mão.'}
          {!semLista && (
            <>
              {' '}
              <button
                type="button"
                className="campo-obra-link"
                onClick={() => { setDigitando(false); onChange('', null); }}
              >
                Escolher da lista
              </button>
            </>
          )}
        </span>
        {erro && <span className="form-error">{erro}</span>}
      </div>
    );
  }

  return (
    <div className="campo-obra">
      <SearchSelect
        value={obraDoValor ? obraDoValor.codPhd : ''}
        disabled={disabled}
        placeholder={placeholder}
        ariaLabel={ariaLabel}
        onChange={(v) => {
          if (v === OUTRA) { setDigitando(true); onChange('', null); return; }
          onChange(v, obras.find((o) => o.codPhd === v) || null);
        }}
        options={[
          ...obras.map((o) => ({ value: o.codPhd, label: o.rotulo })),
          { value: OUTRA, label: 'Não está na lista — digitar o código' },
        ]}
      />
      {gravadoDiferente && (
        <span className="form-hint campo-obra-dica">
          Gravado como <strong>{value}</strong>.
        </span>
      )}
      {erro && <span className="form-error">{erro}</span>}
    </div>
  );
}
