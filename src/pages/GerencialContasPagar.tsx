/**
 * Contas a Pagar — wrapper fino da tela compartilhada do módulo Financeiro
 * (tipo 'pagar'). Rota /gerencial/contas-pagar, módulo gerencial_contas_pagar.
 */
import { TitulosFinanceiroTela } from '@/components/financeiro/TitulosFinanceiroTela'

export default function GerencialContasPagar() {
  return (
    <TitulosFinanceiroTela
      tipo="pagar"
      tituloRelatorio="Contas a Pagar"
      nomeBaseArquivo="contas-a-pagar"
      documentId="gerencial-contas-pagar-document"
    />
  )
}
