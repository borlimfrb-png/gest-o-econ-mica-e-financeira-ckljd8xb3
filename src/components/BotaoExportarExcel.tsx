import React from 'react'
import { FileSpreadsheet } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/use-toast'
import { useFilter } from '@/contexts/FilterContext'
import {
  extrairParaExcel,
  localizarFonteRelatorio,
  type OpcoesExportacaoExcel,
} from '@/lib/exportadorExcel'

export interface BotaoExportarExcelProps {
  /**
   * Id do elemento do documento do relatório (ex.: "laudo-bsc-document").
   * Quando omitido, resolve: documento dentro do Dialog aberto → <main>.
   */
  documentId?: string
  /** Título do relatório escrito na aba Resumo. */
  tituloRelatorio: string
  /** Nome do arquivo (sem empresa/período): "laudo-bsc". */
  nomeBaseArquivo: string
  /** Exercício a gravar no nome do arquivo; default: selectedAno do FilterContext. */
  exercicio?: number | string
  /** Quando true (dados ainda carregando), o botão fica desabilitado. */
  desabilitado?: boolean
  /** Variante de estilo para barras escuras (banners azuis). */
  variante?: 'claro' | 'escuro'
}

/**
 * Botão "Exportar Excel" padronizado, colocado na mesma barra de ações do
 * ControleOrientacaoImpressao + "Imprimir / Salvar PDF". Lê o MESMO DOM do
 * documento do relatório, garantindo que Excel e PDF nunca divergem.
 */
export function BotaoExportarExcel({
  documentId,
  tituloRelatorio,
  nomeBaseArquivo,
  exercicio,
  desabilitado = false,
  variante = 'claro',
}: BotaoExportarExcelProps) {
  const { toast } = useToast()
  const { selectedEmpresa, isGrupoAtivo, grupoAtivo, selectedAno } = useFilter()

  const entidadeNome =
    isGrupoAtivo && grupoAtivo
      ? `Grupo ${grupoAtivo.nome}`
      : selectedEmpresa?.nome || selectedEmpresa?.nome_fantasia || 'Empresa Ativa'
  const exercicioEfetivo = exercicio ?? selectedAno

  const handleExportar = () => {
    const fonte = localizarFonteRelatorio(documentId)
    const resultado = extrairParaExcel(fonte)

    if (resultado.vazio) {
      toast({
        variant: 'destructive',
        title: 'Sem dados para exportar',
        description: 'Não há tabelas com dados no relatório para o período selecionado.',
      })
      return
    }

    const opcoes: OpcoesExportacaoExcel = {
      tituloRelatorio,
      nomeBaseArquivo,
      entidadeNome,
      exercicio: exercicioEfetivo,
    }
    resultado.exportar(opcoes)
    toast({
      title: 'Planilha exportada com sucesso',
      description: `"${tituloRelatorio}" gerado com ${resultado.nomesAbas.length} aba(s).`,
    })
  }

  const classes =
    variante === 'escuro'
      ? 'h-8 px-2.5 text-xs bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-200 border-emerald-400/30 gap-1.5'
      : 'h-8 px-2.5 text-xs gap-1.5'

  return (
    <Button
      type="button"
      size="sm"
      variant={variante === 'escuro' ? 'outline' : 'outline'}
      disabled={desabilitado}
      onClick={handleExportar}
      className={classes}
      title="Exportar os dados do relatório para Excel (.xlsx)"
    >
      <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
      <span className="hidden lg:inline">Exportar Excel</span>
      <span className="lg:hidden" aria-hidden="true">
        Excel
      </span>
    </Button>
  )
}

export default BotaoExportarExcel
