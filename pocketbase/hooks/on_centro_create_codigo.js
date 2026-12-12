// Gera automaticamente o código sequencial por usuário (CC-001, CC-002, ...)
// ao criar um novo centro de custo. O código nunca muda após criado.
//
// Correção do limite textual: códigos zero-padded (CC-001..CC-999) ordenam
// igual por texto e por número, mas acima de 999 a ordenação textual quebra
// (CC-999 > CC-1000 como texto). Além da consulta textual (que cobre até
// CC-999), fazemos 3 sondas pontuais por faixa de largura — dentro de cada
// faixa (CC-1000..CC-9999, CC-10000..CC-99999, CC-100000..CC-999999) a
// comparação textual coincide com a numérica, então um limite 1 já traz o
// maior real da faixa. São no máximo 4 consultas de limite 1 — nada de
// carregar todos os registros.
onRecordCreate((e) => {
  const record = e.record

  // Garante que o user esteja definido (o service já envia, mas por segurança).
  let userId = record.getString('user')
  if (!userId) {
    // model hooks não têm acesso ao auth da requisição; o service sempre envia user.
    return e.next()
  }

  let maxN = 0
  const considerar = (codigo) => {
    if (codigo && codigo.indexOf('CC-') === 0) {
      const num = parseInt(codigo.slice(3), 10)
      if (!isNaN(num) && num > maxN) maxN = num
    }
  }

  // 1) Consulta textual existente: maior código (ordenado por texto, limit 1).
  //    Cobre corretamente a faixa zero-padded até CC-999.
  try {
    const maiores = $app.findRecordsByFilter(
      'centros',
      'user = {:uid} && codigo ~ "CC-"',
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
      'centros',
      'user = {:uid} && codigo >= {:ini} && codigo <= {:fim}',
      '-codigo',
      1,
      0,
      { uid: userId, ini: 'CC-1000', fim: 'CC-9999' },
    )
    for (const r of faixa4) {
      considerar(r.getString('codigo'))
    }
  } catch (_) {}

  try {
    const faixa5 = $app.findRecordsByFilter(
      'centros',
      'user = {:uid} && codigo >= {:ini} && codigo <= {:fim}',
      '-codigo',
      1,
      0,
      { uid: userId, ini: 'CC-10000', fim: 'CC-99999' },
    )
    for (const r of faixa5) {
      considerar(r.getString('codigo'))
    }
  } catch (_) {}

  try {
    const faixa6 = $app.findRecordsByFilter(
      'centros',
      'user = {:uid} && codigo >= {:ini} && codigo <= {:fim}',
      '-codigo',
      1,
      0,
      { uid: userId, ini: 'CC-100000', fim: 'CC-999999' },
    )
    for (const r of faixa6) {
      considerar(r.getString('codigo'))
    }
  } catch (_) {}

  const proximo = maxN + 1
  record.set('codigo', 'CC-' + String(proximo).padStart(3, '0'))

  e.next()
}, 'centros')
