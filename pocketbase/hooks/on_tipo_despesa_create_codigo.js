// Gera automaticamente o código sequencial por usuário (TD-001, TD-002, ...)
// ao criar um novo tipo de despesa. O código nunca muda após criado e não
// recicla códigos de tipos excluídos. Mesmo padrão dos hooks de contas,
// centros e plano de contas.
//
// Correção do limite textual (e do carregamento de todos os registros, que
// este hook ainda fazia): códigos zero-padded (TD-001..TD-999) ordenam igual
// por texto e por número, mas acima de 999 a ordenação textual quebra
// (TD-999 > TD-1000 como texto). Em vez de carregar todos os tipos, fazemos
// a consulta textual (limit 1, cobre até TD-999) e 3 sondas pontuais por
// faixa de largura — dentro de cada faixa (TD-1000..TD-9999,
// TD-10000..TD-99999, TD-100000..TD-999999) a comparação textual coincide com
// a numérica, então um limite 1 já traz o maior real da faixa. São no máximo
// 4 consultas de limite 1 — nada de carregar todos os registros.
onRecordCreate((e) => {
  const record = e.record

  let userId = record.getString('user')
  if (!userId) {
    return e.next()
  }

  let maxN = 0
  const considerar = (codigo) => {
    if (codigo && codigo.indexOf('TD-') === 0) {
      const num = parseInt(codigo.slice(3), 10)
      if (!isNaN(num) && num > maxN) maxN = num
    }
  }

  // 1) Consulta textual: maior código (ordenado por texto, limit 1). Cobre
  //    corretamente a faixa zero-padded até TD-999.
  try {
    const maiores = $app.findRecordsByFilter(
      'tipos_despesa',
      'user = {:uid} && codigo ~ "TD-"',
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
      'tipos_despesa',
      'user = {:uid} && codigo >= {:ini} && codigo <= {:fim}',
      '-codigo',
      1,
      0,
      { uid: userId, ini: 'TD-1000', fim: 'TD-9999' },
    )
    for (const r of faixa4) {
      considerar(r.getString('codigo'))
    }
  } catch (_) {}

  try {
    const faixa5 = $app.findRecordsByFilter(
      'tipos_despesa',
      'user = {:uid} && codigo >= {:ini} && codigo <= {:fim}',
      '-codigo',
      1,
      0,
      { uid: userId, ini: 'TD-10000', fim: 'TD-99999' },
    )
    for (const r of faixa5) {
      considerar(r.getString('codigo'))
    }
  } catch (_) {}

  try {
    const faixa6 = $app.findRecordsByFilter(
      'tipos_despesa',
      'user = {:uid} && codigo >= {:ini} && codigo <= {:fim}',
      '-codigo',
      1,
      0,
      { uid: userId, ini: 'TD-100000', fim: 'TD-999999' },
    )
    for (const r of faixa6) {
      considerar(r.getString('codigo'))
    }
  } catch (_) {}

  const proximo = maxN + 1
  record.set('codigo', 'TD-' + String(proximo).padStart(3, '0'))

  e.next()
}, 'tipos_despesa')
