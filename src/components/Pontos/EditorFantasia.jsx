import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, ScanFace, Search, X, RotateCcw } from 'lucide-react';
import FotoFantasia from './FotoFantasia';
import { FANTASIAS, MASCOTES, ROSTO_MASCOTE, ROSTO_PADRAO, naOrdem, normalizarRosto } from '../../config/fantasias';
import { detectarRosto } from '../../utils/detectarRosto';
import { salvarFantasia } from '../../services/pontos';
import { buscarPessoas, fotosDoFeed } from '../../services/feed';
import { nomeProprio } from '../../utils/pessoas';

// Zoom da tela <-> largura do rosto na foto (fw): zoom 1 = enquadramento padrão.
const FW_BASE = ROSTO_PADRAO.fw;
const zoomDe = (fw) => FW_BASE / fw;
const fwDe = (zoom) => FW_BASE / zoom;

/**
 * Ajuste da fantasia: arrastar o rosto, zoom, girar, achar o rosto sozinho e,
 * na dupla de elfos, escolher o colega ou mascote e quem carrega quem.
 * Salva em pontos_fantasia.
 */
export default function EditorFantasia({ id, foto, nome, dados, fotoParceiro, onFechar, onSalvo }) {
  const f = FANTASIAS[id];
  const [rostos, setRostos] = useState(() => [
    dados?.rosto ? normalizarRosto(dados.rosto) : null,
    dados?.rosto_parceiro ? normalizarRosto(dados.rosto_parceiro) : null,
  ]);
  const [parceiro, setParceiro] = useState(
    dados?.parceiro_id ? { id: dados.parceiro_id, nome: dados.parceiro_nome, foto: fotoParceiro } : null,
  );
  const [mascote, setMascote] = useState(dados?.mascote || null);
  // Dupla de elfos: quem carrega quem (invertido = o outro carrega você).
  const [invertido, setInvertido] = useState(!!dados?.invertido);
  // rostos/ativo contam 0 = você, 1 = o outro; o buraco depende de quem carrega.
  const buracoDe = (i) => (f.comColega && invertido ? 1 - i : i);
  const [ativo, setAtivo] = useState(0);
  const [achando, setAchando] = useState(null); // índice do rosto sendo procurado
  const [aviso, setAviso] = useState('');
  const [salvando, setSalvando] = useState(false);
  const prevRef = useRef(null);
  const arrasto = useRef(null);

  const fotoDe = (i) => (i === 0 ? foto : mascote ? MASCOTES[mascote].img : parceiro?.foto);
  const mudar = (i, r) => setRostos((v) => v.map((x, k) => (k === i ? normalizarRosto(r) : x)));

  const achar = useCallback(async (i, src) => {
    if (!src) return;
    setAchando(i);
    setAviso('');
    try {
      const r = await detectarRosto(src);
      if (r) setRostos((v) => v.map((x, k) => (k === i ? r : x)));
      else setAviso('Não achei um rosto nessa foto. Ajuste arrastando e com o zoom.');
    } catch {
      setAviso('Não deu para achar o rosto agora. Ajuste arrastando e com o zoom.');
    } finally {
      setAchando(null);
    }
  }, []);

  // Primeira vez: acha o meu rosto sozinho.
  const jaAchou = useRef(false);
  useEffect(() => {
    if (jaAchou.current || rostos[0] || !foto) return;
    jaAchou.current = true;
    achar(0, foto);
  }, [achar, foto, rostos]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onFechar(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onFechar]);

  // Arrastar: o rosto segue o dedo/mouse dentro do buraco.
  const tamanhoFoto = (i) => {
    const img = prevRef.current?.querySelectorAll('.fantasia-rosto')[buracoDe(i)]?.querySelector('img');
    return img ? { w: img.offsetWidth, h: img.offsetHeight } : null;
  };
  const onDown = (e) => {
    if (!fotoDe(ativo)) return;
    const t = tamanhoFoto(ativo);
    if (!t) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    arrasto.current = { x: e.clientX, y: e.clientY, r: normalizarRosto(rostos[ativo]), t };
  };
  const onMove = (e) => {
    const a = arrasto.current;
    if (!a) return;
    mudar(ativo, { ...a.r, fx: a.r.fx - (e.clientX - a.x) / a.t.w, fy: a.r.fy - (e.clientY - a.y) / a.t.h });
  };
  const onUp = () => { arrasto.current = null; };

  // Colega da dupla
  const [busca, setBusca] = useState('');
  const [achados, setAchados] = useState([]);
  useEffect(() => {
    const termo = busca.trim();
    if (termo.length < 2) return undefined;
    let vivo = true;
    const t = setTimeout(() => {
      buscarPessoas(termo).then((r) => { if (vivo) setAchados(r); }).catch(() => {});
    }, 220);
    return () => { vivo = false; clearTimeout(t); };
  }, [busca]);

  const escolher = async (p) => {
    setBusca('');
    setAchados([]);
    setAtivo(1);
    setMascote(null);
    setParceiro({ id: p.id, nome: p.nome, foto: null });
    setRostos((v) => [v[0], null]);
    const r = await fotosDoFeed([p.id]);
    const src = r[p.id] || null;
    setParceiro({ id: p.id, nome: p.nome, foto: src });
    if (src) achar(1, src);
  };

  const escolherMascote = (k) => {
    setMascote(k);
    setParceiro(null);
    setAtivo(1);
    setRostos((v) => [v[0], ROSTO_MASCOTE]);
  };

  const salvar = async () => {
    setSalvando(true);
    setAviso('');
    try {
      await salvarFantasia({
        parceiroId: f.comColega ? (mascote ? null : parceiro?.id || null) : dados?.parceiro_id || null,
        rosto: rostos[0],
        rostoParceiro: f.comColega ? rostos[1] : dados?.rosto_parceiro || null,
        mascote: f.comColega ? mascote : dados?.mascote || null,
        invertido: f.comColega ? invertido : !!dados?.invertido,
      });
      onSalvo?.();
      onFechar();
    } catch (e) {
      setAviso(e.message);
      setSalvando(false);
    }
  };

  const r = normalizarRosto(rostos[ativo]);
  const pessoas = naOrdem(
    id,
    { foto, rosto: rostos[0], nome },
    { foto: fotoDe(1), rosto: rostos[1], nome: mascote ? MASCOTES[mascote].nome : parceiro?.nome },
    invertido,
  );
  const nomeDoColo = mascote ? MASCOTES[mascote].nome : parceiro ? nomeProprio(parceiro.nome).split(' ')[0] : 'Colega';
  const buraco = f.rostos[buracoDe(ativo)];

  return (
    <div className="fant-ed-fundo" onClick={onFechar}>
      <div className="fant-ed" role="dialog" aria-modal="true" aria-labelledby="fant-ed-tit" onClick={(e) => e.stopPropagation()}>
        <header className="fant-ed-head">
          <h2 id="fant-ed-tit">Ajustar a fantasia</h2>
          <button type="button" className="fant-ed-x" onClick={onFechar} aria-label="Fechar"><X size={18} /></button>
        </header>

        <div className="fant-ed-corpo">
          <div
            className="fant-ed-palco"
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
          >
            <FotoFantasia ref={prevRef} id={id} pessoas={pessoas} className="fant-ed-prev">
              {/* Contorno do rosto que está sendo ajustado */}
              <span
                className="fant-ed-alvo"
                style={{ left: `${buraco.x - buraco.w / 2}%`, top: `${buraco.y - buraco.h / 2}%`, width: `${buraco.w}%`, height: `${buraco.h}%` }}
              />
            </FotoFantasia>
            <p className="fant-ed-dica">Arraste para encaixar o rosto.</p>
          </div>

          <div className="fant-ed-ctrl">
            {f.comColega && (
              <>
                <div className="fant-ed-quem" role="group" aria-label="Qual rosto ajustar">
                  <button type="button" aria-pressed={ativo === 0} className={ativo === 0 ? 'is-on' : ''} onClick={() => setAtivo(0)}>Você</button>
                  <button type="button" aria-pressed={ativo === 1} className={ativo === 1 ? 'is-on' : ''} onClick={() => setAtivo(1)}>
                    {nomeDoColo}
                  </button>
                </div>
                <div className="fant-ed-campo">
                  <span>Quem carrega quem</span>
                  <div className="fant-ed-quem" role="group" aria-label="Quem carrega quem">
                    <button type="button" aria-pressed={!invertido} className={!invertido ? 'is-on' : ''} onClick={() => setInvertido(false)}>Você carrega</button>
                    <button type="button" aria-pressed={invertido} className={invertido ? 'is-on' : ''} onClick={() => setInvertido(true)}>Te carregam</button>
                  </div>
                </div>
                <label className="fant-ed-campo">
                  <span>Com quem</span>
                  <span className="fant-ed-busca">
                    <Search size={15} aria-hidden="true" />
                    <input
                      type="search"
                      value={busca}
                      onChange={(e) => { setBusca(e.target.value); if (e.target.value.trim().length < 2) setAchados([]); }}
                      placeholder={parceiro ? `${nomeProprio(parceiro.nome)} (buscar outro)` : 'Buscar colega pelo nome'}
                    />
                  </span>
                </label>
                {achados.length > 0 && (
                  <ul className="fant-ed-lista">
                    {achados.map((p) => (
                      <li key={p.id}><button type="button" onClick={() => escolher(p)}>{nomeProprio(p.nome)}</button></li>
                    ))}
                  </ul>
                )}
                <div className="fant-ed-campo">
                  <span>Ou um mascote</span>
                  <div className="fant-ed-mascotes">
                    {Object.entries(MASCOTES).map(([k, m]) => (
                      <button key={k} type="button" aria-pressed={mascote === k} className={mascote === k ? 'is-on' : ''}
                        onClick={() => escolherMascote(k)} title={m.nome}>
                        <img src={m.img} alt="" />
                        <span>{m.nome}</span>
                      </button>
                    ))}
                  </div>
                </div>
                {parceiro && !mascote && <p className="fant-ed-nota">{nomeProprio(parceiro.nome).split(' ')[0]} recebe um aviso no sino e pode sair quando quiser.</p>}
              </>
            )}

            {!(ativo === 1 && mascote) && (
              <button type="button" className="fant-btn is-sec" onClick={() => achar(ativo, fotoDe(ativo))}
                disabled={!fotoDe(ativo) || achando !== null}>
                {achando === ativo ? <Loader2 size={15} className="fant-spin" /> : <ScanFace size={15} aria-hidden="true" />}
                {achando === ativo ? 'Procurando o rosto…' : 'Achar o rosto sozinho'}
              </button>
            )}

            <label className="fant-ed-campo">
              <span>Zoom</span>
              <input type="range" min="0.4" max="3" step="0.01" value={zoomDe(r.fw)}
                onChange={(e) => mudar(ativo, { ...r, fw: fwDe(Number(e.target.value)) })} disabled={!fotoDe(ativo)} />
            </label>
            <label className="fant-ed-campo">
              <span>Girar</span>
              <input type="range" min="-45" max="45" step="1" value={r.giro}
                onChange={(e) => mudar(ativo, { ...r, giro: Number(e.target.value) })} disabled={!fotoDe(ativo)} />
            </label>
            <button type="button" className="fant-ed-zerar" onClick={() => mudar(ativo, ativo === 1 && mascote ? ROSTO_MASCOTE : null)} disabled={!fotoDe(ativo)}>
              <RotateCcw size={13} aria-hidden="true" /> Voltar ao padrão
            </button>

            {!fotoDe(ativo) && (
              <p className="fant-ed-nota">
                {ativo === 0 ? 'Sem foto no seu perfil do Microsoft 365: entram as suas iniciais.' : parceiro ? 'Esse colega não tem foto: entram as iniciais.' : 'Escolha o colega acima.'}
              </p>
            )}
            {aviso && <p className="fant-ed-aviso" role="status">{aviso}</p>}
          </div>
        </div>

        <footer className="fant-ed-acoes">
          <button type="button" className="fant-btn is-sec" onClick={onFechar}>Cancelar</button>
          <button type="button" className="fant-btn" onClick={salvar} disabled={salvando}>
            {salvando && <Loader2 size={15} className="fant-spin" />} Salvar
          </button>
        </footer>
      </div>
    </div>
  );
}
