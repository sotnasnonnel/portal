-- Migration: editar alimentação, mobilidade e moradia na Conferência (projeto bogsuuhrgvopzgcceoqz)
-- ============================================================================
-- Pedido do DP em 28/12/2026. O ajuste de valor só mudava o total e deixava as
-- três colunas com o valor antigo. Agora o DP edita cada item e o total é
-- alimentação + mobilidade + moradia + complemento.
-- Vale só para a competência: a concessão não muda. As travas são as de
-- ac_ajustar_valor, que continua para o lançamento sem quebra por item
-- (1ª competência proporcional e avulso).
--
-- Pré-requisito: supabase_migration_ajuda_custo_complemento.sql.
-- Aplicar ANTES do deploy do front.
-- ============================================================================

create or replace function public.ac_ajustar_itens(
  p_lanc uuid, p_alimentacao numeric, p_mobilidade numeric, p_moradia numeric,
  p_justificativa text, p_documento text default null)
returns numeric language plpgsql security definer set search_path = '' as $$
declare
  l public.ac_lancamentos;
  v_total numeric;
begin
  perform app_private.ac_exigir_dp();
  select * into l from public.ac_lancamentos where id = p_lanc for update;
  if l.id is null then raise exception 'Lançamento não encontrado.'; end if;
  if l.lote_id is not null or l.status in ('em_lote', 'importado', 'provisionado', 'cancelado') then
    raise exception 'Item já em lote: use um ajuste complementar.';
  end if;
  if exists (select 1 from public.ac_competencias where mes = l.competencia and status = 'fechada') then
    raise exception 'Competência fechada.';
  end if;
  if exists (select 1 from unnest(array[p_alimentacao, p_mobilidade, p_moradia]) x(v)
              where v is null or v < 0 or round(v, 2) <> v) then
    raise exception 'Valor inválido (maior ou igual a zero, até duas casas).';
  end if;
  if length(btrim(coalesce(p_justificativa, ''))) < 8 then
    raise exception 'A justificativa é obrigatória (mínimo de 8 caracteres).';
  end if;
  if l.alimentacao is null and l.mobilidade is null and l.moradia is null and l.complemento is null then
    raise exception 'Este lançamento não tem a quebra por item: ajuste o valor total.';
  end if;
  if p_alimentacao = coalesce(l.alimentacao, 0) and p_mobilidade = coalesce(l.mobilidade, 0)
     and p_moradia = coalesce(l.moradia, 0) then
    raise exception 'Os valores não mudaram.';
  end if;
  v_total := p_alimentacao + p_mobilidade + p_moradia + coalesce(l.complemento, 0);

  insert into public.ac_ajustes (lancamento_id, competencia, campo, valor_anterior, valor_novo, justificativa, documento, versao, usuario_id)
  select l.id, l.competencia, x.campo, x.de, x.para, btrim(p_justificativa), nullif(btrim(p_documento), ''), l.versao + 1,
         app_private.ac_meu_id()
    from (values ('alimentacao', coalesce(l.alimentacao, 0), p_alimentacao),
                 ('mobilidade', coalesce(l.mobilidade, 0), p_mobilidade),
                 ('moradia', coalesce(l.moradia, 0), p_moradia),
                 ('valor', l.valor, v_total)) x(campo, de, para)
   where x.de <> x.para;

  -- Ajuste depois de encaminhado/aprovado invalida a aprovação: volta ao DP.
  update public.ac_lancamentos
     set alimentacao = p_alimentacao, mobilidade = p_mobilidade, moradia = p_moradia,
         valor = v_total, versao = versao + 1, status = 'pendente_dp',
         validado_dp_por = null, validado_dp_em = null,
         decidido_gestor_por = null, decidido_gestor_em = null, valor_aprovado = null,
         atualizado_em = now()
   where id = l.id;
  perform app_private.ac_evento(l.competencia, 'lancamento', l.id::text, 'valor_ajustado',
    jsonb_build_object('de', l.valor, 'para', v_total, 'justificativa', p_justificativa,
                       'alimentacao', p_alimentacao, 'mobilidade', p_mobilidade, 'moradia', p_moradia,
                       'invalidou_aprovacao', l.status in ('aguardando_gestor', 'aprovado')));
  return v_total;
end $$;

revoke all on function public.ac_ajustar_itens(uuid, numeric, numeric, numeric, text, text) from public, anon;
grant execute on function public.ac_ajustar_itens(uuid, numeric, numeric, numeric, text, text) to authenticated;

notify pgrst, 'reload schema';
