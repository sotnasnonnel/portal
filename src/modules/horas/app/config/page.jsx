import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import {
  Plus, Pencil, Trash2, Archive, ArchiveRestore, DownloadCloud,
} from 'lucide-react';
import { useAuth } from '../../../../contexts/AuthContext';
import {
  fetchGerencias,
  fetchProjetos,
  createProjeto,
  updateProjeto,
  deleteProjeto,
  obrasNaoCadastradas,
  importarObras,
} from '../../lib/data';
import { listarObrasOrganograma } from '../../../../services/obrasOrganograma';
import { isGestao, isHorasAdmin } from '../../lib/roles';
import ConfirmModal from '../components/ConfirmModal';
import Modal from '../components/Modal';
import SeletorCor from '../components/SeletorCor';
import { CORES } from '../../lib/cores';
import Aviso, { Carregando } from '../components/Aviso';

// Configuração da ÁREA do gestor: os PROJETOS que a equipe dele vê ao apontar.
// Cada gestor edita só a sua área; o admin do módulo vê todas (a RLS garante
// isso no banco). Os demais campos do apontamento (sigla, frente, o que a
// equipe quiser) ficam em "Config. do Apontamento" — ver config/apontamento.
export default function ConfigPage() {
  const { user, modules } = useAuth();
  const role = modules?.horas || 'usuario';
  const minhaGerencia = user?.horasGerenciaId || null;
  const veTudo = isHorasAdmin(user);

  const [gerencias, setGerencias] = useState([]);
  const [sel, setSel] = useState(minhaGerencia || '');
  const [projetos, setProjetos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');
  const [novo, setNovo] = useState({ nome: '', cliente: '', cor: CORES[0] });
  const [aEditar, setAEditar] = useState(null);
  const [aExcluir, setAExcluir] = useState(null);
  // Importação do organograma: null = fechado; array = as obras que faltam.
  const [aImportar, setAImportar] = useState(null);
  const [buscandoObras, setBuscandoObras] = useState(false);

  // Áreas que este usuário pode editar: o admin/super vê todas; o líder vê a(s)
  // que ele é dono (gestor_id === ele); e qualquer gestor/coordenador vê a área
  // da EQUIPE a que pertence (horas_gerencia_id) — assim um sub-gestor (ex.:
  // Vinicius) mantém a área do líder (André). Espelha o pode_gerir_gerencia.
  const areasGeriveis = useMemo(
    () =>
      veTudo
        ? gerencias
        : gerencias.filter((g) => g.gestor_id === user?.id || g.id === minhaGerencia),
    [gerencias, veTudo, user?.id, minhaGerencia]
  );

  useEffect(() => {
    (async () => {
      try {
        const gs = await fetchGerencias();
        setGerencias(gs);
      } catch (e) {
        setErro(e?.message || 'Falha ao carregar as áreas.');
      } finally {
        setLoading(false);
      }
    })();
  }, [role]);

  // Garante que a área selecionada é uma que o usuário pode editar.
  useEffect(() => {
    if (!areasGeriveis.length) return;
    setSel((s) => (areasGeriveis.some((g) => g.id === s) ? s : minhaGerencia || areasGeriveis[0].id));
  }, [areasGeriveis, minhaGerencia]);

  const carregar = useCallback(async () => {
    if (!sel) return;
    setErro('');
    try {
      setProjetos(await fetchProjetos({ gerenciaId: sel, incluirArquivados: true }));
    } catch (e) {
      setErro(e?.message || 'Falha ao carregar a configuração.');
    }
  }, [sel]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  // Gate de UI (a RLS é quem protege as escritas de verdade).
  if (!isGestao(role)) return <Navigate to="/horas/apontar" replace />;

  async function adicionarProjeto() {
    const nome = novo.nome.trim();
    if (!nome || !sel) return;
    try {
      await createProjeto({ gerenciaId: sel, nome, cliente: novo.cliente.trim(), cor: novo.cor });
      setNovo({ nome: '', cliente: '', cor: CORES[0] });
      await carregar();
    } catch (e) {
      setErro(e?.message || 'Falha ao criar o projeto.');
    }
  }

  // Abre a importação mostrando o que FALTA. Nada é criado aqui: a pessoa
  // escolhe, porque só ela sabe quais obras são da área dela — importar as 60
  // que faltam para dentro de uma gerência só seria pior que o problema.
  async function abrirImportacao() {
    setErro('');
    setBuscandoObras(true);
    try {
      const faltando = await obrasNaoCadastradas(await listarObrasOrganograma({ recarregar: true }));
      setAImportar(faltando);
    } catch (e) {
      setErro(e?.message || 'Não foi possível ler as obras do organograma.');
    } finally {
      setBuscandoObras(false);
    }
  }

  async function confirmarImportacao(obras) {
    await importarObras({ gerenciaId: sel, obras });
    setAImportar(null);
    await carregar();
  }

  async function salvarProjeto(p, patch) {
    setProjetos((prev) => prev.map((x) => (x.id === p.id ? { ...x, ...patch } : x)));
    try {
      await updateProjeto(p.id, patch);
    } catch (e) {
      setErro(e?.message || 'Falha ao salvar.');
      await carregar();
    }
  }

  // Edição de um projeto já criado. Diferente do salvarProjeto (cor, arquivar),
  // aqui o erro sobe: é o modal que mostra e mantém o que foi digitado.
  async function salvarEdicao(patch) {
    const p = aEditar;
    if (!p) return;
    try {
      await updateProjeto(p.id, patch);
    } catch (e) {
      await carregar();
      throw e;
    }
    setProjetos((prev) => prev.map((x) => (x.id === p.id ? { ...x, ...patch } : x)));
    setAEditar(null);
  }

  async function confirmarExclusao() {
    const p = aExcluir;
    setAExcluir(null);
    if (!p) return;
    try {
      await deleteProjeto(p.id);
      await carregar();
    } catch (e) {
      setErro(e?.message || 'Falha ao excluir.');
    }
  }

  if (loading) {
    return (
      <>
        <h1>Configuração da Área</h1>
        <Carregando />
      </>
    );
  }

  if (!areasGeriveis.length) {
    return (
      <>
        <h1>Configuração da Área</h1>
        <Aviso>
          Você não administra nenhuma área. Os projetos são definidos pelo <b>gestor</b> da sua
          equipe.
        </Aviso>
      </>
    );
  }

  if (!sel) {
    return (
      <>
        <h1>Configuração da Área</h1>
        <Carregando texto="Carregando a sua área…" />
      </>
    );
  }

  return (
    <>
      <h1>Configuração da Área</h1>
      <p className="horas-sub">Defina os projetos que a sua equipe vê ao apontar.</p>

      <Aviso>
        Aqui ficam só os projetos. Os demais campos do apontamento (sigla, tarefa, frente de
        serviço — o que fizer sentido para a sua equipe) são definidos centralmente, em{' '}
        <b>Config. do Apontamento</b>: peça a quem administra a Gestão de Horas.
      </Aviso>

      {erro ? <Aviso tom="erro">{erro}</Aviso> : null}

      {areasGeriveis.length > 1 ? (
        <div className="horas-card">
          <div className="horas-toolbar" style={{ marginBottom: 0 }}>
            <div className="horas-fld" style={{ maxWidth: 340 }}>
              <label htmlFor="horas-cfg-area">Área</label>
              <select id="horas-cfg-area" value={sel} onChange={(e) => setSel(e.target.value)}>
                {areasGeriveis.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.nome}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      ) : null}

      <section className="horas-card" aria-labelledby="horas-cfg-novo-tit">
        <h2 className="horas-sec" id="horas-cfg-novo-tit">
          Novo projeto
        </h2>
        <div className="horas-toolbar">
          <div className="horas-fld" style={{ maxWidth: 260 }}>
            <label htmlFor="horas-cfg-nome">Nome</label>
            <input
              id="horas-cfg-nome"
              type="text"
              placeholder="Nome do projeto"
              value={novo.nome}
              onChange={(e) => setNovo((n) => ({ ...n, nome: e.target.value }))}
              onKeyDown={(e) => e.key === 'Enter' && adicionarProjeto()}
            />
          </div>
          <div className="horas-fld" style={{ maxWidth: 220 }}>
            <label htmlFor="horas-cfg-cliente">
              Cliente <span className="horas-muted">(opcional)</span>
            </label>
            <input
              id="horas-cfg-cliente"
              type="text"
              placeholder="Cliente"
              value={novo.cliente}
              onChange={(e) => setNovo((n) => ({ ...n, cliente: e.target.value }))}
            />
          </div>
          <div className="horas-fld">
            <label>Cor</label>
            <SeletorCor
              value={novo.cor}
              rotulo="Cor do novo projeto"
              onChange={(cor) => setNovo((n) => ({ ...n, cor }))}
            />
          </div>
          <button className="horas-btn" type="button" onClick={adicionarProjeto} disabled={!novo.nome.trim()}>
            <Plus size={16} /> Criar projeto
          </button>
        </div>
        {/* A obra já existe no organograma: não há por que redigitar o código e
            o cliente dela à mão (e errar a grafia de um dos dois). */}
        <div className="horas-toolbar" style={{ marginTop: 0 }}>
          <button className="horas-btn2" type="button" onClick={abrirImportacao} disabled={buscandoObras}>
            <DownloadCloud size={16} />
            {buscandoObras ? 'Procurando…' : 'Importar obras do organograma'}
          </button>
          <span className="horas-muted">
            Traz código e cliente das obras ativas que ainda não estão em nenhuma área.
          </span>
        </div>
      </section>

      <h2 className="horas-sec" style={{ marginTop: 22 }}>
        Projetos da área ({projetos.length})
      </h2>
      <div className="horas-card horas-table-wrap">
        <table className="horas-tbl-resp">
          <thead>
            <tr>
              <th>Projeto</th>
              <th>Cliente</th>
              <th>Cor</th>
              <th>Status</th>
              <th>
                <span className="horas-sr">Ações</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {projetos.map((p) => (
              <tr key={p.id} className={p.arquivado ? 'is-arquivado' : undefined}>
                <td data-label="Projeto">
                  <span className="horas-pill" aria-hidden="true" style={{ background: p.cor }} />
                  <b>{p.nome}</b>
                </td>
                <td className="horas-muted" data-label="Cliente">{p.cliente || '—'}</td>
                <td data-label="Cor">
                  <SeletorCor value={p.cor} rotulo={`Cor de ${p.nome}`} onChange={(cor) => salvarProjeto(p, { cor })} />
                </td>
                <td data-label="Status">
                  <span className={`horas-tag${p.arquivado ? '' : ' ok'}`}>{p.arquivado ? 'Arquivado' : 'Ativo'}</span>
                </td>
                <td className="horas-right horas-td-acao" style={{ whiteSpace: 'nowrap' }}>
                  <button
                    className="horas-btn-icon"
                    type="button"
                    title="Editar"
                    aria-label={`Editar ${p.nome}`}
                    onClick={() => setAEditar(p)}
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    className="horas-btn-icon"
                    type="button"
                    title={p.arquivado ? 'Reativar' : 'Arquivar'}
                    aria-label={`${p.arquivado ? 'Reativar' : 'Arquivar'} ${p.nome}`}
                    onClick={() => salvarProjeto(p, { arquivado: !p.arquivado })}
                  >
                    {p.arquivado ? <ArchiveRestore size={15} /> : <Archive size={15} />}
                  </button>
                  <button
                    className="horas-btn-icon is-danger"
                    type="button"
                    title="Excluir"
                    aria-label={`Excluir ${p.nome}`}
                    onClick={() => setAExcluir(p)}
                  >
                    <Trash2 size={15} />
                  </button>
                </td>
              </tr>
            ))}
            {projetos.length === 0 ? (
              <tr>
                <td colSpan={5} className="horas-empty">
                  Nenhum projeto nesta gerência. Crie o primeiro acima.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {aEditar ? (
        <EditarProjetoModal
          key={aEditar.id}
          projeto={aEditar}
          onClose={() => setAEditar(null)}
          onSalvar={salvarEdicao}
        />
      ) : null}

      {aImportar ? (
        <ImportarObrasModal
          obras={aImportar}
          area={areasGeriveis.find((g) => g.id === sel)?.nome || ''}
          onClose={() => setAImportar(null)}
          onConfirmar={confirmarImportacao}
        />
      ) : null}

      <ConfirmModal
        open={!!aExcluir}
        title="Excluir projeto"
        message={`Excluir o projeto "${aExcluir?.nome || ''}"? Os apontamentos existentes ficam no histórico, sem projeto. Para apenas ocultá-lo, use "Arquivar".`}
        onConfirm={confirmarExclusao}
        onCancel={() => setAExcluir(null)}
      />
    </>
  );
}

/**
 * Escolha das obras do organograma a importar para ESTA área.
 *
 * Checklist e não "importar tudo": `obras` são as que faltam no portal INTEIRO,
 * e mandá-las todas para uma gerência só encheria a área de quem clicou com as
 * obras das outras equipes. Nada vem marcado por isso mesmo.
 */
function ImportarObrasModal({ obras, area, onClose, onConfirmar }) {
  const [marcadas, setMarcadas] = useState(() => new Set());
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [busca, setBusca] = useState('');
  const uid = useId();

  const visiveis = useMemo(() => {
    const q = busca.trim().toUpperCase();
    if (!q) return obras;
    return obras.filter((o) => `${o.codPhd} ${o.cliente || ''}`.toUpperCase().includes(q));
  }, [obras, busca]);

  const alternar = (cod) => setMarcadas((s) => {
    const n = new Set(s);
    if (n.has(cod)) n.delete(cod); else n.add(cod);
    return n;
  });

  async function submit() {
    const escolhidas = obras.filter((o) => marcadas.has(o.codPhd));
    if (!escolhidas.length) {
      setErro('Marque ao menos uma obra.');
      return;
    }
    setErro('');
    setSalvando(true);
    try {
      await onConfirmar(escolhidas);
    } catch (e) {
      setErro(e?.message || 'Falha ao importar.');
      setSalvando(false);
    }
  }

  return (
    <Modal titulo="Importar obras do organograma" onClose={salvando ? undefined : onClose}>
      {obras.length === 0 ? (
        <Aviso>
          Nenhuma obra ativa do organograma está fora do portal. Tudo que existe lá já está
          cadastrado em alguma área.
        </Aviso>
      ) : (
        <>
          <p className="horas-sub">
            {obras.length} obra{obras.length === 1 ? '' : 's'} ativa{obras.length === 1 ? '' : 's'} no
            organograma que ainda não está em nenhuma área. As que você marcar entram em{' '}
            <b>{area}</b>, com o código como nome e o cliente já preenchido.
          </p>
          <div className="horas-fld">
            <label htmlFor={`${uid}-busca`}>Filtrar</label>
            <input
              id={`${uid}-busca`}
              type="text"
              placeholder="Código ou cliente"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              autoFocus
            />
          </div>
          <div className="horas-table-wrap" style={{ maxHeight: 320, overflowY: 'auto' }}>
            <table className="horas-tbl-resp">
              <thead>
                <tr>
                  <th><span className="horas-sr">Importar</span></th>
                  <th>Obra</th>
                  <th>Cliente</th>
                </tr>
              </thead>
              <tbody>
                {visiveis.map((o) => (
                  <tr key={o.codPhd}>
                    <td data-label="Importar">
                      <input
                        type="checkbox"
                        checked={marcadas.has(o.codPhd)}
                        onChange={() => alternar(o.codPhd)}
                        aria-label={`Importar ${o.codPhd}`}
                      />
                    </td>
                    <td data-label="Obra"><b>{o.codPhd}</b></td>
                    <td className="horas-muted" data-label="Cliente">{o.cliente || '—'}</td>
                  </tr>
                ))}
                {visiveis.length === 0 ? (
                  <tr><td colSpan={3} className="horas-empty">Nada encontrado.</td></tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </>
      )}
      {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
      <div className="horas-modal-acoes">
        <button className="horas-btn2" type="button" onClick={onClose} disabled={salvando}>
          {obras.length === 0 ? 'Fechar' : 'Cancelar'}
        </button>
        {obras.length > 0 ? (
          <button className="horas-btn" type="button" onClick={submit} disabled={salvando || marcadas.size === 0}>
            {salvando ? 'Importando…' : `Importar ${marcadas.size || ''}`.trim()}
          </button>
        ) : null}
      </div>
    </Modal>
  );
}

// Renomeia o projeto e ajusta o cliente. A cor continua sendo trocada direto na
// linha da tabela — lá o efeito é imediato e não vale abrir um diálogo.
function EditarProjetoModal({ projeto, onClose, onSalvar }) {
  const [nome, setNome] = useState(projeto.nome || '');
  const [cliente, setCliente] = useState(projeto.cliente || '');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const uid = useId();

  async function submit() {
    const n = nome.trim();
    if (!n) {
      setErro('O nome do projeto é obrigatório.');
      return;
    }
    setErro('');
    setSalvando(true);
    try {
      await onSalvar({ nome: n, cliente: cliente.trim() || null });
    } catch (e) {
      setErro(e?.message || 'Falha ao salvar.');
      setSalvando(false);
    }
  }

  return (
    <Modal titulo="Editar projeto" onClose={salvando ? undefined : onClose} className="horas-modal-sm">
      <div className="horas-fld">
        <label htmlFor={`${uid}-nome`}>Nome</label>
        <input
          id={`${uid}-nome`}
          type="text"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          aria-invalid={erro ? true : undefined}
          autoFocus
        />
      </div>
      <div className="horas-fld">
        <label htmlFor={`${uid}-cliente`}>
          Cliente <span className="horas-muted">(opcional)</span>
        </label>
        <input
          id={`${uid}-cliente`}
          type="text"
          placeholder="Cliente"
          value={cliente}
          onChange={(e) => setCliente(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
        />
      </div>
      {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
      <div className="horas-modal-acoes">
        <button className="horas-btn2" type="button" onClick={onClose} disabled={salvando}>
          Cancelar
        </button>
        <button className="horas-btn" type="button" onClick={submit} disabled={salvando}>
          {salvando ? 'Salvando…' : 'Salvar'}
        </button>
      </div>
    </Modal>
  );
}
