import { type CSSProperties, Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Check, Loader2, MessageCircleHeart, Paperclip, Search, X } from 'lucide-react'
import { avisarSaida, canalDe, fecharCanal, guardarArquivo, pedir, removerArquivo } from '../../../services/mensageiro'
import { ROTA_RECEBIDAS } from '../../../config/mensagens'
import { normalizar as semAcento } from '../../../config/buscaPortal'
import { cargo, nomeProprio } from '../../../utils/pessoas'
import { Anexo } from './anexo'
import { ACEITOS, extensao, LIMITE, reduzirFoto, tamanhoLegivel, tipoDe } from './anexos'
import type { Colega, Conversa, Mensagem, Presenca } from './tipos'
import { Boneco, Computador, Icone } from './boneco'
import { Emoticon, PainelEmoticons, Texto } from './emoticons'
import { BarraDeMenu } from './menu'
import { OpcoesDaMensagem } from './opcoes'
import { JanelaPerfil, situacaoDe } from './perfil'
import { ligarSom, prepararSom, somLigado, tocarAtencao, tocarEntrada, tocarMensagem } from './som'

const PAGINA = 50
const PULSO = 30_000

const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
const dia = (iso: string) => {
  const d = new Date(iso)
  const ontem = new Date()
  ontem.setDate(ontem.getDate() - 1)
  if (d.toDateString() === new Date().toDateString()) return 'Hoje'
  if (d.toDateString() === ontem.toDateString()) return 'Ontem'
  return d.toLocaleDateString('pt-BR')
}
const juntar = (a: Mensagem[], b: Mensagem[]) =>
  [...new Map([...a, ...b].map((m) => [m.id, m])).values()].sort((x, y) => x.id - y.id)

type Props = {
  eu: { id: string; nome: string }; recados: number
  conversasIniciais: Conversa[]; colegas: Colega[]; presencasIniciais: Presenca[]
}

const arrumar = (lista: Conversa[]) =>
  lista.map((c) => (c.tipo === 'direta' ? { ...c, titulo: nomeProprio(c.titulo) } : c))

export function Mensageiro({ eu, recados, conversasIniciais, colegas: cadastro, presencasIniciais }: Props) {
  const navigate = useNavigate()
  const sair = () => navigate('/home')
  // As mensagens de reconhecimento, que ficam em telas à parte.
  const abrirRecados = () => navigate(ROTA_RECEBIDAS)
  const colegas = useMemo(
    () => cadastro.map((c) => ({ ...c, nome: nomeProprio(c.nome), funcao: cargo(c.funcao) })), [cadastro])
  const [conversas, setConversas] = useState(() => arrumar(conversasIniciais))
  const [ativaId, setAtivaId] = useState<string | null>(null)
  const [mensagens, setMensagens] = useState<Mensagem[]>([])
  const [temMais, setTemMais] = useState(false)
  const [carregando, setCarregando] = useState(false)
  const [busca, setBusca] = useState('')
  const [grupo, setGrupo] = useState<{ nome: string; membros: string[] } | null>(null)
  const [texto, setTexto] = useState('')
  // Mensagem já mostrada na tela enquanto o banco confirma.
  const [pendente, setPendente] = useState<{ conversa: string; texto: string; arquivo?: string } | null>(null)
  const [presencas, setPresencas] = useState(presencasIniciais)
  // Até quando cada pessoa já leu a conversa aberta.
  const [leituras, setLeituras] = useState<Record<string, string>>({})
  const [digitando, setDigitando] = useState<{ conversa: string; quem: string } | null>(null)
  const [tremendo, setTremendo] = useState(false)
  const [descanso, setDescanso] = useState(false)
  const [som, setSom] = useState(true)
  const [perfil, setPerfil] = useState(false)
  const [painel, setPainel] = useState(false)
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [respondendo, setRespondendo] = useState<Mensagem | null>(null)
  const [erro, setErro] = useState('')
  const [conectado, setConectado] = useState(true)
  // As datas dependem do fuso do aparelho, então só aparecem depois de montar.
  const [montado, setMontado] = useState(false)
  const ativaRef = useRef<string | null>(null)
  const vistas = useRef(new Map<string, Mensagem[]>())
  const rascunhos = useRef(new Map<string, string>())
  const tecladoFisico = useRef(true)
  const listaRef = useRef<HTMLElement>(null)
  const buscaRef = useRef<HTMLInputElement>(null)
  // Mensagem que chegou em outra conversa, mostrada no canto da tela.
  const [chegou, setChegou] = useState<Mensagem | null>(null)
  const fimRef = useRef<HTMLDivElement>(null)
  const campoRef = useRef<HTMLTextAreaElement>(null)
  const arquivoRef = useRef<HTMLInputElement>(null)
  const avisouDigitando = useRef(0)
  const presencaDe = useMemo(() => new Map(presencas.map((p) => [p.id, p])), [presencas])

  const nomes = useMemo(() => new Map(colegas.map((c) => [c.id, c.nome])), [colegas])
  const ativa = conversas.find((c) => c.id === ativaId)
  const naoLidas = conversas.reduce((s, c) => s + c.nao_lidas, 0)

  const atualizarLista = useCallback(async () => {
    const r = await pedir('conversas')
    if (r) setConversas(arrumar(r.ok))
  }, [])

  // Atualiza a lista sem consultar o banco: num grupo grande, cada mensagem viraria uma consulta por pessoa.
  const conversasRef = useRef(conversas)
  useEffect(() => { conversasRef.current = conversas }, [conversas])
  const subirNaLista = useCallback((m: Mensagem, nova: boolean) => {
    if (!conversasRef.current.some((c) => c.id === m.conversa_id)) return atualizarLista()
    setConversas((lista) => lista.map((c) => (c.id !== m.conversa_id ? c : {
      ...c, ultimo_texto: m.resumo, ultimo_autor: m.autor_id, ultima_mensagem_em: m.criada_em,
      nao_lidas: nova ? c.nao_lidas + 1 : 0,
    })).sort((a, b) => b.ultima_mensagem_em.localeCompare(a.ultima_mensagem_em)))
  }, [atualizarLista])

  const apagarDaTela = useCallback((conversa: string, id: number) => {
    const limpar = (lista: Mensagem[]) => lista.map((m): Mensagem => (m.id === id
      ? { ...m, texto: '', anexo: null, resposta: null, apagada: true, resumo: 'Mensagem apagada' }
      : m.resposta?.id === id ? { ...m, resposta: { ...m.resposta, resumo: 'Mensagem apagada' } } : m))
    const guardadas = vistas.current.get(conversa)
    if (guardadas) vistas.current.set(conversa, limpar(guardadas))
    if (ativaRef.current === conversa) setMensagens(limpar)
    setChegou((c) => (c?.id === id ? null : c))
    setRespondendo((r) => (r?.id === id ? null : r))
    atualizarLista()
  }, [atualizarLista])

  const marcarLida = useCallback(async (id: string) => {
    if (document.visibilityState === 'visible') await pedir('lida', { conversa: id })
  }, [])
  // Junta as leituras de uma rajada de mensagens em um pedido só.
  const espera = useRef<ReturnType<typeof setTimeout>>(undefined)
  const marcarLidaLogo = useCallback((id: string) => {
    clearTimeout(espera.current)
    espera.current = setTimeout(() => { if (ativaRef.current === id) marcarLida(id) }, 700)
  }, [marcarLida])

  const pulsar = useCallback(async () => {
    const r = await pedir('pulso')
    if (r) setPresencas(r.ok)
  }, [])

  const carregar = useCallback(async (id: string, antesDe?: number) => {
    const r = await pedir('ler', { conversa: id, antes: antesDe })
    if (ativaRef.current !== id) return null // trocou de conversa no meio do caminho
    if (!r) {
      setErro('Não deu para carregar as mensagens. Tente de novo.')
      return null
    }
    const novas: Mensagem[] = r.ok.mensagens
    setLeituras(r.ok.leituras)
    setMensagens((atual) => {
      // Chegou mais de uma página desde a última visita: recomeça, para não esconder o buraco no meio.
      const buraco = !antesDe && atual.length > 0 && novas.length === PAGINA && novas.at(-1)!.id > atual.at(-1)!.id
      return juntar(buraco ? [] : atual, novas)
    })
    return novas.length
  }, [])

  const abrir = useCallback(async (id: string) => {
    if (ativaRef.current === id) return
    ativaRef.current = id
    setAtivaId(id)
    setChegou(null)
    setLeituras({})
    setDigitando(null)
    setArquivo(null)
    setRespondendo(null)
    const jaVistas = vistas.current.get(id)
    setMensagens(jaVistas ?? [])
    setTemMais(false)
    setErro('')
    setTexto(rascunhos.current.get(id) ?? '')
    setCarregando(!jaVistas)
    const total = await carregar(id)
    if (ativaRef.current !== id) return
    setCarregando(false)
    setTemMais(total === PAGINA)
    await marcarLida(id)
    await atualizarLista()
  }, [carregar, marcarLida, atualizarLista])

  const fechar = () => {
    ativaRef.current = null
    setAtivaId(null)
    // O botão clicado some da tela; sem isto o teclado perde o lugar.
    requestAnimationFrame(() => listaRef.current?.focus())
  }

  useEffect(() => {
    setMontado(true)
    setSom(somLigado())
    prepararSom().then(tocarEntrada)
    // Quem abre já logado só libera o som no primeiro toque na tela.
    addEventListener('pointerdown', prepararSom)
    addEventListener('keydown', prepararSom)
    // No celular, Enter quebra a linha e o envio é pelo botão.
    tecladoFisico.current = matchMedia('(pointer: fine)').matches
    return () => {
      removeEventListener('pointerdown', prepararSom)
      removeEventListener('keydown', prepararSom)
    }
  }, [])

  useEffect(() => {
    pulsar()
    const relogio = setInterval(pulsar, PULSO)
    addEventListener('pagehide', avisarSaida)
    return () => {
      clearInterval(relogio)
      removeEventListener('pagehide', avisarSaida)
      avisarSaida()
    }
  }, [pulsar])

  useEffect(() => {
    if (!digitando) return
    const fim = setTimeout(() => setDigitando(null), 6000)
    return () => clearTimeout(fim)
  }, [digitando])

  useEffect(() => {
    if (!tremendo) return
    const fim = setTimeout(() => setTremendo(false), 700)
    return () => clearTimeout(fim)
  }, [tremendo])

  useEffect(() => {
    if (!chegou) return
    const fim = setTimeout(() => setChegou(null), 8000)
    return () => clearTimeout(fim)
  }, [chegou])

  useEffect(() => {
    if (mensagens.length) vistas.current.set(mensagens[0].conversa_id, mensagens)
  }, [mensagens])

  useEffect(() => {
    const antes = document.title
    document.title = naoLidas ? `(${naoLidas}) PHD Msg` : 'PHD Msg'
    return () => { document.title = antes }
  }, [naoLidas])

  useEffect(() => {
    // Recupera o que chegou enquanto a aba estava fechada ou sem conexão.
    const recuperar = async () => {
      const id = ativaRef.current
      if (id) {
        if (await carregar(id) === PAGINA) setTemMais(true)
        await marcarLida(id)
      }
      await atualizarLista()
    }
    const canal = canalDe(eu.id)
      .on('broadcast', { event: 'mensagem' }, ({ payload }) => {
        const m = payload as Mensagem
        const aberta = m.conversa_id === ativaRef.current
        subirNaLista(m, m.autor_id !== eu.id && !(aberta && document.visibilityState === 'visible'))
        if (m.autor_id === eu.id) setPendente(null)
        if (aberta) setMensagens((atual) => juntar(atual, [m]))
        if (m.autor_id === eu.id) return
        setDigitando((d) => (d?.quem === m.autor_id ? null : d))
        if (m.tipo === 'atencao') {
          setTremendo(true)
          tocarAtencao()
          navigator.vibrate?.([120, 60, 120])
        } else tocarMensagem()
        if (aberta) marcarLidaLogo(m.conversa_id)
        else setChegou(m)
      })
      .on('broadcast', { event: 'apagada' }, ({ payload }) => apagarDaTela(payload.conversa, payload.id))
      .on('broadcast', { event: 'lida' }, ({ payload }) => {
        if (payload.conversa === ativaRef.current) setLeituras((l) => ({ ...l, [payload.quem]: payload.lida_em }))
      })
      .on('broadcast', { event: 'digitando' }, ({ payload }) => {
        setDigitando({ conversa: payload.conversa, quem: payload.quem })
      })
      .on('broadcast', { event: 'lista' }, atualizarLista)
      .subscribe((situacao) => {
        setConectado(situacao === 'SUBSCRIBED')
        if (situacao === 'SUBSCRIBED') recuperar()
      })
    const aoVoltar = () => { if (document.visibilityState === 'visible') { recuperar(); pulsar() } }
    document.addEventListener('visibilitychange', aoVoltar)
    return () => {
      document.removeEventListener('visibilitychange', aoVoltar)
      fecharCanal(canal)
    }
  }, [eu.id, carregar, marcarLida, marcarLidaLogo, atualizarLista, subirNaLista, apagarDaTela, pulsar])

  // Desce só quando chega mensagem nova, não ao carregar as anteriores.
  const ultimaId = mensagens.at(-1)?.id
  useEffect(() => { fimRef.current?.scrollIntoView({ block: 'end' }) }, [ultimaId, pendente])

  async function conversarCom(id: string) {
    setErro('')
    const r = await pedir('direta', { colega: id })
    if (!r) return setErro('Não deu para abrir a conversa. Tente de novo.')
    setBusca('')
    await Promise.all([atualizarLista(), abrir(r.ok)])
  }

  async function criarGrupo() {
    if (!grupo) return
    setErro('')
    const r = await pedir('grupo', grupo)
    if (!r) return setErro('Não deu para criar o grupo. Tente de novo.')
    setGrupo(null)
    setBusca('')
    await Promise.all([atualizarLista(), abrir(r.ok)])
  }

  function escrever(conversa: string, valor: string) {
    rascunhos.current.set(conversa, valor)
    if (ativaRef.current === conversa) setTexto(valor)
  }

  function digitar(valor: string) {
    if (!ativaId) return
    escrever(ativaId, valor)
    if (valor.trim() && Date.now() - avisouDigitando.current > 4000) {
      avisouDigitando.current = Date.now()
      pedir('digitando', { conversa: ativaId })
    }
  }

  function colocarEmoticon(codigo: string) {
    const campo = campoRef.current
    if (!campo) return
    const [antes, depois] = [texto.slice(0, campo.selectionStart), texto.slice(campo.selectionEnd)]
    const novo = `${antes}${antes && !/\s$/.test(antes) ? ' ' : ''}${codigo} `
    digitar(novo + depois)
    requestAnimationFrame(() => {
      campo.setSelectionRange(novo.length, novo.length)
      // No celular, voltar ao campo abriria o teclado por cima do painel.
      if (tecladoFisico.current) campo.focus()
    })
  }

  function escolherArquivo(f: File | undefined) {
    if (!f) return
    if (!tipoDe(f.name)) return setErro('Este tipo de arquivo não é aceito. Mande foto, PDF, Word, Excel, PowerPoint, TXT, CSV, DWG ou ZIP.')
    if (!f.size) return setErro('Este arquivo está vazio.')
    setErro('')
    setArquivo(f)
  }

  async function subirArquivo(conversa: string, original: File) {
    const f = await reduzirFoto(original)
    if (f.size > LIMITE) throw new Error(`O arquivo passa de ${tamanhoLegivel(LIMITE)}.`)
    const caminho = await guardarArquivo({
      conversa, eu: eu.id, arquivo: f, extensao: extensao(f.name), tipo: tipoDe(f.name),
    })
    return { caminho, nome: f.name }
  }

  async function chamarAtencao() {
    if (!ativaId || descanso) return
    setErro('')
    const r = await pedir('enviar', { conversa: ativaId, tipo: 'atencao' })
    if (!r) return setErro('Não deu para chamar a atenção. Espere meio minuto e tente de novo.')
    setDescanso(true)
    setTimeout(() => setDescanso(false), 30_000)
    setTremendo(true)
    tocarAtencao()
    if (ativaRef.current === r.ok.conversa_id) setMensagens((atual) => juntar(atual, [r.ok]))
    subirNaLista(r.ok, false)
  }

  async function apagar(m: Mensagem) {
    if (!await pedir('apagar', { id: m.id })) return setErro('Não deu para apagar. Tente de novo.')
    apagarDaTela(m.conversa_id, m.id)
    if (m.anexo) removerArquivo(m.anexo.caminho)
  }

  async function enviar() {
    const limpo = texto.trim()
    if ((!limpo && !arquivo) || !ativaId || pendente) return
    const destino = ativaId
    const [anexar, citada] = [arquivo, respondendo]
    escrever(destino, '')
    setArquivo(null)
    setRespondendo(null)
    setPainel(false)
    setPendente({ conversa: destino, texto: limpo, arquivo: anexar?.name })
    setErro('')
    let falha = 'A mensagem não foi enviada. Tente de novo.'
    let r: { ok: Mensagem } | null = null
    try {
      const enviado = anexar && await subirArquivo(destino, anexar)
      r = await pedir('enviar', { conversa: destino, texto: limpo, resposta: citada?.id, ...enviado })
    } catch (e) {
      falha = (e as Error).message
    }
    setPendente(null)
    if (!r) {
      // Devolve o texto ao campo, sem apagar o que a pessoa já começou a escrever.
      const depois = rascunhos.current.get(destino)
      escrever(destino, depois ? `${limpo}\n${depois}` : limpo)
      if (ativaRef.current === destino) {
        setArquivo(anexar)
        setRespondendo(citada)
      }
      return setErro(falha)
    }
    if (ativaRef.current === destino) {
      const nova = r.ok
      setMensagens((atual) => juntar(atual, [nova]))
      campoRef.current?.focus()
    }
    subirNaLista(r.ok, false)
  }

  const autor = (id: string | null, reserva = 'Colega') => {
    if (id === eu.id) return nomeProprio(eu.nome)
    if (!id) return 'Ex-colaborador'
    // Quem foi cadastrado depois que a página abriu ainda não está na lista.
    return nomes.get(id) ?? reserva
  }
  const quemE = (m: { autor_id: string | null }) =>
    autor(m.autor_id, ativa?.tipo === 'direta' ? ativa.titulo : undefined)
  const minhaUltima = mensagens.findLast((m) => m.autor_id === eu.id && !m.apagada)
  const leram = minhaUltima ? Object.values(leituras).filter((l) => l >= minhaUltima.criada_em).length : 0
  const minhaPresenca = presencaDe.get(eu.id)
  const presencaAtiva = presencaDe.get(ativa?.colega ?? '')
  const ultimaRecebida = mensagens.findLast((m) => m.autor_id !== eu.id)

  const termo = semAcento(busca.trim())
  const acha = (s: string) => semAcento(s).includes(termo)
  const conversasVisiveis = termo ? conversas.filter((c) => acha(c.titulo)) : conversas
  const colegasVisiveis = colegas.filter((c) =>
    c.ativo && c.id !== eu.id && (!termo || acha(c.nome) || acha(c.funcao)))
  const online = (id: string) => !!presencaDe.get(id)?.online
  const secoes: [string, typeof colegas][] = grupo ? [['Quem participa', colegasVisiveis]] : [
    ['Online', colegasVisiveis.filter((c) => online(c.id))],
    ['Não conectados', colegasVisiveis.filter((c) => !online(c.id))],
  ]
  const alternar = (id: string) => setGrupo((g) => g && {
    ...g, membros: g.membros.includes(id) ? g.membros.filter((m) => m !== id) : [...g.membros, id],
  })

  function alternarSom() {
    ligarSom(!som)
    setSom(!som)
    if (!som) tocarMensagem()
  }

  const aviso = erro && (
    <p className="mm-alerta" role="alert">
      <span>{erro}</span>
      <button className="mm-icone" onClick={() => setErro('')} aria-label="Fechar aviso"><X size={16} /></button>
    </p>
  )

  return (
    <div className="mm-app" data-aberta={ativa ? '' : undefined} data-tremendo={tremendo || undefined}>
      <aside className="mm-lateral mm-janela">
        <header className="mm-titulo"><Boneco /><h1>PHD Msg</h1></header>
        <BarraDeMenu menus={[
          { nome: 'Arquivo', itens: [
            { rotulo: 'Novo grupo', acao: () => setGrupo({ nome: '', membros: [] }) },
            ...(ativa ? [{ rotulo: 'Fechar conversa', acao: fechar }] : []),
            { rotulo: 'Sair', acao: sair },
          ] },
          { nome: 'Ferramentas', itens: [
            { rotulo: 'Procurar colega', acao: () => buscaRef.current?.focus() },
            { rotulo: 'Mensagens de reconhecimento', acao: abrirRecados },
            { rotulo: 'Meu perfil', acao: () => setPerfil(true) },
            { rotulo: som ? 'Desligar sons' : 'Ligar sons', acao: alternarSom },
          ] },
        ]} />
        <div className="mm-ferramentas">
          <button className="mm-ferramenta" aria-pressed={!!grupo}
            onClick={() => setGrupo(grupo ? null : { nome: '', membros: [] })}>
            <Icone tipo="grupo" />Novo grupo
          </button>
          <button className="mm-ferramenta" onClick={() => setPerfil(true)}><Icone tipo="perfil" />Meu perfil</button>
          <button className="mm-ferramenta" onClick={alternarSom} title={som ? 'Desligar sons' : 'Ligar sons'}>
            <Icone tipo={som ? 'som' : 'mudo'} />{som ? 'Com som' : 'Sem som'}
          </button>
          <button className="mm-ferramenta" onClick={abrirRecados} title="Mensagens de reconhecimento">
            <MessageCircleHeart className="mm-desenho" color="#c54824" aria-hidden="true" />Recados{recados > 0 && ` (${recados})`}
          </button>
          <button className="mm-ferramenta" onClick={sair}><Icone tipo="sair" />Sair</button>
        </div>
        <div className="mm-busca">
          <Search size={18} aria-hidden="true" />
          <input ref={buscaRef} type="search" value={busca} onChange={(e) => setBusca(e.target.value)} autoComplete="off"
            placeholder={grupo ? 'Buscar colega' : 'Buscar colega ou conversa'}
            aria-label={grupo ? 'Buscar colega' : 'Buscar colega ou conversa'} />
          {busca && (
            <button className="mm-icone" onClick={() => setBusca('')} aria-label="Limpar busca"><X size={18} /></button>
          )}
        </div>

        {grupo && (
          <form className="mm-novo-grupo" onSubmit={(e) => { e.preventDefault(); criarGrupo() }}>
            <input value={grupo.nome} onChange={(e) => setGrupo({ ...grupo, nome: e.target.value })}
              placeholder="Nome do grupo" aria-label="Nome do grupo" maxLength={80} autoFocus />
            <div>
              <button type="button" className="mm-btn mm-fantasma" onClick={() => setGrupo(null)}>Cancelar</button>
              <button className="mm-btn" disabled={!grupo.nome.trim() || !grupo.membros.length}>
                Criar grupo{grupo.membros.length > 0 && ` (${grupo.membros.length + 1})`}
              </button>
            </div>
          </form>
        )}

        {!conectado && montado && (
          <p className="mm-reconectando" role="status"><Loader2 size={14} className="mm-gira" /> Reconectando…</p>
        )}
        {!ativa && aviso}

        <nav ref={listaRef} tabIndex={-1} className="mm-lista" aria-label="Conversas e colegas">
          {!grupo && conversasVisiveis.length > 0 && (
            <>
              <h2><Computador />Conversas ({conversasVisiveis.length})</h2>
              <ul>
                {conversasVisiveis.map((c) => (
                  <li key={c.id}>
                    <button className={c.nao_lidas ? 'mm-item mm-nova' : 'mm-item'} onClick={() => abrir(c.id)}
                      title={c.ultimo_texto ?? undefined} aria-current={c.id === ativaId || undefined}>
                      <Boneco grupo={c.tipo === 'grupo'}
                        cor={c.colega ? situacaoDe(presencaDe.get(c.colega)).cor : undefined} />
                      <span className="mm-item-meio">
                        <b>{c.titulo}</b>
                        <span className="mm-previa">
                          {c.ultimo_texto
                            ? `${c.ultimo_autor === eu.id ? 'Você: ' : ''}${c.ultimo_texto}`
                            : 'Nenhuma mensagem ainda'}
                        </span>
                      </span>
                      <span className="mm-item-lado">
                        <time>{montado && (dia(c.ultima_mensagem_em) === 'Hoje'
                          ? hora(c.ultima_mensagem_em) : dia(c.ultima_mensagem_em))}</time>
                        {c.nao_lidas > 0 && (
                          <span className="mm-contador" aria-label={`${c.nao_lidas} não lidas`}>
                            {c.nao_lidas > 99 ? '99+' : c.nao_lidas}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {secoes.map(([nome, pessoas]) => (
            <Fragment key={nome}>
              <h2><Computador ligado={nome !== 'Não conectados'} />{nome} ({pessoas.length})</h2>
              <ul>
                {pessoas.map((c) => {
                  const marcado = grupo?.membros.includes(c.id)
                  const p = presencaDe.get(c.id)
                  const { texto: situacao, cor } = situacaoDe(p)
                  return (
                    <li key={c.id}>
                      <button className="mm-item" onClick={() => (grupo ? alternar(c.id) : conversarCom(c.id))}
                        title={[p?.frase, c.funcao].filter(Boolean).join(' | ') || undefined}
                        aria-pressed={grupo ? marcado : undefined}>
                        <Boneco cor={cor} />
                        <span className="mm-item-meio">
                          <b>{c.nome}{p?.online && p.situacao !== 'disponivel' && ` (${situacao})`}</b>
                          <span>{p?.frase || c.funcao}</span>
                        </span>
                        {grupo && <span className="mm-marca" aria-hidden="true">{marcado && <Check size={14} />}</span>}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </Fragment>
          ))}
              {colegasVisiveis.length === 0 && <p className="mm-nada">Ninguém com esse nome.</p>}
        </nav>
        <div className="mm-faixa"><span className="mm-logo" role="img" aria-label="PHD Msg" /></div>
        <footer className="mm-status">
          <span>
            <Boneco cor={minhaPresenca?.online ? situacaoDe(minhaPresenca).cor : undefined} />{nomeProprio(eu.nome)}
            {minhaPresenca?.online && ` (${situacaoDe(minhaPresenca).texto})`}
          </span>
        </footer>
      </aside>

      <main className={ativa ? 'mm-conversa mm-janela' : 'mm-conversa mm-janela mm-recado'}>
        {!ativa ? (
          <>
          <header className="mm-titulo"><Boneco /><h1>PHD Msg</h1></header>
          <div className="mm-vazio">
            <Boneco grupo />
            <b>Escolha uma conversa</b>
            <p>Ou busque um colega pelo nome para mandar uma mensagem.</p>
          </div>
          </>
        ) : (
          <>
            <header className="mm-titulo">
              <button className="mm-voltar" onClick={fechar} aria-label="Voltar"><ArrowLeft size={22} /></button>
              <Boneco grupo={ativa.tipo === 'grupo'} />
              <h1>{ativa.titulo} - Conversa</h1>
              <button className="mm-fechar" onClick={fechar} aria-label="Fechar conversa" title="Fechar conversa">
                <X size={14} strokeWidth={3} />
              </button>
            </header>
            <p className="mm-para">
              Para: <b>{ativa.titulo}</b>
              {ativa.tipo === 'grupo' ? ` (${ativa.membros} participantes)` : ` (${situacaoDe(presencaAtiva).texto})`}
              {presencaAtiva?.frase && <i> {presencaAtiva.frase}</i>}
            </p>
            <p className="mm-cuidado">Nunca informe sua senha ou o número do seu cartão em uma conversa.</p>
            <div className="mm-fio" role="log" aria-label={`Mensagens com ${ativa.titulo}`}>
              {temMais && (
                <button className="mm-btn mm-fantasma mm-anteriores" onClick={async () => {
                  const total = await carregar(ativa.id, mensagens[0].id)
                  if (total !== null) setTemMais(total === PAGINA)
                }}>Ver anteriores</button>
              )}
              {carregando && <p className="mm-nada"><Loader2 size={18} className="mm-gira" /> Carregando mensagens…</p>}
              {!carregando && mensagens.length === 0 && !pendente && !erro && <p className="mm-nada">Mande a primeira mensagem.</p>}
              {mensagens.map((m, i) => {
                const anterior = mensagens[i - 1]
                const novoDia = !anterior || dia(anterior.criada_em) !== dia(m.criada_em)
                const troca = novoDia || anterior.autor_id !== m.autor_id
                const minha = m.autor_id === eu.id
                const mostraHora = troca || hora(anterior.criada_em) !== hora(m.criada_em)
                return (
                  <Fragment key={m.id}>
                    {novoDia && <p className="mm-dia"><span>{dia(m.criada_em)}</span></p>}
                    {m.tipo === 'atencao' ? (
                      <p className="mm-atencao">
                        {minha ? 'Você chamou a atenção!' : `${quemE(m)} chamou a atenção!`} {hora(m.criada_em)}
                      </p>
                    ) : (
                      <div className={`mm-balao${minha ? ' mm-meu' : ''}${troca ? ' mm-troca' : ''}`}
                        style={{ '--letra': presencaDe.get(m.autor_id ?? '')?.cor ?? undefined } as CSSProperties}>
                        {troca && <span className="mm-autor">{quemE(m)} diz:</span>}
                        {m.resposta && <span className="mm-citada"><b>{quemE(m.resposta)}:</b> {m.resposta.resumo}</span>}
                        {m.anexo && (
                          <Anexo anexo={m.anexo} avisar={setErro} />
                        )}
                        {m.apagada ? <p className="mm-apagada">Mensagem apagada</p> : m.texto && <p><Texto>{m.texto}</Texto></p>}
                        <div className="mm-lado">
                          {!m.apagada && (
                            <OpcoesDaMensagem apagar={minha ? () => apagar(m) : undefined}
                              responder={() => { setRespondendo(m); campoRef.current?.focus() }} />
                          )}
                          {mostraHora && <time dateTime={m.criada_em}>{hora(m.criada_em)}</time>}
                        </div>
                      </div>
                    )}
                    {m.id === minhaUltima?.id && leram > 0 && (
                      <p className="mm-lida">{ativa.tipo === 'direta' ? 'Lida' : `Lida por ${leram} de ${ativa.membros - 1}`}</p>
                    )}
                  </Fragment>
                )
              })}
              {pendente?.conversa === ativaId && (
                <div className="mm-balao mm-meu mm-pendente">
                  {mensagens.at(-1)?.autor_id !== eu.id && <span className="mm-autor">{autor(eu.id)} diz:</span>}
                  {pendente.arquivo && <p>[{pendente.arquivo}]</p>}
                  {pendente.texto && <p><Texto>{pendente.texto}</Texto></p>}
                  <time>Enviando…</time>
                </div>
              )}
              <div ref={fimRef} />
            </div>
            {aviso}
            {painel && <PainelEmoticons escolher={colocarEmoticon} />}
            {respondendo && (
              <p className="mm-preparo">
                <span>Respondendo a <b>{quemE(respondendo)}</b>: {respondendo.resumo}</span>
                <button className="mm-icone" onClick={() => setRespondendo(null)} aria-label="Cancelar resposta"><X size={16} /></button>
              </p>
            )}
            {arquivo && (
              <p className="mm-preparo">
                <span>Anexo: <b>{arquivo.name}</b> ({tamanhoLegivel(arquivo.size)})</span>
                <button className="mm-icone" onClick={() => setArquivo(null)} aria-label="Tirar anexo"><X size={16} /></button>
              </p>
            )}
            <div className="mm-recursos">
              <button aria-expanded={painel} onClick={() => setPainel(!painel)}><Emoticon nome="sorriso" />Emoticons</button>
              <button onClick={chamarAtencao} disabled={descanso} title="Faz a janela da outra pessoa tremer">
                <Emoticon nome="espanto" />Chamar atenção
              </button>
              <button onClick={() => arquivoRef.current?.click()}><Paperclip size={18} aria-hidden="true" />Arquivo</button>
              <input ref={arquivoRef} type="file" hidden accept={`image/*,${ACEITOS}`} onChange={(e) => {
                escolherArquivo(e.target.files?.[0])
                e.target.value = '' // deixa escolher o mesmo arquivo de novo
              }} />
            </div>
            <form className="mm-escrever" onSubmit={(e) => { e.preventDefault(); enviar() }}>
              <textarea ref={campoRef} value={texto} rows={1} maxLength={4000}
                onChange={(e) => digitar(e.target.value)} placeholder="Mensagem" aria-label="Mensagem"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && tecladoFisico.current && !e.nativeEvent.isComposing) {
                    e.preventDefault()
                    enviar()
                  }
                }} />
              <button className="mm-btn" disabled={(!texto.trim() && !arquivo) || !!pendente}
                onPointerDown={(e) => e.preventDefault()}>Enviar</button>
            </form>
            <footer className="mm-status">
              <span>{digitando?.conversa === ativaId
                ? `${autor(digitando!.quem)} está digitando uma mensagem…`
                : ultimaRecebida
                ? `Última mensagem recebida em ${new Date(ultimaRecebida.criada_em).toLocaleDateString('pt-BR')} às ${hora(ultimaRecebida.criada_em)}.`
                : 'Nenhuma mensagem recebida ainda.'}</span>
            </footer>
          </>
        )}
      </main>

      {perfil && (
        <JanelaPerfil atual={minhaPresenca} fechar={() => setPerfil(false)} salvar={async (dados) => {
          const r = await pedir('perfil', dados)
          if (r) setPresencas(r.ok)
          return !!r
        }} />
      )}

      <div role="status">
        {chegou && (
          <div className="mm-chegou mm-janela">
            <header className="mm-titulo">
              <Boneco /><h2>PHD Msg</h2>
              <button className="mm-fechar" onClick={() => setChegou(null)} aria-label="Fechar aviso"><X size={14} strokeWidth={3} /></button>
            </header>
            <button className="mm-chegou-corpo" onClick={() => abrir(chegou.conversa_id)}>
              <Boneco /><span><b>{autor(chegou.autor_id)} diz:</b><span>{chegou.resumo}</span></span>
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
