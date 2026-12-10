import { useState } from 'react';
import { Campo, Aviso } from '../components/ui';
import { salvarConfig } from '../../lib/dados';
import { RM_RECARGA_PADRAO } from '../../lib/arquivos';

const CAMPOS_RM = [
  ['coligadaTitulo', 'Coligada do título (L)'],
  ['fornecedor', 'Fornecedor da recarga (código RM)'],
  ['coligadaRateio', 'Coligada do rateio (U)'],
  ['centroCusto', 'Centro de custo do rateio'],
  ['natureza', 'Natureza financeira'],
  ['tipoDocumento', 'Tipo de documento'],
  ['contaCaixa', 'Conta/caixa'],
  ['serie', 'Série'],
  ['diaVencimento', 'Dia do vencimento (sem data prevista)'],
  ['cnpjRecarga', 'CNPJ da planilha de recarga'],
];

/** Parâmetros do TXT de recarga e da planilha do iFood (ac_config.rm). */
export default function ParametrosArquivos({ config, onSalvo, notificar }) {
  const [rm, setRm] = useState(() => ({ ...(config?.rm || {}) }));
  const [gravando, setGravando] = useState(false);

  const setCampo = (k) => (e) => setRm((r) => ({ ...r, [k]: e.target.value }));

  async function salvar() {
    setGravando(true);
    try {
      const rmLimpo = Object.fromEntries(Object.entries(rm).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]));
      await salvarConfig({ rm: rmLimpo, ifood: config?.ifood || null });
      notificar('Parâmetros salvos.');
      onSalvo();
    } catch (e) {
      notificar(e.message, 'erro');
    } finally {
      setGravando(false);
    }
  }

  return (
    <details className="pj-cartao aclt-param">
      <summary>Parâmetros dos arquivos</summary>
      <Aviso tipo="info">
        Os valores padrão são os do arquivo real AJUDA_CUSTO_12_2026_TOTVS_RECARGA.txt. Campo vazio usa o padrão.
        Só mude com o Financeiro: o TXT entra assim no Fluxus.
      </Aviso>
      <div className="pj-form-grid">
        {CAMPOS_RM.map(([k, rotulo]) => (
          <Campo key={k} rotulo={rotulo} dica={`Padrão: ${RM_RECARGA_PADRAO[k]}`}>
            <input type="text" className="form-input" value={rm[k] ?? ''} placeholder={RM_RECARGA_PADRAO[k]}
              onChange={setCampo(k)} disabled={gravando} />
          </Campo>
        ))}
      </div>
      <div className="aclt-param-rodape">
        <button type="button" className="btn btn-primary" onClick={salvar} disabled={gravando}>
          {gravando ? 'Salvando…' : 'Salvar parâmetros'}
        </button>
      </div>
    </details>
  );
}
