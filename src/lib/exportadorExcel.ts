/**
 * Motor genérico de exportação Excel (.xlsx) para relatórios.
 *
 * Estratégia: extrai as tabelas do MESMO DOM do documento do relatório
 * (elemento com id terminando em "-document", ou o <main> da página), de
 * forma que o Excel espelhe exatamente o que o PDF/impressão mostra —
 * Excel e PDF nunca divergem porque vêm da mesma renderização.
 *
 * Regras:
 * - Uma aba por bloco (<section>) com tabela; tabelas fora de seções vão
 *   para a aba "Tabelas". A primeira aba é sempre "Resumo" (título,
 *   empresa/grupo, exercício, emissão).
 * - Números em pt-BR ("R$ 1.234,56", "12,5%") viram NUMBER de verdade;
 *   datas dd/mm/aaaa viram data; cabeçalho na primeira linha de cada tabela.
 * - Sem tabelas com conteúdo → retorna { vazio: true } para o chamador
 *   avisar "Sem dados para exportar" (nunca baixa planilha vazia).
 *
 * Obs.: o SheetJS comunitário não grava estilos de célula (negrito); os
 * cabeçalhos são a primeira linha de cada aba e as larguras de coluna são
 * ajustadas automaticamente.
 */

import * as XLSX from 'xlsx'
import { sanitizeNomeArquivo } from './exportacaoPlanoContas'

export interface OpcoesExportacaoExcel {
  tituloRelatorio: string
  nomeBaseArquivo: string
  entidadeNome: string
  exercicio: number | string
}

export interface ResultadoExtracao {
  vazio: boolean
  totalLinhas: number
  nomesAbas: string[]
  exportar: (opcoes: OpcoesExportacaoExcel) => void
}

type Celula = number | string | Date | { n: number; formato: string } | null

interface BlocoTabelas {
  titulo: string
  tables: HTMLTableElement[]
}

const MOEDA_REGEX =
  /r\$|valor|total|saldo|margem|custo|pre[çc]o|receita|despesa|lucro|faturamento|or[çc]amento/i

/** Converte o texto de uma célula do DOM em valor tipado. */
export function textoParaCelula(textoBruto: string): Celula {
  let s = textoBruto.replace(/\u00a0/g, ' ').trim()
  if (!s || s === '—' || s === '–' || s === '-' || s === '—') return null

  const negativo = /^\(.*\)$/.test(s)
  if (negativo) s = s.slice(1, -1).trim()

  const percentual = s.endsWith('%')
  if (percentual) s = s.slice(0, -1).trim()

  s = s.replace(/^r\$\s?/i, '').replace(/\s+/g, '')

  // 1.234,56 | 1.234 | 1234,56 | 1234
  if (/^-?\d{1,3}(\.\d{3})*(,\d+)?$/.test(s) || /^-?\d+(,\d+)?$/.test(s)) {
    const n = Number(s.replace(/\./g, '').replace(',', '.'))
    if (Number.isFinite(n)) {
      const valor = negativo ? -n : n
      if (percentual) return { n: valor, formato: '0.00"%"' }
      return valor
    }
  }

  // dd/mm/aaaa → data
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s)
  if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]))

  return negativo ? `-${textoBruto.trim()}` : textoBruto.trim()
}

/** Deduz um título de bloco a partir da <section> (aria-label ou primeiro heading). */
function tituloDeBloco(sec: Element): string {
  const aria = sec.getAttribute('aria-label') || sec.getAttribute('data-bloco-excel')
  if (aria) return aria.trim()
  const h = sec.querySelector('h1, h2, h3, h4, h5')
  return (h?.textContent || '').replace(/\s+/g, ' ').trim()
}

/** Coleta blocos (seções-folha com tabelas) + tabelas soltas da raiz. */
export function coletarBlocos(raiz: HTMLElement): BlocoTabelas[] {
  const blocos: BlocoTabelas[] = []
  const tabelasUsadas = new Set<HTMLTableElement>()

  const secoes = Array.from(raiz.querySelectorAll('section'))
  for (const sec of secoes) {
    if (sec.querySelector('section')) continue // apenas seções-folha
    const tables = Array.from(sec.querySelectorAll('table'))
    if (tables.length === 0) continue
    tables.forEach((t) => tabelasUsadas.add(t))
    blocos.push({ titulo: tituloDeBloco(sec) || 'Dados', tables })
  }

  const soltas = Array.from(raiz.querySelectorAll('table')).filter(
    (t) => !tabelasUsadas.has(t as HTMLTableElement),
  ) as HTMLTableElement[]
  if (soltas.length > 0) blocos.push({ titulo: 'Tabelas', tables: soltas })

  return blocos
}

/** Converte uma <table> do DOM em matriz de células tipadas. */
export function tabelaParaAoa(table: HTMLTableElement): Celula[][] {
  const linhas = Array.from(table.querySelectorAll('tr'))
  const aoa: Celula[][] = []
  for (const tr of linhas) {
    const celulas = Array.from(tr.querySelectorAll('th, td'))
    if (celulas.length === 0) continue
    aoa.push(celulas.map((c) => textoParaCelula(c.textContent || '')))
  }
  // descarta linhas totalmente vazias
  return aoa.filter((l) => l.some((c) => c !== null && c !== ''))
}

function nomeAbaValido(nome: string, usados: Set<string>): string {
  let base = (nome || 'Dados')
    .replace(/[[\]:*?/\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 28)
  if (!base) base = 'Dados'
  let candidato = base
  let i = 2
  while (usados.has(candidato.toLowerCase())) {
    candidato = `${base} ${i}`
    i += 1
  }
  usados.add(candidato.toLowerCase())
  return candidato
}

function largurasDeColuna(aoa: Celula[][]): { wch: number }[] {
  const maxCols = aoa.reduce((m, l) => Math.max(m, l.length), 0)
  const larguras: { wch: number }[] = []
  for (let c = 0; c < maxCols; c += 1) {
    let maior = 8
    for (const linha of aoa) {
      const cel = linha[c]
      let tam = 0
      if (typeof cel === 'number') tam = String(cel.toFixed(2)).length
      else if (cel instanceof Date) tam = 10
      else if (cel && typeof cel === 'object') tam = String(cel.n).length + 1
      else if (typeof cel === 'string') tam = cel.length
      maior = Math.max(maior, tam)
    }
    larguras.push({ wch: Math.min(60, Math.max(8, maior + 2)) })
  }
  return larguras
}

function anexarAba(wb: XLSX.WorkBook, nome: string, aoa: Celula[][]) {
  const ws: XLSX.WorkSheet = {}
  const maxCols = aoa.reduce((m, l) => Math.max(m, l.length), 0)
  let temConteudo = false

  const cabecalho = aoa[0] || []
  for (let r = 0; r < aoa.length; r += 1) {
    for (let c = 0; c < aoa[r].length; c += 1) {
      const cel = aoa[r][c]
      if (cel === null || cel === undefined || cel === '') continue
      temConteudo = true
      const addr = XLSX.utils.encode_cell({ r, c })
      if (typeof cel === 'number') {
        const rotuloCol = typeof cabecalho[c] === 'string' ? (cabecalho[c] as string) : ''
        const z = MOEDA_REGEX.test(rotuloCol) ? '#,##0.00' : undefined
        ws[addr] = z ? { t: 'n', v: cel, z } : { t: 'n', v: cel }
      } else if (cel instanceof Date) {
        ws[addr] = { t: 'd', v: cel, z: 'dd/mm/yyyy' }
      } else if (typeof cel === 'object' && 'n' in cel) {
        ws[addr] = { t: 'n', v: cel.n, z: cel.formato }
      } else {
        ws[addr] = { t: 's', v: String(cel) }
      }
    }
  }

  ws['!ref'] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: Math.max(0, aoa.length - 1), c: Math.max(0, maxCols - 1) },
  })
  ws['!cols'] = largurasDeColuna(aoa)
  // Só anexa abas com conteúdo real
  if (temConteudo) XLSX.utils.book_append_sheet(wb, ws, nome)
  return temConteudo
}

/**
 * Extrai as tabelas do elemento e devolve um resultado pronto para exportar.
 * `vazio: true` quando não há nenhuma tabela com dados (o chamador deve
 * avisar e NÃO baixar arquivo).
 */
export function extrairParaExcel(raiz: HTMLElement | null): ResultadoExtracao {
  const blocos = raiz ? coletarBlocos(raiz) : []
  const abas: { nomeBase: string; aoa: Celula[][] }[] = []
  let totalLinhas = 0

  for (const bloco of blocos) {
    bloco.tables.forEach((table, i) => {
      const aoa = tabelaParaAoa(table)
      if (aoa.length === 0) return
      totalLinhas += aoa.length
      const sufixo = bloco.tables.length > 1 ? ` ${i + 1}` : ''
      abas.push({ nomeBase: `${bloco.titulo}${sufixo}`, aoa })
    })
  }

  const exportar = (opcoes: OpcoesExportacaoExcel) => {
    const wb = XLSX.utils.book_new()
    const usados = new Set<string>()

    // Aba Resumo
    const agora = new Date()
    const resumo: Celula[][] = [
      [opcoes.tituloRelatorio],
      ['Empresa / Grupo', opcoes.entidadeNome],
      ['Exercício', String(opcoes.exercicio)],
      ['Emitido em', agora],
      [],
      ['Abas', ...abas.map((a) => a.nomeBase)],
    ]
    anexarAba(wb, nomeAbaValido('Resumo', usados), resumo)

    for (const aba of abas) {
      anexarAba(wb, nomeAbaValido(aba.nomeBase, usados), aba.aoa)
    }

    const entidade = sanitizeNomeArquivo(opcoes.entidadeNome) || 'empresa'
    const exercicio = sanitizeNomeArquivo(String(opcoes.exercicio)) || String(agora.getFullYear())
    const base = sanitizeNomeArquivo(opcoes.nomeBaseArquivo) || 'relatorio'
    XLSX.writeFile(wb, `${base}-${entidade}-${exercicio}.xlsx`)
  }

  return {
    vazio: abas.length === 0 || totalLinhas === 0,
    totalLinhas,
    nomesAbas: abas.map((a) => a.nomeBase),
    exportar,
  }
}

/** Localiza o elemento-fonte do relatório: documento do modal aberto, id explícito ou <main>. */
export function localizarFonteRelatorio(documentId?: string): HTMLElement | null {
  if (documentId) {
    const el = document.getElementById(documentId)
    if (el) return el
  }
  const documentoModal = document.querySelector("[role='dialog'] [id$='-document']")
  if (documentoModal) return documentoModal as HTMLElement
  return document.querySelector('main')
}
