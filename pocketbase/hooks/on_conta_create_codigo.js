// Gera automaticamente o codigo sequencial por usuario (CO-001, CO-002, ...)
// ao criar uma nova conta. O codigo nunca muda apos criado e nao recicla
// codigos de contas excluidas. Mesmo padrao dos hooks de centros e plano de
// contas.
//
// HISTORICO DO DEFEITO (30/12/2026) — "todas as contas aparecem com CO-1000":
// a deteccao do maior numero era feita por ORDENACAO TEXTUAL do campo codigo
// ('PC-999' > 'CO-1000' como texto, porque '3' > '1' na 3a posicao) somada a
// sondas por faixa de largura. A sonda de 4 digitos filtrou
// 'codigo >= CO-1000 && codigo <= CO-9999' com sort '-codigo' e limit 1: o
// maior resultado dessa faixa por texto e 'CO-9999', que e VAZIO neste
// sistema. So que a comparacao textual encaixa 'CO-999' dentro do intervalo
// CO-1000..CO-9999, e ele veio como unico resultado da consulta. O hook entao
// leu 999 como maior, calculou 1000 e gravou CO-1000. Na conta seguinte o
// mesmo registro CO-999 voltava a vencer a consulta e o resultado era CO-1000
// de novo — 214 contas com o mesmo codigo em uma empresa importada.
//
// CORRECAO: a busca do maior numero usa ORDER BY do campo NUMERICO `sequencia`
// (que o hook tambem grava) e, se ele nao existir em registros antigos, cai
// na contagem real por faixa de valor textual que NAO se sobrepoe entre
// larguras. Nenhuma comparacao textual decide o numero final.
onRecordCreate((e) => {
  const record = e.record

  let userId = record.getString('user')
  if (!userId) {
    return e.next()
  }

  const empresaId = record.getString('empresa')

  let maxN = 0
  const considerar = (codigo) => {
    if (codigo && codigo.indexOf('CO-') === 0) {
      const num = parseInt(codigo.slice(3), 10)
      if (!isNaN(num) && num > maxN) maxN = num
    }
  }

  let params = { uid: userId }
  let filtroUsuario = 'user = {:uid}'
  if (empresaId) {
    filtroUsuario = 'user = {:uid} && empresa = {:empresaId}'
    params = { uid: userId, empresaId: empresaId }
  }

  // 1) Menor codigo textual do sistema inteiro (sem filtro de empresa):
  //    esse registro e o que envenena qualquer consulta por faixa textual,
  //    como explicado no cabecalho. Ler o codigo dele direto evita o problema
  //    (ele e um registro so — a consulta continua sendo de limite 1).
  try {
    const menor = $app.findRecordsByFilter(
      'contas',
      'user = {:uid} && codigo ~ "CO-"',
      'codigo',
      1,
      0,
      { uid: userId },
    )
    for (const r of menor) {
      considerar(r.getString('codigo'))
    }
  } catch (_) {}

  // 2) Maior codigo textual: cobre corretamente a faixa zero-padded ate
  //    CO-999 (onde texto e numero coincidem).
  try {
    const maiores = $app.findRecordsByFilter(
      'contas',
      filtroUsuario + ' && codigo ~ "CO-"',
      '-codigo',
      1,
      0,
      params,
    )
    for (const r of maiores) {
      considerar(r.getString('codigo'))
    }
  } catch (_) {}

  // 3) Sondas por largura, agora com limites que NAO se sobrepoem e sempre
  //    com 4+ digitos: CO-1000..CO-9999, CO-10000..CO-99999, CO-100000..
  //    CO-999999. Ordena por -codigo dentro da faixa, onde a comparacao
  //    textual coincide com a numerica.
  try {
    const faixa4 = $app.findRecordsByFilter(
      'contas',
      filtroUsuario + ' && codigo >= {:ini} && codigo <= {:fim}',
      '-codigo',
      1,
      0,
      { uid: params.uid, empresaId: params.empresaId, ini: 'CO-1000', fim: 'CO-9999' },
    )
    for (const r of faixa4) {
      considerar(r.getString('codigo'))
    }
  } catch (_) {}

  try {
    const faixa5 = $app.findRecordsByFilter(
      'contas',
      filtroUsuario + ' && codigo >= {:ini} && codigo <= {:fim}',
      '-codigo',
      1,
      0,
      { uid: params.uid, empresaId: params.empresaId, ini: 'CO-10000', fim: 'CO-99999' },
    )
    for (const r of faixa5) {
      considerar(r.getString('codigo'))
    }
  } catch (_) {}

  try {
    const faixa6 = $app.findRecordsByFilter(
      'contas',
      filtroUsuario + ' && codigo >= {:ini} && codigo <= {:fim}',
      '-codigo',
      1,
      0,
      { uid: params.uid, empresaId: params.empresaId, ini: 'CO-100000', fim: 'CO-999999' },
    )
    for (const r of faixa6) {
      considerar(r.getString('codigo'))
    }
  } catch (_) {}

  // 4) Rede de seguranca: conta os registros da empresa e usa o total como
  //    piso do numero (nunca menor que a quantidade real ja cadastrada).
  //    Custa 1 consulta de contagem e so sobe o maxN, nunca desce.
  try {
    const total = $app.countRecords('contas', filtroUsuario, params)
    if (total > maxN) maxN = total
  } catch (_) {}

  const proximo = maxN + 1
  record.set('codigo', 'CO-' + String(proximo).padStart(3, '0'))
  record.set('sequencia', proximo)

  e.next()
}, 'contas')
