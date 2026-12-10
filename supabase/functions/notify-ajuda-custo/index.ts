// E-mails da Gestão de Ajuda de Custo (supabase_migration_gestao_ajuda_custo.sql).
//
// Três modos (campo `modo` do body):
//
//   { modo: 'provisionamento', lote_id }
//       Chamado pela tela logo depois de ac_confirmar_provisionamento. Um e-mail
//       ao beneficiário e outro ao gestor de cada lançamento provisionado do
//       lote, com valor e data prevista. Se o lote já tinha sido avisado com
//       outra data, o tipo vira 'provisionamento_atualizado' e o texto diz que
//       a data foi atualizada.
//
//   { modo: 'abertura', mes }
//       Chamado pela tela. Avisa do prazo de solicitações da competência. O
//       texto é o editado pelo DP (ac_competencias.aviso_assunto/aviso_texto,
//       com {competencia} e {prazo}) ou o padrão.
//
//   Destinatários de abertura e alertas: gestores e coordenadores ativos,
//   menos quem o DP tirou e mais quem o DP pôs (ac_aviso_destinatarios).
//
//   { modo: 'alertas' }
//       Chamado pelo pg_cron uma vez por dia (supabase_cron_ajuda_custo_alertas.sql).
//       Para cada competência aberta com prazo, se faltam N dias e N está em
//       alertas_dias, avisa gestores e coordenadores.
//
// SEGURANÇA: a função sobe com verify_jwt = false (o cron não tem login), então
// ela mesma confere quem chama:
//   * provisionamento/abertura: exige o login de quem chamou e usa a RLS do
//     módulo para saber se é DP — só o DP lê ac_lotes / ac_config. Quem não é
//     DP recebe 403 e nenhum e-mail sai. O navegador só manda ids: assunto,
//     corpo e destinatários são montados aqui a partir do banco.
//   * alertas: exige o cabeçalho x-cron-secret igual ao segredo 'ac_cron_secret'
//     do Vault, conferido no banco (RPC ac_conferir_segredo_cron, só service
//     role). O valor nasce no Vault e nunca sai do banco.
// Leitura de destinatários e o registro em ac_comunicacoes usam a service role
// (a tabela só tem policy de leitura).
//
// Deduplicação: cada envio tem uma `chave` única em ac_comunicacoes. Chave já
// 'enviado' = ignorado. A linha é gravada ANTES do envio (trava): duas
// execuções juntas não mandam o mesmo e-mail duas vezes. Falha fica como
// 'falha' com o erro e é tentada de novo na próxima chamada (tentativas + 1).
// Durante o envio a linha fica 'enviando' (trava contra execução dupla).
//
// Resposta: { enviados, falhas, ignorados } (+ detalhes sem dados pessoais).
import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

const esc = (s: unknown) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const emailValido = (v: unknown) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v ?? "").trim());
const brl = (v: unknown) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const mesRotulo = (mes: unknown) => {
  const m = /^(\d{4})-(\d{2})/.exec(String(mes ?? ""));
  return m ? `${m[2]}/${m[1]}` : "—";
};
const dataBr = (iso: unknown) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ""));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "—";
};
const hojeBrasil = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
// Dias de `de` até `ate` (datas YYYY-MM-DD, sem hora).
const diasEntre = (de: string, ate: string) => {
  const [a, b] = [de, ate].map((s) => {
    const [y, m, d] = s.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  });
  return Math.round((b - a) / 86_400_000);
};
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MES_RE = /^\d{4}-(0[1-9]|1[0-2])$/;


const portalBase = () => (Deno.env.get("PORTAL_URL") ?? "https://portal.phdengenharia.tech").replace(/\/+$/, "");
const logoUrl = () =>
  Deno.env.get("LOGO_URL") ?? "https://bogsuuhrgvopzgcceoqz.supabase.co/storage/v1/object/public/public-assets/logo_phd.png";
const URL_REQUISICAO = () => `${portalBase()}/#/gestor/solicitacoes/nova`;
const URL_PORTAL = () => `${portalBase()}/#/`;

// ---------------------------------------------------------------------------
// Graph
// ---------------------------------------------------------------------------
async function graphToken(tenant: string, clientId: string, secret: string): Promise<string> {
  const res = await fetch(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: secret, scope: "https://graph.microsoft.com/.default", grant_type: "client_credentials" }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`token ${res.status}: ${data.error_description ?? JSON.stringify(data)}`);
  return data.access_token as string;
}

const graphConfigurado = () =>
  !!(Deno.env.get("GRAPH_TENANT_ID") && Deno.env.get("GRAPH_CLIENT_ID") && Deno.env.get("GRAPH_CLIENT_SECRET"));

let tokenCache: string | null = null;
async function enviarEmail(para: string, assunto: string, html: string): Promise<{ ok: boolean; erro: string }> {
  try {
    const sender = Deno.env.get("GRAPH_SENDER") ?? "sistema@phdengenharia.eng.br";
    tokenCache ??= await graphToken(Deno.env.get("GRAPH_TENANT_ID")!, Deno.env.get("GRAPH_CLIENT_ID")!, Deno.env.get("GRAPH_CLIENT_SECRET")!);
    const res = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(sender)}/sendMail`, {
      method: "POST",
      headers: { Authorization: `Bearer ${tokenCache}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        message: {
          subject: assunto,
          body: { contentType: "HTML", content: html },
          toRecipients: [{ emailAddress: { address: para } }],
        },
        saveToSentItems: false,
      }),
    });
    if (res.status === 202) return { ok: true, erro: "" };
    const texto = (await res.text()).slice(0, 300);
    console.error("[notify-ajuda-custo] sendMail", res.status, texto);
    return { ok: false, erro: `sendMail ${res.status}: ${texto}` };
  } catch (e) {
    console.error("[notify-ajuda-custo] graph:", e);
    return { ok: false, erro: (e as Error)?.message ?? String(e) };
  }
}

// ---------------------------------------------------------------------------
// HTML (mesmo cabeçalho dos outros e-mails do portal)
// ---------------------------------------------------------------------------
function montarHtml(o: { saudacao: string; paragrafos: string[]; destaque?: string; botao: string; url: string }) {
  const logo = logoUrl();
  const ps = o.paragrafos.map((p) => `<p style="margin:0 0 12px">${p}</p>`).join("");
  const destaque = o.destaque
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin:4px 0 14px"><tr><td style="background:#f5f7fa;border:1px solid #e3e7ee;border-radius:10px;padding:12px 14px;font-size:14px">${o.destaque}</td></tr></table>`
    : "";
  return `
  <div style="background:#f2f2f2;padding:24px 0;font-family:Inter,Segoe UI,Arial,sans-serif">
    <table role="presentation" align="center" width="520" cellpadding="0" cellspacing="0" style="width:520px;max-width:92%;background:#ffffff;border-radius:14px;overflow:hidden;box-shadow:0 6px 24px rgba(15,23,42,.08)">
      <tr><td bgcolor="#26405d" style="background:#26405d;padding:18px 22px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
          <td style="vertical-align:middle"><table role="presentation" cellpadding="0" cellspacing="0"><tr>
            <td bgcolor="#e8814a" style="background:#e8814a;color:#fff;font-weight:800;font-size:12px;border-radius:8px;padding:7px 9px">DP</td>
            <td style="padding-left:10px;color:#fff;font-size:18px;font-weight:800;letter-spacing:.3px">PHD <span style="color:#e8814a">Portal</span></td>
          </tr></table></td>
          <td align="right" style="vertical-align:middle"><img src="${logo}" alt="PHD Engenharia" height="22" style="height:22px;opacity:.95"></td>
        </tr></table>
      </td></tr>
      <tr><td style="padding:26px 26px 8px;color:#1b2735;font-size:15px;line-height:1.55">
        <p style="margin:0 0 12px">${o.saudacao}</p>
        ${ps}
        ${destaque}
        <p style="margin:16px 0 0">Atenciosamente,<br><strong>Departamento Pessoal — PHD</strong></p>
      </td></tr>
      <tr><td style="padding:18px 26px 28px"><a href="${o.url}" style="background:#26405d;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:10px;display:inline-block">${esc(o.botao)}</a></td></tr>
      <tr><td style="padding:14px 26px;border-top:1px solid #e3e3e3;color:#6b7280;font-size:12px">Portal PHD · Gestão de Ajuda de Custo — e-mail automático, não responda. Dúvidas: fale com o Departamento Pessoal.</td></tr>
    </table>
  </div>`;
}

// ---------------------------------------------------------------------------
// Envio com registro e deduplicação em ac_comunicacoes
// ---------------------------------------------------------------------------
type Contagem = { enviados: number; falhas: number; ignorados: number };
type Envio = {
  tipo: string;
  competencia: string | null;
  lote_id?: string | null;
  lancamento_id?: string | null;
  destinatario_id: string;
  destinatario_email: string;
  assunto: string;
  chave: string;
  html: string;
};

async function enviarRegistrando(adm: SupabaseClient, e: Envio, cont: Contagem) {
  const registro = {
    tipo: e.tipo,
    competencia: e.competencia,
    lote_id: e.lote_id ?? null,
    lancamento_id: e.lancamento_id ?? null,
    destinatario_id: e.destinatario_id,
    destinatario_email: e.destinatario_email,
    assunto: e.assunto,
  };
  try {
    const { data: atual, error: eSel } = await adm
      .from("ac_comunicacoes").select("id, status, tentativas").eq("chave", e.chave).maybeSingle();
    if (eSel) throw new Error(eSel.message);
    if (atual?.status === "enviado") { cont.ignorados += 1; return; }

    // Trava antes de enviar: só uma execução passa daqui para a mesma chave.
    let id: string;
    if (!atual) {
      const { data: novo, error: eIns } = await adm.from("ac_comunicacoes")
        .insert({ ...registro, chave: e.chave, status: "enviando", erro: null, tentativas: 1 })
        .select("id").maybeSingle();
      if (eIns || !novo) { cont.ignorados += 1; return; } // outra execução pegou a chave
      id = novo.id;
    } else {
      const { data: upd, error: eUpd } = await adm.from("ac_comunicacoes")
        .update({ ...registro, status: "enviando", erro: null, tentativas: (atual.tentativas ?? 0) + 1 })
        .eq("id", atual.id).eq("status", "falha").eq("tentativas", atual.tentativas)
        .select("id");
      if (eUpd || !upd?.length) { cont.ignorados += 1; return; }
      id = atual.id;
    }

    const res = await enviarEmail(e.destinatario_email, e.assunto, e.html);
    const { error: eFim } = await adm.from("ac_comunicacoes")
      .update(res.ok ? { status: "enviado", erro: null } : { status: "falha", erro: res.erro.slice(0, 500) })
      .eq("id", id);
    if (eFim) console.error("[notify-ajuda-custo] registro:", eFim.message);
    if (res.ok) cont.enviados += 1; else cont.falhas += 1;
  } catch (err) {
    console.error("[notify-ajuda-custo] envio:", err);
    cont.falhas += 1;
  }
}

type Pessoa = { id: string; nome: string; email: string };

// Quem recebe abertura e alertas: gestores e coordenadores ativos, menos os
// tirados pelo DP, mais os adicionados (ac_aviso_destinatarios). Um por e-mail.
async function gestoresECoordenadores(adm: SupabaseClient): Promise<Pessoa[]> {
  const { data, error } = await adm
    .from("colaboradores").select("id, nome, email, perfil, ativo").in("perfil", ["gestor", "coordenador"]);
  if (error) throw new Error(error.message);
  const { data: regras, error: eR } = await adm.from("ac_aviso_destinatarios").select("colaborador_id, incluir");
  if (eR) throw new Error(eR.message);
  const fora = new Set((regras ?? []).filter((r) => r.incluir === false).map((r) => r.colaborador_id));
  const extrasIds = (regras ?? []).filter((r) => r.incluir === true).map((r) => r.colaborador_id);
  let extras: typeof data = [];
  if (extrasIds.length) {
    const { data: ex, error: eX } = await adm.from("colaboradores").select("id, nome, email, perfil, ativo").in("id", extrasIds);
    if (eX) throw new Error(eX.message);
    extras = ex ?? [];
  }
  const vistos = new Set<string>();
  const out: Pessoa[] = [];
  for (const p of [...(data ?? []), ...(extras ?? [])]) {
    if (fora.has(p.id)) continue;
    if (p.ativo === false || !emailValido(p.email)) continue;
    const email = String(p.email).trim().toLowerCase();
    if (vistos.has(email)) continue;
    vistos.add(email);
    out.push({ id: p.id, nome: p.nome ?? "", email });
  }
  return out;
}

// Cliente com o login de quem chamou (a RLS decide o que ele enxerga).
async function clienteDoUsuario(req: Request): Promise<SupabaseClient | null> {
  const authorization = req.headers.get("Authorization") ?? "";
  if (!authorization.startsWith("Bearer ")) return null;
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    auth: { persistSession: false },
    global: { headers: { Authorization: authorization } },
  });
  const { data, error } = await db.auth.getUser(authorization.slice(7));
  if (error || !data?.user) return null;
  return db;
}

// ---------------------------------------------------------------------------
// Modos
// ---------------------------------------------------------------------------
async function modoProvisionamento(db: SupabaseClient, adm: SupabaseClient, loteId: string) {
  // Só o DP lê ac_lotes (RLS): sem linha = sem acesso (ou lote inexistente).
  const { data: lote, error: eLote } = await db
    .from("ac_lotes").select("id, codigo, competencia, status, data_prevista").eq("id", loteId).maybeSingle();
  if (eLote) return json({ error: eLote.message }, 500);
  if (!lote) return json({ error: "Sem acesso" }, 403);
  if (lote.status !== "provisionado" || !lote.data_prevista) {
    return json({ error: "Confirme o provisionamento do lote (com a data prevista) antes de enviar o e-mail." }, 409);
  }

  const { data: lancs, error: eL } = await adm
    .from("ac_lancamentos").select("id, colaborador_id, gestor_id, valor")
    .eq("lote_id", loteId).eq("status", "provisionado");
  if (eL) return json({ error: eL.message }, 500);
  if (!lancs?.length) return json({ enviados: 0, falhas: 0, ignorados: 0 });

  const ids = [...new Set(lancs.flatMap((l) => [l.colaborador_id, l.gestor_id]).filter(Boolean))];
  const { data: pessoas, error: eP } = await adm.from("colaboradores").select("id, nome, email").in("id", ids);
  if (eP) return json({ error: eP.message }, 500);
  const porId = new Map((pessoas ?? []).map((p) => [p.id, p]));

  // Já houve aviso deste lote com outra data? Então é atualização.
  const dataPrev = String(lote.data_prevista);
  const { data: anteriores, error: eAnt } = await adm
    .from("ac_comunicacoes").select("chave")
    .eq("lote_id", loteId).in("tipo", ["provisionamento", "provisionamento_atualizado"]).eq("status", "enviado");
  if (eAnt) return json({ error: eAnt.message }, 500);
  const atualizado = (anteriores ?? []).some((a) => String(a.chave ?? "").split(":")[2] !== dataPrev);
  const tipo = atualizado ? "provisionamento_atualizado" : "provisionamento";

  const rot = mesRotulo(lote.competencia);
  const assunto = `PHD | Ajuda de Custo provisionada — ${rot}`;
  const prevBr = dataBr(dataPrev);
  const aviso = "Esta é uma previsão: o crédito ainda não foi realizado.";
  const cont: Contagem = { enviados: 0, falhas: 0, ignorados: 0 };
  const url = URL_PORTAL();

  for (const l of lancs) {
    const benef = porId.get(l.colaborador_id);
    const gestor = l.gestor_id ? porId.get(l.gestor_id) : null;
    const destaque = `Valor: <strong>${brl(l.valor)}</strong><br>Previsão de pagamento: <strong>${prevBr}</strong>`;
    const fraseData = atualizado ? " A data prevista de pagamento foi atualizada." : "";

    const alvos: Array<{ p: any; html: string }> = [];
    if (benef) {
      alvos.push({
        p: benef,
        html: montarHtml({
          saudacao: `Prezado(a) <strong>${esc(benef.nome)}</strong>,`,
          paragrafos: [`Sua Ajuda de Custo da competência <strong>${rot}</strong> foi provisionada para pagamento.${fraseData}`, aviso],
          destaque, botao: "Abrir o Portal", url,
        }),
      });
    }
    if (gestor && gestor.id !== benef?.id) {
      alvos.push({
        p: gestor,
        html: montarHtml({
          saudacao: `Prezado(a) <strong>${esc(gestor.nome)}</strong>,`,
          paragrafos: [
            `A Ajuda de Custo de <strong>${esc(benef?.nome ?? "colaborador da sua equipe")}</strong> da competência <strong>${rot}</strong> foi provisionada para pagamento.${fraseData}`,
            aviso,
          ],
          destaque, botao: "Abrir o Portal", url,
        }),
      });
    }
    for (const { p, html } of alvos) {
      if (!emailValido(p.email)) { cont.ignorados += 1; continue; }
      await enviarRegistrando(adm, {
        tipo, competencia: lote.competencia, lote_id: lote.id, lancamento_id: l.id,
        destinatario_id: p.id, destinatario_email: String(p.email).trim(), assunto,
        chave: `prov:${l.id}:${dataPrev}:${p.id}`, html,
      }, cont);
    }
  }
  return json({ ...cont, tipo });
}

function htmlPrazo(nome: string, rot: string, limite: string | null, abertura: boolean, n?: number) {
  const prazo = limite ? `até <strong>${dataBr(limite)}</strong>` : "até a data a definir pelo DP";
  const topo = abertura
    ? `As solicitações de Ajuda de Custo da competência <strong>${rot}</strong> estão abertas.`
    : n === 0
      ? `<strong>Hoje é o último dia</strong> para as solicitações de Ajuda de Custo da competência <strong>${rot}</strong>.`
      : `Faltam <strong>${n} dia(s)</strong> para o prazo de solicitações de Ajuda de Custo da competência <strong>${rot}</strong>.`;
  return montarHtml({
    saudacao: `Prezado(a) <strong>${esc(nome)}</strong>,`,
    paragrafos: [
      topo,
      `Novas solicitações, alterações e cancelamentos para <strong>${rot}</strong> devem ser registrados no Portal (Gestão de Pessoas → Requisições) ${prazo}.`,
      "Concessões já ativas continuam valendo sem nova solicitação mensal.",
      "Solicitações recebidas depois do prazo seguem para análise excepcional.",
    ],
    botao: "Abrir o Portal", url: URL_REQUISICAO(),
  });
}

// Texto padrão do aviso de abertura: o MESMO de src/config/gestaoAjudaCusto.js.
const AVISO_ASSUNTO_PADRAO = "PHD | Prazo para solicitações de Ajuda de Custo — {competencia}";
const AVISO_TEXTO_PADRAO = [
  "As solicitações de Ajuda de Custo da competência {competencia} estão abertas.",
  "Novas solicitações, alterações e cancelamentos para {competencia} devem ser registrados no Portal (Gestão de Pessoas → Requisições) até {prazo}.",
  "Concessões já ativas continuam valendo sem nova solicitação mensal.",
  "Solicitações recebidas depois do prazo seguem para análise excepcional.",
].join("\n\n");

// Parágrafos (linha em branco separa), escapados; {competencia}/{prazo} em negrito.
function paragrafosAviso(texto: string, rot: string, prazo: string) {
  return texto.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map((p) =>
    esc(p).replace(/\n/g, "<br>")
      .replaceAll("{competencia}", `<strong>${esc(rot)}</strong>`)
      .replaceAll("{prazo}", `<strong>${esc(prazo)}</strong>`));
}

async function modoAbertura(db: SupabaseClient, adm: SupabaseClient, mes: string) {
  // Só o DP lê ac_config (RLS): sem linha = sem acesso.
  const { data: cfg, error: eCfg } = await db.from("ac_config").select("id").eq("id", 1).maybeSingle();
  if (eCfg) return json({ error: eCfg.message }, 500);
  if (!cfg) return json({ error: "Sem acesso" }, 403);

  const { data: comp, error: eC } = await adm.from("ac_competencias")
    .select("mes, data_limite, aviso_assunto, aviso_texto").eq("mes", mes).maybeSingle();
  if (eC) return json({ error: eC.message }, 500);
  if (!comp) return json({ error: `Competência ${mesRotulo(mes)} não está aberta.` }, 404);

  const rot = mesRotulo(mes);
  const prazo = comp.data_limite ? dataBr(comp.data_limite) : "a data a definir pelo DP";
  const assunto = String(comp.aviso_assunto || AVISO_ASSUNTO_PADRAO)
    .replaceAll("{competencia}", rot).replaceAll("{prazo}", prazo);
  const paragrafos = paragrafosAviso(String(comp.aviso_texto || AVISO_TEXTO_PADRAO), rot, prazo);
  const cont: Contagem = { enviados: 0, falhas: 0, ignorados: 0 };
  for (const p of await gestoresECoordenadores(adm)) {
    await enviarRegistrando(adm, {
      tipo: "abertura", competencia: mes, destinatario_id: p.id, destinatario_email: p.email, assunto,
      chave: `abertura:${mes}:${p.id}`,
      html: montarHtml({
        saudacao: `Prezado(a) <strong>${esc(p.nome)}</strong>,`, paragrafos,
        botao: "Abrir o Portal", url: URL_REQUISICAO(),
      }),
    }, cont);
  }
  return json(cont);
}

async function modoAlertas(adm: SupabaseClient) {
  const hoje = hojeBrasil();
  const { data: comps, error } = await adm
    .from("ac_competencias").select("mes, data_limite, alertas_dias")
    .eq("status", "aberta").not("data_limite", "is", null);
  if (error) return json({ error: error.message }, 500);

  const cont: Contagem = { enviados: 0, falhas: 0, ignorados: 0 };
  const disparadas: Array<{ mes: string; dias: number }> = [];
  let destinatarios: Pessoa[] | null = null;
  for (const c of comps ?? []) {
    const n = diasEntre(hoje, String(c.data_limite));
    const regua: number[] = Array.isArray(c.alertas_dias) ? c.alertas_dias.map(Number) : [];
    if (n < 0 || !regua.includes(n)) continue;
    disparadas.push({ mes: c.mes, dias: n });
    destinatarios ??= await gestoresECoordenadores(adm);
    const rot = mesRotulo(c.mes);
    const assunto = n === 0
      ? `PHD | Hoje é o último dia para solicitações de Ajuda de Custo — ${rot}`
      : `PHD | Faltam ${n} dia(s) para o prazo de solicitações de Ajuda de Custo — ${rot}`;
    for (const p of destinatarios) {
      await enviarRegistrando(adm, {
        tipo: "alerta", competencia: c.mes, destinatario_id: p.id, destinatario_email: p.email, assunto,
        chave: `alerta:${c.mes}:${n}:${p.id}`, html: htmlPrazo(p.nome, rot, String(c.data_limite), false, n),
      }, cont);
    }
  }
  return json({ ...cont, hoje, competencias: disparadas });
}

// ---------------------------------------------------------------------------
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  try {
    let body: any = null;
    try {
      body = await req.json();
    } catch {
      return json({ error: "Corpo inválido." }, 400);
    }
    const modo = String(body?.modo ?? "");
    if (!["provisionamento", "abertura", "alertas"].includes(modo)) return json({ error: "Modo inválido." }, 400);

    const adm = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false },
    });

    if (modo === "alertas") {
      const recebido = req.headers.get("x-cron-secret") ?? "";
      const { data: ok, error: eSeg } = recebido
        ? await adm.rpc("ac_conferir_segredo_cron", { p_segredo: recebido })
        : { data: false, error: null };
      if (eSeg) return json({ error: eSeg.message }, 500);
      if (ok !== true) return json({ error: "unauthorized" }, 401);
      if (!graphConfigurado()) return json({ error: "graph_not_configured" }, 500);
      return await modoAlertas(adm);
    }

    const db = await clienteDoUsuario(req);
    if (!db) return json({ error: "Faça login novamente." }, 401);
    if (!graphConfigurado()) return json({ error: "O envio de e-mail não está configurado (Graph)." }, 500);

    if (modo === "provisionamento") {
      const loteId = String(body?.lote_id ?? "");
      if (!UUID_RE.test(loteId)) return json({ error: "Lote inválido." }, 400);
      return await modoProvisionamento(db, adm, loteId);
    }
    const mes = String(body?.mes ?? "");
    if (!MES_RE.test(mes)) return json({ error: "Competência inválida (use AAAA-MM)." }, 400);
    return await modoAbertura(db, adm, mes);
  } catch (e) {
    console.error("[notify-ajuda-custo] erro inesperado:", e);
    return json({ error: `Falha inesperada: ${(e as Error)?.message ?? String(e)}` }, 500);
  }
});
