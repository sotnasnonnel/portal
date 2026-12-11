-- Migration: lote "misto" na Gestão de Ajuda de Custo (projeto bogsuuhrgvopzgcceoqz)
-- ============================================================================
-- Pedido do DP em 11/12/2026 (Lotes e arquivos): o filtro Tipo ganha "Todos",
-- para montar um lote só com itens regulares, complementares e de ajuste
-- juntos. Esse lote é gravado com tipo 'misto' (código AC-...-MIST-nnn). Os
-- arquivos (TXT de recarga, planilha do iFood, CSV) não dependem do tipo.
--
-- Pré-requisito: supabase_migration_ajuda_custo_ajustes_dp.sql. Pode rodar
-- antes do deploy do front (só amplia o que é aceito).
-- ============================================================================

alter table public.ac_lotes drop constraint if exists ac_lotes_tipo_check;
alter table public.ac_lotes add constraint ac_lotes_tipo_check
  check (tipo in ('regular', 'complementar', 'ajuste', 'misto'));

create or replace function public.ac_criar_lote(
  p_mes text, p_ids uuid[], p_destino text, p_tipo text, p_data_prevista date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_empresas text[];
  v_sem boolean;
  v_empresa text;
  v_bloq int;
  v_id uuid;
  v_seq int;
  v_codigo text;
  v_total numeric;
begin
  perform app_private.ac_exigir_dp();
  if coalesce(array_length(p_ids, 1), 0) = 0 then raise exception 'Selecione ao menos um item.'; end if;
  if p_destino not in ('fluxus', 'ifood') or p_tipo not in ('regular', 'complementar', 'ajuste', 'misto') then
    raise exception 'Destino ou tipo inválido.';
  end if;
  perform 1 from public.ac_lancamentos where id = any(p_ids) for update;

  select count(*) into v_bloq from public.ac_lancamentos
   where id = any(p_ids)
     and (competencia <> p_mes or status <> 'aprovado' or lote_id is not null
          or (fora_prazo and excecao_status is distinct from 'aprovada'));
  if v_bloq > 0 then
    raise exception '% item(ns) não estão liberados (sem aprovação do gestor, já em lote, de outra competência ou fora do prazo sem exceção).', v_bloq;
  end if;
  if (select count(*) from public.ac_lancamentos where id = any(p_ids)) <> array_length(p_ids, 1) then
    raise exception 'Item não encontrado.';
  end if;
  select array_agg(distinct empresa) filter (where empresa is not null), bool_or(empresa is null)
    into v_empresas, v_sem
    from public.ac_lancamentos where id = any(p_ids);
  v_empresa := case when coalesce(array_length(v_empresas, 1), 0) = 1 and not v_sem then v_empresas[1] else 'AMBAS' end;

  select count(*) + 1 into v_seq from public.ac_lotes where competencia = p_mes and empresa = v_empresa;
  v_codigo := format('AC-%s-%s-%s-%s',
                     case v_empresa when 'PHD ENGENHARIA' then 'ENG' when 'PHD ASSESSORIA' then 'ASS' else 'AMB' end,
                     replace(p_mes, '-', ''), upper(left(p_tipo, 4)), lpad(v_seq::text, 3, '0'));
  select sum(valor) into v_total from public.ac_lancamentos where id = any(p_ids);

  insert into public.ac_lotes (codigo, competencia, empresa, destino, tipo, data_prevista, qtd_itens, total, gerado_por)
  values (v_codigo, p_mes, v_empresa, p_destino, p_tipo, p_data_prevista, array_length(p_ids, 1), v_total,
          app_private.ac_meu_id())
  returning id into v_id;
  update public.ac_lancamentos set lote_id = v_id, status = 'em_lote', atualizado_em = now() where id = any(p_ids);
  perform app_private.ac_evento(p_mes, 'lote', v_id::text, 'lote_gerado',
    jsonb_build_object('codigo', v_codigo, 'itens', array_length(p_ids, 1), 'total', v_total,
                       'destino', p_destino, 'empresa', v_empresa));
  return v_id;
end $$;
