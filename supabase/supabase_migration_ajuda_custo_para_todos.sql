-- Migration: Ajuda de Custo aberta a todos os colaboradores (bogsuuhrgvopzgcceoqz)
-- ============================================================================
-- Pedido do dono (23/12/2026): "libera pra todo mundo poder fazer" a requisição
-- de Ajuda de Custo. Até aqui só gestor/coordenador/RH abria requisição, e a
-- cadeia de aprovação vinha do fluxo cadastrado por solicitante
-- (solicitacoes_rh_fluxos): dos 97 colaboradores de perfil 'usuario', nenhum
-- tinha fluxo, então o pedido deles parava em SEM_FLUXO.
--
-- Regra nova, SÓ para o tipo 'ajuda_custo':
--   1) Pedido para si mesmo (colaborador = quem abre): aprova o superior
--      direto (app_private.ausencia_aprovador_de: o primeiro acima que está
--      ativo e entra no portal), mesmo que o solicitante tenha fluxo. Ninguém
--      aprova o próprio pagamento — a mesma separação de funções do avulso
--      (ac_criar_avulso_pessoa).
--   2) Pedido para outra pessoa: o fluxo cadastrado, como antes; sem fluxo,
--      o superior direto de quem abre (em vez de SEM_FLUXO).
--   3) Sem ninguém acima no organograma: erro com a orientação (2 pessoas, o
--      topo da empresa, em 23/12).
--
-- A aprovação MENSAL da Gestão de Ajuda de Custo usava sempre quem abriu o
-- pedido (ac_concessoes.gestor_id = solicitacoes_rh.gestor_id). Num pedido
-- para si mesmo, a pessoa aprovaria o próprio mês; agora vai para o superior
-- direto.
--
-- Os outros tipos de requisição (vaga, contratação, desligamento...) não mudam.
-- O espelho no front está em src/config/aprovacao.js (usaAprovadorPadraoAjudaCusto)
-- e src/pages/Gestor/requisicoes/useRequisicaoForm.js — mas é o banco que vale:
-- ele recalcula a cadeia a cada gravação (rh_aplicar_cadeia).
--
-- ORDEM: aplicar ANTES do deploy do front. Sem o front novo nada muda para o
-- usuário (as telas continuam fechadas); sem esta migração, o front novo deixa
-- abrir a tela, mas o envio para em SEM_FLUXO.
-- Idempotente.
-- ============================================================================

-- ---- 1. Quem aprova a Ajuda de Custo de quem não tem fluxo -----------------
-- Para a tela mostrar "vai para Fulano, seu gestor" antes do envio. Devolve o
-- superior direto de quem está logado (vazio no topo do organograma).
create or replace function public.rh_aprovador_padrao_ajuda_custo()
returns table(id uuid, nome text)
language sql stable security definer set search_path = '' as $$
  select c.id, c.nome
    from public.colaboradores c
   where c.id = app_private.ausencia_aprovador_de(app_private.my_colaborador_id())
$$;
revoke all on function public.rh_aprovador_padrao_ajuda_custo() from public;
revoke execute on function public.rh_aprovador_padrao_ajuda_custo() from anon;
grant execute on function public.rh_aprovador_padrao_ajuda_custo() to authenticated;

-- ---- 2. Cadeia: o passo 1 ganha a regra da Ajuda de Custo -----------------
-- Igual à versão em produção, mudando só o bloco "1) fluxo configurado".
create or replace function app_private.rh_calcular_cadeia(p_sol uuid)
returns table(ordem integer, aprovador_id uuid, papel text, tipo_etapa text, status text)
language plpgsql stable security definer set search_path to '' as $function$
declare
  s          public.solicitacoes_rh;
  c_admin    constant uuid := '99f54a6a-34f7-45f4-9cb8-6e10980ed637';   -- Sistema PHD (DP)
  c_mapeam   constant uuid := '554ec9c1-c4fb-4b5a-b4a6-040c835acca5';   -- Lucas Ferraz
  c_excluido constant uuid := '67baf407-547d-4a94-8c30-9de37cd719e5';   -- Alessandra Sobral
  c_rotulo   constant jsonb := '{"GERENTE":"Gerente (superior direto)","GERENTE_EXECUTIVO":"Gerente Executivo",
    "DIRETOR_AREA":"Diretor da área","CEO":"CEO","COO":"COO (Diretor de Operações)",
    "DIRETOR_COMERCIAL":"Diretor Comercial","GERENTE_FINANCEIRO":"Gerente Financeiro",
    "FINANCEIRO":"Financeiro","RH":"Gente & Cultura","JURIDICO":"Jurídico","CONSELHO":"Conselho / Sócios"}';
  v_fluxo    jsonb;
  v_achou    boolean := false;
  v_ids      uuid[] := '{}';
  v_nomes    text[] := '{}';
  v_txt      text;
  v_id       uuid;
  v_nome     text;
  v_funcao   text;
  v_atual    text;
  v_nivel    text;
  v_caso     text;
  v_area     text;
  v_papeis   text[] := '{}';
  v_lacunas  text[] := '{}';
  v_seq      int;
  r          record;
  i          int;
begin
  select * into s from public.solicitacoes_rh where id = p_sol;
  if s.id is null then
    raise exception 'Requisição não encontrada.' using errcode = 'P0002';
  end if;

  -- 1) fluxo configurado
  -- Ajuda de Custo para si mesmo: aprova o superior direto, nunca o fluxo
  -- (que pode ter o próprio solicitante e se autoaprovar).
  if s.tipo = 'ajuda_custo' and s.colaborador_id = s.gestor_id then
    v_achou := false;
  else
    select f.aprovadores into v_fluxo from public.solicitacoes_rh_fluxos f
     where f.solicitante_id = s.gestor_id and f.tipo = s.tipo and f.iniciativa = '';
    v_achou := found;
    if not v_achou then
      if s.tipo = 'mapeamento' then
        v_fluxo := jsonb_build_array(c_mapeam::text); v_achou := true;
      elsif s.tipo <> 'aumento_salario' then
        select f.aprovadores into v_fluxo from public.solicitacoes_rh_fluxos f
         where f.solicitante_id = s.gestor_id and f.tipo = 'aumento_salario' and f.iniciativa = '';
        v_achou := found;
      end if;
    end if;
  end if;
  -- Ajuda de Custo sem fluxo (ou para si mesmo): o superior direto de quem abre.
  if not v_achou and s.tipo = 'ajuda_custo' then
    v_id := app_private.ausencia_aprovador_de(s.gestor_id);
    if v_id is null then
      raise exception 'Não encontramos o seu gestor no cadastro para aprovar a Ajuda de Custo. Fale com o DP.'
        using errcode = '22023';
    end if;
    v_fluxo := jsonb_build_array(v_id::text); v_achou := true;
  end if;
  if not v_achou then
    raise exception 'SEM_FLUXO' using errcode = '22023',
      hint = 'O administrador ainda não configurou o fluxo de aprovação deste solicitante.';
  end if;

  for v_txt in select x from jsonb_array_elements_text(
                 case when jsonb_typeof(v_fluxo) = 'array' then v_fluxo else '[]'::jsonb end) x loop
    v_txt := lower(btrim(v_txt));
    continue when v_txt = '';
    v_id := v_txt::uuid;
    select c.nome into v_nome from public.colaboradores c where c.id = v_id;
    if v_nome is null then
      raise exception 'Aprovador sem nome resolvido (id %). Peça ao DP para revisar o fluxo.', v_id using errcode = '22023';
    end if;
    v_ids := v_ids || v_id;
    v_nomes := v_nomes || v_nome;
  end loop;

  -- 2) alçada de Gente & Cultura
  select c.funcao into v_atual from public.colaboradores c where c.id = s.colaborador_id;
  v_funcao := case s.tipo
    when 'aumento_salario' then
      case when (case app_private.rh_nivel_lideranca(s.funcao_proposta) when 'alta_lideranca' then 2 when 'lideranca' then 1 else 0 end)
              > (case app_private.rh_nivel_lideranca(v_atual) when 'alta_lideranca' then 2 when 'lideranca' then 1 else 0 end)
           then s.funcao_proposta else v_atual end
    when 'desligamento' then v_atual
    when 'nova_vaga' then (select v.funcao from public.vagas v where v.solicitacao_id = p_sol limit 1)
    when 'formulario_contratacao' then (select fc.cargo_nivel from public.formularios_contratacao fc where fc.solicitacao_id = p_sol limit 1)
    else v_atual end;
  v_nivel := app_private.rh_nivel_lideranca(v_funcao);

  v_caso := case s.tipo
    when 'desligamento' then case when v_nivel <> 'nenhuma' then 'desligamento_lideranca' end
    when 'aumento_salario' then case when v_nivel <> 'nenhuma' then 'lideranca' end
    when 'formulario_contratacao' then case when v_nivel <> 'nenhuma' then 'lideranca' else 'contratacao_dentro_headcount' end
    when 'nova_vaga' then 'vaga_nova_fora_quadro'
    end;

  if v_caso is not null then
    if v_caso in ('lideranca', 'desligamento_lideranca') then
      begin
        v_area := public.alcadas_area_colaborador(coalesce(s.colaborador_id, s.gestor_id));
      exception when others then v_area := null;
      end;
    end if;
    v_papeis := case v_caso
      when 'contratacao_dentro_headcount' then array['GERENTE', 'RH']
      when 'vaga_nova_fora_quadro' then array['DIRETOR_AREA', 'FINANCEIRO']
      else case v_area when 'backoffice' then array['CEO'] when 'operacao' then array['COO'] else '{}'::text[] end
      end;
    if v_nivel = 'alta_lideranca' and v_caso <> 'contratacao_dentro_headcount' then
      v_papeis := array_remove(v_papeis, 'CEO') || 'CEO'::text;   -- Trava Headcount: CEO por último
    end if;

    v_seq := null;
    for r in
      select t.seq, t.papel as cod, t.colaborador_id as cid, t.nome as cnome,
             count(t.colaborador_id) over (partition by t.seq) as qtd,
             row_number() over (partition by t.seq order by t.ord) as pos
        from public.alcadas_resolver_papeis(s.gestor_id, v_papeis)
             with ordinality as t(seq, papel, colaborador_id, nome, email, origem, ord)
       order by t.seq, t.ord
    loop
      if r.qtd = 0 then
        if r.pos = 1 then v_lacunas := v_lacunas || r.cod; end if;
        continue;
      end if;
      -- só a 1ª pessoa de cada papel (papel de grupo colapsa nela)
      continue when r.cid is null or v_seq is not distinct from r.seq;
      v_seq := r.seq;
      continue when r.cid = c_excluido or r.cid = any(v_ids);
      v_ids := v_ids || r.cid;
      v_nomes := v_nomes || case when r.qtd = 1 then r.cnome
                                 else r.cnome || ' — ' || coalesce(c_rotulo ->> r.cod, r.cod) end;
    end loop;

    if array_length(v_lacunas, 1) > 0 then
      raise exception 'Esta solicitação exige aprovação de %, mas não há ninguém atribuído. Peça ao Financeiro para configurar em Alçadas → Papéis antes de enviar.',
        (select string_agg(coalesce(c_rotulo ->> l, l), ', ') from unnest(v_lacunas) l) using errcode = '22023';
    end if;
  end if;

  -- 3) etapas
  for i in 1 .. coalesce(array_length(v_ids, 1), 0) loop
    ordem := i; aprovador_id := v_ids[i]; papel := v_nomes[i]; tipo_etapa := 'aprovacao';
    status := case when v_ids[i] = s.gestor_id then 'auto_aprovada' else 'pendente' end;
    return next;
  end loop;
  ordem := coalesce(array_length(v_ids, 1), 0) + 1; aprovador_id := c_admin;
  papel := 'Admin (execução)'; tipo_etapa := 'execucao'; status := 'pendente';
  return next;
end $function$;

-- ---- 3. Concessão: a aprovação mensal nunca é do próprio beneficiário ------
-- Igual à versão em produção, mudando só o gestor_id do insert.
create or replace function app_private.ac_receber_solicitacao(p_sol uuid)
returns uuid language plpgsql security definer set search_path to '' as $function$
declare
  s public.solicitacoes_rh;
  d public.ajudas_custo;
  v_conc uuid;
  v_mensal numeric;
  v_comp public.ac_competencias;
  v_antiga record;
  v_gestor uuid;
begin
  select * into s from public.solicitacoes_rh where id = p_sol;
  if s.id is null or s.tipo <> 'ajuda_custo' then return null; end if;
  if s.status in ('reprovada', 'cancelada', 'devolvida') then return null; end if;
  if not exists (select 1 from public.solicitacoes_rh_etapas
                  where solicitacao_id = p_sol and tipo_etapa = 'aprovacao')
     or exists (select 1 from public.solicitacoes_rh_etapas
                 where solicitacao_id = p_sol and tipo_etapa = 'aprovacao'
                   and status not in ('aprovada', 'auto_aprovada')) then
    return null;
  end if;
  select id into v_conc from public.ac_concessoes where solicitacao_id = p_sol;
  if v_conc is not null then return v_conc; end if;

  select * into d from public.ajudas_custo where solicitacao_id = p_sol;
  if d.id is null then return null; end if;

  v_mensal := coalesce(d.alimentacao_valor, 0) + coalesce(d.mobilidade_valor, 0) + coalesce(d.moradia_valor, 0);

  -- Quem aprova o mês: quem abriu o pedido; se o pedido é para si mesmo, o
  -- superior direto (o mesmo que aprovou a requisição).
  v_gestor := case when s.colaborador_id = s.gestor_id
                   then coalesce(app_private.ausencia_aprovador_de(s.colaborador_id), s.gestor_id)
                   else s.gestor_id end;

  insert into public.ac_concessoes (
    solicitacao_id, numero_requisicao, colaborador_id, gestor_id, empresa, obra,
    data_inicio, data_final, alimentacao, mobilidade, moradia, valor_mensal, valor_primeira, aprovada_em)
  values (
    s.id, s.numero, s.colaborador_id, v_gestor, d.empresa, d.obra,
    d.data_inicio, d.data_final,
    coalesce(d.alimentacao_valor, 0), coalesce(d.mobilidade_valor, 0), coalesce(d.moradia_valor, 0),
    v_mensal, d.valor_primeira_competencia, now())
  returning id into v_conc;

  for v_antiga in
    select id from public.ac_concessoes
     where colaborador_id = s.colaborador_id and status = 'ativa' and id <> v_conc
       and data_final >= d.data_inicio
  loop
    update public.ac_concessoes
       set status = 'substituida', substituida_por = v_conc,
           data_final = greatest(data_inicio, d.data_inicio - 1),
           motivo_status = format('Substituída pela requisição nº %s', s.numero),
           atualizado_em = now()
     where id = v_antiga.id;
    update public.ac_lancamentos
       set status = 'cancelado', observacao = 'Concessão substituída por nova requisição', atualizado_em = now()
     where concessao_id = v_antiga.id and lote_id is null
       and status in ('pendente_dp', 'aguardando_gestor', 'divergencia', 'aprovado')
       and competencia >= app_private.ac_mes(d.data_inicio);
    perform app_private.ac_evento(null, 'concessao', v_antiga.id::text, 'substituida',
      jsonb_build_object('nova', v_conc, 'requisicao', s.numero));
  end loop;

  perform app_private.ac_evento(null, 'concessao', v_conc::text, 'recebida_da_requisicao',
    jsonb_build_object('requisicao', s.numero, 'valor_mensal', v_mensal,
                       'valor_primeira', d.valor_primeira_competencia));

  for v_comp in select * from public.ac_competencias where status = 'aberta' loop
    perform app_private.ac_lancar(v_conc, v_comp.mes,
      v_comp.data_limite is not null and s.created_at::date > v_comp.data_limite);
  end loop;

  update public.solicitacoes_rh_etapas
     set status = 'executada', decidido_em = now(),
         justificativa = 'Recebida na Gestão de Ajuda de Custo'
   where solicitacao_id = p_sol and tipo_etapa = 'execucao' and status = 'pendente';
  update public.solicitacoes_rh
     set status = 'concluida', concluida_em = now(), updated_at = now()
   where id = p_sol and status = 'pendente';

  return v_conc;
end $function$;

notify pgrst, 'reload schema';

-- Conferência:
--   select proname from pg_proc where proname = 'rh_aprovador_padrao_ajuda_custo';
--   select prosrc like '%ausencia_aprovador_de(s.gestor_id)%' from pg_proc where proname = 'rh_calcular_cadeia';
