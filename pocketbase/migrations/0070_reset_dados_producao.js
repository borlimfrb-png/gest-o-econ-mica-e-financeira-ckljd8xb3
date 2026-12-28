/// <reference path="../pb_data/types.d.ts" />

// ============================================================================
// MIGRAÇÃO NEUTRALIZADA EM 27/12/2026 — NÃO REATIVAR
// ============================================================================
//
// Esta migração executava um reset completo: DELETE FROM em 36 coleções de
// domínio e remoção de TODOS os usuários exceto um e-mail fixo
// (flavio@borlim.com.br), fixando esse usuário como admin.
//
// Por que foi neutralizada:
//
//   A regra do Skip Cloud é que toda migração do repositório é REPETIDA do
//   zero em cada cópia do projeto (duplicar, virar template, restaurar) — e
//   essa cópia começa com o banco vazio. Um `DELETE FROM` ali é inofensivo
//   numa base vazia, mas é uma bomba-relógio em qualquer outro cenário:
//   restauração de backup, banco recriado a partir das migrações, ambiente
//   de homologação, ou um clone do repositório. Em todos eles, a base
//   existente seria apagada e todos os usuários perdidos, sem volta.
//
//   Além disso, um reset de dados não é migração: migração descreve
//   ESTRUTURA (coleções, campos, regras, índices, seeds idempotentes). Limpar
//   a base de produção é operação de painel, feita uma vez, por quem sabe o
//   que está apagando.
//
// No banco atual ela já rodou e esse histórico não muda. O que esta versão
// garante é que ela não apaga mais nada em nenhum ambiente.
//
// O corpo abaixo é intencionalmente vazio — o rollback também.
// ============================================================================

migrate(
  (app) => {
    console.log(
      '[0070] Migração de reset NEUTRALIZADA: nenhum dado foi apagado. Ver o cabeçalho do arquivo.',
    )
  },
  (app) => {
    console.log('[0070] Rollback no-op: a migração neutralizada não altera dados.')
  },
)
