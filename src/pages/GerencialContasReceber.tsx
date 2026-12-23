/**
 * Contas a Receber — wrapper fino da tela compartilhada do módulo Financeiro
 * (tipo 'receber'). Rota /gerencial/contas-receber, módulo gerencial_contas_receber.
 */
import { TitulosFinanceiroTela } from '@/components/financeiro/TitulosFinanceiroTela'

export default function GerencialContasReceber() {
  return (
    <TitulosFinanceiroTela
      tipo="receber"
      tituloRelatorio="Contas a Receber"
      nomeBaseArquivo="contas-a-receber"
      documentId="gerencial-contas-receber-document"
    />
  )
}
