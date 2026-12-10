import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { ArrowLeft, Search, Loader2, RefreshCw, CheckCircle2, MinusCircle } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { supabase } from "../../services/supabase";
import { isSuperAdmin } from "../../config/superAdmin";
import { horasRoleFromPerfil, perfilEfetivoDp, HORAS_PAPEL_LABEL } from "../../config/horasPapel";
import { PERFIS_COM_ORGANOGRAMA } from "../../config/organograma";
import { PERFIS_COM_VALORES } from "../../config/valores";
import "./PortalAdmin.css";

const DP_ROLES = [
  ["", "Sem acesso"],
  ["usuario", "Usuário"],
  ["coordenador", "Coordenador"],
  ["gestor", "Gestor"],
  ["admin", "Admin"],
  ["rh", "RH / DP"],
];
const REEMB_ROLES = [
  ["solicitante", "Solicitante"],
  ["gestor", "Gestor"],
  ["admin", "Admin"],
];
const SOLIC_ROLES = [
  ["user", "Usuário"],
  ["admin", "Admin"],
];
// Financeiro: mesma lógica do Atendimento e do Programas — o módulo é aberto
// a todos (qualquer um pede cartão), então aqui só se define quem é do TIME do
// Financeiro, que executa e configura os fluxos. "Solicitante" é a ausência de
// papel; não existe mais "sem acesso" para escolher, porque marcar isso não
// tirava o acesso de ninguém.
const FIN_ROLES = [
  ["", "Solicitante"],
  ["admin", "Admin"],
];
// Atendimento: o módulo é aberto a todos (qualquer um abre chamado), então
// aqui só se define quem é do TIME do Adm — "Solicitante" é a ausência de papel.
const ADM_ROLES = [
  ["", "Solicitante"],
  ["atendente", "Atendente"],
  ["admin", "Admin"],
];
// Programas: mesma lógica do Atendimento — o módulo é aberto a todos
// (qualquer um registra ideia e indica oportunidade), então aqui só se define
// quem AVALIA a Alavanca. "Participante" é a ausência de papel.
const PROGRAMAS_ROLES = [
  ["", "Participante"],
  ["comercial", "Time comercial"],
  ["admin", "Admin"],
];
// PLR: quem não tem papel segue as chaves gerais do banco, hoje desligadas: fica
// sem a aba. Os papéis valem para aquela pessoa com as chaves ligadas ou não. O
// setor do gestor vem de plr_setor_gestores, no banco: "Gestor" para quem não está
// lá vê só a própria linha. O super admin é admin, a menos que escolha "Gestor" ou
// "Usuário" para si, para ver como a tela fica; "Sem papel" ou "Admin" o traz de volta.
// Gestão de Ajuda de Custo (Gestão de Pessoas): "Admin" é o DP que opera a
// gestão — confere, ajusta, gera lotes. Gestor não precisa de papel: aprova a
// própria equipe pela hierarquia (config/gestaoAjudaCusto.js).
const AJUDA_CUSTO_ROLES = [
  ["", "Sem acesso"],
  ["admin", "Admin (DP)"],
];
const PLR_ROLES = [
  ["", "Sem papel"],
  ["usuario", "Usuário (só o próprio)"],
  ["gestor", "Gestor (o setor dele, com salários)"],
  ["admin", "Admin (tudo, edita)"],
];
// Gestão de Horas: o papel BASE deriva da hierarquia da Gestão de Pessoas
// (perfil + superior_id) — gestor/coordenador enxergam a própria equipe, o
// resto vê só o próprio tempo. O que se edita aqui é a ELEVAÇÃO (horas_role),
// que só vale neste módulo e nunca rebaixa: "Pela hierarquia" (= sem elevação)
// é o padrão, e "Admin do módulo" é o único jeito de ver/administrar TODAS as
// equipes sem virar admin do portal.
const HORAS_ROLES = [
  ["", "Pela hierarquia"],
  ["coordenador", "Coordenador"],
  ["gestor", "Gestor"],
  ["admin", "Admin do módulo"],
];

export default function PortalAdmin() {
  const { user } = useAuth();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [savingKey, setSavingKey] = useState(null);

  async function load() {
    setLoading(true);
    setErr("");
    const [colab, reemb, solic] = await Promise.all([
      supabase.from("colaboradores").select("id, nome, email, perfil, rh_dp, organograma_consulta, valores_ajuste, setor_adm_acesso, ti_acesso, horas_role, financeiro_role, administrativo_role, programas_role, plr_role, ajuda_custo_role, auth_id, ativo").order("nome"),
      supabase.from("reembolso_profiles").select("id, email, role"),
      supabase.from("solic_profiles").select("id, email, role"),
    ]);
    if (colab.error) {
      setErr(colab.error.message);
      setLoading(false);
      return;
    }
    const reembByEmail = new Map((reemb.data || []).map((r) => [(r.email || "").toLowerCase(), r]));
    const solicByEmail = new Map((solic.data || []).map((r) => [(r.email || "").toLowerCase(), r]));
    const merged = (colab.data || []).map((c) => {
      const key = (c.email || "").toLowerCase();
      const r = reembByEmail.get(key);
      const s = solicByEmail.get(key);
      return {
        colabId: c.id,
        nome: c.nome,
        email: c.email,
        ativo: c.ativo,
        jaLogou: !!c.auth_id,
        dpRole: c.perfil,
        dpRh: c.rh_dp === true,
        // Capacidade avulsa (nao e papel): abre so a Consulta do Organograma
        // para quem nao tem perfil de DP. Ver config/organograma.js.
        orgConsulta: c.organograma_consulta === true,
        // Idem, para a tela de Ajustes de Valores.
        valoresAjuste: c.valores_ajuste === true,
        // Idem, para Frota e Alojamentos (card "Administrativo" da Home). NÃO é
        // o mesmo que admRole, que é o Atendimento. Ver config/setorAdm.js.
        setorAdmAcesso: c.setor_adm_acesso === true,
        // Idem, para o módulo TI (config/ti.js).
        tiAcesso: c.ti_acesso === true,
        // 'usuario' e NULL são a mesma coisa (sem elevação) — o select mostra
        // ambos como "Pela hierarquia".
        horasRole: c.horas_role && c.horas_role !== "usuario" ? c.horas_role : "",
        finRole: c.financeiro_role ?? null,
        admRole: c.administrativo_role ?? null,
        progRole: c.programas_role ?? null,
        plrRole: c.plr_role ?? null,
        acRole: c.ajuda_custo_role ?? null,
        reembId: r?.id ?? null,
        reembRole: r?.role ?? null,
        solicId: s?.id ?? null,
        solicRole: s?.role ?? null,
      };
    });
    setRows(merged);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  async function changeRole(row, app, value) {
    const key = `${row.email}:${app}`;
    setSavingKey(key);
    let res;
    let patch;
    if (app === "dp") {
      if (value === "rh") {
        // Novo perfil RH/DP: flag rh_dp (vê tudo) + base 'usuario'. Perfil efetivo vira 'rh'.
        res = await supabase.from("colaboradores").update({ rh_dp: true, perfil: "usuario" }).eq("id", row.colabId);
        patch = { dpRole: "usuario", dpRh: true };
      } else {
        // "" (Sem acesso) vira NULL (modules.dp = perfil ?? null). Sair do RH zera o flag.
        const stored = value === "" ? null : value;
        res = await supabase.from("colaboradores").update({ rh_dp: false, perfil: stored }).eq("id", row.colabId);
        patch = { dpRole: stored, dpRh: false };
      }
    } else if (app === "organograma") {
      // Booleana, e nao um papel: quem ja e do DP entra pelo perfil, entao ela
      // so faz diferenca para os outros (o select fica marcado e desativado).
      res = await supabase.from("colaboradores").update({ organograma_consulta: value }).eq("id", row.colabId);
      patch = { orgConsulta: value };
    } else if (app === "valores") {
      res = await supabase.from("colaboradores").update({ valores_ajuste: value }).eq("id", row.colabId);
      patch = { valoresAjuste: value };
    } else if (app === "setorAdm") {
      // Booleana: libera entrar E escrever em Frota/Alojamentos. Administrar
      // (configurações, excluir cadastro-mestre) pede, além disto, Admin no
      // Atendimento — a coluna ao lado.
      res = await supabase.from("colaboradores").update({ setor_adm_acesso: value }).eq("id", row.colabId);
      patch = { setorAdmAcesso: value };
    } else if (app === "ti") {
      // Booleana: libera entrar E escrever no módulo TI (ativos e termos).
      res = await supabase.from("colaboradores").update({ ti_acesso: value }).eq("id", row.colabId);
      patch = { tiAcesso: value };
    } else if (app === "reembolso") {
      res = await supabase.from("reembolso_profiles").update({ role: value }).eq("id", row.reembId);
      patch = { reembRole: value };
    } else if (app === "horas") {
      // Elevação só-do-Horas. "" (Pela hierarquia) grava 'usuario' — o papel
      // volta a ser só o derivado do perfil, já que o efetivo é o maior dos dois.
      const stored = value === "" ? "usuario" : value;
      res = await supabase.from("colaboradores").update({ horas_role: stored }).eq("id", row.colabId);
      patch = { horasRole: value };
    } else if (app === "financeiro") {
      // Papel na própria colaboradores (como o DP). "" (Sem acesso) vira NULL.
      const stored = value === "" ? null : value;
      res = await supabase.from("colaboradores").update({ financeiro_role: stored }).eq("id", row.colabId);
      patch = { finRole: stored };
    } else if (app === "administrativo") {
      // "" (Solicitante) vira NULL — quem não é do time continua abrindo chamado.
      const stored = value === "" ? null : value;
      res = await supabase.from("colaboradores").update({ administrativo_role: stored }).eq("id", row.colabId);
      patch = { admRole: stored };
    } else if (app === "programas") {
      // "" (Participante) vira NULL — quem não é do comercial continua
      // registrando ideia e indicando oportunidade.
      const stored = value === "" ? null : value;
      res = await supabase.from("colaboradores").update({ programas_role: stored }).eq("id", row.colabId);
      patch = { progRole: stored };
    } else if (app === "ajudaCusto") {
      // "" (Sem acesso) vira NULL.
      const stored = value === "" ? null : value;
      res = await supabase.from("colaboradores").update({ ajuda_custo_role: stored }).eq("id", row.colabId);
      patch = { acRole: stored };
    } else if (app === "plr") {
      // "" (Sem papel) vira NULL — a pessoa volta a seguir as chaves gerais.
      const stored = value === "" ? null : value;
      res = await supabase.from("colaboradores").update({ plr_role: stored }).eq("id", row.colabId);
      patch = { plrRole: stored };
    } else {
      res = await supabase.from("solic_profiles").update({ role: value }).eq("id", row.solicId);
      patch = { solicRole: value };
    }
    setSavingKey(null);
    if (res?.error) {
      window.alert("Não foi possível salvar a alteração: " + res.error.message);
      return;
    }
    setRows((prev) => prev.map((r) => (r.email === row.email ? { ...r, ...patch } : r)));
  }

  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return rows;
    return rows.filter(
      (r) => (r.nome || "").toLowerCase().includes(t) || (r.email || "").toLowerCase().includes(t)
    );
  }, [rows, q]);

  const stats = useMemo(() => {
    const total = rows.length;
    const logados = rows.filter((r) => r.jaLogou).length;
    return { total, logados };
  }, [rows]);

  // --- Barra de rolagem horizontal acima da tabela ---------------------------
  // O scroll (horizontal e vertical) vive no .pa-table-wrap, não na página. A
  // barra de cima é um espelho: um div vazio com a mesma largura da tabela.
  const topScrollRef = useRef(null);
  const wrapRef = useRef(null);
  const [larguraTabela, setLarguraTabela] = useState(0);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return undefined;
    const medir = () => setLarguraTabela(wrap.scrollWidth);
    medir();
    // Reagir ao resize da janela não basta: a largura muda também quando o
    // conteúdo das células muda (um "Aguardando 1º acesso" é mais largo que um
    // select) e quando a busca filtra as linhas.
    const ro = new ResizeObserver(medir);
    ro.observe(wrap);
    const tabela = wrap.querySelector("table");
    if (tabela) ro.observe(tabela);
    return () => ro.disconnect();
  }, [loading, filtered.length]);

  // Um lado por vez: sem a trava, mover uma barra reposiciona a outra, que
  // reposiciona a primeira, e a rolagem engasga.
  const sincronizando = useRef(false);
  const espelharScroll = useCallback((origem, destino) => {
    if (sincronizando.current || !origem || !destino) return;
    sincronizando.current = true;
    destino.scrollLeft = origem.scrollLeft;
    requestAnimationFrame(() => {
      sincronizando.current = false;
    });
  }, []);

  // Gate de UI (a RLS é quem realmente protege as escritas).
  if (!isSuperAdmin(user)) return <Navigate to="/home" replace />;

  function OrganogramaCheck({ row }) {
    const key = `${row.email}:organograma`;
    const saving = savingKey === key;
    const peloPerfil = PERFIS_COM_ORGANOGRAMA.includes(perfilEfetivoDp(row.dpRole, row.dpRh));
    return (
      <label
        className="pa-efetivo pa-check"
        title={
          peloPerfil
            ? "Este perfil ja entra na Consulta do Organograma."
            : "Abre so a Consulta do Organograma, sem nenhuma outra tela do DP."
        }
      >
        <input
          type="checkbox"
          checked={peloPerfil || row.orgConsulta}
          disabled={peloPerfil || saving}
          onChange={(e) => changeRole(row, "organograma", e.target.checked)}
        />
        Consulta do Organograma
      </label>
    );
  }

  function ValoresCheck({ row }) {
    const key = `${row.email}:valores`;
    const saving = savingKey === key;
    const peloPerfil = PERFIS_COM_VALORES.includes(perfilEfetivoDp(row.dpRole, row.dpRh));
    return (
      <label
        className="pa-efetivo pa-check"
        title={
          peloPerfil
            ? "Este perfil ja edita os Ajustes de Valores."
            : "Abre so a tela Ajustes de Valores, sem nenhuma outra do DP."
        }
      >
        <input
          type="checkbox"
          checked={peloPerfil || row.valoresAjuste}
          disabled={peloPerfil || saving}
          onChange={(e) => changeRole(row, "valores", e.target.checked)}
        />
        Ajustes de Valores
      </label>
    );
  }

  // Frota e Alojamentos (card "Administrativo" da Home). Booleana, e não papel:
  // o módulo é rotina interna do setor, sem nada de consulta geral, então quem
  // não está marcado nem vê o card. Antes desta coluna, liberar uma pessoa
  // exigia editar a lista de e-mails em config/setorAdm.js, buildar e ainda
  // rodar o SQL que repetia a lista — ver setor_adm_acesso_por_pessoa.
  function SetorAdmCheck({ row }) {
    const key = `${row.email}:setorAdm`;
    const saving = savingKey === key;
    return (
      <>
        <label
          className="pa-efetivo pa-check"
          title="Abre Frota e Alojamentos para esta pessoa, com permissão de escrita."
        >
          <input
            type="checkbox"
            checked={row.setorAdmAcesso}
            disabled={saving}
            onChange={(e) => changeRole(row, "setorAdm", e.target.checked)}
          />
          Frota e Alojamentos
        </label>
        {/* Sem esta linha, não se via que CONFIGURAR os dois módulos depende do
            Admin do Atendimento, e não deste checkbox. */}
        <small className="pa-efetivo">
          Hoje:{" "}
          {!row.setorAdmAcesso
            ? "Sem acesso"
            : row.admRole === "admin"
              ? "Admin do setor"
              : "Time (sem configurações)"}
        </small>
      </>
    );
  }

  // Módulo TI: booleana, como Frota e Alojamentos. Quem não está marcado nem
  // vê o card; a RLS de ti_* lê a mesma coluna.
  function TiCheck({ row }) {
    const key = `${row.email}:ti`;
    const saving = savingKey === key;
    return (
      <label
        className="pa-efetivo pa-check"
        title="Abre o módulo TI (controle de ativos e termos) para esta pessoa, com permissão de escrita."
      >
        <input
          type="checkbox"
          checked={row.tiAcesso}
          disabled={saving}
          onChange={(e) => changeRole(row, "ti", e.target.checked)}
        />
        TI
      </label>
    );
  }

  function RoleSelect({ row, app, value, options, hasAccess }) {
    const key = `${row.email}:${app}`;
    const saving = savingKey === key;
    // Reembolso e Dados guardam o papel numa tabela propria, cuja linha nasce no
    // PRIMEIRO login da pessoa (a chave e o id de autenticacao, que so existe
    // depois que ela entra). Antes disso nao ha papel para editar — e dizer
    // "sem acesso" fazia parecer decisao de quem administra, quando e so
    // ninguem ter entrado ainda.
    if (!hasAccess) {
      return (
        <span
          className="pa-noaccess"
          title={
            row.jaLogou
              ? "Perfil ainda nao criado neste app."
              : "O papel neste app e criado no primeiro acesso da pessoa ao portal."
          }
        >
          {row.jaLogou ? "Sem perfil" : "Aguardando 1º acesso"}
        </span>
      );
    }
    return (
      <div className={`pa-select-wrap${saving ? " is-saving" : ""}`}>
        <select
          className="pa-select"
          value={value ?? ""}
          disabled={saving}
          onChange={(e) => changeRole(row, app, e.target.value)}
        >
          {options.map(([val, label]) => (
            <option key={val} value={val}>
              {label}
            </option>
          ))}
        </select>
        {saving ? <Loader2 size={14} className="pa-spin" /> : null}
      </div>
    );
  }

  return (
    <div className="pa-page">
      <header className="pa-header">
        <Link to="/home" className="pa-back">
          <ArrowLeft size={18} /> Portal
        </Link>
        <div className="pa-header-titles">
          <h1>Gerenciamento de acessos</h1>
          <p>Defina o papel de cada pessoa em cada app e veja quem já entrou no portal.</p>
        </div>
        <button type="button" className="pa-refresh" onClick={load} title="Recarregar">
          <RefreshCw size={16} /> Atualizar
        </button>
      </header>

      <div className="pa-toolbar">
        <div className="pa-search">
          <Search size={16} />
          <input
            type="text"
            placeholder="Buscar por nome ou e-mail…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div className="pa-stats">
          <span>
            <strong>{stats.total}</strong> pessoas
          </span>
          <span>
            <strong>{stats.logados}</strong> já entraram
          </span>
        </div>
      </div>

      {err ? <div className="pa-error">Erro ao carregar: {err}</div> : null}

      {/* Espelho da barra horizontal, acima do cabeçalho. aria-hidden porque não
          é conteúdo: quem navega por teclado rola o container de baixo. */}
      <div
        className="pa-topscroll"
        ref={topScrollRef}
        aria-hidden="true"
        onScroll={() => espelharScroll(topScrollRef.current, wrapRef.current)}
      >
        <div className="pa-topscroll-spacer" style={{ width: larguraTabela }} />
      </div>

      <div
        className="pa-table-wrap"
        ref={wrapRef}
        onScroll={() => espelharScroll(wrapRef.current, topScrollRef.current)}
      >
        {loading ? (
          <div className="pa-empty">
            <Loader2 size={26} className="pa-spin" /> Carregando…
          </div>
        ) : (
          <table className="pa-table">
            <thead>
              <tr>
                <th>Pessoa</th>
                <th className="pa-center">Já entrou?</th>
                <th>Gestão de Pessoas</th>
                <th>Gestão de Horas</th>
                <th>Reembolso</th>
                <th>Dados</th>
                <th>Financeiro</th>
                <th>Atendimento</th>
                {/* O SETOR, não o módulo de chamados da coluna anterior: Frota e
                    Alojamentos (config/setorAdm.js). */}
                <th>Administrativo (setor) e TI</th>
                <th>Programas</th>
                <th>Resultados</th>
                <th>Ajuda de Custo</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((row) => (
                <tr key={row.email} className={row.ativo === false ? "pa-inactive" : ""}>
                  <td>
                    <div className="pa-person">
                      <strong>{row.nome || "—"}</strong>
                      <small>{row.email}</small>
                    </div>
                  </td>
                  <td className="pa-center">
                    {row.jaLogou ? (
                      <span className="pa-badge pa-badge-yes">
                        <CheckCircle2 size={13} /> Sim
                      </span>
                    ) : (
                      <span className="pa-badge pa-badge-no">
                        <MinusCircle size={13} /> Não
                      </span>
                    )}
                  </td>
                  <td>
                    <RoleSelect row={row} app="dp" value={row.dpRh ? "rh" : (row.dpRole ?? "")} options={DP_ROLES} hasAccess />
                    {/* Consulta do Organograma: a unica tela do DP que se
                        libera sozinha. Antes dela, dar o organograma a alguem
                        de fora do DP exigia torna-lo RH — que leva junto
                        Requisicoes DP, Horas Extras e Fechamento PJ. */}
                    <OrganogramaCheck row={row} />
                    {/* Ajustes de Valores: a outra tela de Consultas que se
                        libera sozinha. Sem ela, editar preço exigia virar
                        gestor do DP. */}
                    <ValoresCheck row={row} />
                  </td>
                  <td>
                    <RoleSelect row={row} app="horas" value={row.horasRole} options={HORAS_ROLES} hasAccess />
                    {/* O select mostra a ELEVACAO; o papel que a pessoa tem de
                        fato e o maior entre ela e o que vem da hierarquia.
                        Sem esta linha, "Pela hierarquia" nao dizia qual. */}
                    <small className="pa-efetivo">
                      Hoje: {HORAS_PAPEL_LABEL[horasRoleFromPerfil(perfilEfetivoDp(row.dpRole, row.dpRh), row.horasRole)]}
                    </small>
                  </td>
                  <td>
                    <RoleSelect
                      row={row}
                      app="reembolso"
                      value={row.reembRole}
                      options={REEMB_ROLES}
                      hasAccess={!!row.reembId}
                    />
                  </td>
                  <td>
                    <RoleSelect
                      row={row}
                      app="solic"
                      value={row.solicRole}
                      options={SOLIC_ROLES}
                      hasAccess={!!row.solicId}
                    />
                  </td>
                  <td>
                    <RoleSelect
                      row={row}
                      app="financeiro"
                      /* 'user' e NULL passaram a significar a mesma coisa (o
                         módulo é aberto a todos), então quem estiver gravado
                         como 'user' aparece como Solicitante. */
                      value={row.finRole === "admin" ? "admin" : ""}
                      options={FIN_ROLES}
                      hasAccess
                    />
                  </td>
                  <td>
                    <RoleSelect row={row} app="administrativo" value={row.admRole ?? ""} options={ADM_ROLES} hasAccess />
                  </td>
                  <td>
                    <SetorAdmCheck row={row} />
                    <TiCheck row={row} />
                  </td>
                  <td>
                    <RoleSelect row={row} app="programas" value={row.progRole ?? ""} options={PROGRAMAS_ROLES} hasAccess />
                  </td>
                  <td>
                    <RoleSelect row={row} app="plr" value={row.plrRole ?? ""} options={PLR_ROLES} hasAccess />
                  </td>
                  <td>
                    <RoleSelect row={row} app="ajudaCusto" value={row.acRole ?? ""} options={AJUDA_CUSTO_ROLES} hasAccess />
                  </td>
                </tr>
              ))}
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={12} className="pa-empty-cell">
                    Ninguém encontrado.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
