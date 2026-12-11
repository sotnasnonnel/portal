// Aviso por e-mail: a AUSÊNCIA PROGRAMADA começa em até 30 dias.
//
// Pedido do Maicon (30/11/2026): "alerta por e-mail para colaborador, gestor e
// todos do RH informando que está próxima a data (1 mês de antecedência)".
//
// Texto e destinatários seguem o modelo do RH (11/12/2026): "Lembrete: Início
// da licença de [Nome] em 30 dias ([Data])", Para: profissional, líder e RH.
//
// UM e-mail por lançamento aprovado, com todo mundo junto no Para. Um e-mail
// só (e não três) porque o assunto é o mesmo e o RH já recebe um por ausência;
// três cópias por ausência triplicariam a caixa dele.
//
// Quem é quem:
//   - líder = o mesmo aprovador do módulo: o superior direto ou, se ele não
//     entra no portal, o primeiro acima que entra (app_private.ausencia_aprovador_de);
//   - RH = colaboradores.ausencia_aviso_rh, ativos (a equipe de RH, marcada na
//     supabase_migration_ausencia_proximas.sql), menos a caixa remetente. Sem
//     ninguém marcado, cai no grupo antigo (perfil admin ou rh_dp), para o
//     lembrete nunca sair sem o RH.
//
// Quem chama: o pg_cron, uma vez por dia (supabase_cron_ausencia_inicio.sql).
// verify_jwt desligado para o cron não guardar chave; por isso é seguro chamar
// a qualquer hora: o carimbo `alerta_inicio_em` trava UM envio por lançamento
// (gravado ANTES do envio, com `is null` no where, então duas execuções juntas
// não duplicam) e a resposta só traz contagens.
//
// Janela: início entre amanhã e hoje + 30 dias (data de Brasília). Não é "dia
// exato": se o cron falhar um dia, o aviso sai no seguinte. E um pedido
// aprovado já dentro da janela também é avisado no dia seguinte à aprovação.
// Fica de fora quem está inativo ou fora do controle de ausência.
//
// Body (opcional): { dry_run?: boolean } — conta quantos sairiam, sem enviar.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

const JANELA_DIAS = 30;

const escapeHtml = (s: string) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const dataBr = (d: unknown) => {
  const p = String(d ?? "").slice(0, 10).split("-");
  return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : String(d ?? "");
};

const hojeBrasil = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
const somarDias = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const diasEntre = (de: string, ate: string) =>
  Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86400000);

const emailValido = (e: unknown) => typeof e === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());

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

type Pessoa = {
  id: string;
  nome: string;
  email: string | null;
  ativo: boolean | null;
  auth_id: string | null;
  superior_id: string | null;
  perfil: string | null;
  rh_dp: boolean | null;
  ausencia_aviso_rh: boolean | null;
  ausencia_fora_do_controle: boolean | null;
};

// O cadastro guarda nomes em maiúsculas ("MAICON HENRIQUE VIEIRA MORAIS"); no
// e-mail vai "Maicon Henrique Vieira Morais".
const MINUSCULAS = new Set(["da", "das", "de", "do", "dos", "e"]);
const nomeProprio = (n: string) =>
  String(n ?? "").trim().toLowerCase().split(/\s+/)
    .map((p, i) => (i > 0 && MINUSCULAS.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)))
    .join(" ");

// Espelha app_private.ausencia_aprovador_de: sobe a árvore até alguém ativo e
// com login.
function gestorDe(colab: Pessoa, porId: Map<string, Pessoa>): Pessoa | null {
  let atual = colab.superior_id;
  for (let i = 0; atual && i < 60; i++) {
    const p = porId.get(atual);
    if (!p) return null;
    if (p.ativo !== false && p.auth_id) return p;
    atual = p.superior_id;
  }
  return null;
}

// "faltam 30 dias" no caso normal (o cron roda todo dia). Um pedido aprovado
// já dentro da janela é avisado no dia seguinte, com a conta real.
const faltamTexto = (n: number) => (n === 1 ? "falta 1 dia" : `faltam ${n} dias`);
const assuntoDoLembrete = (nome: string, faltam: number, inicio: string) =>
  `Lembrete: Início da licença de ${nome} em ${faltam === 1 ? "1 dia" : `${faltam} dias`} (${inicio})`;

function montarHtml(o: {
  colaborador: string;
  inicio: string;
  fim: string;
  dias: number;
  faltam: number;
  gestor: string | null;
  url: string;
  logo: string;
}) {
  const p = (html: string) => `<p style="margin:0 0 14px">${html}</p>`;
  const nome = escapeHtml(o.colaborador);
  const saudacao = o.gestor ? `${nome} e ${escapeHtml(o.gestor)}` : nome;
  return `
  <div style="background:#f2f2f2;padding:24px 0;font-family:Inter,Segoe UI,Arial,sans-serif">
    <table role="presentation" align="center" width="480" cellpadding="0" cellspacing="0" style="width:480px;max-width:92%;background:#ffffff;border-radius:14px;overflow:hidden;box-shadow:0 6px 24px rgba(15,23,42,.08)">
      <tr><td bgcolor="#26405d" style="background:#26405d;padding:18px 22px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
          <td style="vertical-align:middle"><table role="presentation" cellpadding="0" cellspacing="0"><tr>
            <td bgcolor="#0f766e" style="background:#0f766e;color:#fff;font-weight:800;font-size:12px;border-radius:8px;padding:7px 9px">GP</td>
            <td style="padding-left:10px;color:#fff;font-size:18px;font-weight:800;letter-spacing:.3px">PHD <span style="color:#e8814a">Portal</span></td>
          </tr></table></td>
          <td align="right" style="vertical-align:middle"><img src="${o.logo}" alt="PHD Engenharia" height="22" style="height:22px;opacity:.95"></td>
        </tr></table>
      </td></tr>
      <tr><td style="padding:26px 26px 8px;color:#1b2735;font-size:15px;line-height:1.55">
        ${p(`Olá, ${saudacao},`)}
        ${p(`Este é um lembrete automático informando que ${faltamTexto(o.faltam)} para o início da licença de <strong>${nome}</strong>, programada para o período de <strong>${escapeHtml(o.inicio)}</strong> a <strong>${escapeHtml(o.fim)}</strong> (totalizando ${o.dias} ${o.dias === 1 ? "dia" : "dias"}).`)}
        ${p("Caso haja qualquer alteração em relação às datas previstas, solicitamos que o ajuste seja realizado diretamente no portal.")}
        ${p("Para que tudo ocorra de forma tranquila e organizada, recomendamos atenção aos seguintes pontos nas próximas semanas:")}
        <ul style="margin:0 0 16px;padding-left:20px">
          <li><strong>Profissional e Liderança:</strong> alinhar a transição das atividades em andamento, definir o ponto focal que assumirá as demandas durante o período e atualizar os status dos projetos.</li>
        </ul>
      </td></tr>
      <tr><td style="padding:0 26px 28px"><a href="${o.url}" style="background:#0f766e;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:10px;display:inline-block">Ver no Portal PHD</a></td></tr>
      <tr><td style="padding:14px 26px;border-top:1px solid #e3e3e3;color:#6b7280;font-size:12px">Portal PHD · Gestão de Pessoas — e-mail automático, não responda. Enviado ao profissional, ao líder e ao RH.</td></tr>
    </table>
  </div>`;
}

let tokenCache: string | null = null;
async function enviar(para: string[], cc: string[], assunto: string, html: string) {
  const tenant = Deno.env.get("GRAPH_TENANT_ID");
  const clientId = Deno.env.get("GRAPH_CLIENT_ID");
  const secret = Deno.env.get("GRAPH_CLIENT_SECRET");
  const sender = Deno.env.get("GRAPH_SENDER") ?? "sistema@phdengenharia.eng.br";
  if (!tenant || !clientId || !secret) return { ok: false, status: 500, texto: "graph_not_configured" };
  tokenCache ??= await graphToken(tenant, clientId, secret);
  const res = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(sender)}/sendMail`, {
    method: "POST",
    headers: { Authorization: `Bearer ${tokenCache}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      message: {
        subject: assunto,
        body: { contentType: "HTML", content: html },
        toRecipients: para.map((address) => ({ emailAddress: { address } })),
        ccRecipients: cc.map((address) => ({ emailAddress: { address } })),
      },
      saveToSentItems: true,
    }),
  });
  return { ok: res.status === 202, status: res.status, texto: res.status === 202 ? "" : (await res.text()).slice(0, 300) };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  try {
    let dry_run = false;
    try {
      ({ dry_run = false } = await req.json());
    } catch {
      // corpo vazio: execução normal
    }

    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const sender = (Deno.env.get("GRAPH_SENDER") ?? "sistema@phdengenharia.eng.br").toLowerCase();
    const hoje = hojeBrasil();
    const ate = somarDias(hoje, JANELA_DIAS);

    const { data: lancamentos, error: eLanc } = await supabase
      .from("ausencia_solicitacoes")
      .select("id, numero, colaborador_id, data_inicio, data_fim, dias")
      .eq("status", "aprovada")
      .is("alerta_inicio_em", null)
      .gt("data_inicio", hoje)
      .lte("data_inicio", ate)
      .order("data_inicio");
    if (eLanc) return json({ error: eLanc.message }, 500);
    if (!lancamentos?.length) return json({ elegiveis: 0, enviados: 0 });

    // Todos de uma vez: a subida pela árvore do gestor precisa da tabela
    // inteira, e são algumas centenas de linhas.
    const { data: pessoas, error: ePes } = await supabase
      .from("colaboradores")
      .select("id, nome, email, ativo, auth_id, superior_id, perfil, rh_dp, ausencia_aviso_rh, ausencia_fora_do_controle");
    if (ePes) return json({ error: ePes.message }, 500);
    const porId = new Map<string, Pessoa>((pessoas ?? []).map((p: Pessoa) => [p.id, p]));

    const emailsDe = (filtro: (p: Pessoa) => boolean) => [...new Set(
      (pessoas ?? [])
        .filter((p: Pessoa) => p.ativo !== false && filtro(p) && emailValido(p.email))
        .map((p: Pessoa) => p.email!.trim().toLowerCase())
        .filter((e: string) => e !== sender),
    )];
    const rhMarcado = emailsDe((p) => p.ausencia_aviso_rh === true);
    const rh = rhMarcado.length ? rhMarcado : emailsDe((p) => p.perfil === "admin" || p.rh_dp === true);

    // Modelo do RH: profissional, líder e RH, todos no Para.
    const fila = lancamentos
      .map((l) => {
        const colab = porId.get(l.colaborador_id);
        if (!colab || colab.ativo === false || colab.ausencia_fora_do_controle) return null;
        const gestor = gestorDe(colab, porId);
        const emailColab = emailValido(colab.email) ? colab.email!.trim().toLowerCase() : null;
        const emailGestor = gestor && emailValido(gestor.email) ? gestor.email!.trim().toLowerCase() : null;
        const para = [...new Set([emailColab, emailGestor, ...rh].filter((e): e is string => !!e))];
        if (!para.length) return null;
        return { l, colab, gestor, para };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (dry_run) {
      return json({
        dry_run: true,
        elegiveis: lancamentos.length,
        enviariam: fila.length,
        sem_email_do_colaborador: fila.filter((f) => !emailValido(f.colab.email)).length,
        sem_gestor: fila.filter((f) => !f.gestor).length,
        rh_destinatarios: rh.length,
        rh_pela_marca: rhMarcado.length > 0,
      });
    }

    const appUrl = (Deno.env.get("PORTAL_URL") ?? "https://portal.phdengenharia.tech").replace(/\/+$/, "");
    const logo = Deno.env.get("LOGO_URL") ?? "https://bogsuuhrgvopzgcceoqz.supabase.co/storage/v1/object/public/public-assets/logo_phd.png";

    let enviados = 0;
    const falhas: number[] = [];
    for (const { l, colab, gestor, para } of fila) {
      // Trava ANTES de enviar: só uma execução passa do `is null`.
      const { data: travado, error: eTrava } = await supabase
        .from("ausencia_solicitacoes")
        .update({ alerta_inicio_em: new Date().toISOString() })
        .eq("id", l.id)
        .is("alerta_inicio_em", null)
        .select("id");
      if (eTrava || !travado?.length) continue;

      const inicio = dataBr(l.data_inicio);
      const faltam = diasEntre(hoje, String(l.data_inicio).slice(0, 10));
      const nome = nomeProprio(colab.nome);
      const res = await enviar(
        para,
        [],
        assuntoDoLembrete(nome, faltam, inicio),
        montarHtml({
          colaborador: nome,
          inicio,
          fim: dataBr(l.data_fim),
          dias: l.dias,
          faltam,
          gestor: gestor ? nomeProprio(gestor.nome) : null,
          url: `${appUrl}/#/ausencia-programada`,
          logo,
        }),
      );
      if (res.ok) {
        enviados += 1;
      } else {
        // Falhou: solta a trava para a próxima execução tentar de novo.
        await supabase.from("ausencia_solicitacoes").update({ alerta_inicio_em: null }).eq("id", l.id);
        falhas.push(res.status);
        console.error("[notify-ausencia-inicio] sendMail", res.status, res.texto);
      }
    }
    return json({ elegiveis: lancamentos.length, enviados, falhas: falhas.length });
  } catch (e) {
    console.error("[notify-ausencia-inicio] erro inesperado:", e);
    return json({ error: `unhandled: ${(e as Error)?.message ?? String(e)}` }, 500);
  }
});
