import test from 'node:test';
import assert from 'node:assert/strict';
import {
  diasCorridos, fimPorDias, inicioAlerta, situacaoPeriodo, resumoSaldo, periodoSugerido,
  validarPedido, statusExibido, podeCancelar, podeDecidir, isAusenciaRh,
  liberadoDesde, diasLiberadosEm, temAntecipacao, textoAntecipacao, validarAntecipacao, colaboradorAtivo,
  quandoComeca,
} from './ausenciaProgramada.js';

const HOJE = '2026-09-17';

// Período do exemplo do briefing: admissão em 20/08/2024, uso a partir de
// 20/08/2025. Cada teste troca as datas que importam para o caso.
const periodo = (extra = {}) => ({
  id: 'p1',
  inicio_periodo: '2024-08-20',
  fim_periodo: '2025-08-20',
  data_inicial: '2025-08-20',
  data_limite: '2026-08-20',
  saldo: 21,
  dias_tirados: 0,
  dias_agendados: 0,
  dias_pendentes: 0,
  ...extra,
});

test('dias corridos contam o início e o fim', () => {
  assert.equal(diasCorridos('2026-10-01', '2026-10-01'), 1);
  assert.equal(diasCorridos('2026-10-01', '2026-10-21'), 21);
  // Atravessa o fim do horário de verão/mês sem escorregar.
  assert.equal(diasCorridos('2026-10-25', '2026-11-08'), 15);
  assert.equal(diasCorridos('2026-10-02', '2026-10-01'), 0);
});

test('fim por quantidade de dias (divisão 14 + 7)', () => {
  assert.equal(fimPorDias('2026-10-01', 14), '2026-10-14');
  assert.equal(fimPorDias('2026-12-20', 7), '2026-12-26');
  assert.equal(fimPorDias('2026-10-01', 0), '');
  assert.equal(fimPorDias('', 5), '');
});

test('alerta começa 3 meses antes da data limite, respeitando o fim do mês', () => {
  assert.equal(inicioAlerta('2026-12-31'), '2026-09-30');
  assert.equal(inicioAlerta('2027-05-31'), '2027-02-28');
  assert.equal(inicioAlerta('2026-11-20'), '2026-08-20');
});

test('situação do período', () => {
  assert.equal(situacaoPeriodo(periodo({ data_inicial: '2027-09-14', data_limite: '2028-09-14' }), HOJE), 'em_aquisicao');
  assert.equal(situacaoPeriodo(periodo({ data_limite: '2027-08-20' }), HOJE), 'disponivel');
  assert.equal(situacaoPeriodo(periodo({ data_limite: '2026-12-01' }), HOJE), 'vencendo');
  assert.equal(situacaoPeriodo(periodo({ data_limite: '2026-08-20' }), HOJE), 'vencido');
  assert.equal(situacaoPeriodo(periodo({ data_limite: '2026-08-20', saldo: 0 }), HOJE), 'sem_saldo');
  assert.equal(situacaoPeriodo(periodo({ data_limite: '2027-08-20', saldo: 0 }), HOJE), 'sem_saldo');
});

test('resumo soma só o saldo que dá para usar hoje', () => {
  const r = resumoSaldo([
    periodo({ id: 'a', data_limite: '2026-12-10', saldo: 11, dias_tirados: 10 }),
    periodo({ id: 'b', data_inicial: '2026-08-20', data_limite: '2027-08-20', saldo: 21, dias_agendados: 0 }),
    periodo({ id: 'c', data_inicial: '2027-08-20', data_limite: '2028-08-20', saldo: 21 }),
    periodo({ id: 'd', data_limite: '2026-01-01', saldo: 5 }),
  ], HOJE);
  assert.equal(r.saldo, 32);
  assert.equal(r.tirados, 10);
  assert.equal(r.dataLimite, '2026-12-10');
  assert.equal(r.vencendo.length, 1);
  assert.equal(r.bloqueado, false);
});

test('colaborador novo fica bloqueado até completar o período', () => {
  const r = resumoSaldo([periodo({ data_inicial: '2027-09-14', data_limite: '2028-09-14' })], HOJE);
  assert.equal(r.bloqueado, true);
  assert.equal(r.saldo, 0);
  assert.equal(r.dataInicial, '2027-09-14');
});

test('período sugerido é o de data limite mais próxima', () => {
  const ps = [
    periodo({ id: 'novo', data_inicial: '2026-08-20', data_limite: '2027-08-20' }),
    periodo({ id: 'velho', data_limite: '2026-12-31' }),
    periodo({ id: 'zerado', data_limite: '2026-10-01', saldo: 0 }),
  ];
  assert.equal(periodoSugerido(ps, '2026-10-05').id, 'velho');
  assert.equal(periodoSugerido([periodo({ data_inicial: '2027-01-01' })], '2026-10-05'), null);
});

test('pedido válido e pedido fora do prazo (avisa, não bloqueia)', () => {
  const ok = validarPedido({ periodo: periodo({ data_limite: '2027-08-20' }), inicio: '2026-10-01', fim: '2026-10-14', hoje: HOJE });
  assert.equal(ok.ok, true);
  assert.equal(ok.dias, 14);
  assert.deepEqual(ok.avisos, []);

  const fora = validarPedido({ periodo: periodo({ data_limite: '2026-10-10' }), inicio: '2026-10-01', fim: '2026-10-14', hoje: HOJE });
  assert.equal(fora.ok, true);
  assert.equal(fora.avisos.length, 1);
  assert.match(fora.avisos[0], /Fora do prazo/);
});

test('pedido bloqueado: saldo, passado, período não liberado, sobreposição', () => {
  const p = periodo({ data_limite: '2027-08-20', saldo: 7 });
  assert.match(validarPedido({ periodo: p, inicio: '2026-10-01', fim: '2026-10-14', hoje: HOJE }).erros.join(), /Saldo insuficiente/);
  assert.match(validarPedido({ periodo: p, inicio: '2026-09-10', fim: '2026-09-11', hoje: HOJE }).erros.join(), /passado/);
  assert.match(
    validarPedido({ periodo: periodo({ data_inicial: '2027-01-01', data_limite: '2028-01-01' }), inicio: '2026-10-01', fim: '2026-10-02', hoje: HOJE }).erros.join(),
    /a partir de 01\/01\/2027/,
  );
  const outras = [
    { id: 'x', numero: 7, status: 'aprovada', data_inicio: '2026-10-05', data_fim: '2026-10-06' },
    { id: 'y', numero: 8, status: 'cancelada', data_inicio: '2026-10-01', data_fim: '2026-10-02' },
  ];
  const r = validarPedido({ periodo: p, inicio: '2026-10-01', fim: '2026-10-05', outras, hoje: HOJE });
  assert.equal(r.ok, false);
  assert.match(r.erros.join(), /#7/);
  // O próprio pedido em edição não conflita consigo mesmo.
  assert.equal(validarPedido({ periodo: p, inicio: '2026-10-05', fim: '2026-10-06', outras, idAtual: 'x', hoje: HOJE }).ok, true);
});

// Período ainda em aquisição (data inicial em 2027) que o RH antecipou.
const antecipado = (extra = {}) => periodo({
  id: 'ant',
  inicio_periodo: '2026-01-10',
  fim_periodo: '2027-01-10',
  data_inicial: '2027-01-10',
  data_limite: '2028-01-10',
  dias_direito: 21,
  dias_ajuste: 0,
  dias_adicionais: 0,
  antecipado_a_partir: '2026-10-01',
  dias_antecipados: 10,
  dias_antecipados_usados: 0,
  ...extra,
});

test('antecipação: libera só os dias antecipados, a partir da nova data', () => {
  const p = antecipado();
  assert.equal(liberadoDesde(p), '2026-10-01');
  assert.equal(liberadoDesde(periodo()), '2025-08-20');
  assert.equal(diasLiberadosEm(p, '2026-09-30'), 0);
  assert.equal(diasLiberadosEm(p, '2026-10-01'), 10);
  assert.equal(diasLiberadosEm(antecipado({ dias_antecipados_usados: 4 }), '2026-10-01'), 6);
  // Na data inicial vale o saldo inteiro, como sempre.
  assert.equal(diasLiberadosEm(p, '2027-01-10'), 21);
  assert.equal(temAntecipacao(p, HOJE), true);
  assert.equal(temAntecipacao(p, '2027-01-10'), false);
  assert.match(textoAntecipacao(antecipado({ dias_antecipados_usados: 4 })), /10 dia\(s\) liberados desde 01\/10\/2026 \(4 em uso\)/);
});

test('antecipação: pedido antes da data inicial cabe na antecipação ou é barrado', () => {
  const p = antecipado();
  assert.equal(validarPedido({ periodo: p, inicio: '2026-10-05', fim: '2026-10-14', hoje: HOJE }).ok, true);
  assert.match(
    validarPedido({ periodo: p, inicio: '2026-09-20', fim: '2026-09-21', hoje: HOJE }).erros.join(),
    /a partir de 01\/10\/2026/,
  );
  assert.match(
    validarPedido({ periodo: antecipado({ dias_antecipados_usados: 8 }), inicio: '2026-10-05', fim: '2026-10-07', hoje: HOJE }).erros.join(),
    /2 dia\(s\) antecipado\(s\) pelo RH livre\(s\) e o pedido usa 3/,
  );
  // Depois da data inicial, a antecipação não limita.
  assert.equal(validarPedido({ periodo: p, inicio: '2027-01-10', fim: '2027-01-30', hoje: HOJE }).ok, true);
});

test('antecipação: resumo e período sugerido enxergam os dias liberados', () => {
  const r = resumoSaldo([antecipado()], '2026-10-01');
  assert.equal(r.bloqueado, false);
  assert.equal(r.saldo, 10);
  assert.equal(r.antecipados.length, 1);
  assert.equal(resumoSaldo([antecipado()], HOJE).bloqueado, true);
  assert.equal(resumoSaldo([antecipado()], HOJE).liberaEm, '2026-10-01');
  assert.equal(periodoSugerido([antecipado()], '2026-10-05').id, 'ant');
  assert.equal(periodoSugerido([antecipado({ dias_antecipados_usados: 10 })], '2026-10-05'), null);
});

test('antecipação: validação do formulário do RH', () => {
  const p = antecipado({ antecipado_a_partir: null, dias_antecipados: null });
  assert.equal(validarAntecipacao({ periodo: p, aPartir: '2026-10-01', dias: 10, motivo: 'Pedido do gestor' }).ok, true);
  const erros = (x) => validarAntecipacao({ periodo: p, motivo: 'ok', dias: 5, aPartir: '2026-10-01', ...x }).erros.join();
  assert.match(erros({ aPartir: '2027-01-10' }), /não antecipa nada/);
  assert.match(erros({ aPartir: '2025-12-01' }), /antes do início do período/);
  assert.match(erros({ dias: 0 }), /quantos dias/);
  assert.match(erros({ dias: 22 }), /21 dia\(s\) de direito/);
  assert.match(erros({ motivo: '  ' }), /motivo/);
  assert.match(
    validarAntecipacao({ periodo: antecipado({ dias_antecipados_usados: 6 }), aPartir: '2026-10-01', dias: 5, motivo: 'x' }).erros.join(),
    /não pode ser menor/,
  );
});

test('desligado sai da lista ativa; sem a coluna conta como ativo', () => {
  assert.equal(colaboradorAtivo(periodo()), true);
  assert.equal(colaboradorAtivo(periodo({ colaborador_ativo: true })), true);
  assert.equal(colaboradorAtivo(periodo({ colaborador_ativo: false })), false);
});

test('quadro da Home: quando a ausência começa', () => {
  assert.equal(quandoComeca('2026-09-17', HOJE), 'hoje');
  assert.equal(quandoComeca('2026-09-18', HOJE), 'amanhã');
  assert.equal(quandoComeca('2026-10-17', HOJE), 'em 30 dias');
});

test('campos obrigatórios', () => {
  const r = validarPedido({ hoje: HOJE });
  assert.equal(r.ok, false);
  assert.equal(r.erros.length, 3);
});

test('concluída é a aprovada que já terminou', () => {
  assert.equal(statusExibido({ status: 'aprovada', data_fim: '2026-09-16' }, HOJE), 'concluida');
  assert.equal(statusExibido({ status: 'aprovada', data_fim: '2026-09-17' }, HOJE), 'aprovada');
  assert.equal(statusExibido({ status: 'pendente', data_fim: '2026-01-01' }, HOJE), 'pendente');
});

test('cancelamento: colaborador só antes de começar; gestor e RH sempre', () => {
  const aprovadaFutura = { status: 'aprovada', colaborador_id: 'eu', data_inicio: '2026-10-01' };
  const aprovadaEmCurso = { status: 'aprovada', colaborador_id: 'eu', data_inicio: '2026-09-15' };
  assert.equal(podeCancelar(aprovadaFutura, { userId: 'eu' }, HOJE), true);
  assert.equal(podeCancelar(aprovadaEmCurso, { userId: 'eu' }, HOJE), false);
  assert.equal(podeCancelar(aprovadaEmCurso, { userId: 'g', ehAprovador: true }, HOJE), true);
  assert.equal(podeCancelar({ ...aprovadaFutura, status: 'reprovada' }, { userId: 'eu', ehRh: true }, HOJE), false);
  assert.equal(podeCancelar(aprovadaFutura, { userId: 'outro' }, HOJE), false);
});

test('decisão: aprovador ou RH, nunca a própria', () => {
  const s = { status: 'pendente', colaborador_id: 'c', aprovador_id: 'g' };
  assert.equal(podeDecidir(s, { userId: 'g' }), true);
  assert.equal(podeDecidir(s, { userId: 'x' }), false);
  assert.equal(podeDecidir(s, { userId: 'x', ehRh: true }), true);
  assert.equal(podeDecidir(s, { userId: 'c', ehRh: true }), false);
  assert.equal(podeDecidir({ ...s, status: 'aprovada' }, { userId: 'g' }), false);
});

test('RH da ausência', () => {
  assert.equal(isAusenciaRh({ rhDp: true, perfil: 'gestor' }), true);
  assert.equal(isAusenciaRh({ perfil: 'admin' }), true);
  assert.equal(isAusenciaRh({ perfil: 'usuario' }), false);
  assert.equal(isAusenciaRh(null), false);
});
