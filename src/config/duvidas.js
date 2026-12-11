// Dúvidas: os guias que o DP publica para tirar as dúvidas do dia a dia, em
// texto. A tela (pages/Duvidas) só monta; para atualizar um guia, edite aqui.
//
// Fontes:
//   - "PHD Experience: Guia Oficial do Colaborador", Novembro/2026 (v2.0, em
//     validação interna), do Departamento Pessoal & Benefícios.
//   - "Documento de Requisitos Funcionais: Gestão de Ajuda de Custo" v2.0, de
//     13/11/2026, também do DP.
//
// Seção: { id, icone, resumo (uma linha, aparece com ela fechada), grupo?,
// blocos }. `grupo` separa um trecho no fim do guia (ex.: "Para o DP").
//
// Cada seção é uma lista de blocos, na ordem em que aparecem:
//   { p: 'texto' }                                  parágrafo
//   { tabela: { cabecalho: [...], linhas: [[...]] } }
//   { passos: ['...'] }                             lista numerada
//   { lista: ['...'] }                              marcadores
//   { aviso: { titulo, texto, tipo? } }             caixa de destaque ('alerta' = atenção)
//   { faq: [['pergunta', 'resposta']] }
//   { links: [['rótulo', 'url']] }                  links que abrem em nova aba

import {
  AlarmClock, CalendarClock, CalendarRange, ClipboardCheck, Dumbbell, FileSignature, FileSpreadsheet,
  HeartPulse, Layers, Mail, MonitorSmartphone, Phone, PiggyBank, Smile, Sparkles, UserCheck, Utensils,
  Wallet, Workflow, Zap,
} from 'lucide-react';
import { normalizar } from './buscaPortal';

export const ROTA_DUVIDAS = '/duvidas';

const EXPERIENCE = {
  id: 'experience',
  titulo: 'Guia do Colaborador',
  nomeDoc: 'PHD Experience',
  descricao:
    'Admissão, rotina de DP, benefícios, saúde, bem-estar, futuro financeiro e canais de atendimento. '
    + 'Orientações vigentes ou comunicadas até novembro/2026; as regras variam por vínculo, elegibilidade e contrato.',
  versao: 'Novembro/2026 · versão 2.0 (em validação interna)',
  populares: ['salário', 'holerite', 'férias', 'atestado', 'dependente', 'carteirinha', 'vesting'],
  secoes: [
    {
      id: 'faq',
      icone: Zap,
      resumo: 'Salário, holerite, atestado, férias, carteirinha e dependentes',
      titulo: 'Perguntas rápidas',
      blocos: [
        {
          faq: [
            ['Quando cai o salário?', 'No primeiro dia útil de cada mês, conforme calendário da folha.'],
            ['Quando cai o benefício alimentação?', 'Normalmente no primeiro dia útil, conforme calendário do benefício.'],
            ['Onde vejo meu holerite?', 'No Meu RH / Portal RH.'],
            ['Qual o prazo para atestado?', 'Prazo interno de até 48 horas após a emissão; apresentar documento legível.'],
            ['Quando solicitar férias?', 'Recomendação interna de 32 dias de antecedência e alinhamento com a liderança.'],
            ['Onde vejo minha carteirinha?', 'No aplicativo Bradesco Saúde ou Bradesco Seguros.'],
            ['Como consultar a rede credenciada?', 'Pelo app Bradesco Saúde, área exclusiva ou Central.'],
            ['Posso incluir dependente?', 'Sim, se houver elegibilidade e documentação válida.'],
            ['Como acesso a previdência?', 'Pela plataforma/app Mio Vinci Partners, conforme o acesso disponibilizado ao participante.'],
            ['Quem acionar em dúvidas?', 'Departamento Pessoal ou canal oficial do benefício (veja "Canais oficiais").'],
          ],
        },
      ],
    },
    {
      id: 'cultura',
      icone: Sparkles,
      resumo: 'Pilares e as etapas da jornada, da admissão ao desligamento',
      titulo: 'Cultura e experiência PHD',
      blocos: [
        { p: 'Na PHD, acreditamos que a experiência do colaborador deve ser simples, humana, transparente e conectada ao futuro do trabalho. Por isso, a atuação de Gente & Cultura busca integrar tecnologia, acolhimento, clareza e eficiência operacional.' },
        {
          tabela: {
            cabecalho: ['Pilar', 'Como se traduz na prática'],
            linhas: [
              ['Pessoas em primeiro lugar', 'Atendimento com respeito, acolhimento e clareza nas orientações.'],
              ['Transparência', 'Comunicações objetivas, regras acessíveis e prazos bem definidos.'],
              ['Inovação', 'Uso de plataformas digitais, automação e autosserviço.'],
              ['Responsabilidade compartilhada', 'Colaborador, gestor e DP atuam juntos para manter informações e processos em dia.'],
              ['Melhoria contínua', 'Revisão constante dos fluxos para reduzir retrabalho e aumentar a qualidade.'],
            ],
          },
        },
        {
          tabela: {
            cabecalho: ['Etapa da jornada', 'O que acontece', 'Responsáveis'],
            linhas: [
              ['Admissão', 'Documentação, exame admissional, assinatura eletrônica, cadastros e análise de elegibilidade aos benefícios.', 'Colaborador, DP e Liderança'],
              ['Integração', 'Orientações iniciais, apresentação dos canais e acesso às plataformas digitais.', 'Gente & Cultura e DP'],
              ['Rotina', 'QRPoint, holerite, férias, benefícios, solicitações e atualização de dados cadastrais.', 'Colaborador, Gestor e DP'],
              ['Movimentações', 'Alterações de benefício, dados cadastrais, centro de custo, férias e demais eventos.', 'DP e Liderança'],
              ['Desligamento', 'Cálculo rescisório, encerramento de benefícios e orientações finais.', 'DP, Liderança e Financeiro'],
            ],
          },
        },
      ],
    },
    {
      id: 'plataformas',
      icone: MonitorSmartphone,
      resumo: 'Meu RH, Bradesco Saúde, iFood, Mio Vinci, Wellhub, Wellz e Onhappy',
      titulo: 'Plataformas digitais',
      blocos: [
        { p: 'A PHD utiliza plataformas digitais para ampliar a autonomia do colaborador. O Meu RH atende às rotinas funcionais; o QRPoint, ao controle de jornada; e o HUB PHD integra iniciativas digitais, conforme as funcionalidades efetivamente liberadas.' },
        {
          tabela: {
            cabecalho: ['Plataforma', 'Finalidade', 'Acesso'],
            linhas: [
              ['Meu RH / TOTVS', 'Holerite, férias, informações funcionais e solicitações, conforme módulos habilitados.', 'Portal interno corporativo'],
              ['Bradesco Saúde', 'Carteirinha digital, rede credenciada, telemedicina, reembolso e extratos.', 'www.bradescosaude.com.br'],
              ['iFood Benefícios', 'Alimentação, refeição, mobilidade quando aplicável, saldo, cartão e extrato.', 'beneficios.ifood.com.br'],
              ['Mio Vinci', 'Previdência privada, saldo, contribuição, perfil e evolução patrimonial.', 'www.miovincicompass.com'],
              ['Wellhub', 'Academias, treinos, aplicativos de saúde e dependentes.', 'www.wellhub.com'],
              ['Wellz', 'Psicoterapia online e saúde emocional.', 'wellz.com.br'],
              ['Onhappy', 'Clube de viagens, descontos, cashback e suporte 24h.', 'app.onhappy.com.br'],
            ],
          },
        },
        {
          links: [
            ['Bradesco Saúde', 'https://www.bradescosaude.com.br'],
            ['iFood Benefícios', 'https://beneficios.ifood.com.br'],
            ['Mio Vinci', 'https://www.miovincicompass.com/'],
            ['Wellhub', 'https://www.wellhub.com/pt-br'],
            ['Wellz', 'https://wellz.com.br'],
            ['Onhappy', 'https://app.onhappy.com.br/login'],
            ['Primeiro acesso Onhappy', 'https://onhappy.com.br/primeiro-acesso'],
          ],
        },
        { p: 'Meu RH e HUB PHD: acessos e permissões divulgados pelo DP.' },
      ],
    },
    {
      id: 'dp',
      icone: CalendarClock,
      resumo: 'Fechamento de ponto, atestado, férias passo a passo e pagamento',
      titulo: 'Departamento Pessoal: ponto, férias e pagamento',
      blocos: [
        { p: 'O DP administra folha, ponto, férias, admissões, desligamentos e benefícios. O colaborador deve conferir diariamente o seu ponto no QRPoint e solicitar ajustes; o gestor valida as ocorrências. Horas extras e banco de horas exigem observância às regras do vínculo, autorizações e instrumentos coletivos.' },
        {
          tabela: {
            cabecalho: ['Tema', 'Regra / prazo', 'Orientação prática'],
            linhas: [
              ['Fechamento de ponto', 'Competência do dia 21 ao dia 20', 'Conferir os registros no Meu RH e comunicar pendências antes do fechamento.'],
              ['Ajuste de ponto', 'Antes do fechamento mensal', 'Solicitar correção pelo fluxo autorizado, com justificativa e aprovação da liderança.'],
              ['Atestado médico', 'Até 48 horas após a emissão', 'Enviar documento legível em até 48 horas pelo canal oficial; observar situações excepcionais.'],
              ['Férias', 'Antecedência interna recomendada: 32 dias', 'Alinhar previamente com a liderança.'],
              ['Pagamento salarial', 'Primeiro dia útil de cada mês', 'Conferir depósito e holerite. Informar divergências ao DP.'],
              ['Holerite', 'Após fechamento e validação da folha', 'Consultar pelo Meu RH após a liberação da competência.'],
              ['Informe de rendimentos', 'Anual, conforme calendário fiscal', 'Consultar pelo canal indicado pelo DP.'],
            ],
          },
        },
        { p: 'Férias, passo a passo:' },
        {
          passos: [
            'O colaborador alinha a intenção de férias com a liderança imediata.',
            'A solicitação é registrada no Meu RH conforme disponibilidade, respeitando a antecedência interna recomendada.',
            'O gestor avalia a programação da equipe e aprova ou reprova a solicitação.',
            'O Departamento Pessoal valida os requisitos legais e processa o aviso de férias.',
            'O documento é disponibilizado no portal Meu RH.',
            'Após assinatura e validação, o DP solicita o pagamento ao Financeiro.',
            'O pagamento é realizado até 2 dias antes do início do gozo.',
            'O registro é mantido em arquivo para fins legais e auditoria.',
          ],
        },
        { p: 'Jornada e ponto (atualização de novembro/2026): conferir os registros no Meu RH durante a competência de 21 a 20. Horas extras e compensações dependem de autorização, e a quitação do banco de horas segue critérios e janelas semestrais aplicáveis. Comunicar inconsistências ao gestor e ao DP.' },
      ],
    },
    {
      id: 'holerite',
      icone: Wallet,
      resumo: 'Onde achar holerite, espelho de ponto, recibo de férias e informe',
      titulo: 'Holerite, documentos e informe de rendimentos',
      blocos: [
        { p: 'O holerite é o documento oficial da folha e deve ser conferido mensalmente. Contém remuneração, descontos, benefícios e bases de cálculo. Divergências devem ser comunicadas ao DP com a competência e evidências. O espelho de ponto deve ser conferido também no QRPoint.' },
        {
          tabela: {
            cabecalho: ['Documento', 'Onde acessar', 'Quando consultar', 'Uso principal'],
            linhas: [
              ['Holerite', 'Meu RH / Portal RH', 'Mensalmente, após o fechamento', 'Comprovação de renda e conferência da folha.'],
              ['Espelho de ponto', 'Meu RH / Portal RH', 'Durante todo o período de ponto', 'Conferência de jornada.'],
              ['Aviso/recibo de férias', 'Meu RH / assinatura eletrônica', 'Antes do início das férias', 'Registro legal de concessão e pagamento.'],
              ['Informe de rendimentos', 'Canal indicado pelo DP', 'Anualmente', 'Declaração de Imposto de Renda.'],
              ['Recibos e comprovantes', 'Canal oficial do DP', 'Quando aplicável', 'Histórico funcional e financeiro.'],
            ],
          },
        },
        {
          aviso: {
            titulo: 'O holerite não apareceu?',
            texto: 'Verifique se a folha já foi fechada, se o acesso ao portal está correto e se a competência selecionada é a desejada. Persistindo, acione o DP com print/evidência.',
          },
        },
      ],
    },
    {
      id: 'saude',
      icone: HeartPulse,
      resumo: 'Custeio, dependentes, carteirinha, rede e serviços do plano',
      titulo: 'Plano de saúde: Bradesco Saúde',
      blocos: [
        { p: 'O Bradesco Saúde oferece rede e serviços conforme a modalidade contratada. A mensalidade do titular elegível é custeada integralmente pela empresa e há subsídio de 50% para dependentes, conforme política. Inclusões exigem documentos pertinentes ao vínculo; para exclusões voluntárias, solicitar carta de cancelamento ao DP.' },
        {
          tabela: {
            cabecalho: ['Tema', 'Detalhamento'],
            linhas: [
              ['Operadora', 'Bradesco Saúde.'],
              ['Abrangência', 'Nacional, conforme rede e modalidade contratada.'],
              ['Elegibilidade', 'Colaboradores CLT, sócios cotistas, prestadores de serviços e dependentes elegíveis, conforme política e contrato.'],
              ['Dependentes', 'Cônjuge/companheiro(a), filhos e demais dependentes aceitos pelo contrato, mediante comprovação documental.'],
              ['Custeio', 'Mensalidade do titular: 100% custeada pela empresa; dependentes: 50% subsidiados, conforme política e vínculo elegível.'],
              ['Ativação CLT', 'Prazo sujeito ao envio da documentação, elegibilidade, processamento e confirmação da operadora.'],
              ['Ativação sócio cotista', 'Após formalização societária e processamento da operadora.'],
              ['Ativação prestadores de serviço', 'Após emissão da primeira nota fiscal, CNPJ ativo há mais de 30 dias e processamento da operadora.'],
              ['Reajuste', 'Anual, conforme contrato e regras do mercado de saúde suplementar.'],
              ['Coparticipação', 'Pode ocorrer conforme contrato; para o titular, referência interna de participação de até 30%. Novamed: verificar hipóteses de isenção.'],
              ['Carteirinha', 'Digital, no app Bradesco Saúde ou Bradesco Seguros.'],
              ['Reembolso', 'Solicitação digital pelo aplicativo, conforme cobertura e documentação válida.'],
              ['Canais', 'App Bradesco Saúde, app Bradesco Seguros, site, Central e WhatsApp.'],
            ],
          },
        },
        { p: 'Como usar o plano:' },
        {
          passos: [
            'Baixe o aplicativo Bradesco Saúde ou Bradesco Seguros.',
            'Faça o primeiro acesso com CPF e a senha cadastrada.',
            'Acesse a carteirinha digital.',
            'Pesquise a rede credenciada por especialidade, localidade ou prestador.',
            'No atendimento, apresente documento com foto e a carteirinha digital.',
            'Gere o token de segurança quando o prestador solicitar.',
            'Acompanhe extratos, reembolsos, autorizações e coparticipações pelo app.',
          ],
        },
        {
          tabela: {
            cabecalho: ['Serviço do plano', 'O que é', 'Como acessar'],
            linhas: [
              ['Telemedicina', 'Atendimento médico digital, imediato ou agendado.', 'App Bradesco Saúde ou área exclusiva.'],
              ['Psicologia online', 'Acesso facilitado a profissionais de saúde emocional.', 'App ou canais indicados pela Bradesco.'],
              ['Meu Doutor', 'Programa de acompanhamento com médicos selecionados.', 'Área exclusiva ou app.'],
              ['Novamed', 'Clínicas com consultas, exames e atendimento presencial/digital.', 'Agendamento pelo app, área exclusiva ou WhatsApp.'],
              ['Programa TEA', 'Acolhimento e orientação especializada para Transtorno do Espectro Autista.', 'Central Bradesco Saúde.'],
              ['Clube+Saúde', 'Descontos e benefícios em saúde e bem-estar.', 'Portal do benefício.'],
              ['Seguro viagem', 'Coberturas de viagem somente quando previstas na apólice/modalidade contratada e confirmadas antes da viagem.', 'Consultar contrato/app/central.'],
              ['Extrato IR', 'Extrato anual para a declaração de Imposto de Renda.', 'App, site ou área exclusiva.'],
            ],
          },
        },
      ],
    },
    {
      id: 'dental',
      icone: Smile,
      resumo: 'Participação, dependentes e como acessar',
      titulo: 'Plano odontológico: Bradesco Dental',
      blocos: [
        { p: 'No Bradesco Dental, a participação informada é de 30% para o titular e 70% para dependentes, sujeita à confirmação da política e do contrato. Inclusões e exclusões devem ser solicitadas ao DP com documentação de suporte.' },
        {
          tabela: {
            cabecalho: ['Tema', 'Detalhamento'],
            linhas: [
              ['Operadora', 'Bradesco Dental.'],
              ['Abrangência', 'Nacional, conforme rede credenciada.'],
              ['Elegibilidade', 'Titular e dependentes elegíveis.'],
              ['Dependentes', 'Conforme regras da operadora e documentação comprobatória.'],
              ['Acesso', 'Aplicativo Bradesco Seguros ou canais digitais disponíveis.'],
              ['Reajuste', 'Anual, conforme contrato e política vigente.'],
              ['Custeio', 'Titular: 30% de participação; dependentes: 70%, conforme política vigente e confirmação contratual.'],
            ],
          },
        },
      ],
    },
    {
      id: 'bem-estar',
      icone: Dumbbell,
      resumo: 'Academias e saúde emocional: como fazer o cadastro',
      titulo: 'Bem-estar: Wellhub e Wellz',
      blocos: [
        { p: 'Wellhub (bem-estar físico): em novembro/2025, a PHD comunicou a liberação de acesso ao Wellhub. O benefício conecta pessoas elegíveis a academias, estúdios, aulas e aplicativos de bem-estar; planos pagos e inclusão de dependentes seguem as regras da plataforma.' },
        {
          lista: [
            'Baixe o app Wellhub na loja do celular e selecione cadastro ou primeiro acesso.',
            'Informe o e-mail corporativo, localize a empresa PHD Engenharia e siga a validação apresentada no aplicativo.',
            'Escolha o plano disponível e conclua o cadastro de senha e dados pessoais.',
            'Dependentes, mensalidades e modalidades dependem das condições mostradas no aplicativo.',
          ],
        },
        { p: 'Wellz (saúde emocional): em novembro/2025, a PHD comunicou a liberação de acesso ao Wellz, plataforma de saúde emocional e psicoterapia digital. Serviços e sessões seguem a elegibilidade e as condições disponibilizadas no cadastro.' },
        {
          lista: [
            'Baixe o aplicativo ou acesse a plataforma oficial Wellz.',
            'Cadastre-se com o e-mail corporativo e siga a verificação solicitada.',
            'Crie a senha de acesso e consulte os serviços e sessões disponíveis.',
            'Em caso de dificuldade no cadastro, informe ao DP o e-mail utilizado e a mensagem de erro.',
          ],
        },
      ],
    },
    {
      id: 'previdencia',
      icone: PiggyBank,
      resumo: 'Contribuição, matching, vesting e PGBL ou VGBL',
      titulo: 'Previdência privada',
      blocos: [
        { p: 'A previdência privada PHD é administrada pela Mio Vinci Partners. Para CLT, a referência de contribuição é de até 3% do salário; para sócios, de 3% a 6%, conforme política. Matching, vesting, adesão e resgate dependem do regulamento e da elegibilidade.' },
        {
          tabela: {
            cabecalho: ['Tema', 'Regra / informação'],
            linhas: [
              ['Administradora', 'Mio Vinci Partners.'],
              ['Objetivo', 'Formação de reserva financeira para futuro, aposentadoria e projetos pessoais.'],
              ['CLT', 'Contribuição de até 3% do salário.'],
              ['Sócio cotista', 'Contribuição de 3% a 6%, conforme enquadramento societário e regulamento do plano.'],
              ['Prestadores de serviço', 'Contribuição de 3% a 6%, conforme enquadramento societário e regulamento do plano.'],
              ['Matching', 'A empresa contribui com o mesmo percentual escolhido, conforme política vigente.'],
              ['Adesão', 'No processo admissional ou conforme a janela operacional (dia 14 do mês vigente).'],
              ['Acompanhamento', 'Aplicativo/plataforma Mio Vinci Partners.'],
              ['Pausa', 'O participante pode pausar as contribuições, mantendo o plano ativo.'],
              ['Cancelamento', 'Pode exigir resgate total e observância de carência/regras da administradora.'],
            ],
          },
        },
        {
          tabela: {
            cabecalho: ['Vesting: tempo de plano', 'Saldo da empresa liberado'],
            linhas: [
              ['Menos de 2 anos', '0%'],
              ['2 anos completos', '35%'],
              ['3 anos completos', '50%'],
              ['4 anos completos', '60%'],
              ['5 anos completos', '70%'],
              ['6 anos completos', '85%'],
              ['7 anos completos', '100%'],
            ],
          },
        },
        {
          tabela: {
            cabecalho: ['Plano', 'Indicação geral', 'Tratamento tributário'],
            linhas: [
              ['PGBL', 'Para quem faz a declaração completa do IR e busca dedução fiscal.', 'Permite deduzir até 12% da renda bruta anual tributável; o IR incide sobre o valor total no resgate.'],
              ['VGBL', 'Para declaração simplificada, isentos ou quem já usa o limite do PGBL.', 'O IR incide apenas sobre os rendimentos no resgate.'],
            ],
          },
        },
        {
          aviso: {
            titulo: 'Importante',
            texto: 'Decisões sobre regime tributário, valor de contribuição e resgate devem considerar o perfil financeiro de cada participante. Quando necessário, procure orientação especializada.',
          },
        },
      ],
    },
    {
      id: 'beneficios',
      icone: Utensils,
      resumo: 'iFood, vale-transporte, Onhappy, Movida, seguro de vida e ajuda de custo',
      titulo: 'Alimentação, transporte e parcerias',
      blocos: [
        { p: 'iFood Benefícios (alimentação e refeição):' },
        {
          tabela: {
            cabecalho: ['Tema', 'Detalhamento'],
            linhas: [
              ['Plataforma', 'iFood Benefícios.'],
              ['Uso', 'Alimentação, refeição e mobilidade quando concedidas e habilitadas, conforme elegibilidade.'],
              ['Crédito', 'Em regra, no primeiro dia útil do mês, conforme calendário informado pelo DP.'],
              ['CLT', 'CCT 2026/2027: referência de R$ 47,00 por dia elegível, com parâmetro operacional de 22 dias, conforme política e aplicação da norma coletiva.'],
              ['Sócio cotista (sede)', 'Valor mensal e elegibilidade conforme política própria, sem equiparação automática ao regime CLT.'],
              ['Prestadores de serviço (sede)', 'Valor mensal e elegibilidade conforme política própria, sem equiparação automática ao regime CLT.'],
              ['Acesso', 'Aplicativo iFood Benefícios, login com CPF e ativação do cartão virtual/físico.'],
            ],
          },
        },
        { p: 'Vale-transporte: concedido aos empregados elegíveis conforme legislação, deslocamento efetivo e regras internas. A modalidade mobilidade do iFood pode ter condições próprias e não substitui automaticamente o benefício legal.' },
        {
          lista: [
            'Concessão e crédito conforme calendário operacional divulgado pelo DP.',
            'Desconto conforme o limite legal aplicável.',
            'Alterações devem ser solicitadas dentro do calendário operacional.',
          ],
        },
        { p: 'Onhappy (clube de viagens): clube corporativo com condições especiais, descontos, campanhas e suporte ao usuário.' },
        {
          lista: [
            'Convite enviado após a admissão, conforme liberação do DP.',
            'Primeiro acesso pela plataforma Onhappy.',
            'Suporte 24 horas por dia, 7 dias por semana.',
            'Benefícios podem incluir bônus, cashback e condições promocionais.',
          ],
        },
        { p: 'Movida (locação de veículos): a PHD é parceira da Movida, com descontos exclusivos e condições especiais em locações.' },
        {
          lista: [
            'Acesse colaborador.movida.com.br/PhdEng com o código de acesso 4acd09bf2f.',
            'Dica: quanto maior a antecedência da reserva, maiores as chances de tarifa promocional.',
            'Suporte Movida: 0800 606 8686 · atendimento@movida.com.br',
          ],
        },
        { links: [['Portal do colaborador Movida', 'https://colaborador.movida.com.br/PhdEng']] },
        { p: 'Seguro de vida: proteção conforme a apólice vigente e a elegibilidade, sem custo ao colaborador quando previsto no contrato. O seguro viagem é distinto e depende de cobertura específica confirmada previamente.' },
        {
          lista: [
            'Coberturas conforme contrato da seguradora.',
            'Pode incluir morte, invalidez, assistência funeral e outras coberturas previstas.',
            'Em caso de dúvida, consulte o DP sobre a apólice vigente.',
          ],
        },
        { p: 'Ajuda de custo e transferências: hospedagem, alimentação, transporte e passagens dependem de autorização e política específica. O adicional de transferência exige análise das circunstâncias e validação jurídica, sem incidência automática em todo deslocamento. Veja também o guia "Ajuda de Custo" nesta página.' },
      ],
    },
    {
      id: 'pj',
      icone: FileSignature,
      resumo: 'Medição, autorização e quando emitir a nota fiscal',
      titulo: 'Prestadores PJ: termo de medição e faturamento',
      blocos: [
        { p: 'O Termo de Medição e Autorização de Faturamento valida os serviços prestados e autoriza a emissão da nota fiscal. O fechamento de prestadores PJ passou a contar com fluxo digital no HUB PHD, conforme disponibilização e orientações operacionais. Vale para o regime contratual PJ, sem equiparação às regras de emprego CLT.' },
        {
          tabela: {
            cabecalho: ['Etapa', 'Descrição'],
            linhas: [
              ['1. Medição', 'Validação da prestação de serviços e dos valores da competência no fluxo do HUB PHD.'],
              ['2. Conferência', 'Checagem de CNPJ, centro de custo, retenções, dados e valores.'],
              ['3. Autorização', 'Liberação formal do termo pela área responsável; consultar o status no canal disponibilizado.'],
              ['4. Emissão da NF', 'O prestador emite a NF somente após a autorização.'],
              ['5. Envio documental', 'NF e documentos necessários são enviados pelo canal definido.'],
              ['6. Programação financeira', 'O Financeiro programa o pagamento conforme calendário.'],
              ['7. Pagamento', 'Pagamento realizado conforme prazo e validações.'],
            ],
          },
        },
        {
          aviso: {
            tipo: 'alerta',
            titulo: 'Regra essencial',
            texto: 'Não emitir nota fiscal antes da liberação formal do termo. Em caso de divergência, o prestador deve interromper a emissão, comunicar o DP/área responsável e aguardar a correção.',
          },
        },
      ],
    },
    {
      id: 'canais',
      icone: Phone,
      resumo: 'Contatos do DP, da PHD, do Bradesco Saúde e da Onhappy',
      titulo: 'Canais oficiais',
      blocos: [
        {
          tabela: {
            cabecalho: ['Tema', 'Canal'],
            linhas: [
              ['Departamento Pessoal', 'washington.maciel@phdengenharia.eng.br · (31) 99528-3548'],
              ['PHD Engenharia', '(31) 3201-2981 · Av. Raja Gabáglia, 4343, 5º andar, Santa Lúcia, Belo Horizonte'],
              ['Bradesco Saúde: capitais e regiões metropolitanas', '4004-2700'],
              ['Bradesco Saúde: demais localidades', '0800 701 2700'],
              ['Bradesco Saúde: WhatsApp', '(21) 4004-2702'],
              ['Onhappy', '(31) 3181-0456 · atendimento@onhappy.com.br'],
            ],
          },
        },
        { p: 'Conte com o Departamento Pessoal e Benefícios para orientações e suporte.' },
      ],
    },
  ],
};

const AJUDA_CUSTO = {
  id: 'ajuda-custo',
  titulo: 'Ajuda de Custo',
  nomeDoc: 'Gestão de Ajuda de Custo',
  descricao:
    'Como funciona a gestão mensal da Ajuda de Custo no Portal PHD, da solicitação do gestor ao arquivo de pagamento. '
    + 'Vale para a PHD Engenharia e a PHD Assessoria.',
  versao: 'Documento de requisitos funcionais · versão 2.0 · 13/11/2026',
  populares: ['quem pede', 'todo mês', 'proporcional', 'fora do prazo', 'e-mail'],
  secoes: [
    {
      id: 'resumo',
      icone: Zap,
      resumo: 'Quem pede, se precisa repetir todo mês e quando chega o aviso',
      titulo: 'Em resumo',
      blocos: [
        {
          aviso: {
            titulo: 'Diretriz central',
            texto: 'A solicitação é aberta pelo gestor no módulo já existente. Após a aprovação final, ela entra automaticamente na Gestão de Ajuda de Custo; o DP valida os valores da competência, encaminha ao gestor para a aprovação mensal e, somente depois, prepara os arquivos de pagamento.',
          },
        },
        { p: 'O objetivo é uma gestão mensal integrada das concessões de Ajuda de Custo, substituindo a alimentação manual das planilhas, com histórico, conferência por competência, aprovação mensal por gestor, geração dos arquivos iFood e TXT TOTVS RM Fluxus e comunicação de provisionamento.' },
        { p: 'O módulo atende às duas empresas, com segregação por coligada. A aprovação inicial da solicitação permanece no fluxo já existente do Portal PHD. A importação do TXT no Fluxus é feita manualmente pelo DP.' },
        {
          tabela: {
            cabecalho: ['Termo', 'O que quer dizer'],
            linhas: [
              ['Competência', 'O mês a que o valor se refere (ex.: 12/2026).'],
              ['Concessão', 'A ajuda de custo aprovada para alguém, que vale até o fim da vigência.'],
              ['Coligada', 'A empresa do grupo: PHD Engenharia ou PHD Assessoria. Cada uma tem os seus lotes.'],
              ['Provisionamento', 'O DP confirma o valor e programa a data de pagamento.'],
              ['Lote', 'O conjunto de pagamentos gerado em arquivo (iFood ou TOTVS RM Fluxus).'],
            ],
          },
        },
        {
          faq: [
            ['Quem pode pedir ajuda de custo?', 'Somente gestores ou usuários expressamente autorizados abrem a solicitação; o colaborador é o beneficiário. O colaborador não pode abrir nem aprovar a própria ajuda.'],
            ['Preciso pedir de novo todo mês?', 'Não. A concessão fica ativa até o fim da vigência ou até uma alteração/cancelamento aprovado.'],
            ['O primeiro mês é proporcional?', 'Quando houver proporcionalidade inicial, o gestor informa separadamente o valor da primeira competência e o valor integral recorrente.'],
            ['Um valor pontual se repete?', 'Não. Lançamentos pontuais e retroativos não se repetem automaticamente.'],
            ['Quando chega o e-mail de pagamento?', 'Só depois que o DP confirma o provisionamento e define a data prevista. O e-mail informa competência, valor e previsão, sem afirmar que o crédito já ocorreu.'],
            ['Perdi o prazo do mês. E agora?', 'O pedido fora do prazo é analisado individualmente. Se aprovado ainda dentro do mês e houver viabilidade, entra na mesma competência; senão, vai para um lote complementar.'],
          ],
        },
      ],
    },
    {
      id: 'fluxo',
      icone: Workflow,
      resumo: 'As 8 etapas, da solicitação do gestor ao pagamento',
      titulo: 'Fluxo, etapa por etapa',
      blocos: [
        {
          tabela: {
            cabecalho: ['Etapa', 'Responsável', 'Condição / resultado'],
            linhas: [
              ['1. Solicitar', 'Gestor autorizado', 'Registra beneficiário, empresa, obra, período, valores e justificativas.'],
              ['2. Aprovar', 'Alçadas existentes', 'Somente a aprovação final autoriza a integração automática.'],
              ['3. Consolidar o mês', 'Sistema', 'Concessões vigentes, novas aprovações, alterações e cancelamentos.'],
              ['4. Conferir e ajustar', 'DP', 'Valida cadastro, composição financeira e divergências; edita valores quando necessário, com justificativa e registro.'],
              ['5. Aprovar mensalmente', 'Gestor', 'Confirma os valores validados pelo DP ou devolve divergências; valores editados exigem reconferência.'],
              ['6. Preparar lotes', 'DP', 'Somente registros aprovados no mês e elegíveis.'],
              ['7. Exportar', 'Sistema / DP', 'Geração do iFood e do TXT Fluxus, separada por coligada e tipo de lote.'],
              ['8. Provisionar e comunicar', 'DP / Sistema', 'Confirma a previsão de pagamento e envia e-mail ao gestor e ao beneficiário.'],
            ],
          },
        },
      ],
    },
    {
      id: 'vigencia',
      icone: CalendarRange,
      resumo: 'Vigência, valor proporcional e lançamentos pontuais',
      titulo: 'Solicitação e vigência',
      blocos: [
        {
          lista: [
            'Somente gestores ou usuários expressamente autorizados abrem solicitações; o colaborador é o beneficiário.',
            'A requisição aprovada é integrada sem redigitação e mantém a referência ao número original, solicitante, aprovadores e datas.',
            'Concessões permanecem ativas até o fim da vigência ou até alteração/cancelamento aprovado; não é necessário solicitar novamente todo mês.',
            'Quando existir proporcionalidade inicial, o gestor informa separadamente o valor da primeira competência e o valor integral recorrente.',
            'Lançamentos pontuais e retroativos não se repetem automaticamente; alterações preservam as versões anteriores.',
          ],
        },
      ],
    },
    {
      id: 'aprovacao-mensal',
      icone: UserCheck,
      resumo: 'O gestor confirma os valores do mês ou devolve',
      titulo: 'Aprovação mensal pelo gestor',
      blocos: [
        {
          lista: [
            'O DP primeiro valida e envia a relação de beneficiários por gestor; antes disso, a aprovação mensal fica bloqueada.',
            'Cada gestor confirma a competência ou devolve divergências por beneficiário, com justificativa.',
            'O DP trata os itens devolvidos e reenvia apenas os registros afetados.',
            'Ficam registrados usuário, data/hora, competência, versão e valores exatos aprovados. A aprovação não é herdada do mês anterior.',
          ],
        },
      ],
    },
    {
      id: 'prazos',
      icone: AlarmClock,
      resumo: 'Janela do mês, alertas D-7, D-3, D-1 e pedido fora do prazo',
      titulo: 'Prazos, alertas e pedidos fora do prazo',
      blocos: [
        { p: 'O DP configura, para cada competência, a data de abertura e a data-limite para novas solicitações, alterações e cancelamentos. As concessões já vigentes não exigem novo pedido mensal. O prazo final é parametrizado e aprovado pela área responsável.' },
        {
          tabela: {
            cabecalho: ['Evento', 'O que acontece'],
            linhas: [
              ['Abertura do período', 'Os gestores são avisados da janela de solicitação e do prazo final configurado.'],
              ['Alertas preventivos', 'Réguas configuráveis, sugeridas em D-7, D-3 e D-1.'],
              ['Encerramento da janela', 'O prazo encerrado é destacado; novas solicitações entram na trilha de análise excepcional.'],
              ['Exceção', 'Registra justificativa e decisão/autorização; permite o processamento no mesmo mês, se viável.'],
              ['Monitoramento do DP', 'Painel de envios, destinatários, tentativas, falhas, gestores pendentes e histórico de alertas.'],
              ['Mudança no prazo', 'Somente perfil autorizado altera o prazo, com motivo, usuário e data/hora; os alertas futuros são recalculados.'],
            ],
          },
        },
        {
          aviso: {
            tipo: 'alerta',
            titulo: 'Alerta de prazo não é aprovação',
            texto: 'Os alertas de prazo vão para os gestores e não representam aprovação nem provisionamento. O e-mail de provisionamento só sai depois da confirmação do DP e da programação de pagamento.',
          },
        },
        { p: 'Pedidos fora do prazo são analisados individualmente. Se aprovados ainda dentro do mês e houver viabilidade de processamento, podem entrar na mesma competência. Depois da janela regular, geram lotes complementares independentes, com seleção livre dos lançamentos elegíveis e registro da aprovação excepcional.' },
      ],
    },
    {
      id: 'notificacoes',
      icone: Mail,
      resumo: 'Quando o e-mail de pagamento sai e o que ele diz',
      titulo: 'Avisos por e-mail e segurança',
      blocos: [
        { p: 'Depois da confirmação do provisionamento e da definição da data prevista de pagamento, o portal avisa o gestor e o beneficiário por e-mail, com competência, valor e previsão, sem afirmar que o crédito já ocorreu. Se a data mudar, a comunicação é atualizada e o histórico de envio é mantido.' },
        { p: 'Valem perfis de acesso, segregação por empresa, registro de operações e controle de reabertura de competências. O sistema não permite edição livre de lotes já importados nem pagamento em duplicidade.' },
      ],
    },
    {
      id: 'competencia',
      grupo: 'Para o DP',
      icone: Layers,
      resumo: 'O que entra em cada mês e o histórico das planilhas',
      titulo: 'Competência mensal e histórico',
      blocos: [
        {
          lista: [
            'A competência (ex.: 12/2026) segue a estrutura da planilha: identificação, vínculo, obra, gestor, ajuda PHD/projeto, alimentação, mobilidade, moradia, complementos, retroativos, total e status.',
            'As concessões vigentes e as solicitações com aprovação final entram sozinhas, mantendo a data e a origem de cada valor.',
            'O histórico das planilhas de 2026 é migrado só para referência, comparação e auditoria: registros históricos não viram pagamentos pendentes.',
            'Cada competência tem aprovações próprias; fechar um mês não altera os meses anteriores.',
          ],
        },
      ],
    },
    {
      id: 'conferencia',
      grupo: 'Para o DP',
      icone: ClipboardCheck,
      resumo: 'Quem pode ajustar valores e o que fica registrado',
      titulo: 'Conferência do DP e edição de valores',
      blocos: [
        { p: 'Os valores da conferência mensal são editáveis somente pelo DP ou por perfil autorizado, quando houver divergência entre a requisição, as concessões e a consolidação. A correção é feita na gestão da competência, com trilha de auditoria, e não altera a solicitação original já aprovada.' },
        {
          tabela: {
            cabecalho: ['Controle', 'Regra'],
            linhas: [
              ['Permissão', 'Somente o DP autorizado ajusta valores; gestores podem devolver divergências, mas não editar o valor liberado.'],
              ['Justificativa', 'Obrigatória ao salvar a alteração: motivo e, quando aplicável, documento/requisição de suporte.'],
              ['Auditoria', 'Preserva valor anterior, novo valor, campo, usuário, data/hora, competência e versão.'],
              ['Validação', 'Recalcula totais, compara com o valor aprovado originalmente e sinaliza alterações relevantes.'],
              ['Aprovação mensal', 'Ajuste feito depois do envio ou da aprovação do gestor invalida a aprovação dos itens afetados, que voltam para nova validação do DP e novo envio ao gestor.'],
              ['Lote financeiro', 'Itens em lote gerado/importado não são sobrescritos; usa-se ajuste complementar controlado.'],
              ['Origem e autorização', 'Diferença que represente nova concessão ou mudança de condição segue a alçada adequada, não apenas uma edição administrativa.'],
            ],
          },
        },
      ],
    },
    {
      id: 'pagamento',
      grupo: 'Para o DP',
      icone: FileSpreadsheet,
      resumo: 'Arquivos iFood e TXT Fluxus, lotes e importação',
      titulo: 'Arquivos de pagamento e lotes',
      blocos: [
        {
          lista: [
            'Gera o arquivo iFood quando aplicável, conforme layout validado, e o TXT no padrão usado pelo RM Fluxus (registros L/U).',
            'Permite seleção individual, múltipla ou de itens filtrados; separa por coligada e gera lotes REGULAR, COMPLEMENTAR ou AJUSTE.',
            'Confere antes competência, beneficiário, classificação, valores e totais; bloqueia itens não aprovados, reservados em outro lote ou já importados.',
            'Controla arquivo, versão, identificador, usuário, data, itens e estado de importação; reprocessa só itens rejeitados ou ajustes autorizados.',
            'A importação no TOTVS RM Fluxus continua manual, pelo DP: exportar o arquivo não é o mesmo que confirmar a importação.',
          ],
        },
      ],
    },
  ],
};

export const GUIAS_DUVIDAS = [EXPERIENCE, AJUDA_CUSTO];

// Contato do DP para quem não achou a resposta (o mesmo dos Canais oficiais).
export const CONTATO_DP = {
  email: 'washington.maciel@phdengenharia.eng.br',
};

// ---------------------------------------------------------------------------
// Busca. A pessoa digita a pergunta do jeito que fala ("como incluo
// dependente?"), então: palavras de ligação saem, cada palavra vale pelo
// começo (inclu → incluir, inclusão) e alguns sinônimos do dia a dia contam.

const PALAVRAS_VAZIAS = new Set(('a o as os um uma de da do das dos em no na nos nas para pra por com sem e ou '
  + 'que qual quais quando onde como meu minha meus minhas seu sua eu posso pode preciso tenho ter fazer faco '
  + 'se sobre e ja ao aos é').split(' '));

const SINONIMOS = {
  contracheque: ['holerite'],
  salario: ['salari', 'pagamento'],
  convenio: ['saude', 'bradesco'],
  plano: ['plano', 'bradesco'],
  odonto: ['dental'],
  dentista: ['dental'],
  academia: ['wellhub'],
  psicologo: ['psicolog', 'wellz'],
  terapia: ['psicoterapia', 'wellz'],
  aposentadoria: ['previdencia'],
  vr: ['refeicao', 'ifood'],
  va: ['alimentacao', 'ifood'],
  vt: ['vale-transporte'],
  nota: ['nota', 'nf'],
  pj: ['pj', 'prestador'],
  telefone: ['canais', 'contato'],
  contato: ['canais', 'contato'],
};

// Começo da palavra: o bastante para "dependente" achar "dependentes" e
// "incluo" achar "incluir"/"inclusões", sem virar qualquer coisa.
const raiz = (p) => (p.length > 5 ? p.slice(0, 5) : p);

/** Termos da busca: para cada palavra, as formas que valem como achado. */
export function termosDaBusca(busca) {
  return normalizar(busca)
    .replace(/[?!.,;:()"“”]/g, ' ')
    .split(/\s+/)
    .filter((p) => p && !PALAVRAS_VAZIAS.has(p))
    .map((p) => [raiz(p), ...(SINONIMOS[p] || []).map(raiz)]);
}

const casaTermos = (texto, termos) => {
  const alvo = normalizar(texto);
  return termos.every((formas) => formas.some((f) => alvo.includes(f)));
};

// Texto pesquisável de uma seção: título, resumo e tudo o que está nos blocos.
export function textoDaSecao(secao) {
  const partes = [secao.titulo, secao.resumo];
  (secao.blocos || []).forEach((b) => {
    if (b.p) partes.push(b.p);
    if (b.tabela) partes.push(...b.tabela.cabecalho, ...b.tabela.linhas.flat());
    if (b.passos) partes.push(...b.passos);
    if (b.lista) partes.push(...b.lista);
    if (b.aviso) partes.push(b.aviso.titulo, b.aviso.texto);
    if (b.faq) partes.push(...b.faq.flat());
    if (b.links) partes.push(...b.links.map(([r]) => r));
  });
  return partes.filter(Boolean).join(' ');
}

export function secaoCasa(secao, busca) {
  const termos = termosDaBusca(busca);
  if (termos.length === 0) return true;
  return casaTermos(textoDaSecao(secao), termos);
}

/**
 * Respostas soltas: cada pergunta do FAQ, linha de tabela ou item de lista que
 * casa com a busca, com a seção de onde saiu. É o que a pessoa lê primeiro,
 * antes de abrir a seção inteira.
 */
export function respostasDaBusca(guia, busca, max = 8) {
  const termos = termosDaBusca(busca);
  if (termos.length === 0) return [];
  const achadas = [];
  guia.secoes.forEach((s) => {
    (s.blocos || []).forEach((b) => {
      const itens = [];
      if (b.faq) b.faq.forEach(([q, a]) => itens.push({ titulo: q, texto: a }));
      if (b.tabela) {
        b.tabela.linhas.forEach((l) => itens.push({ titulo: l[0], texto: l.slice(1).join(' · ') }));
      }
      if (b.lista) b.lista.forEach((t) => itens.push({ titulo: null, texto: t }));
      if (b.passos) b.passos.forEach((t) => itens.push({ titulo: null, texto: t }));
      itens.forEach((it) => {
        if (casaTermos(`${it.titulo || ''} ${it.texto}`, termos)) achadas.push({ ...it, secao: s });
      });
    });
  });
  // Pergunta do FAQ que casa no título vem antes: é a resposta mais direta.
  const nota = (r) => (r.titulo && casaTermos(r.titulo, termos) ? 0 : 1);
  return achadas.sort((a, b) => nota(a) - nota(b)).slice(0, max);
}

/**
 * Quebra o texto em trechos, marcando os que casam com a busca, para a tela
 * destacar com <mark>. A comparação é sem acento, mas o trecho devolvido é o
 * original.
 */
export function trechosDestacados(texto, busca) {
  const formas = termosDaBusca(busca).flat().filter((f) => f.length >= 2);
  if (!texto || formas.length === 0) return [{ t: texto, m: false }];
  // Um caractere normalizado por caractere original, para os índices baterem.
  const norm = Array.from(texto, (c) => {
    const n = normalizar(c);
    return n.length === 1 ? n : c.toLowerCase().slice(0, 1) || ' ';
  }).join('');
  const chars = Array.from(texto);
  const marca = new Array(chars.length).fill(false);
  formas.forEach((f) => {
    let i = norm.indexOf(f);
    while (i !== -1) {
      for (let k = i; k < i + f.length; k += 1) marca[k] = true;
      i = norm.indexOf(f, i + f.length);
    }
  });
  const trechos = [];
  chars.forEach((c, i) => {
    const ultimo = trechos[trechos.length - 1];
    if (ultimo && ultimo.m === marca[i]) ultimo.t += c;
    else trechos.push({ t: c, m: marca[i] });
  });
  return trechos;
}
