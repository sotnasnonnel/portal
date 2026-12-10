import { useEffect, useMemo, useState } from 'react';
import { Download, AlertTriangle } from 'lucide-react';
import { Modal, Aviso, Campo } from '../components/ui';
import {
  registrarArquivo, confirmarImportacao, confirmarProvisionamento, cancelarLote, enviarComunicacao, dadosRecarga,
} from '../../lib/dados';
import {
  gerarTxtRecarga, linhasRecarga, gerarValidacao, nomesArquivos, hashConteudo, CABECALHO_RECARGA,
} from '../../lib/arquivos';
import { baixar, gravarXlsx } from '../../../fechamentoPj/lib/arquivos';
import {
  MIN_JUSTIFICATIVA, formatarMoeda, rotuloEmpresa,
} from '../../../../config/gestaoAjudaCusto';

const dataBr = (iso) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—');

/**
 * Conferência antes do download. Três arquivos por lote: o TXT de recarga do
 * RM (o hash dele fica registrado), a planilha de recarga do iFood e o CSV de
 * validação recarga x TXT. O TXT fica travado se o total não bater com o lote.
 */
export function DialogoBaixar({ lote, itens, config, onFechar, onFeito, notificar }) {
  const [gravando, setGravando] = useState('');
  const [dados, setDados] = useState({ carregando: true, mapa: new Map(), erro: '' });
  const nomes = nomesArquivos(lote.competencia);
  const rm = useMemo(() => config?.rm || {}, [config]);

  useEffect(() => {
    let vivo = true;
    dadosRecarga(lote.id).then(
      (mapa) => { if (vivo) setDados({ carregando: false, mapa, erro: '' }); },
      (e) => { if (vivo) setDados({ carregando: false, mapa: new Map(), erro: e.message }); },
    );
    return () => { vivo = false; };
  }, [lote.id]);

  const txt = useMemo(() => gerarTxtRecarga({ lote, lancamentos: itens, rm }), [lote, itens, rm]);
  const recarga = useMemo(() => linhasRecarga({ lancamentos: itens, dados: dados.mapa, rm }), [itens, dados.mapa, rm]);
  const validacao = useMemo(() => gerarValidacao({ lancamentos: itens, txt: txt.conteudo }), [itens, txt]);

  const totalBate = Math.abs(txt.total - Number(lote.total || 0)) < 0.005;
  const qtdBate = txt.prontos === itens.length && itens.length === Number(lote.qtd_itens || itens.length);
  const podeTxt = itens.length > 0 && txt.pendentes.length === 0 && totalBate && qtdBate;

  async function baixarTxt() {
    setGravando('txt');
    try {
      const hash = await hashConteudo(txt.bytes);
      await registrarArquivo(lote.id, hash);
      baixar(new Blob([txt.bytes], { type: 'text/plain' }), nomes.txt);
      notificar(`Arquivo ${nomes.txt} baixado.`);
      onFeito();
    } catch (e) {
      notificar(e.message, 'erro');
      setGravando('');
    }
  }

  async function baixarRecarga() {
    setGravando('recarga');
    try {
      await gravarXlsx([{
        nome: 'Planilha Modelo', cabecalho: CABECALHO_RECARGA, linhas: recarga.linhas, moeda: [13],
        larguras: [20, 42, 16, 14, 12, 12, 14, 14, 14, 12, 16, 14, 14, 14, 16],
      }], nomes.recarga);
      notificar(`Arquivo ${nomes.recarga} baixado.`);
    } catch (e) {
      notificar(e.message || 'Falha ao gerar a planilha.', 'erro');
    } finally {
      setGravando('');
    }
  }

  function baixarValidacao() {
    baixar(validacao.conteudo, nomes.validacao, 'text/csv;charset=utf-8');
    notificar(`Arquivo ${nomes.validacao} baixado.`);
  }

  return (
    <Modal titulo="Baixar arquivos do lote" subtitulo={`${lote.codigo} · ${rotuloEmpresa(lote.empresa)}`}
      onFechar={onFechar} bloqueado={Boolean(gravando)} largura="md"
      rodape={<button type="button" className="btn btn-ghost" onClick={onFechar} disabled={Boolean(gravando)}>Fechar</button>}>
      <div className="aclt-conta">
        <div className="pj-par"><small>Itens no lote</small><b>{itens.length}</b></div>
        <div className="pj-par"><small>Itens no TXT</small><b>{txt.prontos}</b></div>
        <div className="pj-par"><small>Total do lote</small><b>{formatarMoeda(lote.total)}</b></div>
        <div className="pj-par"><small>Total do TXT</small><b>{formatarMoeda(txt.total)}</b></div>
      </div>

      {itens.length === 0 && <Aviso tipo="erro">Este lote não tem itens.</Aviso>}
      {txt.pendentes.length > 0 && (
        <Aviso tipo="erro">
          <b>{txt.pendentes.length} pessoa(s) ficariam fora do TXT</b> por valor zerado. O TXT está travado porque o
          total não bateria com o do lote:
          <ul className="aclt-lista-pend">
            {txt.pendentes.map((p, i) => <li key={`${p.nome}-${i}`}><b>{p.nome}</b>: {p.faltas.join(', ')}</li>)}
          </ul>
        </Aviso>
      )}
      {txt.pendentes.length === 0 && itens.length > 0 && (!totalBate || !qtdBate) && (
        <Aviso tipo="erro">
          Os itens do lote não batem com o que foi gravado ao gerá-lo. Recarregue a página; se continuar,
          cancele o lote e gere de novo.
        </Aviso>
      )}

      <ul className="aclt-arquivos">
        <li>
          <div>
            <b>{nomes.txt}</b>
            <div className="ac-mini">Títulos no TOTVS RM (L + U), um por pessoa. Importar no Fluxus.</div>
          </div>
          <button type="button" className="btn btn-sm btn-primary" onClick={baixarTxt} disabled={!podeTxt || Boolean(gravando)}>
            <Download size={14} /> {gravando === 'txt' ? 'Gerando…' : 'Baixar'}
          </button>
        </li>
        <li>
          <div>
            <b>{nomes.recarga}</b>
            <div className="ac-mini">Planilha Modelo do iFood, com o valor na coluna Livre. Subir no iFood.</div>
          </div>
          <button type="button" className="btn btn-sm btn-primary" onClick={baixarRecarga}
            disabled={!itens.length || dados.carregando || Boolean(gravando)}>
            <Download size={14} /> {gravando === 'recarga' ? 'Gerando…' : 'Baixar'}
          </button>
        </li>
        <li>
          <div>
            <b>{nomes.validacao}</b>
            <div className="ac-mini">
              Recarga x TXT L x TXT U por pessoa.{' '}
              {validacao.divergentes ? <b className="ac-alterado">{validacao.divergentes} divergente(s)</b> : 'Tudo confere.'}
            </div>
          </div>
          <button type="button" className="btn btn-sm btn-outline" onClick={baixarValidacao} disabled={!itens.length || Boolean(gravando)}>
            <Download size={14} /> Baixar
          </button>
        </li>
      </ul>

      {dados.erro && <Aviso tipo="erro">Não foi possível carregar CPF e nascimento: {dados.erro}</Aviso>}
      {!dados.carregando && recarga.pendentes.length > 0 && (
        <Aviso tipo="alerta">
          <b>{recarga.pendentes.length} pessoa(s) com dado obrigatório faltando na planilha de recarga.</b> Ela pode ser
          baixada, mas o iFood recusa a linha incompleta. Complete o CPF na concessão (tela Concessões); a data de
          nascimento vem do cadastro do colaborador.
          <ul className="aclt-lista-pend">
            {recarga.pendentes.map((p, i) => <li key={`${p.nome}-${i}`}><b>{p.nome}</b>: falta {p.faltas.join(', ')}</li>)}
          </ul>
        </Aviso>
      )}

      {lote.arquivo_versao > 0 && (
        <p className="ac-mini">
          O TXT deste lote já foi baixado {lote.arquivo_versao} vez(es). Baixar de novo registra uma nova versão.
        </p>
      )}
      <p className="ac-mini">
        Nada é importado sozinho: depois de importar no Fluxus e no iFood, volte aqui e use “Confirmar importação”.
      </p>
    </Modal>
  );
}

export function DialogoImportacao({ lote, itens, onFechar, onFeito, notificar }) {
  const [rejeitados, setRejeitados] = useState(() => new Set());
  const [gravando, setGravando] = useState(false);

  function alternar(id) {
    setRejeitados((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  }

  async function confirmar() {
    setGravando(true);
    try {
      await confirmarImportacao(lote.id, [...rejeitados]);
      notificar(rejeitados.size
        ? `Importação confirmada. ${rejeitados.size} item(ns) voltaram para a fila.`
        : 'Importação confirmada.');
      onFeito();
    } catch (e) {
      notificar(e.message, 'erro');
      setGravando(false);
    }
  }

  return (
    <Modal titulo="Confirmar importação" subtitulo={`${lote.codigo} · ${rotuloEmpresa(lote.empresa)}`}
      onFechar={onFechar} bloqueado={gravando}
      rodape={(
        <>
          <button type="button" className="btn btn-ghost" onClick={onFechar} disabled={gravando}>Voltar</button>
          <button type="button" className="btn btn-primary" onClick={confirmar} disabled={gravando}>
            {gravando ? 'Confirmando…' : 'Confirmar importação'}
          </button>
        </>
      )}>
      {!lote.arquivo_versao && (
        <Aviso tipo="alerta">O arquivo deste lote ainda não foi baixado por esta tela.</Aviso>
      )}
      <p>
        Confirme só depois de importar o arquivo no {lote.destino === 'ifood' ? 'iFood' : 'Fluxus'}. Se algum
        item foi rejeitado lá, marque abaixo: ele sai do lote e volta para a fila de itens liberados.
      </p>
      <div className="aclt-rejeitar">
        {itens.map((l) => (
          <label key={l.id}>
            <input type="checkbox" checked={rejeitados.has(l.id)} onChange={() => alternar(l.id)} disabled={gravando} />
            <span>{l.colaborador_nome}</span>
            <span className="ac-num">{formatarMoeda(l.valor)}</span>
          </label>
        ))}
      </div>
      {rejeitados.size > 0 && (
        <p className="ac-mini">{rejeitados.size} rejeitado(s). O total do lote será recalculado.</p>
      )}
    </Modal>
  );
}

// Resposta da edge function: aceita { enviados, falhas } ou { sent, failed }.
function resumoEnvio(r) {
  const enviados = r?.enviados ?? r?.sent ?? r?.ok ?? null;
  const falhas = r?.falhas ?? r?.failed ?? r?.erros ?? null;
  const n = (v) => (Array.isArray(v) ? v.length : Number(v) || 0);
  return { enviados: enviados == null ? null : n(enviados), falhas: falhas == null ? 0 : n(falhas) };
}

export function DialogoProvisionamento({ lote, onFechar, onFeito, notificar }) {
  const jaProvisionado = lote.status === 'provisionado';
  const [data, setData] = useState(lote.data_prevista || '');
  const [fase, setFase] = useState('form'); // form | gravando | resultado
  const [resultado, setResultado] = useState(null);

  async function confirmar() {
    setFase('gravando');
    try {
      await confirmarProvisionamento(lote.id, data);
    } catch (e) {
      notificar(e.message, 'erro');
      setFase('form');
      return;
    }
    let envio;
    try {
      envio = { ok: true, ...resumoEnvio(await enviarComunicacao({ modo: 'provisionamento', lote_id: lote.id })) };
    } catch (e) {
      envio = { ok: false, erro: e.message };
    }
    setResultado(envio);
    setFase('resultado');
  }

  if (fase === 'resultado') {
    return (
      <Modal titulo="Provisionamento confirmado" subtitulo={lote.codigo} onFechar={onFeito}
        rodape={<button type="button" className="btn btn-primary" onClick={onFeito}>Fechar</button>}>
        <Aviso tipo="sucesso">
          Provisionamento salvo, com pagamento previsto para <b>{dataBr(data)}</b>.
        </Aviso>
        {resultado.ok ? (
          <Aviso tipo={resultado.falhas ? 'alerta' : 'info'}>
            {resultado.enviados != null
              ? <>E-mails enviados: <b>{resultado.enviados}</b>. </>
              : 'Envio dos e-mails solicitado. '}
            {resultado.falhas > 0 && <>Falhas: <b>{resultado.falhas}</b> (veja em Comunicações).</>}
          </Aviso>
        ) : (
          <Aviso tipo="alerta">
            Os e-mails não saíram: {resultado.erro}. O provisionamento em si está salvo; o envio pode ser
            conferido em Comunicações.
          </Aviso>
        )}
      </Modal>
    );
  }

  const gravando = fase === 'gravando';
  return (
    <Modal titulo={jaProvisionado ? 'Alterar data prevista' : 'Confirmar provisionamento'}
      subtitulo={`${lote.codigo} · ${rotuloEmpresa(lote.empresa)}`} onFechar={onFechar} bloqueado={gravando}
      rodape={(
        <>
          <button type="button" className="btn btn-ghost" onClick={onFechar} disabled={gravando}>Voltar</button>
          <button type="button" className="btn btn-primary" onClick={confirmar} disabled={gravando || !data}>
            {gravando ? 'Salvando…' : 'Confirmar e avisar'}
          </button>
        </>
      )}>
      <p>
        {jaProvisionado
          ? 'A nova data vale para todo o lote. Gestor e beneficiários recebem um novo e-mail com a previsão atualizada.'
          : 'Ao confirmar, gestor e beneficiários recebem um e-mail com o valor e a previsão de pagamento.'}
      </p>
      <Campo rotulo="Data prevista de pagamento" obrigatorio>
        <input type="date" className="form-input" value={data} onChange={(e) => setData(e.target.value)} disabled={gravando} />
      </Campo>
    </Modal>
  );
}

export function DialogoCancelar({ lote, onFechar, onFeito, notificar }) {
  const [motivo, setMotivo] = useState('');
  const [gravando, setGravando] = useState(false);
  const ok = motivo.trim().length >= MIN_JUSTIFICATIVA;

  async function confirmar() {
    setGravando(true);
    try {
      await cancelarLote(lote.id, motivo.trim());
      notificar('Lote cancelado. Os itens voltaram para a fila.');
      onFeito();
    } catch (e) {
      notificar(e.message, 'erro');
      setGravando(false);
    }
  }

  return (
    <Modal titulo="Cancelar lote" subtitulo={lote.codigo} onFechar={onFechar} bloqueado={gravando}
      rodape={(
        <>
          <button type="button" className="btn btn-ghost" onClick={onFechar} disabled={gravando}>Voltar</button>
          <button type="button" className="btn btn-danger" onClick={confirmar} disabled={gravando || !ok}>
            <AlertTriangle size={16} /> {gravando ? 'Cancelando…' : 'Cancelar lote'}
          </button>
        </>
      )}>
      <p>
        Os {lote.qtd_itens} item(ns) voltam para a fila de liberados. Se o arquivo já foi baixado, descarte-o:
        ele não deve ser importado.
      </p>
      <Campo rotulo="Motivo" obrigatorio dica={`Mínimo de ${MIN_JUSTIFICATIVA} caracteres.`}>
        <textarea className="form-input" rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} disabled={gravando} />
      </Campo>
    </Modal>
  );
}
