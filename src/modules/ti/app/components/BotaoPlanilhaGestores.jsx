import { useState } from 'react';
import { Download } from 'lucide-react';
import { useTi } from './TiContext';
import { exportarPorGestor } from '../../lib/exportar';
import { carregarPlanilhaCompleta } from '../../lib/ti';
import { emailChave } from '../../lib/regras';

/** Por responsável (sem responsável no fim) e, dentro dele, por série. */
const ordenar = (lista, nomeDe) => [...lista].sort((x, y) => (!x.responsavel - !y.responsavel)
  || nomeDe(x.responsavel).localeCompare(nomeDe(y.responsavel), 'pt-BR')
  || String(x.numero_serie).localeCompare(String(y.numero_serie), 'pt-BR'));

/**
 * Baixa a planilha "Ativos por gestor" (série, equipamento, responsável,
 * e-mail, gerente executivo, gerente PHD e valor).
 *
 * Com `ativos`, exporta essa lista (a tela filtrada). Sem, exporta tudo:
 *   * time de TI: tudo o que já está carregado;
 *   * quem tem colaboradores.ti_planilha: todos os ativos, lidos pela função
 *     ti_planilha_gestores() (a RLS só mostraria os da própria pessoa);
 *   * os demais: o que a pessoa enxerga.
 */
export default function BotaoPlanilhaGestores({ ativos, rotulo = 'Exportar por gestor' }) {
  const {
    dados, nomeDe, toast, podeEscrever,
  } = useTi();
  const [baixando, setBaixando] = useState(false);
  const temAlgo = ativos ? ativos.length > 0 : true;

  const baixar = async () => {
    setBaixando(true);
    try {
      let lista = ativos;
      let pessoas = dados.pessoas;
      if (!lista && !podeEscrever) {
        const completa = await carregarPlanilhaCompleta();
        if (completa.ativos.length) {
          pessoas = completa.pessoas;
          const nomes = new Map(pessoas.map((p) => [emailChave(p.email), p.nome]));
          lista = ordenar(completa.ativos, (e) => nomes.get(emailChave(e)) || e || '');
        }
      }
      lista = lista || ordenar(dados.ativos, nomeDe);
      if (!lista.length) {
        toast('Nenhum equipamento para exportar.', 'err');
        return;
      }
      await exportarPorGestor(lista, pessoas);
    } catch (e) {
      toast(e.message, 'err');
    } finally {
      setBaixando(false);
    }
  };

  return (
    <button
      type="button"
      className="ti-btn"
      onClick={baixar}
      disabled={!temAlgo || baixando}
      title="Nº de série, equipamento, responsável, e-mail, gerente executivo, gerente PHD e valor mensal"
    >
      <Download size={15} aria-hidden="true" /> {baixando ? 'Gerando…' : rotulo}
    </button>
  );
}
