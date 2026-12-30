// Carga em massa das EMPRESAS (razão social) da base aberta da Receita.
//
// POST /backend/v1/cnpj/carga  { linhas: "cnpj_basico|razao_social" }
//
// Grava em cnpj_empresas: cnpj_basico (8 dígitos, texto, preserva zeros à
// esquerda) + razão social. O estabelecimento (14 dígitos, fantasia e endereço)
// vive em cnpj_estabelecimentos, carregado por cnpj_carga_estab.js.
//
// POR QUE `INSERT OR IGNORE` (corrigido em 30/12/2026):
// a primeira versão usava `WHERE NOT EXISTS (SELECT 1 FROM cnpj_empresas t WHERE
// t.cnpj_basico = column2)`. O SQLite não aproveitava o índice nessa comparação
// e varria a tabela para cada linha do lote. O `INSERT OR IGNORE` deixa o
// conflito ser resolvido pelo índice único de cnpj_basico.
//
// TAMANHO DO LOTE — aprendido medindo: o custo por requisição NÃO é linear no
// número de linhas, porque montar o SQL de 20.000 linhas em JavaScript custa
// caro (concatenação de string no goja). Medições reais:
//   2.000 linhas  → 0,9 s
//   5.000 linhas  → 10,7 s
//  20.000 linhas  → 45 s
// Por isso quem envia deve usar lotes de ~2.000 a 5.000 linhas, e não 20.000.
// Não existe ganho em mandar tudo de uma vez: o INSERT é dividido em blocos de
// 250 de qualquer forma.
//
// NOTAS DE RUNTIME (goja), aprendidas na marra:
//  - `$app.db()` não tem runInTransaction;
//  - `q.bind(escalar)` não funciona (só `q.bind({nome: valor})`);
//  - `.one()` e `.all()` estouram 500 — somente `.execute()` é confiável.
routerAdd(
  'POST',
  '/backend/v1/cnpj/carga',
  (e) => {
    const authRecord = e.auth
    if (!authRecord || authRecord.getString('role') !== 'admin') {
      return e.json(403, { sucesso: false, erro: 'Acesso restrito a administradores.' })
    }

    const body = e.requestInfo().body || {}
    const brutas = String(body.linhas || '')
    if (!brutas) {
      return e.json(400, { sucesso: false, erro: 'Envie as linhas.' })
    }

    const linhas = brutas.split('\n')
    if (linhas.length > 20000) {
      return e.json(400, { sucesso: false, erro: 'Maximo de 20000 linhas por lote.' })
    }

    const inicio = new Date().getTime()
    let enviados = 0
    const esc = (txt) => String(txt || '').replace(/'/g, "''")
    const BLOCO = 250

    try {
      let partes = []

      const enviar = () => {
        if (partes.length === 0) return
        // INSERT OR REPLACE, e não OR IGNORE: quando já existe uma linha com o
        // mesmo cnpj_basico, o IGNORE mantém a versão antiga (que pode estar
        // vazia ou com nome provisório) e a razão social correta nunca entra.
        // Com REPLACE a linha antiga é trocada pela nova, que é o desejado.
        const sql =
          'INSERT OR REPLACE INTO cnpj_empresas (id, cnpj_basico, razao_social) VALUES ' +
          partes.join(',')
        $app.db().newQuery(sql).execute()
        partes = []
      }

      for (let i = 0; i < linhas.length; i++) {
        const linha = linhas[i]
        if (!linha) continue
        const sep = linha.indexOf('|')
        if (sep < 1) continue
        const basico = linha.substring(0, sep).replace(/\D/g, '')
        const razao = linha
          .substring(sep + 1)
          .replace(/\|/g, ' ')
          .trim()
        if (basico.length !== 8 || !razao) continue

        // ID derivado do próprio CNPJ básico, preenchido até 15 caracteres:
        // o PocketBase exige id de 15 chars, e um id curto faz o INSERT falhar
        // em silêncio dentro do `execute()` (o erro não volta para o JS).
        // "e" + 8 dígitos + "000000" = 15.
        partes.push("('e" + basico + "000000','" + basico + "','" + esc(razao.slice(0, 250)) + "')")
        enviados++
        if (partes.length >= BLOCO) enviar()
      }
      enviar()
    } catch (err) {
      return e.json(500, { sucesso: false, erro: String(err), enviados: enviados })
    }

    const ms = new Date().getTime() - inicio
    return e.json(200, {
      sucesso: true,
      recebidos: linhas.length,
      enviados: enviados,
      ms: ms,
      porRegistroMs: enviados ? Math.round((ms / enviados) * 1000) / 1000 : 0,
    })
  },
  $apis.requireAuth(),
)
