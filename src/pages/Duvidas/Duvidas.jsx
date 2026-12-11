import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle, ArrowLeft, ArrowRight, Check, ChevronDown, ExternalLink, HelpCircle, Info,
  Link2, Mail, MessageCircle, Search, X,
} from 'lucide-react';
import {
  CONTATO_DP, GUIAS_DUVIDAS, respostasDaBusca, secaoCasa, trechosDestacados,
} from '../../config/duvidas';
import './Duvidas.css';

/**
 * Dúvidas: os guias do DP (PHD Experience e Ajuda de Custo) para consulta.
 *
 * Folha de leitura sem menu lateral, como o Aviso de Privacidade. O texto sai
 * todo de config/duvidas.js; aqui só se monta.
 *
 * Guia e busca ficam na URL (?guia=…&q=…) e a seção no hash (#saude), para o
 * DP mandar o link certo ("veja aqui") e o voltar do navegador funcionar.
 * Buscando, as respostas soltas (pergunta, linha de tabela) vêm antes das
 * seções: a pessoa chega com uma pergunta, não com um capítulo.
 */

// Texto com os termos da busca destacados.
function Hl({ children, busca }) {
  if (!busca || typeof children !== 'string') return children;
  return trechosDestacados(children, busca).map((p, i) => (p.m ? <mark key={i}>{p.t}</mark> : p.t));
}

// E-mail e telefone viram link: no celular, um toque já liga ou escreve.
const RE_CONTATO = /([\w.+-]+@[\w-]+(?:\.[\w-]+)+|\(\d{2}\)\s?\d{4,5}-\d{4}|0800 \d{3} \d{4}|4004-\d{4})/g;
function ComContatos({ texto, busca }) {
  const partes = texto.split(RE_CONTATO);
  if (partes.length === 1) return <Hl busca={busca}>{texto}</Hl>;
  return partes.map((p, i) => {
    if (i % 2 === 0) return <Hl key={i} busca={busca}>{p}</Hl>;
    const href = p.includes('@') ? `mailto:${p}` : `tel:${p.replace(/\D/g, '')}`;
    return <a key={i} href={href} className="duv-contato-link">{p}</a>;
  });
}

function Bloco({ b, busca }) {
  if (b.p) return <p><Hl busca={busca}>{b.p}</Hl></p>;
  if (b.passos) return <ol className="duv-passos">{b.passos.map((t) => <li key={t}><Hl busca={busca}>{t}</Hl></li>)}</ol>;
  if (b.lista) return <ul className="duv-lista">{b.lista.map((t) => <li key={t}><Hl busca={busca}>{t}</Hl></li>)}</ul>;
  if (b.aviso) {
    const alerta = b.aviso.tipo === 'alerta';
    const Icone = alerta ? AlertTriangle : Info;
    return (
      <div className={`duv-aviso${alerta ? ' alerta' : ''}`}>
        <Icone size={16} aria-hidden="true" />
        <div><strong><Hl busca={busca}>{b.aviso.titulo}</Hl></strong><p><Hl busca={busca}>{b.aviso.texto}</Hl></p></div>
      </div>
    );
  }
  if (b.links) {
    return (
      <div className="duv-links">
        {b.links.map(([rotulo, url]) => (
          <a key={url} href={url} target="_blank" rel="noopener noreferrer">
            {rotulo} <ExternalLink size={13} aria-hidden="true" />
          </a>
        ))}
      </div>
    );
  }
  if (b.faq) {
    return (
      <dl className="duv-faq">
        {b.faq.map(([q, a]) => (
          <div key={q}><dt><Hl busca={busca}>{q}</Hl></dt><dd><Hl busca={busca}>{a}</Hl></dd></div>
        ))}
      </dl>
    );
  }
  if (b.tabela) {
    const { cabecalho, linhas } = b.tabela;
    // Duas colunas ("Tema | Detalhamento") são pares de termo e explicação:
    // leem melhor como lista do que como tabela, em qualquer largura.
    if (cabecalho.length === 2) {
      return (
        <dl className="duv-def" aria-label={cabecalho.join(' e ')}>
          {linhas.map(([termo, texto]) => (
            <div key={termo}>
              <dt><Hl busca={busca}>{termo}</Hl></dt>
              <dd><ComContatos texto={texto} busca={busca} /></dd>
            </div>
          ))}
        </dl>
      );
    }
    // Três ou mais colunas: tabela no desktop; no celular cada linha vira um
    // cartão, com o nome da coluna antes de cada valor (data-rotulo, no CSS).
    return (
      <table className="duv-tabela">
        <thead><tr>{cabecalho.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
        <tbody>
          {linhas.map((linha) => (
            <tr key={linha.join('|')}>
              {linha.map((celula, i) => (
                <td key={i} data-rotulo={cabecalho[i]}><Hl busca={busca}>{celula}</Hl></td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  return null;
}

function FaleComDp({ titulo = 'Não achou sua resposta?' }) {
  return (
    <div className="duv-contato">
      <MessageCircle size={20} aria-hidden="true" />
      <div className="duv-contato-txt">
        <strong>{titulo}</strong>
        <span>O Departamento Pessoal é o canal oficial para as dúvidas de benefícios e rotina.</span>
      </div>
      <div className="duv-contato-acoes">
        <a className="duv-btn primario" href={`mailto:${CONTATO_DP.email}?subject=${encodeURIComponent('Dúvida pelo Portal PHD')}`}>
          <Mail size={15} aria-hidden="true" /> Escrever ao DP
        </a>
      </div>
    </div>
  );
}

export default function Duvidas() {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const guia = GUIAS_DUVIDAS.find((g) => g.id === params.get('guia')) || GUIAS_DUVIDAS[0];
  const busca = params.get('q') || '';
  const buscando = busca.trim().length > 0;

  // Seções abertas, por guia. Sem busca, a primeira de cada guia já vem aberta:
  // são as perguntas rápidas / o resumo. Buscando, todas as que casam abrem,
  // mas a pessoa ainda pode fechar uma (estado separado, que zera a cada busca).
  const [abertas, setAbertas] = useState(() => new Set(GUIAS_DUVIDAS.map((g) => `${g.id}:${g.secoes[0].id}`)));
  const [fechadasNaBusca, setFechadasNaBusca] = useState(() => new Set());
  const [copiado, setCopiado] = useState(null);
  const abasRef = useRef([]);

  useEffect(() => { setFechadasNaBusca(new Set()); }, [busca, guia.id]);

  const secoes = useMemo(() => guia.secoes.filter((s) => secaoCasa(s, busca)), [guia, busca]);
  const respostas = useMemo(() => respostasDaBusca(guia, busca), [guia, busca]);
  const noOutro = useMemo(() => (buscando
    ? GUIAS_DUVIDAS.filter((g) => g.id !== guia.id)
      .map((g) => ({ g, n: g.secoes.filter((s) => secaoCasa(s, busca)).length }))
      .filter((x) => x.n > 0)
    : []), [busca, buscando, guia.id]);

  const chave = (s) => `${guia.id}:${s.id}`;
  const estaAberta = (s) => (buscando ? !fechadasNaBusca.has(s.id) : abertas.has(chave(s)));

  const mudarParams = (mudanca, { historico = false } = {}) => {
    const novo = new URLSearchParams(params);
    Object.entries(mudanca).forEach(([k, v]) => (v ? novo.set(k, v) : novo.delete(k)));
    // Digitar não enche o histórico; trocar de guia sim (o voltar desfaz).
    setParams(novo, { replace: !historico });
  };

  const alternar = (s) => {
    if (buscando) {
      setFechadasNaBusca((atual) => {
        const nova = new Set(atual);
        if (nova.has(s.id)) nova.delete(s.id); else nova.add(s.id);
        return nova;
      });
      return;
    }
    setAbertas((atual) => {
      const nova = new Set(atual);
      if (nova.has(chave(s))) nova.delete(chave(s)); else nova.add(chave(s));
      return nova;
    });
  };

  const todasAbertas = secoes.every(estaAberta);
  const abrirOuFecharTodas = () => {
    if (buscando) {
      setFechadasNaBusca(todasAbertas ? new Set(secoes.map((s) => s.id)) : new Set());
      return;
    }
    setAbertas((atual) => {
      const nova = new Set(atual);
      secoes.forEach((s) => (todasAbertas ? nova.delete(chave(s)) : nova.add(chave(s))));
      return nova;
    });
  };

  // Abre a seção e rola até ela (sumário, respostas, link com #).
  const irPara = (secaoId, guiaId = guia.id) => {
    setAbertas((atual) => new Set(atual).add(`${guiaId}:${secaoId}`));
    setFechadasNaBusca((atual) => { const n = new Set(atual); n.delete(secaoId); return n; });
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#${secaoId}`);
    // A seção pode ainda não estar na tela (a busca acabou de ser limpa):
    // tenta de novo depois do próximo render.
    const rolar = (tentativa = 0) => {
      const el = document.getElementById(secaoId);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      else if (tentativa < 5) setTimeout(() => rolar(tentativa + 1), 60);
    };
    requestAnimationFrame(() => rolar());
  };

  // Link com #secao: abre o guia certo e a seção.
  useEffect(() => {
    const id = decodeURIComponent(location.hash.replace('#', ''));
    if (!id) return;
    const dono = GUIAS_DUVIDAS.find((g) => g.secoes.some((s) => s.id === id));
    if (!dono) return;
    if (dono.id !== guia.id) { mudarParams({ guia: dono.id }); return; }
    irPara(id, dono.id);
    // Só na chegada e quando o guia muda por causa do hash.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.hash, guia.id]);

  const copiarLink = async (s) => {
    const url = `${window.location.origin}/duvidas?guia=${guia.id}#${s.id}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(s.id);
      setTimeout(() => setCopiado((c) => (c === s.id ? null : c)), 2000);
    } catch {
      window.prompt('Copie o link desta seção:', url);
    }
  };

  // Abas no padrão ARIA: setas, Home e End trocam de guia.
  const teclaNaAba = (e, i) => {
    const n = GUIAS_DUVIDAS.length;
    const destino = { ArrowRight: (i + 1) % n, ArrowLeft: (i - 1 + n) % n, Home: 0, End: n - 1 }[e.key];
    if (destino === undefined) return;
    e.preventDefault();
    mudarParams({ guia: GUIAS_DUVIDAS[destino].id }, { historico: true });
    abasRef.current[destino]?.focus();
  };

  // Grupos: as seções sem grupo primeiro; depois cada grupo com o seu título.
  const grupos = [];
  secoes.forEach((s) => {
    const nome = s.grupo || '';
    let g = grupos.find((x) => x.nome === nome);
    if (!g) { g = { nome, secoes: [] }; grupos.push(g); }
    g.secoes.push(s);
  });

  return (
    <div className="duv-page">
      <div className="duv-folha">
        <Link className="duv-voltar" to="/home"><ArrowLeft size={15} /> Voltar ao portal</Link>

        <header className="duv-cab">
          <span className="duv-cab-icone" aria-hidden="true"><HelpCircle size={22} /></span>
          <div>
            <h1>Dúvidas</h1>
            <p>Benefícios, rotina de DP e Ajuda de Custo, com a resposta que o Departamento Pessoal dá.</p>
          </div>
        </header>

        <div className="duv-abas" role="tablist" aria-label="Guias">
          {GUIAS_DUVIDAS.map((g, i) => {
            const ativa = g.id === guia.id;
            return (
              <button
                key={g.id}
                ref={(el) => { abasRef.current[i] = el; }}
                id={`aba-${g.id}`}
                type="button"
                role="tab"
                aria-selected={ativa}
                aria-controls={`painel-${g.id}`}
                tabIndex={ativa ? 0 : -1}
                className={`duv-aba${ativa ? ' ativa' : ''}`}
                onClick={() => mudarParams({ guia: g.id }, { historico: true })}
                onKeyDown={(e) => teclaNaAba(e, i)}
              >
                {g.titulo}
              </button>
            );
          })}
        </div>

        <div id={`painel-${guia.id}`} role="tabpanel" aria-labelledby={`aba-${guia.id}`} className="duv-painel">
          <p className="duv-guia-desc">{guia.descricao}</p>

          <div className="duv-busca">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              value={busca}
              onChange={(e) => mudarParams({ q: e.target.value })}
              placeholder="Escreva sua dúvida: como incluo dependente?"
              aria-label={`Procurar no guia ${guia.titulo}`}
            />
            {buscando && (
              <button type="button" className="duv-limpar" onClick={() => mudarParams({ q: '' })} aria-label="Limpar busca">
                <X size={16} />
              </button>
            )}
          </div>

          {!buscando && guia.populares?.length > 0 && (
            <div className="duv-populares">
              <span>Mais procurados:</span>
              {guia.populares.map((p) => (
                <button key={p} type="button" className="duv-chip" onClick={() => mudarParams({ q: p })}>{p}</button>
              ))}
            </div>
          )}

          <p className="duv-status" aria-live="polite">
            {buscando && (secoes.length > 0
              ? `${respostas.length > 0 ? `${respostas.length} resposta${respostas.length === 1 ? '' : 's'} em ` : ''}${secoes.length} ${secoes.length === 1 ? 'seção' : 'seções'}`
              : '')}
          </p>

          {noOutro.length > 0 && (
            <div className="duv-outro">
              {noOutro.map(({ g, n }) => (
                <button key={g.id} type="button" className="duv-btn" onClick={() => mudarParams({ guia: g.id }, { historico: true })}>
                  Ver também em {g.titulo} ({n} {n === 1 ? 'seção' : 'seções'}) <ArrowRight size={14} aria-hidden="true" />
                </button>
              ))}
            </div>
          )}

          {buscando && respostas.length > 0 && (
            <section className="duv-respostas" aria-label="Respostas encontradas">
              <h2>Respostas</h2>
              <ul>
                {respostas.map((r, i) => {
                  const Icone = r.secao.icone;
                  return (
                    <li key={i}>
                      <button type="button" onClick={() => irPara(r.secao.id)}>
                        {r.titulo && <strong><Hl busca={busca}>{r.titulo}</Hl></strong>}
                        <span><Hl busca={busca}>{r.texto}</Hl></span>
                        <em>{Icone && <Icone size={12} aria-hidden="true" />} {r.secao.titulo}</em>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {buscando && secoes.length === 0 && (
            <div className="duv-vazio">
              <p>Nada encontrado para “{busca.trim()}” neste guia.</p>
              {guia.populares?.length > 0 && (
                <div className="duv-populares centro">
                  <span>Tente:</span>
                  {guia.populares.slice(0, 5).map((p) => (
                    <button key={p} type="button" className="duv-chip" onClick={() => mudarParams({ q: p })}>{p}</button>
                  ))}
                </div>
              )}
              <FaleComDp titulo="Pergunte direto ao DP" />
            </div>
          )}

          {secoes.length > 0 && (
            <div className="duv-corpo">
              {/* Sumário fixo ao lado no desktop (some no celular, via CSS). */}
              <nav className="duv-sumario" aria-label="Neste guia">
                <strong>Neste guia</strong>
                {grupos.map((g) => (
                  <div key={g.nome || 'principal'}>
                    {g.nome && <span className="duv-sumario-grupo">{g.nome}</span>}
                    {g.secoes.map((s) => (
                      <a
                        key={s.id}
                        href={`#${s.id}`}
                        className={estaAberta(s) ? 'aberta' : ''}
                        onClick={(e) => { e.preventDefault(); irPara(s.id); }}
                      >
                        {s.titulo}
                      </a>
                    ))}
                  </div>
                ))}
              </nav>

              <div className="duv-conteudo">
                <div className="duv-barra">
                  <button type="button" className="duv-btn-texto" onClick={abrirOuFecharTodas}>
                    {todasAbertas ? 'Fechar todas' : 'Abrir todas'}
                  </button>
                </div>

                {grupos.map((g) => (
                  <div key={g.nome || 'principal'} className="duv-grupo">
                    {g.nome && <h2 className="duv-grupo-tit">{g.nome}</h2>}
                    <div className="duv-secoes">
                      {g.secoes.map((s) => {
                        const aberta = estaAberta(s);
                        const Icone = s.icone || Info;
                        return (
                          <section key={s.id} id={s.id} className={`duv-secao${aberta ? ' aberta' : ''}`}>
                            <h3 className="duv-secao-h">
                              <button
                                type="button"
                                className="duv-secao-tit"
                                aria-expanded={aberta}
                                aria-controls={`corpo-${s.id}`}
                                onClick={() => alternar(s)}
                              >
                                <span className={`duv-secao-icone tom-${guia.id}`} aria-hidden="true"><Icone size={18} /></span>
                                <span className="duv-secao-nome">
                                  <span>{s.titulo}</span>
                                  {s.resumo && <small>{s.resumo}</small>}
                                </span>
                                <ChevronDown size={18} aria-hidden="true" className="duv-chevron" />
                              </button>
                            </h3>
                            {aberta && (
                              <div className="duv-secao-corpo" id={`corpo-${s.id}`}>
                                {s.blocos.map((b, i) => <Bloco key={i} b={b} busca={busca} />)}
                                <button type="button" className="duv-copiar" onClick={() => copiarLink(s)}>
                                  {copiado === s.id
                                    ? <><Check size={14} aria-hidden="true" /> Link copiado</>
                                    : <><Link2 size={14} aria-hidden="true" /> Copiar link desta seção</>}
                                </button>
                              </div>
                            )}
                          </section>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {secoes.length > 0 && (
            <FaleComDp />
          )}

          <p className="duv-rodape">
            Fonte: {guia.nomeDoc}, {guia.versao}. Regras variam por vínculo, elegibilidade e contrato.
          </p>
        </div>
      </div>
    </div>
  );
}
