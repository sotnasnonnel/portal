import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle, CheckCircle2, Download, Loader2, Pencil, Play, RefreshCw,
} from 'lucide-react';
import { AWARDS_CATEGORIA_LABEL, AWARDS_PERGUNTAS } from '../../../../config/programas';
import { trocarVideo, urlDaApresentacao, urlParaAssistir } from '../../lib/awards';
import { ACEITA_VIDEO, erroDoVideo, nomeDoProjeto } from '../../lib/awardsRegras';
import { BotaoExcluir, Casca } from '../components/Detalhe';

/**
 * Popup com as respostas do projeto. Quem cadastrou recebe `podeMexer` durante o prazo.
 * Com `onVideoTrocado` aparece "Trocar vídeo": para quem cadastrou (inscrições e votação)
 * e, em Projetos inscritos, para quem avalia.
 */
export default function DetalheProjeto({
  projeto, podeMexer = false, onFechar, onExcluir, onVideoTrocado,
}) {
  const [baixando, setBaixando] = useState(false);
  const [carregandoVideo, setCarregandoVideo] = useState(false);
  const [videoUrl, setVideoUrl] = useState('');
  const [excluindo, setExcluindo] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onFechar(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onFechar]);

  const assistir = async () => {
    setCarregandoVideo(true);
    setErro('');
    try {
      setVideoUrl(await urlParaAssistir(projeto.video));
    } catch (e) {
      setErro(e.message);
    } finally {
      setCarregandoVideo(false);
    }
  };

  const baixar = async (arquivo) => {
    setBaixando(true);
    setErro('');
    try {
      window.location.href = await urlDaApresentacao(arquivo);
    } catch (e) {
      setErro(e.message);
    } finally {
      setBaixando(false);
    }
  };

  const excluir = async () => {
    setExcluindo(true);
    setErro('');
    try {
      await onExcluir(projeto);
      onFechar();
    } catch (e) {
      setErro(e.message);
      setExcluindo(false);
    }
  };

  const enviadoEm = new Date(projeto.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

  return (
    <Casca
      titulo={`#${projeto.numero} · ${nomeDoProjeto(projeto)}`}
      onFechar={onFechar}
      etiquetas={<span className="pg-badge tom-destaque">{AWARDS_CATEGORIA_LABEL[projeto.categoria]}</span>}
      acoes={(
        <>
          {podeMexer && (
            <>
              <BotaoExcluir rotulo="Excluir este projeto?" excluindo={excluindo} onExcluir={excluir} />
              <span className="pg-modal-pe-espaco" />
              <Link className="pg-btn pg-btn-ghost" to={`/programas/awards/${projeto.id}/editar`}>
                <Pencil size={15} /> Editar
              </Link>
            </>
          )}
          <button type="button" className="pg-btn pg-btn-primary" onClick={onFechar}>Fechar</button>
        </>
      )}
    >
      {erro && <div className="pg-aviso tom-erro"><AlertCircle size={16} /> {erro}</div>}

      <dl className="pg-det-campos">
        <div><dt>Cadastrado por</dt><dd>{projeto.autorNome || '—'}</dd></div>
        <div><dt>Enviado em</dt><dd>{enviadoEm}</dd></div>
      </dl>

      {AWARDS_PERGUNTAS.map(({ campo, label }, i) => (
        <section className="pg-det-bloco" key={campo}>
          <h3>{i + 1}. {label}</h3>
          <p className="pg-det-texto">{projeto[campo]}</p>
        </section>
      ))}

      <section className="pg-det-bloco">
        <h3>9. Vídeo do Projeto</h3>
        {projeto.video && <p className="pg-campo-dica" style={{ marginTop: 0 }}>{projeto.video.nome}</p>}
        {!projeto.video ? (
          <p className="pg-det-texto">Nenhum vídeo enviado.</p>
        ) : videoUrl ? (
          <video className="pg-aw-video" src={videoUrl} controls autoPlay playsInline />
        ) : (
          <div className="pg-acoes" style={{ marginTop: 0 }}>
            <button type="button" className="pg-btn pg-btn-primary pg-btn-sm" onClick={assistir} disabled={carregandoVideo}>
              {carregandoVideo ? <Loader2 size={15} className="pg-spin" /> : <Play size={15} />} Assistir
            </button>
            <button type="button" className="pg-btn pg-btn-ghost pg-btn-sm" onClick={() => baixar(projeto.video)} disabled={baixando}>
              <Download size={15} /> Baixar
            </button>
          </div>
        )}
        {onVideoTrocado && (
          <TrocarVideo
            projeto={projeto}
            onTrocado={(atualizado) => { setVideoUrl(''); onVideoTrocado(atualizado); }}
          />
        )}
      </section>

      <section className="pg-det-bloco">
        <h3>10. Apresentação do Projeto</h3>
        {projeto.apresentacao ? (
          <button type="button" className="pg-btn pg-btn-ghost pg-btn-sm" onClick={() => baixar(projeto.apresentacao)} disabled={baixando}>
            {baixando ? <Loader2 size={15} className="pg-spin" /> : <Download size={15} />}
            {' '}{projeto.apresentacao.nome}
          </button>
        ) : <p className="pg-det-texto">Nenhum arquivo enviado.</p>}
      </section>
    </Casca>
  );
}

/**
 * Troca do vídeo depois das inscrições (pedido de um inscrito com a votação
 * aberta). Escolhe o arquivo, confirma e acompanha o envio; o vídeo antigo é
 * apagado do armazenamento depois que o novo está gravado.
 */
function TrocarVideo({ projeto, onTrocado }) {
  const [arquivo, setArquivo] = useState(null);
  const [progresso, setProgresso] = useState(null);
  const [erro, setErro] = useState('');
  const [feito, setFeito] = useState(false);
  const [rodada, setRodada] = useState(0);

  const escolher = (e) => {
    const escolhido = e.target.files?.[0] || null;
    setFeito(false);
    const problema = escolhido && erroDoVideo(escolhido);
    if (problema) { setErro(problema); setArquivo(null); setRodada((r) => r + 1); return; }
    setErro('');
    setArquivo(escolhido);
  };

  const cancelar = () => { setArquivo(null); setErro(''); setRodada((r) => r + 1); };

  const trocar = async () => {
    setErro('');
    setProgresso(0);
    try {
      const atualizado = await trocarVideo(projeto, arquivo, setProgresso);
      setArquivo(null);
      setRodada((r) => r + 1);
      setFeito(true);
      onTrocado(atualizado);
    } catch (e) {
      setErro(e.message);
    } finally {
      setProgresso(null);
    }
  };

  const enviando = progresso != null;

  return (
    <div className="pg-aw-trocar" style={{ marginTop: 12 }}>
      {erro && <div className="pg-aviso tom-erro"><AlertCircle size={16} /> {erro}</div>}
      {feito && <div className="pg-aviso tom-ok"><CheckCircle2 size={16} /> Vídeo trocado. O anterior foi apagado.</div>}

      {!arquivo ? (
        <label className="pg-btn pg-btn-ghost pg-btn-sm" style={{ cursor: 'pointer' }}>
          <RefreshCw size={15} /> Trocar vídeo
          <input key={rodada} type="file" accept={ACEITA_VIDEO} onChange={escolher} hidden />
        </label>
      ) : (
        <>
          <p className="pg-campo-dica" style={{ marginTop: 0 }}>
            O vídeo atual{projeto.video ? ` (${projeto.video.nome})` : ''} será apagado e substituído por{' '}
            <strong>{arquivo.name}</strong>. Os votos não mudam.
          </p>
          {enviando && (
            <div className="pg-aw-progresso" role="status">
              <span>Enviando o vídeo… {Math.round(progresso * 100)}%. Não feche esta janela.</span>
              <div className="pg-aw-progresso-barra"><span style={{ width: `${progresso * 100}%` }} /></div>
            </div>
          )}
          <div className="pg-acoes" style={{ marginTop: 8 }}>
            <button type="button" className="pg-btn pg-btn-ghost pg-btn-sm" onClick={cancelar} disabled={enviando}>
              Cancelar
            </button>
            <button type="button" className="pg-btn pg-btn-primary pg-btn-sm" onClick={trocar} disabled={enviando}>
              {enviando ? <Loader2 size={15} className="pg-spin" /> : <RefreshCw size={15} />} Substituir vídeo
            </button>
          </div>
        </>
      )}
    </div>
  );
}
