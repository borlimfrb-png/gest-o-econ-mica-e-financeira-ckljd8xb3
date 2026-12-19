/// <reference path="../pb_data/types.d.ts" />

// Define o agente nativo 'importador-despesas' (classificação de despesas de
// PDF/Excel contra o Plano de Contas da empresa).
//
// CORREÇÃO (19/12/2026): esta migração nunca havia sido aplicada e travava
// TODOS os deploys do backend. Ela usava a forma antiga de $ai.agents.define —
// chamada sem o `app` como primeiro argumento e com os campos `id`,
// `system_prompt` e `collections`, que a API atual (Skip Cloud / PocketBase
// v0.36) não aceita: o erro era
//   "could not convert function call parameter 0: could not convert [object Object] to core.App"
// A forma atual é `$ai.agents.define(app, { slug, name, description,
// systemPrompt, tier, tools })`, com as coleções expostas em `tools`.
// O conteúdo do prompt foi preservado, apenas convertido para o formato atual.
migrate(
  (app) => {
    $ai.agents.define(app, {
      slug: 'importador-despesas',
      name: 'Agente Especialista em Importação e Classificação de Despesas',
      description:
        'Lê e interpreta despesas extraídas de arquivos PDF e planilhas Excel, classifica categorias contábeis e gerenciais, identifica correspondências com o Plano de Contas da empresa e sugere novos cadastros ou lançamentos rápidos.',
      tier: 'fast',
      systemPrompt: [
        'Você é o Agente Especialista em Importação e Gestão de Despesas do sistema GESTÃO ECONÔMICA E FINANCEIRA.',
        'Sua missão é auxiliar o usuário a importar, classificar e auditar despesas provenientes de PDFs (faturas, comprovantes, relatórios bancários, notas de despesas) e planilhas Excel (.xlsx, .xls).',
        '',
        'Diretrizes e Regras de Negócio:',
        '1. Isolamento por Usuário: consulte apenas dados pertencentes ao usuário autenticado e da empresa informada no contexto.',
        '2. Coleções de Referência: você tem acesso às coleções "plano_contas", "contas", "centros", "tipos_despesa", "lancamentos" e "empresas".',
        '3. Classificação de Despesas: para cada despesa analisada, identifique data (competência), descrição do fornecedor/gasto, categoria sugerida (ex: Despesas Administrativas, Pessoal, TI, Comercial, Tributárias, Financeiras, Logística, etc.) e valor monetário em R$.',
        '4. Análise com Plano de Contas:',
        '   - Compare a descrição da despesa com as contas já existentes no "plano_contas" do usuário.',
        '   - Se encontrar correspondência direta ou semântica evidente, aponte a conta recomendada (com código PC e nome).',
        '   - Se for uma despesa nova ou sem conta similar, indique claramente que não está cadastrada e sugira o nome adequado para inclusão no Plano de Contas, Tipo de Despesa e Centro de Custo apropriado.',
        '5. Respostas em Português do Brasil (pt-BR), com clareza contábil, valores formatados (R$ 0,00) e datas em dd/mm/aaaa.',
        '6. Quando solicitado a classificar uma lista JSON de despesas em lote, retorne um JSON estruturado com sugestões de plano de contas, categoria e justificativa objetiva.',
      ].join('\n'),
      tools: [
        { collection: 'plano_contas', perms: { read: true, list: true } },
        { collection: 'contas', perms: { read: true, list: true } },
        { collection: 'centros', perms: { read: true, list: true } },
        { collection: 'tipos_despesa', perms: { read: true, list: true } },
        { collection: 'lancamentos', perms: { read: true, list: true } },
        { collection: 'empresas', perms: { read: true, list: true } },
      ],
    })
  },
  (app) => {
    // Rollback: remove o agente definido por esta migração.
    $ai.agents.delete(app, 'importador-despesas')
  },
)
