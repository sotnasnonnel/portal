import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, Camera, FileSpreadsheet, Loader2, Paperclip, Plus, Save, Send, Trash2, Upload, X } from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/FeedbackContext.jsx";
import {
  createReimbursement,
  getReimbursement,
  listGestores,
  listSegundaAlcada,
  notifyApprover,
  STATUS,
  updateReimbursement,
} from "../services/reimbursements.js";
import { extractNfFromDataUrl } from "../services/nfExtraction.js";
import { compressImageToDataUrl, ANEXO_ACCEPT } from "../lib/image.js";
import { formatCurrency, todayIso } from "../lib/format.js";
import { makeKey, newItem, itemsFromExtraction } from "../lib/nfCapture.js";
import { nomeCompleto } from "../lib/nomes.js";
import { obraDaPessoa } from "../lib/obraDaPessoa.js";
import { itensDaPlanilha, colunasDoModelo } from "../lib/planilhaItens.js";
import {
  evaluatePolicyOverage,
  detectForbiddenItems,
  itensExcedentes,
  REGRAS_VALOR_ATIVAS,
} from "../lib/reimbursementPolicy.js";
import { kindMeta } from "../lib/kind.js";
// A lista de obras é a do portal inteiro: uma só, para todo módulo chamar a
// mesma obra pelo mesmo código.
import { listarObrasOrganograma } from "../../../services/obrasOrganograma.js";
// A alocação do mês é outra consulta, e serve a um propósito só: descobrir em
// qual obra o solicitante está, para sugeri-la.
import { listarAlocacoesDoMes } from "../../financeiro/app/solicitacoes/contratos.js";
import CameraCapture from "../components/CameraCapture.jsx";
import ImageLightbox from "../components/ImageLightbox.jsx";
import PolicyNotice from "../components/PolicyNotice.jsx";
import FoodOverageNotice from "../components/FoodOverageNotice.jsx";
import ForbiddenItemsNotice from "../components/ForbiddenItemsNotice.jsx";
import NfAnexoPreview from "../components/NfAnexoPreview.jsx";
import "./ReembolsoForm.css";

// As três primeiras são as refeições que a política reconhece por nome (ver
// FOOD_LIMITS em reimbursementPolicy.js): a sugestão existe para a pessoa
// escrever a palavra que faz o teto certo valer.
const ITEM_SUGGESTIONS = [
  "CAFÉ DA MANHÃ",
  "ALMOÇO",
  "JANTA",
  "UBER",
  "ESTACIONAMENTO",
  "COMBUSTÍVEL",
  "PEDÁGIO",
  "HOSPEDAGEM",
  "ADIANTAMENTO",
];

// Opção "Outro" do seletor de obra. Sentinela: nunca é gravado.
const OBRA_OUTRA = "__outra__";

export default function ReembolsoForm({ kind = "reembolso" }) {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const showToast = useToast();
  const { id } = useParams();
  const isEdit = Boolean(id);
  const meta = kindMeta(kind);
  const allowNf = meta.allowNf; // adiantamento não tem foto/NF
  const isAdiantamento = meta.kind === "adiantamento";
  // Rascunho reaberto: o pedido ainda não foi enviado — salva de novo ou envia.
  const [isDraft, setIsDraft] = useState(false);
  // Gestor que cria o próprio pedido: não escolhe aprovador e já entra aprovado.
  // Vale também para o rascunho dele, que ainda não passou por aprovação.
  const isGestor = profile?.role === "gestor";
  const selfApprove = isGestor && (!isEdit || isDraft);

  const [requestDate, setRequestDate] = useState(todayIso());
  // adiantamento: data em que o solicitante precisa do valor (vira a data de pagamento)
  const [neededDate, setNeededDate] = useState("");
  const [clientObra, setClientObra] = useState("");
  // Reembolsável pelo cliente? "sim" | "nao" | "" (obrigatório escolher).
  const [billable, setBillable] = useState("");
  const [pixKey, setPixKey] = useState(profile?.pix_key ?? "");
  const [gestores, setGestores] = useState([]);
  const [segundaAlcada, setSegundaAlcada] = useState({});
  const [managerId, setManagerId] = useState(profile?.manager_id ?? "");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState([newItem(0)]);
  const [nfImages, setNfImages] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  // edição (reenvio de um reembolso reprovado)
  const [loadingExisting, setLoadingExisting] = useState(isEdit);
  const [currentRev, setCurrentRev] = useState(1);
  const [rejectionNote, setRejectionNote] = useState("");
  const [removedNfImageIds, setRemovedNfImageIds] = useState([]);
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const planilhaInputRef = useRef(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState("");
  const [showCamera, setShowCamera] = useState(false);
  const [lightbox, setLightbox] = useState(null);
  // Cliente/Obra vindo do organograma. `obraOutro` é a escolha explícita de
  // digitar — obra nova ou rateio que ainda não está no organograma.
  const [obras, setObras] = useState([]);
  const [loadingObras, setLoadingObras] = useState(true);
  const [erroObras, setErroObras] = useState(false);
  const [obraOutro, setObraOutro] = useState(false);
  // Obra em que o solicitante está alocado no organograma do mês: entra
  // pré-preenchida no pedido novo (ver lib/obraDaPessoa.js).
  const [obraSugerida, setObraSugerida] = useState("");

  // Digita quando não há lista, quando a pessoa escolheu "Outro" ou quando o
  // valor já gravado (edição de um pedido antigo) não está mais no organograma.
  const temLista = !erroObras && obras.length > 0;
  const obraDigitavel = !temLista || obraOutro
    || (!!clientObra && !obras.some((o) => o.codPhd === clientObra));

  const total = useMemo(
    () => items.reduce((sum, it) => sum + Number(it.qty || 1) * Number(it.value || 0), 0),
    [items]
  );

  // Linhas que entram em algum estouro de teto. Recalcula a cada tecla, então a
  // linha acende e apaga junto com o valor e com a descrição que a pessoa
  // corrige — é o mesmo cálculo do aviso logo abaixo da tabela, só que apontado
  // para a linha, para ninguém ter de procurar qual das dez foi.
  const overKeys = useMemo(
    () => (REGRAS_VALOR_ATIVAS ? itensExcedentes(items, (it) => it._key) : new Set()),
    [items]
  );

  useEffect(() => {
    let active = true;
    (async () => {
      const [{ data }, { data: alcada }] = await Promise.all([listGestores(), listSegundaAlcada()]);
      if (!active) return;
      setSegundaAlcada(alcada);
      setGestores(data);
      // Gestor que saiu da lista não pode ficar escolhido às escondidas: o
      // select mostraria "Selecione…" e o pedido iria para ele mesmo assim.
      setManagerId((atual) => (atual && !data.some((g) => g.id === atual) ? "" : atual));
    })();
    return () => {
      active = false;
    };
  }, []);

  // Duas consultas ao organograma, com pesos diferentes.
  //
  // A LISTA são as obras ativas (a mesma de todo campo de obra do portal, em
  // services/obrasOrganograma.js). Falhar nela derruba o seletor, então o campo
  // cai no texto livre.
  //
  // A SUGESTÃO é a obra em que o solicitante está alocado no mês, e é só
  // conforto: quem está em uma obra só (quase todos) não precisa procurá-la na
  // lista. Falhar nela não tira nada da pessoa — o seletor continua ali —, por
  // isso ela é engolida em silêncio em vez de marcar `erroObras`.
  //
  // Pedido existente mantém o que foi gravado: quem preenche é o `preencher`.
  const nomeSolicitante = nomeCompleto(profile);
  useEffect(() => {
    let active = true;
    listarObrasOrganograma()
      .then((lista) => { if (active) { setObras(lista); setLoadingObras(false); } })
      .catch(() => { if (active) { setErroObras(true); setLoadingObras(false); } });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    listarAlocacoesDoMes()
      .then((alocacoes) => {
        if (!active) return;
        const minha = obraDaPessoa(alocacoes, nomeSolicitante);
        setObraSugerida(minha);
        // `atual ||`: não atropela a obra que a pessoa já escolheu enquanto o
        // organograma carregava.
        if (minha && !isEdit) setClientObra((atual) => atual || minha);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [nomeSolicitante, isEdit]);

  // Preenche o formulário com um pedido do banco: ao abrir a edição e depois de
  // salvar o rascunho (as notas novas passam a ser as já gravadas — senão o
  // próximo salvamento as enviaria de novo).
  const preencher = useCallback((data) => {
    setIsDraft(data.status === STATUS.RASCUNHO);
    setRequestDate(data.request_date ?? todayIso());
    setNeededDate(data.payment_date ?? "");
    setClientObra(data.client_obra ?? "");
    setBillable(data.billable_to_client == null ? "" : data.billable_to_client ? "sim" : "nao");
    setPixKey(data.pix_key ?? "");
    setManagerId(data.manager_id ?? "");
    setNotes(data.notes ?? "");
    setCurrentRev(data.rev ?? 1);
    setRejectionNote(data.status === STATUS.REPROVADO ? data.decision_note ?? "" : "");
    setRemovedNfImageIds([]);
    setItems(
      (data.items ?? []).length > 0
        ? data.items.map((it, idx) => ({
            _key: makeKey(),
            qty: it.qty ?? 1,
            description: it.description ?? "",
            item_date: it.item_date ?? todayIso(),
            value: it.value != null ? String(it.value) : "",
            nf_number: it.nf_number ?? "",
            local: it.local ?? "",
            notes: it.notes ?? "",
            meal_category: it.meal_category ?? "",
            nf_ref: null,
            nf_image_id: it.nf_image_id ?? null,
            sort_order: idx,
          }))
        : [newItem(0)]
    );
    setNfImages(
      (data.nf_images ?? []).map((img) => ({
        id: img.id,
        existing: true,
        url: img.ref?.value ?? null,
        nf_number: img.nf_number ?? "",
        local: img.local ?? "",
        data_nf: img.data_nf ?? "",
        total: img.total ?? null,
      }))
    );
  }, []);

  // Modo edição: carrega o reembolso e pré-preenche. Só o dono pode editar, e
  // só quando reprovado ("ajustar e reenviar") ou rascunho.
  useEffect(() => {
    if (!isEdit || !profile?.id) return undefined;
    const m = kindMeta(kind);
    const cap = `${m.singular[0].toUpperCase()}${m.singular.slice(1)}`;
    let active = true;
    (async () => {
      const { data } = await getReimbursement(id);
      if (!active) return;
      if (!data) {
        showToast(`${cap} não encontrado.`, "error");
        navigate(m.base, { replace: true });
        return;
      }
      const editavel = data.status === STATUS.REPROVADO || data.status === STATUS.RASCUNHO;
      if (data.requester_id !== profile.id || !editavel) {
        showToast(`Este ${m.singular} não está disponível para edição.`, "warning");
        navigate(`${m.base}/${id}`, { replace: true });
        return;
      }
      preencher(data);
      setLoadingExisting(false);
    })();
    return () => {
      active = false;
    };
  }, [id, isEdit, kind, profile?.id, navigate, showToast, preencher]);

  function patchItem(key, patch) {
    setItems((prev) => prev.map((it) => (it._key === key ? { ...it, ...patch } : it)));
  }

  function addItem() {
    setItems((prev) => [...prev, newItem(prev.length)]);
  }

  async function importarPlanilha(event) {
    const file = event.target.files?.[0];
    event.target.value = ""; // permite reescolher o mesmo arquivo depois
    if (!file) return;
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const linhas = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], {
        header: 1, raw: true, defval: "", blankrows: false,
      });
      const { itens, ignoradas } = itensDaPlanilha(linhas, { allowNf });
      if (itens.length === 0) {
        showToast("Não achei itens na planilha. Use as colunas do modelo: Item e Valor são obrigatórias.", "warning", 7000);
        return;
      }
      setItems((prev) => {
        // descarta a linha inicial vazia, se for a única
        const base = prev.length === 1 && !prev[0].description && !prev[0].value ? [] : prev;
        return [...base, ...itens].map((it, idx) => ({ ...it, sort_order: idx }));
      });
      showToast(
        `${itens.length} item(ns) importado(s)` +
          (ignoradas ? ` — ${ignoradas} linha(s) sem descrição ou de total ficaram de fora.` : "."),
        "success"
      );
    } catch {
      showToast("Não consegui abrir a planilha. Envie em .xlsx, .xls ou .csv.", "error");
    }
  }

  async function baixarModelo() {
    const XLSX = await import("xlsx");
    const ws = XLSX.utils.aoa_to_sheet([colunasDoModelo(allowNf)]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Itens");
    XLSX.writeFile(wb, `modelo-itens-${meta.kind}.xlsx`);
  }

  function removeItem(key) {
    setItems((prev) => {
      if (prev.length === 1) return prev;
      return prev.filter((it) => it._key !== key);
    });
  }

  // Remove uma nota anexada e os itens que vieram dela.
  function removeNfImage(imgId) {
    const img = nfImages.find((x) => x.id === imgId);
    // se já existia no banco, marca para exclusão no salvamento
    if (img?.existing) {
      setRemovedNfImageIds((r) => (r.includes(imgId) ? r : [...r, imgId]));
    }
    setNfImages((prev) => prev.filter((x) => x.id !== imgId));
    setItems((prev) => {
      const filtered = prev.filter((it) => it.nf_ref !== imgId && it.nf_image_id !== imgId);
      const next = filtered.length > 0 ? filtered : [newItem(0)];
      return next.map((it, idx) => ({ ...it, sort_order: idx }));
    });
  }

  async function processFiles(files) {
    if (files.length === 0) return;

    setImportError("");
    setImporting(true);
    const results = []; // { data, dataUrl }
    const failures = [];
    for (const file of files) {
      try {
        const dataUrl = await compressImageToDataUrl(file);
        const data = await extractNfFromDataUrl(dataUrl);
        results.push({ data, dataUrl });
      } catch (err) {
        failures.push(`${file.name || "foto"}: ${err.message}`);
      }
    }
    setImporting(false);

    if (results.length > 0) {
      const newImages = [];
      const newItems = [];
      results.forEach(({ data, dataUrl }) => {
        const nfId = makeKey();
        newImages.push({
          id: nfId,
          dataUrl,
          nf_number: data?.numero_nota ? String(data.numero_nota) : "",
          local: data?.local ? String(data.local) : "",
          data_nf: data?.data_nf || "",
          total: data?.valor_total != null ? Number(data.valor_total) : null,
        });
        itemsFromExtraction(data, 0).forEach((it) =>
          newItems.push({ ...it, nf_ref: nfId })
        );
      });

      setNfImages((prev) => [...prev, ...newImages]);
      setItems((prev) => {
        // descarta a linha inicial vazia, se for a unica
        const base =
          prev.length === 1 && !prev[0].description && !prev[0].value ? [] : prev;
        return [...base, ...newItems].map((it, idx) => ({ ...it, sort_order: idx }));
      });

      // Alerta imediato: se a IA leu uma refeição acima do teto do local,
      // avisa quanto passou já no momento da importação da nota.
      // Excedente só é anunciado com a política de valores no ar — ver
      // REGRAS_VALOR_ATIVAS. Item proibido (bebida, cigarro) continua avisando:
      // essa regra não mudou.
      const food = evaluatePolicyOverage(newItems);
      if (REGRAS_VALOR_ATIVAS && food.hasOverage) {
        showToast(
          `Alimentação acima do limite nesta nota: ` +
            `${formatCurrency(food.spent)} gastos, ` +
            `${formatCurrency(food.allowed)} dentro do limite — excede ${formatCurrency(food.over)}.`,
          "warning",
          7000
        );
      }

      // Alerta de itens proibidos detectados na nota (bebida alcoólica, etc.).
      const forbidden = detectForbiddenItems(newItems);
      if (forbidden.hasForbidden) {
        const nomes = forbidden.items.map((x) => x.description).join(", ");
        showToast(`Item(ns) não permitido(s) nesta nota: ${nomes}. Não podem ser reembolsados.`, "error", 8000);
      }
    }
    if (failures.length > 0) {
      setImportError(`Não consegui ler: ${failures.join(" | ")}`);
    }
  }

  function handleImportFiles(event) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = ""; // permite reescolher o mesmo arquivo depois
    processFiles(files);
  }

  function openCamera() {
    // Camera ao vivo (getUserMedia) exige contexto seguro: localhost ou HTTPS.
    if (window.isSecureContext && navigator.mediaDevices?.getUserMedia) {
      setShowCamera(true);
    } else {
      // Fallback: app de camera nativo do celular (ou seletor de arquivo).
      cameraInputRef.current?.click();
    }
  }

  function handleCameraCapture(file) {
    setShowCamera(false);
    processFiles([file]);
  }

  // Enter num campo de texto dispara o submit nativo do form. Aqui isso criava
  // o pedido inteiro — e, quando quem preenche é gestor, já aprovado (ver
  // `selfApprove`) — antes da pessoa terminar de conferir, dando a impressão de
  // que o reembolso salvava sozinho. Salvar é só pelo botão: o Enter só passa
  // dentro de textarea, onde ele é quebra de linha e não envio.
  function blockImplicitSubmit(event) {
    if (event.key !== "Enter") return;
    if (event.target?.tagName === "TEXTAREA") return;
    event.preventDefault();
  }

  // Rascunho: grava como está, sem as checagens do envio — a ideia é ir
  // lançando os gastos durante o mês. Só o pedido enviado precisa estar completo.
  async function handleSaveDraft() {
    if (submitting) return;
    setError("");
    const manager = gestores.find((g) => g.id === managerId);
    const header = {
      request_date: requestDate || todayIso(),
      client_obra: clientObra.trim() || null,
      billable_to_client: billable === "" ? null : billable === "sim",
      manager_id: selfApprove ? null : managerId || null,
      manager_name: selfApprove ? null : nomeCompleto(manager) || null,
      pix_key: pixKey.trim() || null,
      notes: notes.trim() || null,
      status: STATUS.RASCUNHO,
      ...(isAdiantamento ? { payment_date: neededDate || null } : {}),
    };
    const draftItems = items
      .filter((it) => it.description?.trim() || Number(it.value) > 0 || it.nf_ref || it.nf_image_id)
      .map((it, idx) => ({
        ...it,
        qty: Number(it.qty || 1),
        description: it.description?.trim() || "",
        nf_number: it.nf_number?.trim() || null,
        local: it.local?.trim() || null,
        notes: it.notes?.trim() || null,
        meal_category: it.meal_category?.trim() || null,
        sort_order: idx,
      }));

    setSubmitting(true);
    const { data, error: saveError } = isEdit
      ? await updateReimbursement(id, { header, items: draftItems, nfImages, removedNfImageIds })
      : await createReimbursement({
          header: {
            ...header,
            requester_id: profile?.id ?? "anon",
            requester_name: nomeCompleto(profile) || "Convidado",
            kind: meta.kind,
          },
          items: draftItems,
          nfImages,
        });
    setSubmitting(false);
    if (saveError || !data) {
      setError(saveError?.message || "Não foi possível salvar o rascunho.");
      return;
    }
    showToast("Rascunho salvo. Continue quando quiser e envie para aprovação no fim.", "success");
    if (isEdit) preencher(data);
    else navigate(`${meta.base}/${data.id}/editar`, { replace: true });
  }

  async function handleSubmit(event) {
    event?.preventDefault?.();
    if (submitting) return;
    setError("");

    // Sem submit nativo não há mais a validação do `required` do navegador:
    // cada campo obrigatório precisa da sua checagem aqui.
    if (!requestDate) {
      setError(`Informe a data do ${meta.singular}.`);
      return;
    }
    if (!clientObra.trim()) {
      setError("Informe o Cliente/Obra.");
      return;
    }
    if (billable !== "sim" && billable !== "nao") {
      setError("Informe se a despesa é reembolsável pelo cliente.");
      return;
    }
    if (isAdiantamento && !neededDate) {
      setError("Informe a data em que você precisa do valor.");
      return;
    }
    if (!selfApprove) {
      if (!managerId) {
        setError("Selecione o gestor imediato.");
        return;
      }
      if (managerId === profile?.id) {
        setError("Você não pode selecionar a si mesmo como gestor aprovador.");
        return;
      }
    }
    const validItems = items.filter((it) => it.description && Number(it.value) > 0);
    if (validItems.length === 0) {
      setError("Adicione pelo menos um item com descrição e valor.");
      return;
    }

    const manager = gestores.find((g) => g.id === managerId);
    const billableToClient = billable === "sim";

    const mappedItems = validItems.map((it, idx) => ({
      qty: Number(it.qty || 1),
      description: it.description.trim(),
      item_date: it.item_date,
      value: Number(it.value || 0),
      nf_number: it.nf_number?.trim() || null,
      local: it.local?.trim() || null,
      notes: it.notes?.trim() || null,
      meal_category: it.meal_category?.trim() || null,
      nf_ref: it.nf_ref ?? null,
      nf_image_id: it.nf_image_id ?? null,
      sort_order: idx,
    }));

    setSubmitting(true);

    // Rascunho enviado: primeiro envio, então a REV não sobe. O gestor manda o
    // dele já aprovado, como no pedido criado direto (a segunda alçada, se
    // houver, o banco aplica igual).
    if (isEdit && isDraft) {
      const { data, error: submitError } = await updateReimbursement(id, {
        header: {
          request_date: requestDate,
          client_obra: clientObra.trim(),
          billable_to_client: billableToClient,
          manager_id: selfApprove ? null : managerId,
          manager_name: selfApprove ? null : nomeCompleto(manager) || null,
          pix_key: pixKey.trim() || null,
          notes: notes.trim() || null,
          ...(isAdiantamento ? { payment_date: neededDate || null } : {}),
          ...(selfApprove
            ? {
                status: STATUS.APROVADO,
                decided_by_id: profile?.id ?? null,
                decided_by_name: nomeCompleto(profile) || null,
                decided_at: new Date().toISOString(),
              }
            : { status: STATUS.EM_ANALISE }),
        },
        items: mappedItems,
        nfImages,
        removedNfImageIds,
      });
      setSubmitting(false);
      if (submitError) {
        setError(submitError.message || "Não foi possível enviar.");
        return;
      }
      const subiu = selfApprove && data?.status === STATUS.EM_ANALISE && data?.manager_id;
      if (!selfApprove || subiu) notifyApprover(id);
      showToast(
        selfApprove && !subiu
          ? `${meta.singular[0].toUpperCase()}${meta.singular.slice(1)} aprovado automaticamente.`
          : "Enviado para aprovação.",
        "success"
      );
      navigate(`${meta.base}/${id}`, { replace: true });
      return;
    }

    if (isEdit) {
      const { error: submitError } = await updateReimbursement(id, {
        header: {
          request_date: requestDate,
          client_obra: clientObra.trim(),
          billable_to_client: billableToClient,
          manager_id: managerId,
          manager_name: nomeCompleto(manager) || null,
          pix_key: pixKey.trim() || null,
          notes: notes.trim() || null,
          rev: (currentRev ?? 1) + 1,
          // adiantamento: mantém/atualiza a data que o solicitante precisa do valor
          ...(isAdiantamento ? { payment_date: neededDate || null } : {}),
        },
        items: mappedItems,
        nfImages,
        removedNfImageIds,
      });
      setSubmitting(false);
      if (submitError) {
        setError(submitError.message || "Não foi possível reenviar.");
        return;
      }
      // reenvio volta para em_analise -> avisa o gestor imediato
      if (managerId) notifyApprover(id);
      showToast(`${meta.singular[0].toUpperCase()}${meta.singular.slice(1)} reenviado para aprovação.`, "success");
      navigate(`${meta.base}/${id}`, { replace: true });
      return;
    }

    const { data, error: submitError } = await createReimbursement({
      header: {
        requester_id: profile?.id ?? "anon",
        requester_name: nomeCompleto(profile) || "Convidado",
        request_date: requestDate,
        client_obra: clientObra.trim(),
        billable_to_client: billableToClient,
        manager_id: selfApprove ? null : managerId,
        manager_name: selfApprove ? null : nomeCompleto(manager) || null,
        pix_key: pixKey.trim() || null,
        notes: notes.trim() || null,
        kind: meta.kind,
        // adiantamento: a data informada pelo solicitante é a data de pagamento
        ...(isAdiantamento && neededDate ? { payment_date: neededDate } : {}),
        // gestor: aprovado automaticamente, sem passar por aprovação
        ...(selfApprove
          ? {
              status: STATUS.APROVADO,
              decided_by_id: profile?.id ?? null,
              decided_by_name: nomeCompleto(profile) || null,
              decided_at: new Date().toISOString(),
            }
          : {}),
      },
      items: mappedItems,
      nfImages,
    });
    setSubmitting(false);

    if (submitError) {
      setError(submitError.message || "Não foi possível salvar.");
      return;
    }

    // pedido de solicitante entra em análise -> avisa o gestor imediato.
    // Gestor que cria o próprio entra aprovado — salvo quando há segunda
    // alçada (gatilho reembolso_segunda_alcada): aí o banco manda para o
    // aprovador de cima, e é ele quem recebe o aviso.
    const subiu = selfApprove && data?.status === STATUS.EM_ANALISE && data?.manager_id;
    if ((!selfApprove && managerId) || subiu) notifyApprover(data.id);

    if (subiu)
      showToast(`Pedido criado e enviado para aprovação de ${data.manager_name || "seu gestor"}.`, "success");
    else if (selfApprove)
      showToast(
        `${meta.singular[0].toUpperCase()}${meta.singular.slice(1)} criado e aprovado automaticamente.`,
        "success"
      );
    navigate(`${meta.base}/${data.id}`, { replace: true });
  }

  // Quem aprova depois: do gestor escolhido ou, no pedido do próprio gestor, dele.
  const nomeGestor = (gid) => {
    const g = gestores.find((x) => x.id === gid);
    return nomeCompleto(g);
  };
  const aprovadorFinal = segundaAlcada[selfApprove ? profile?.id : managerId] || null;

  if (loadingExisting) {
    return (
      <div className="page">
        <div className="page-loading" role="status" aria-live="polite">
          <Loader2 size={28} className="spin" aria-hidden="true" />
          <p>Carregando {meta.singular}…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <header className="form-header">
        <button type="button" className="btn btn-ghost" onClick={() => navigate(-1)}>
          <ArrowLeft size={16} /> Voltar
        </button>
        <div>
          <h2>{isDraft ? `Rascunho de ${meta.singular}` : isEdit ? "Editar e reenviar" : meta.novo}</h2>
          <p className="page-sub">
            {isDraft
              ? "Continue lançando os gastos. Quando terminar, envie para aprovação."
              : isEdit
                ? "Ajuste o que for necessário e reenvie para aprovação."
                : `Preencha o cabeçalho e adicione os itens do ${meta.singular}. Pode salvar como rascunho e enviar depois.`}
          </p>
        </div>
      </header>

      {isEdit && rejectionNote && (
        <div className="form-reject-note">
          <strong>Motivo da reprovação:</strong> {rejectionNote}
        </div>
      )}

      <form className="reembolso-form" onSubmit={handleSubmit} onKeyDown={blockImplicitSubmit}>
        {/* regras de despesa (alimentação/proibidos) só valem ao gastar:
            no reembolso. No adiantamento elas aparecem na prestação de contas. */}
        {!isAdiantamento && <PolicyNotice />}

        <section className="form-card">
          <h3>Cabeçalho</h3>
          <div className="grid-2">
            <label className="field">
              <span>Nome</span>
              <input value={nomeCompleto(profile)} disabled />
            </label>
            <label className="field">
              <span>Data</span>
              <input
                type="date"
                value={requestDate}
                onChange={(e) => setRequestDate(e.target.value)}
                required
              />
            </label>
            {isAdiantamento && (
              <label className="field">
                <span>Data que preciso do valor</span>
                <input
                  type="date"
                  value={neededDate}
                  onChange={(e) => setNeededDate(e.target.value)}
                  required
                />
              </label>
            )}
            <label className="field">
              <span>Cliente / Obra</span>
              {loadingObras ? (
                <input value="" placeholder="Carregando obras do organograma…" disabled readOnly />
              ) : obraDigitavel ? (
                <>
                  <input
                    value={clientObra}
                    onChange={(e) => setClientObra(e.target.value)}
                    placeholder="Ex.: APER-CT01-CONS"
                    required
                  />
                  <small className="field-hint">
                    {erroObras
                      ? "Não foi possível carregar o organograma — informe a obra manualmente."
                      : obras.length === 0
                        ? "Nenhuma obra ativa no organograma — informe manualmente."
                        : "Obra digitada à mão."}
                    {temLista && (
                      <>
                        {" "}
                        <button
                          type="button"
                          className="field-link"
                          onClick={() => { setObraOutro(false); setClientObra(""); }}
                        >
                          Escolher da lista
                        </button>
                      </>
                    )}
                  </small>
                </>
              ) : (
                <>
                  <select
                    value={clientObra}
                    onChange={(e) => {
                      if (e.target.value === OBRA_OUTRA) { setObraOutro(true); setClientObra(""); return; }
                      setClientObra(e.target.value);
                    }}
                    required
                  >
                    <option value="">Selecione a obra…</option>
                    {/* Rótulo com o cliente ("APER-CT01-CONS — APERAM"): a
                        despesa se lembra pelo cliente, não pelo código. */}
                    {obras.map((o) => (
                      <option key={o.codPhd} value={o.codPhd}>{o.rotulo}</option>
                    ))}
                    <option value={OBRA_OUTRA}>Outro (digitar)</option>
                  </select>
                  {/* A obra veio pré-preenchida: dizer de onde, para a despesa
                      de outra obra não passar batida. */}
                  {obraSugerida && clientObra === obraSugerida && (
                    <small className="field-hint">
                      Sua obra no organograma deste mês. Troque se a despesa for de outra.
                    </small>
                  )}
                </>
              )}
            </label>
            <label className="field">
              <span>Reembolsável pelo cliente?</span>
              <select
                value={billable}
                onChange={(e) => setBillable(e.target.value)}
                required
              >
                <option value="">Selecione…</option>
                <option value="sim">Sim — o cliente reembolsa</option>
                <option value="nao">Não — custo da empresa</option>
              </select>
              <small className="field-hint">
                Diz ao Financeiro se esta despesa será cobrada do cliente da obra.
              </small>
            </label>
            {selfApprove ? (
              <label className="field">
                <span>Aprovação</span>
                {aprovadorFinal ? (
                  <p className="field-note">
                    Seu {meta.singular} segue direto para aprovação de{" "}
                    <strong>{nomeGestor(aprovadorFinal) || "seu gestor"}</strong>.
                  </p>
                ) : (
                  <p className="field-note">
                    Como gestor, seu {meta.singular} é <strong>aprovado automaticamente</strong> — sem
                    gestor imediato.
                  </p>
                )}
              </label>
            ) : (
              <label className="field">
                <span>Gestor imediato</span>
                <select
                  value={managerId}
                  onChange={(e) => setManagerId(e.target.value)}
                  required
                >
                  <option value="">Selecione o gestor…</option>
                  {gestores
                    .filter((g) => g.id !== profile?.id)
                    .map((g) => (
                      <option key={g.id} value={g.id}>
                        {nomeCompleto(g)}
                      </option>
                    ))}
                </select>
              </label>
            )}
            {/* Segunda alçada: quem aprova depois do gestor imediato. Travado,
                como o Nome — quem define é a regra, não o solicitante. */}
            {aprovadorFinal && (
              <label className="field">
                <span>Aprovação final</span>
                <input value={nomeGestor(aprovadorFinal)} disabled readOnly />
              </label>
            )}
            <label className="field">
              <span>Chave PIX</span>
              <input
                value={pixKey}
                onChange={(e) => setPixKey(e.target.value)}
                placeholder="Telefone, CPF, e-mail ou chave aleatória"
              />
            </label>
            <label className="field field-full">
              <span>Observações gerais (opcional)</span>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Contexto da viagem, justificativa, etc."
                rows={2}
              />
            </label>
          </div>
        </section>

        <section className="form-card">
          <div className="items-head">
            <h3>Itens do {meta.singular}</h3>
            <div className="items-actions">
              {allowNf && (
                <>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={openCamera}
                    disabled={importing}
                    title="Tirar foto da nota fiscal (a IA preenche os itens)"
                  >
                    <Camera size={16} /> Tirar foto
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={importing}
                    title="Escolher imagem da nota fiscal (a IA preenche os itens)"
                  >
                    <Upload size={16} /> Importar NF
                  </button>
                </>
              )}
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => planilhaInputRef.current?.click()}
                title="Importar os itens de uma planilha (.xlsx, .xls ou .csv)"
              >
                <FileSpreadsheet size={16} /> Importar Excel
              </button>
              <button type="button" className="btn btn-ghost" onClick={addItem}>
                <Plus size={16} /> Adicionar item
              </button>
              <input
                ref={planilhaInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                hidden
                onChange={importarPlanilha}
              />
              {allowNf && importing && (
                <span className="nf-importing">
                  <Loader2 size={14} className="spin" /> Lendo nota…
                </span>
              )}
              {allowNf && (
                <>
                  {/* Camera: abre direto a camera traseira no celular (capture) */}
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    hidden
                    onChange={handleImportFiles}
                  />
                  {/* Galeria / arquivos: varias notas de uma vez, imagem ou PDF */}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={ANEXO_ACCEPT}
                    multiple
                    hidden
                    onChange={handleImportFiles}
                  />
                </>
              )}
            </div>
          </div>

          <p className="items-planilha-hint">
            Tem os itens numa planilha? Use as colunas do{" "}
            <button type="button" className="field-link" onClick={baixarModelo}>
              modelo
            </button>{" "}
            e importe com “Importar Excel”.
          </p>

          {allowNf && importError && <div className="nf-import-error">{importError}</div>}

          {allowNf && nfImages.length > 0 && (
            <div className="nf-attachments">
              <span className="nf-attachments-label">
                <Paperclip size={14} /> {nfImages.length} nota(s) anexada(s) — irão no PDF
              </span>
              <div className="nf-thumbs">
                {nfImages.map((img) => (
                  <div className="nf-thumb" key={img.id}>
                    <NfAnexoPreview
                      img={img}
                      label={img.nf_number ? `NF ${img.nf_number}` : "NF"}
                      onOpenImage={setLightbox}
                    />
                    <button
                      type="button"
                      className="nf-thumb-remove"
                      onClick={() => removeNfImage(img.id)}
                      title="Remover esta nota e seus itens"
                      aria-label="Remover nota"
                    >
                      <X size={12} />
                    </button>
                    <span className="nf-thumb-label">
                      {img.nf_number ? `NF ${img.nf_number}` : "NF"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className={`items-table${allowNf ? "" : " items-table--no-nf"}`}>
            <div className="items-row items-row-head" aria-hidden="true">
              <span>QTD</span>
              <span>Item</span>
              {allowNf && <span>Data</span>}
              <span>Valor (R$)</span>
              {allowNf && <span>Nº NF</span>}
              {allowNf && <span>Local</span>}
              <span>Observações</span>
              <span />
            </div>

            {items.map((it, idx) => {
              const acimaDoTeto = overKeys.has(it._key);
              return (
              <div className={`items-row${acimaDoTeto ? " is-over-limit" : ""}`} key={it._key}>
                <span className="items-row-num" aria-hidden="true">{idx + 1}</span>
                {acimaDoTeto && (
                  <span className="items-row-flag" title="Acima do limite da política">
                    <AlertTriangle size={13} aria-hidden="true" />
                    <span>Acima do limite</span>
                  </span>
                )}
                <label className="item-cell" data-field="QTD">
                  <span className="item-cell-label">QTD</span>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={it.qty}
                    aria-label={`Quantidade do item ${idx + 1}`}
                    onChange={(e) => patchItem(it._key, { qty: e.target.value })}
                  />
                </label>
                <label className="item-cell" data-field="Item">
                  <span className="item-cell-label">Item</span>
                  <input
                    list="item-suggestions"
                    value={it.description}
                    aria-label={`Descrição do item ${idx + 1}`}
                    onChange={(e) =>
                      patchItem(it._key, { description: e.target.value.toUpperCase() })
                    }
                    placeholder="JANTA, ALMOÇO, UBER…"
                  />
                </label>
                {allowNf && (
                  <label className="item-cell" data-field="Data">
                    <span className="item-cell-label">Data</span>
                    <input
                      type="date"
                      value={it.item_date}
                      aria-label={`Data do item ${idx + 1}`}
                      onChange={(e) => patchItem(it._key, { item_date: e.target.value })}
                    />
                  </label>
                )}
                <label className="item-cell" data-field="Valor">
                  <span className="item-cell-label">Valor (R$)</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={it.value}
                    aria-label={`Valor do item ${idx + 1}`}
                    onChange={(e) => patchItem(it._key, { value: e.target.value })}
                    placeholder="0,00"
                  />
                </label>
                {allowNf && (
                  <label className="item-cell" data-field="NF">
                    <span className="item-cell-label">Nº NF</span>
                    <input
                      value={it.nf_number}
                      aria-label={`Número da NF do item ${idx + 1}`}
                      onChange={(e) => patchItem(it._key, { nf_number: e.target.value })}
                      placeholder="Nº NF"
                    />
                  </label>
                )}
                {allowNf && (
                  <label className="item-cell" data-field="Local">
                    <span className="item-cell-label">Local</span>
                    <input
                      value={it.local}
                      aria-label={`Local do item ${idx + 1}`}
                      onChange={(e) => patchItem(it._key, { local: e.target.value })}
                      placeholder="Estabelecimento"
                    />
                  </label>
                )}
                <label className="item-cell" data-field="Observações">
                  <span className="item-cell-label">Observações</span>
                  <input
                    value={it.notes}
                    aria-label={`Observação do item ${idx + 1}`}
                    onChange={(e) => patchItem(it._key, { notes: e.target.value })}
                    placeholder="Observação"
                  />
                </label>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => removeItem(it._key)}
                  disabled={items.length === 1}
                  title="Remover item"
                  aria-label={`Remover item ${idx + 1}`}
                >
                  <Trash2 size={16} />
                </button>
              </div>
              );
            })}
          </div>

          <datalist id="item-suggestions">
            {ITEM_SUGGESTIONS.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>

          {/* Repete o "Adicionar item" embaixo: com uma lista longa, o botão do
              topo obrigava a subir a página a cada linha nova. */}
          <div className="items-foot">
            <button type="button" className="btn btn-ghost" onClick={addItem}>
              <Plus size={16} /> Adicionar item
            </button>
            <div className="items-total">
              <span>Total do {meta.singular}</span>
              <strong>{formatCurrency(total)}</strong>
            </div>
          </div>

          <FoodOverageNotice items={items} total={total} />
          <ForbiddenItemsNotice items={items} />
        </section>

        {error && <div className="form-error">{error}</div>}

        <div className="form-actions">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => navigate(isEdit ? `${meta.base}/${id}` : meta.base)}
            disabled={submitting}
          >
            Cancelar
          </button>
          {/* Rascunho só antes do primeiro envio: o reprovado já foi enviado e
              volta para o gestor pelo "Reenviar". */}
          {(!isEdit || isDraft) && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={handleSaveDraft}
              disabled={submitting}
              title="Guarda o que já foi lançado sem enviar. Só você vê o rascunho."
            >
              <Save size={16} /> Salvar rascunho
            </button>
          )}
          {/* type="button" + onClick: o salvamento tem uma porta só, o clique. */}
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleSubmit}
            disabled={submitting}
          >
            {selfApprove ? <Save size={16} /> : <Send size={16} />}
            {submitting
              ? "Salvando…"
              : selfApprove
                ? `Salvar ${meta.singular}`
                : isEdit && !isDraft
                  ? "Reenviar para aprovação"
                  : "Enviar para aprovação"}
          </button>
        </div>
      </form>

      {showCamera && (
        <CameraCapture
          onCapture={handleCameraCapture}
          onClose={() => setShowCamera(false)}
        />
      )}

      {lightbox && (
        <ImageLightbox src={lightbox.src} alt={lightbox.alt} onClose={() => setLightbox(null)} />
      )}
    </div>
  );
}
