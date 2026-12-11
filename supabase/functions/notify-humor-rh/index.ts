// Alerta o RH por e-mail quando alguém marca "Muito mal" ou "Triste" no humor
// do dia (pedido do RH, 11/12/2026; supabase_migration_humor_alerta_tratativa_rh.sql).
//
// Quem chama é a própria pessoa, pela Home, logo depois de gravar o humor
// (src/services/humor.js). O corpo NÃO diz de quem é nem o que foi marcado:
// a pessoa sai do JWT, e humor e comentário são lidos no banco. Assim ninguém
// consegue disparar um alerta em nome de outra pessoa nem inventar o conteúdo.
//
// Quem decide SE manda é o banco (humor_alerta_reservar, só service role):
//   - só resposta identificada, de hoje, com humor 1 ou 2;
//   - 'novo': o primeiro alerta do dia daquela pessoa;
//   - 'comentario': o alerta já saiu sem comentário e a pessoa escreveu o
//     motivo depois — vai um segundo e-mail, só com ele.
//   Qualquer outra chamada volta { skipped } sem enviar. Chamar à toa é inofensivo.
// A reserva é gravada antes do envio; se o Graph falhar, ela é desfeita
// (humor_alerta_desfazer) e a próxima gravação da pessoa tenta de novo.
//
// Destinatários: colaboradores.humor_alerta_rh = true, ativos, menos a própria
// pessoa (alguém do RH que marca "Triste" não recebe alerta sobre si).
// Um e-mail só, com todos no "Para": o RH vê quem mais foi avisado.
//
// Body: { dry_run? } — dry_run responde o que mandaria, sem enviar e sem
// gastar a reserva.
// DEPLOY: `supabase functions deploy notify-humor-rh --project-ref bogsuuhrgvopzgcceoqz`
// (com verificação de JWT, o padrão: só quem está logado chama).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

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
const nomeProprio = (nome: unknown) =>
  String(nome ?? "").toLowerCase().replace(/(^|\s)\S/g, (l) => l.toUpperCase());
const dataBr = (iso: unknown) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ""));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
};
const emailValido = (v: unknown) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v ?? "").trim());

// Mesmos rótulos e cores de src/config/humor.js.
const HUMOR: Record<number, { rotulo: string; cor: string }> = {
  1: { rotulo: "Muito mal", cor: "#a8201a" },
  2: { rotulo: "Triste", cor: "#e8605a" },
};

type Alerta = {
  tipo: "novo" | "comentario"; registro_id: string; dia: string; humor: number;
  comentario: string | null; nome: string; funcao: string | null;
};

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

function montarHtml(a: Alerta, url: string, logo: string) {
  const h = HUMOR[a.humor] ?? { rotulo: String(a.humor), cor: "#6b7280" };
  const pessoa = nomeProprio(a.nome);
  const chamada = a.tipo === "novo"
    ? `<strong>${esc(pessoa)}</strong> marcou <strong style="color:${h.cor}">${esc(h.rotulo)}</strong> no humor do dia.`
    : `<strong>${esc(pessoa)}</strong>, que marcou <strong style="color:${h.cor}">${esc(h.rotulo)}</strong> hoje, escreveu o motivo.`;
  const linha = (rot: string, val: unknown) =>
    val
      ? `<tr><td style="color:#6b7280;padding:2px 14px 2px 0;vertical-align:top">${rot}</td><td style="color:#1b2735">${esc(val)}</td></tr>`
      : "";
  const comentario = a.comentario
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin-bottom:18px"><tr><td style="background:#f6f7f9;border-left:3px solid ${h.cor};border-radius:6px;padding:12px 14px;color:#1b2735;font-size:14px;white-space:pre-wrap">${esc(a.comentario)}</td></tr></table>`
    : `<p style="margin:0 0 16px;color:#6b7280;font-size:13px">Sem comentário até agora. Se a pessoa escrever o motivo hoje, ele chega num segundo e-mail.</p>`;
  return `
  <div style="background:#f2f2f2;padding:24px 0;font-family:Inter,Segoe UI,Arial,sans-serif">
    <table role="presentation" align="center" width="480" cellpadding="0" cellspacing="0" style="width:480px;max-width:92%;background:#ffffff;border-radius:14px;overflow:hidden;box-shadow:0 6px 24px rgba(15,23,42,.08)">
      <tr><td bgcolor="#26405d" style="background:#26405d;padding:18px 22px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
          <td style="vertical-align:middle"><table role="presentation" cellpadding="0" cellspacing="0"><tr>
            <td bgcolor="#26405d" style="background:#26405d;border:1px solid rgba(255,255,255,.35);color:#fff;font-weight:800;font-size:12px;border-radius:8px;padding:7px 9px">RH</td>
            <td style="padding-left:10px;color:#fff;font-size:18px;font-weight:800;letter-spacing:.3px">PHD <span style="color:#e8814a">Portal</span></td>
          </tr></table></td>
          <td align="right" style="vertical-align:middle"><img src="${logo}" alt="PHD Engenharia" height="22" style="height:22px;opacity:.95"></td>
        </tr></table>
      </td></tr>
      <tr><td style="padding:26px 26px 8px;color:#1b2735;font-size:15px;line-height:1.55">
        <p style="margin:0 0 10px">Olá, equipe de RH.</p>
        <p style="margin:0 0 16px">${chamada}</p>
        <table role="presentation" cellpadding="0" cellspacing="0" style="font-size:14px;margin-bottom:16px">
          ${linha("Pessoa", pessoa)}
          ${linha("Função", a.funcao ? nomeProprio(a.funcao) : "")}
          ${linha("Dia", dataBr(a.dia))}
        </table>
        ${comentario}
        <p style="margin:0 0 12px;color:#6b7280;font-size:13px">Registre a tratativa no campo "Comentário RH" do painel de humor — só o RH vê.</p>
      </td></tr>
      <tr><td style="padding:0 26px 28px"><a href="${url}" style="background:#26405d;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:10px;display:inline-block">Abrir o painel de humor</a></td></tr>
      <tr><td style="padding:14px 26px;border-top:1px solid #e3e3e3;color:#6b7280;font-size:12px">Portal PHD · Humor do dia — informação reservada ao RH. E-mail automático, não responda.</td></tr>
    </table>
  </div>`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  try {
    let dry_run = false;
    try {
      ({ dry_run = false } = await req.json());
    } catch {
      // Corpo vazio é válido: não há nada a mandar além do JWT.
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    if (!/^Bearer\s+\S+/i.test(authHeader)) return json({ error: "sem_token" }, 401);
    const portalUrl = Deno.env.get("SUPABASE_URL")!;
    const comoUsuario = createClient(portalUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
      auth: { persistSession: false },
      global: { headers: { Authorization: authHeader } },
    });
    const { data: dadosUser, error: eUser } = await comoUsuario.auth.getUser();
    const authId = dadosUser?.user?.id;
    if (eUser || !authId) return json({ error: "sem_token" }, 401);

    const supabase = createClient(portalUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

    const { data: eu, error: eEu } = await supabase
      .from("colaboradores").select("id").eq("auth_id", authId).maybeSingle();
    if (eEu) return json({ error: eEu.message }, 500);
    if (!eu) return json({ skipped: "sem_colaborador" });

    const { data: reservas, error: eRes } = await supabase.rpc("humor_alerta_reservar", { p_colaborador: eu.id });
    if (eRes) return json({ error: eRes.message }, 500);
    const alerta = (reservas ?? [])[0] as Alerta | undefined;
    if (!alerta) return json({ skipped: "nada_a_enviar" });

    const desfazer = () => supabase.rpc("humor_alerta_desfazer", { p_registro: alerta.registro_id, p_tipo: alerta.tipo });

    const { data: rh, error: eRh } = await supabase
      .from("colaboradores")
      .select("id, email")
      .eq("humor_alerta_rh", true)
      // `ativo` nulo conta como ativo (como no resto do portal); um .neq
      // deixaria essas linhas de fora, porque null <> false não é verdadeiro.
      .or("ativo.is.null,ativo.eq.true")
      .neq("id", eu.id);
    if (eRh) { await desfazer(); return json({ error: eRh.message }, 500); }
    const para = [...new Set((rh ?? []).map((p) => String(p.email ?? "").trim().toLowerCase()).filter(emailValido))];
    // Ninguém para avisar: a reserva fica desfeita, para valer quando houver.
    if (para.length === 0) { await desfazer(); return json({ skipped: "sem_destinatarios" }); }

    const rotulo = HUMOR[alerta.humor]?.rotulo ?? "";
    const subject = alerta.tipo === "novo"
      ? `Humor do dia: ${nomeProprio(alerta.nome)} marcou "${rotulo}"`
      : `Humor do dia: o motivo de ${nomeProprio(alerta.nome)}`;

    if (dry_run) {
      await desfazer();
      return json({ would_send: true, tipo: alerta.tipo, to: para.length, subject });
    }

    const appUrl = (Deno.env.get("PORTAL_URL") ?? "https://portal.phdengenharia.tech").replace(/\/+$/, "");
    const logo = Deno.env.get("LOGO_URL") ?? "https://bogsuuhrgvopzgcceoqz.supabase.co/storage/v1/object/public/public-assets/logo_phd.png";
    const html = montarHtml(alerta, `${appUrl}/#/humor`, logo);

    const tenant = Deno.env.get("GRAPH_TENANT_ID");
    const clientId = Deno.env.get("GRAPH_CLIENT_ID");
    const secret = Deno.env.get("GRAPH_CLIENT_SECRET");
    const sender = Deno.env.get("GRAPH_SENDER") ?? "sistema@phdengenharia.eng.br";
    if (!tenant || !clientId || !secret) { await desfazer(); return json({ error: "graph_not_configured" }, 500); }

    try {
      const token = await graphToken(tenant, clientId, secret);
      const sendRes = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(sender)}/sendMail`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          message: {
            subject,
            body: { contentType: "HTML", content: html },
            toRecipients: para.map((address) => ({ emailAddress: { address } })),
            importance: alerta.tipo === "novo" ? "high" : "normal",
          },
          saveToSentItems: true,
        }),
      });
      if (sendRes.status !== 202) {
        const t = await sendRes.text();
        await desfazer();
        return json({ error: `graph_send_failed: ${sendRes.status} ${t.slice(0, 400)}` }, 502);
      }
    } catch (e) {
      await desfazer();
      console.error("[notify-humor-rh] graph:", e);
      return json({ error: `graph_error: ${(e as Error)?.message ?? String(e)}` }, 502);
    }
    // Sem nomes nem conteúdo na resposta: quem chamou é a própria pessoa.
    return json({ sent: true, tipo: alerta.tipo });
  } catch (e) {
    console.error("[notify-humor-rh]", e);
    return json({ error: (e as Error)?.message ?? String(e) }, 500);
  }
});
