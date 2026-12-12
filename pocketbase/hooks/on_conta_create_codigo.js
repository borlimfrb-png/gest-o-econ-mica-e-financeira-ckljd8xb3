// Gera automaticamente o código sequencial por usuário (CO-001, CO-002, ...)
// ao criar uma nova conta. O código nunca muda após criado e não recicla
// códigos de contas excluídas. Mesmo padrão dos hooks de centros e plano de contas.
//
// Correção do limite textual: códigos zero-padded (CO-001..CO-999) ordenam
// igual por texto e por número, mas acima de 999 a ordenação textual quebra
// (CO-999 > CO-1000 como texto). Além da consulta textual (que cobre até
// CO-999), fazemos 3 sondas pontuais por faixa de largura — dentro de cada
// faixa (CO-1000..CO-9999, CO-10000..CO-99999, CO-100000..CO-999999) a
// comparação textual coincide com a numérica, então um limite 1 já traz o
// maior real da faixa. São no máximo 4 consultas de limite 1 — nada de
// carregar todos os registros.
onRecordCreate((e) => {
  const record = e.record

  let userId = record.getString('user')
  if (!userId) {
    return e.next()
  }

  let maxN = 0
  const considerar = (codigo) => {
    if (codigo && codigo.indexOf('CO-') === 0) {
      const num = parseInt(codigo.slice(3), 10)
      if (!isNaN(num) && num > maxN) maxN = num
    }
  }

  // 1) Consulta textual existente: pega só o maior código (ordenado por texto,
  //    limit 1). Cobre corretamente a faixa zero-padded até CO-999.
  try {
    const maiores = $app.findRecordsByFilter(
      'contas',
      'user = {:uid} && codigo ~ "CO-"',
      '-codigo',
      1,
      0,
      {
        uid: userId,
      },
    )
    for (const r of maiores) {
      considerar(r.getString('codigo'))
    }
  } catch (_) {}

  // 2) Sondas por faixa de largura (4, 5 e 6 dígitos). Cada chamada tem filtro
  //    string literal com parâmetros na própria chamada — nada montado em loop.
  try {
    const faixa4 = $app.findRecordsByFilter(
      'contas',
      'user = {:uid} && codigo >= {:ini} && codigo <= {:fim}',
      '-codigo',
      1,
      0,
      { uid: userId, ini: 'CO-1000', fim: 'CO-9999' },
    )
    for (const r of faixa4) {
      considerar(r.getString('codigo'))
    }
  } catch (_) {}

  try {
    const faixa5 = $app.findRecordsByFilter(
      'contas',
      'user = {:uid} && codigo >= {:ini} && codigo <= {:fim}',
      '-codigo',
      1,
      0,
      { uid: userId, ini: 'CO-10000', fim: 'CO-99999' },
    )
    for (const r of faixa5) {
      considerar(r.getString('codigo'))
    }
  } catch (_) {}

  try {
    const faixa6 = $app.findRecordsByFilter(
      'contas',
      'user = {:uid} && codigo >= {:ini} && codigo <= {:fim}',
      '-codigo',
      1,
      0,
      { uid: userId, ini: 'CO-100000', fim: 'CO-999999' },
    )
    for (const r of faixa6) {
      considerar(r.getString('codigo'))
    }
  } catch (_) {}

  const proximo = maxN + 1
  record.set('codigo', 'CO-' + String(proximo).padStart(3, '0'))

  e.next()
}, 'contas')
