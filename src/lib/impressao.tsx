/**
 * Mecânica de impressão A4 compartilhada por todos os pontos de impressão
 * do sistema (modais `-document` e páginas com window.print()).
 *
 * Responsabilidades:
 * 1. Orientação da folha (Vertical/Horizontal) escolhida pelo usuário antes de
 *    imprimir, aplicada via <style> com @page { size: A4 portrait|landscape }.
 *    A escolha fica em memória por sessão (sessionStorage) — não persiste em banco.
 * 2. Hook useOrientacaoImpressao: estado reativo + alternância.
 * 3. Componente <ControleOrientacaoImpressao>: seletor Vertical | Horizontal a
 *    ser colocado no rodapé/barra de ações do modal, junto do botão Imprimir.
 *
 * O CSS de impressão global (main.css) nunca define @page com size fixo — quem
 * define é este módulo, para que a orientação valha em todo o app.
 */

import { useCallback, useEffect, useState } from 'react'
import { FileText } from 'lucide-react'

export type OrientacaoImpressao = 'retrato' | 'paisagem'

const CHAVE_STORAGE = 'impressao:orientacao'
const ID_STYLE = 'impressao-orientacao-style'

function lerOrientacao(): OrientacaoImpressao {
  try {
    const v = sessionStorage.getItem(CHAVE_STORAGE)
    return v === 'paisagem' ? 'paisagem' : 'retrato'
  } catch {
    return 'retrato'
  }
}

function aplicarOrientacao(orientacao: OrientacaoImpressao) {
  if (typeof document === 'undefined') return
  let style = document.getElementById(ID_STYLE) as HTMLStyleElement | null
  if (!style) {
    style = document.createElement('style')
    style.id = ID_STYLE
    document.head.appendChild(style)
  }
  style.textContent = `@page { size: A4 ${orientacao === 'paisagem' ? 'landscape' : 'portrait'}; }`
  document.documentElement.dataset.orientacaoImpressao = orientacao
}

/**
 * Estado global simples (módulo) para sincronizar todos os controles abertos.
 */
let orientacaoGlobal: OrientacaoImpressao =
  typeof sessionStorage !== 'undefined' ? lerOrientacao() : 'retrato'
const assinantes = new Set<(o: OrientacaoImpressao) => void>()

function setOrientacaoGlobal(o: OrientacaoImpressao) {
  orientacaoGlobal = o
  try {
    sessionStorage.setItem(CHAVE_STORAGE, o)
  } catch {
    /* sem sessionStorage — fica só em memória */
  }
  aplicarOrientacao(o)
  assinantes.forEach((fn) => fn(o))
}

/** Hook: orientação atual + setter. Aplica o @page dinâmico no <head>. */
export function useOrientacaoImpressao(): [OrientacaoImpressao, (o: OrientacaoImpressao) => void] {
  const [orientacao, setOrientacao] = useState<OrientacaoImpressao>(orientacaoGlobal)

  useEffect(() => {
    const fn = (o: OrientacaoImpressao) => setOrientacao(o)
    assinantes.add(fn)
    aplicarOrientacao(orientacaoGlobal)
    return () => {
      assinantes.delete(fn)
    }
  }, [])

  const setOrientacaoImpressao = useCallback((o: OrientacaoImpressao) => {
    setOrientacaoGlobal(o)
  }, [])

  return [orientacao, setOrientacaoImpressao]
}

/**
 * Ajuste de impressão para PÁGINAS completas (diferente dos modais '-document'):
 * na tela os relatórios vivem dentro de shells com largura/altura/max-height
 * fixas e overflow (containers max-w-*, max-h-*, DoubleHorizontalScroll). Na
 * impressão isso trunca o relatório — sai só a metade. Este componente injeta
 * um <style> print-only que libera largura/altura/overflow de qualquer elemento
 * marcado com .impressao-pagina-shell. Colocá-lo uma vez por página (o <style>
 * é idempotente e sem efeito visual em tela).
 */
export function ImpressaoAjusteLargura() {
  return (
    <style>{`
@media print {
  .impressao-pagina-shell {
    width: auto !important;
    max-width: none !important;
    min-width: 0 !important;
    height: auto !important;
    max-height: none !important;
    overflow: visible !important;
  }
  .impressao-pagina-shell table {
    min-width: 0 !important;
  }
}
`}</style>
  )
}

interface ControleOrientacaoImpressaoProps {
  /** Se falso, não renderiza nada (permite uso condicional em modais simples). */
  visivel?: boolean
}

/**
 * Seletor Vertical | Horizontal padronizado, colado ao botão Imprimir de cada
 * modal de impressão. A escolha vale por sessão para todos os relatórios.
 */
export function ControleOrientacaoImpressao({ visivel = true }: ControleOrientacaoImpressaoProps) {
  const [orientacao, setOrientacao] = useOrientacaoImpressao()

  if (!visivel) return null

  return (
    <div
      className="inline-flex items-center rounded-md border border-slate-300 bg-white overflow-hidden"
      role="group"
      aria-label="Orientação da folha para impressão"
    >
      <FileText className="ml-2 h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
      <button
        type="button"
        onClick={() => setOrientacao('retrato')}
        aria-pressed={orientacao === 'retrato'}
        title="Imprimir em folha vertical (retrato)"
        className={`px-2.5 py-1 text-xs font-semibold transition-colors ${
          orientacao === 'retrato'
            ? 'bg-blue-600 text-white'
            : 'bg-white text-slate-600 hover:bg-slate-100'
        }`}
      >
        Vertical
      </button>
      <button
        type="button"
        onClick={() => setOrientacao('paisagem')}
        aria-pressed={orientacao === 'paisagem'}
        title="Imprimir em folha horizontal (paisagem)"
        className={`px-2.5 py-1 text-xs font-semibold transition-colors ${
          orientacao === 'paisagem'
            ? 'bg-blue-600 text-white'
            : 'bg-white text-slate-600 hover:bg-slate-100'
        }`}
      >
        Horizontal
      </button>
    </div>
  )
}
