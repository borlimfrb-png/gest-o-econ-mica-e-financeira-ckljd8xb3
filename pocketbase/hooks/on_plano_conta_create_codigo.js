// Gera automaticamente o código sequencial por usuário (PC-001, PC-002, ...)
// ao criar um novo item do plano de contas. O código nunca muda após criado e
// não recicla códigos de itens excluídos. Mesmo padrão dos hooks de contas,
// centros e tipos de despesa.
//
// Correção do limite textual: códigos zero-padded (PC-001..PC-999) ordenam
// igual por texto e por número, mas acima de 999 a ordenação textual quebra
// (PC-999 > PC-1000 como texto) e um novo cadastro poderia duplicar código.
// Além da consulta textual (que cobre até PC-999), fazemos 3 sondas pontuais
// por faixa de largura — dentro de cada faixa (PC-1000..PC-9999,
// PC-10000..PC-99999, PC-100000..PC-999999) a comparação textual coincide com
// a numérica, então um limite 1 já traz o maior real da faixa. São no máximo
// 4 consultas de limite 1 — nada de carregar todos os registros.
onRecordCreate((e) => {
  const record = e.record

  let userId = record.getString('user')
  if (!userId) {
    return e.next()
  }

  const empresaId = record.getString('empresa')

  let maxN = 0
  const considerar = (codigo) => {
    if (codigo && codigo.indexOf('PC-') === 0) {
      const num = parseInt(codigo.slice(3), 10)
      if (!isNaN(num) && num > maxN) maxN = num
    }
  }

  // Parâmetros compartilhados das consultas (o vínculo é por user, e por
  // empresa quando o item do plano pertence a uma empresa específica).
  let params = { uid: userId }
  let filtroUsuario = 'user = {:uid}'
  if (empresaId) {
    filtroUsuario = 'user = {:uid} && empresa = {:empresaId}'
    params = { uid: userId, empresaId: empresaId }
  }

  // 1) Consulta textual existente: pega só o maior código (ordenado por texto,
  //    limit 1). Cobre corretamente a faixa zero-padded até PC-999.
  try {
    const maiores = $app.findRecordsByFilter(
      'plano_contas',
      filtroUsuario + ' && codigo ~ "PC-"',
      '-codigo',
      1,
      0,
      params,
    )
    for (const r of maiores) {
      considerar(r.getString('codigo'))
    }
  } catch (_) {}

  // 2) Sondas por faixa de largura (4, 5 e 6 dígitos). Cada chamada tem filtro
  //    string literal com parâmetros na própria chamada — nada montado em loop.
  try {
    const faixa4 = $app.findRecordsByFilter(
      'plano_contas',
      filtroUsuario + ' && codigo >= {:ini} && codigo <= {:fim}',
      '-codigo',
      1,
      0,
      { uid: params.uid, empresaId: params.empresaId, ini: 'PC-1000', fim: 'PC-9999' },
    )
    for (const r of faixa4) {
      considerar(r.getString('codigo'))
    }
  } catch (_) {}

  try {
    const faixa5 = $app.findRecordsByFilter(
      'plano_contas',
      filtroUsuario + ' && codigo >= {:ini} && codigo <= {:fim}',
      '-codigo',
      1,
      0,
      { uid: params.uid, empresaId: params.empresaId, ini: 'PC-10000', fim: 'PC-99999' },
    )
    for (const r of faixa5) {
      considerar(r.getString('codigo'))
    }
  } catch (_) {}

  try {
    const faixa6 = $app.findRecordsByFilter(
      'plano_contas',
      filtroUsuario + ' && codigo >= {:ini} && codigo <= {:fim}',
      '-codigo',
      1,
      0,
      { uid: params.uid, empresaId: params.empresaId, ini: 'PC-100000', fim: 'PC-999999' },
    )
    for (const r of faixa6) {
      considerar(r.getString('codigo'))
    }
  } catch (_) {}

  const proximo = maxN + 1
  record.set('codigo', 'PC-' + String(proximo).padStart(3, '0'))

  e.next()
}, 'plano_contas')
