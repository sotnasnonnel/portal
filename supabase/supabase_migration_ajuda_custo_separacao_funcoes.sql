-- Migration: separação de funções na Gestão de Ajuda de Custo (projeto bogsuuhrgvopzgcceoqz)
-- ============================================================================
-- Revisão de segurança de 11/12/2026, depois do avulso para qualquer pessoa
-- (supabase_migration_ajuda_custo_avulso_qualquer_pessoa.sql):
--   1) ac_criar_avulso_pessoa recusa: gestor = beneficiário, beneficiário =
--      quem lança, gestor = quem lança.
--   2) ac_decidir_gestor não aprova nem aponta divergência em lançamento em que
--      o gestor é o beneficiário (o item fica "Com o gestor" para o DP tratar).
-- Em 11/12/2026 não havia nenhum lançamento nem concessão com beneficiário =
-- gestor. Pode rodar antes do deploy do front (mesmas assinaturas).
-- ============================================================================

create or replace function public.ac_criar_avulso_pessoa(
  p_mes text, p_colab uuid, p_concessao uuid, p_gestor uuid, p_empresa text, p_obra text,
  p_tipo text, p_valor numeric, p_justificativa text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  perform app_private.ac_exigir_dp();
  if p_tipo not in ('complementar', 'ajuste') then raise exception 'Tipo inválido.'; end if;
  if length(btrim(coalesce(p_justificativa, ''))) < 8 then
    raise exception 'A justificativa é obrigatória (mínimo de 8 caracteres).';
  end if;
  if p_valor is null or p_valor = 0 or round(p_valor, 2) <> p_valor then raise exception 'Valor inválido.'; end if;
  if p_tipo = 'complementar' and p_valor < 0 then
    raise exception 'Complementar é sempre positivo. Para descontar, use Ajuste.';
  end if;
  if not exists (select 1 from public.ac_competencias where mes = p_mes and status = 'aberta') then
    raise exception 'Competência % não está aberta.', p_mes;
  end if;
  if not exists (select 1 from public.colaboradores where id = p_colab and candidato is not true) then
    raise exception 'Beneficiário não encontrado no cadastro do portal.';
  end if;
  if p_concessao is not null
     and not exists (select 1 from public.ac_concessoes where id = p_concessao and colaborador_id = p_colab) then
    raise exception 'A concessão escolhida não é do beneficiário.';
  end if;
  if p_gestor is null then raise exception 'Escolha o gestor que vai aprovar.'; end if;
  -- Separação de funções: ninguém aprova o próprio pagamento nem lança para si.
  if p_gestor = p_colab then
    raise exception 'O gestor que aprova não pode ser o próprio beneficiário.';
  end if;
  if p_colab = app_private.ac_meu_id() then
    raise exception 'Você não pode lançar um avulso para si mesmo: peça a outra pessoa do DP.';
  end if;
  if p_gestor = app_private.ac_meu_id() then
    raise exception 'Quem lança o avulso não pode ser o gestor que aprova.';
  end if;
  if not exists (select 1 from public.colaboradores
                  where id = p_gestor and ativo is not false and candidato is not true
                    and perfil in ('gestor', 'coordenador', 'admin')) then
    raise exception 'O gestor precisa estar ativo no portal com perfil gestor, coordenador ou admin.';
  end if;
  if p_empresa is null or p_empresa not in ('PHD ENGENHARIA', 'PHD ASSESSORIA') then
    raise exception 'Escolha a coligada.';
  end if;

  insert into public.ac_lancamentos (competencia, concessao_id, colaborador_id, gestor_id, empresa, obra, tipo,
                                     valor_original, valor, observacao)
  values (p_mes, p_concessao, p_colab, p_gestor, p_empresa, nullif(btrim(coalesce(p_obra, '')), ''), p_tipo,
          p_valor, p_valor, btrim(p_justificativa))
  returning id into v;
  perform app_private.ac_evento(p_mes, 'lancamento', v::text, 'avulso_criado',
    jsonb_build_object('tipo', p_tipo, 'valor', p_valor, 'justificativa', p_justificativa,
                       'colaborador_id', p_colab, 'concessao_id', p_concessao, 'gestor_id', p_gestor,
                       'empresa', p_empresa));
  return v;
end $$;

create or replace function public.ac_decidir_gestor(p_mes text, p_divergentes uuid[], p_motivo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_eu uuid := app_private.ac_meu_id();
  v_ok int; v_div int;
begin
  if v_eu is null then raise exception 'Usuário sem cadastro.'; end if;
  if coalesce(array_length(p_divergentes, 1), 0) > 0 and length(btrim(coalesce(p_motivo, ''))) < 8 then
    raise exception 'Descreva a divergência (mínimo de 8 caracteres).';
  end if;
  -- Ninguém decide sobre o próprio pagamento (colaborador_id <> v_eu).
  update public.ac_lancamentos
     set status = 'divergencia', divergencia_motivo = btrim(p_motivo),
         decidido_gestor_por = v_eu, decidido_gestor_em = now(), atualizado_em = now()
   where competencia = p_mes and gestor_id = v_eu and colaborador_id <> v_eu and status = 'aguardando_gestor'
     and id = any(coalesce(p_divergentes, '{}'));
  get diagnostics v_div = row_count;
  update public.ac_lancamentos
     set status = 'aprovado', valor_aprovado = valor,
         decidido_gestor_por = v_eu, decidido_gestor_em = now(), atualizado_em = now()
   where competencia = p_mes and gestor_id = v_eu and colaborador_id <> v_eu and status = 'aguardando_gestor';
  get diagnostics v_ok = row_count;
  perform app_private.ac_evento(p_mes, 'gestor', v_eu::text, 'decisao_gestor',
    jsonb_build_object('aprovados', v_ok, 'divergencias', v_div, 'motivo', p_motivo));
  return jsonb_build_object('aprovados', v_ok, 'divergencias', v_div);
end $$;
