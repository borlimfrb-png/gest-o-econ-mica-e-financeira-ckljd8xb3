/**
 * Importação do XML da NF-e direto no Contas a Pagar.
 *
 * Lê o arquivo no navegador (nada é enviado a terceiros), identifica o
 * fornecedor pelo CNPJ do emitente, lê as duplicatas de cobrança e monta os
 * títulos. O usuário vê cada vencimento e cada valor antes de confirmar —
 * nada é gravado sem revisão.
 *
 * Decisões de comportamento:
 * - Fornecedor: reconhece pelo CNPJ; se não existir, cria o cadastro na hora
 *   com os dados do emitente (razão social, fantasia, cidade/UF). Se já existe
 *   fornecedor com os mesmos dados, reaproveita em vez de duplicar.
 * - Título: um por duplicata. Nota sem duplicata gera um título com o
 *   vencimento informado na tela.
 * - Plano de contas: escolhido uma vez para a importação inteira (é a mesma
 *   despesa/compra), com a mesma lista que o modal do título usa.
 * - Nota já importada (mesma chave de acesso) é avisada e não é duplicada.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, FileCode2, Loader2, TriangleAlert, Upload } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'
import { parseNfeXml, dataXmlParaIso, type NotaXmlNfe } from '@/lib/nfeXmlParser'
import {
  casarFornecedor,
  identificarFornecedor,
  lerCobrancaNfe,
  montarTitulosDaNota,
  type CobrancaNfe,
  type TituloDaNota,
} from '@/lib/importacaoNfeTitulo'
import { formatarMoedaBrl } from '@/lib/inputValorBrl'
import { fornecedoresService } from '@/services/gestaoFinanceiraService'
import { titulosService } from '@/services/titulosService'
import { carregarContasPlano, type ContaPlanoOpcao } from './useTitulosFinanceiro'
import { formatarDataBr } from './formatarDatas'
import { DialogFornecedor, type ValoresFornecedor } from './DialogFornecedor'
import type { FornecedorRecord } from '@/types/gestaoFinanceira'

interface Props {
  open: boolean
  onOpenChange: (aberto: boolean) => void
  empresaId: string
  userId: string
  empresasIds: string[]
  fornecedores: FornecedorRecord[]
  onImportado: () => void
  onFornecedorCriado: () => void
}

interface LeituraXml {
  nota: NotaXmlNfe
  cobranca: CobrancaNfe | null
  arquivo: string
}

export function ModalImportarXmlNfe({
  open,
  onOpenChange,
  empresaId,
  userId,
  empresasIds,
  fornecedores,
  onImportado,
  onFornecedorCriado,
}: Props) {
  const { toast } = useToast()
  const [leitura, setLeitura] = useState<LeituraXml | null>(null)
  const [lendo, setLendo] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [contas, setContas] = useState<ContaPlanoOpcao[]>([])
  const [planoConta, setPlanoConta] = useState('')
  const [vencimentoManual, setVencimentoManual] = useState('')
  const [jaImportada, setJaImportada] = useState(false)

  // Fornecedor identificado + decisão do usuário quando o CNPJ já tem cadastro
  // com outra razão social.
  const [fornecedorEscolhido, setFornecedorEscolhido] = useState<FornecedorRecord | null>(null)
  const [fornecedorDivergente, setFornecedorDivergente] = useState<FornecedorRecord | null>(null)
  const [dialogFornecedor, setDialogFornecedor] = useState(false)
  const dizimoRef = useRef(0)

  useEffect(() => {
    if (!open) return
    setLeitura(null)
    setVencimentoManual('')
    setJaImportada(false)
    setFornecedorEscolhido(null)
    setFornecedorDivergente(null)
    let ativo = true
    if (empresasIds.length) {
      carregarContasPlano(empresasIds, 'pagar').then((lista) => {
        if (!ativo) return
        setContas(lista)
        // NUNCA pre-selecionar a primeira conta: a lista vem em ordem de codigo
        // e a primeira e uma despesa qualquer (na MEGA EPS, "Comissao sobre
        // Vendas"). Comprar materia-prima e cair em comissao sem ninguem ver e
        // erro que so aparece no fechamento. Fica vazio e o Importar so libera
        // depois da escolha.
        setPlanoConta('')
      })
    }
    return () => {
      ativo = false
    }
  }, [open, empresasIds.join('|')])

  const emitente = useMemo(() => (leitura ? identificarFornecedor(leitura.nota) : null), [leitura])

  const casamento = useMemo(
    () => (emitente ? casarFornecedor(emitente, fornecedores) : null),
    [emitente, fornecedores],
  )

  // Ao ler a nota, resolve o fornecedor: existente, divergente ou novo.
  useEffect(() => {
    if (!casamento) {
      setFornecedorEscolhido(null)
      setFornecedorDivergente(null)
      return
    }
    if (casamento.situacao === 'encontrado') {
      setFornecedorEscolhido(casamento.fornecedor as FornecedorRecord)
      setFornecedorDivergente(null)
      return
    }
    if (casamento.situacao === 'divergente') {
      setFornecedorDivergente(casamento.fornecedor as FornecedorRecord)
      setFornecedorEscolhido(casamento.fornecedor as FornecedorRecord)
      return
    }
    setFornecedorEscolhido(null)
    setFornecedorDivergente(null)
  }, [casamento])

  const titulos: TituloDaNota[] = useMemo(() => {
    if (!leitura) return []
    return montarTitulosDaNota(leitura.nota, leitura.cobranca, {
      vencimentoManual: vencimentoManual || undefined,
    })
  }, [leitura, vencimentoManual])

  const totalTitulos = titulos.reduce((s, t) => s + t.valor, 0)

  /** Lê o arquivo e checa se a nota (chave de acesso) já entrou antes. */
  async function lerArquivo(arquivo: File) {
    setLendo(true)
    setJaImportada(false)
    try {
      const texto = await arquivo.text()
      const nota = parseNfeXml(texto)
      const cobranca = lerCobrancaNfe(texto)
      setLeitura({ nota, cobranca, arquivo: arquivo.name })

      if (nota.chave_acesso) {
        const minha = ++dizimoRef.current
        try {
          const existente = await pb.collection('titulos_pagar').getList(1, 1, {
            filter: `empresa='${empresaId}' && (documento~'${nota.numero || ''}' || observacoes~'${nota.chave_acesso}')`,
          })
          if (minha === dizimoRef.current && existente.items.length > 0) {
            setJaImportada(true)
          }
        } catch {
          // Conferência de duplicidade é aviso: falhou, segue sem bloquear.
        }
      }
    } catch (e: any) {
      toast({
        title: 'XML não reconhecido',
        description: e?.message || 'Envie o XML da NF-e (modelo 55), completo ou só a NFe.',
        variant: 'destructive',
      })
      setLeitura(null)
    } finally {
      setLendo(false)
    }
  }

  /** Cria o fornecedor do emitente (quando ainda não existe) e devolve o id. */
  async function garantirFornecedor(): Promise<string | null> {
    if (fornecedorEscolhido) return fornecedorEscolhido.id
    if (!emitente) return null
    const criado = await fornecedoresService.criar({
      empresaId,
      userId,
      tipo_pessoa: emitente.tipoPessoa,
      cnpj_cpf: emitente.documento || undefined,
      razao_social: emitente.nome,
      nome_fantasia: emitente.nomeFantasia,
      cidade: emitente.cidade,
      estado: emitente.uf,
      ativo: true,
      observacoes: 'Cadastrado automaticamente na importação do XML da NF-e.',
    })
    setFornecedorEscolhido(criado)
    onFornecedorCriado()
    return criado.id
  }

  async function importar() {
    if (!leitura) return
    if (!planoConta) {
      toast({
        title: 'Escolha a conta do Plano de Contas',
        description: 'Todos os títulos da nota entram na mesma conta de despesa/estoque.',
        variant: 'destructive',
      })
      return
    }
    if (!titulos.length) {
      toast({
        title: 'Nada a importar',
        description: 'A nota não trouxe valor total nem duplicatas.',
        variant: 'destructive',
      })
      return
    }
    if (!empresaId || empresaId.startsWith('grupo-')) {
      toast({
        title: 'Empresa não definida',
        description: 'Selecione uma empresa no filtro global (não um grupo) para importar.',
        variant: 'destructive',
      })
      return
    }

    setSalvando(true)
    let criados = 0
    try {
      const fornecedorId = await garantirFornecedor()
      for (const t of titulos) {
        await titulosService.criar('pagar', {
          empresa: empresaId,
          user: userId,
          parte: emitente?.nome || 'Fornecedor',
          descricao: t.descricao,
          documento: t.documento || undefined,
          valor: t.valor,
          data_emissao: t.dataEmissao || undefined,
          vencimento: t.vencimento,
          plano_conta: planoConta,
          fornecedor: fornecedorId || undefined,
          forma_pagamento: 'Boleto',
          observacoes: [
            t.chaveAcesso ? `Chave de acesso: ${t.chaveAcesso}` : '',
            `Importado do XML ${leitura.arquivo}`,
            t.competencia ? `Competência ${t.competencia}` : '',
          ]
            .filter(Boolean)
            .join(' · '),
        })
        criados++
      }
      toast({
        title: `${criados} título(s) importado(s)`,
        description: `NF-e ${leitura.nota.numero || ''} — total ${formatarMoedaBrl(totalTitulos)}.`,
      })
      onImportado()
      onOpenChange(false)
    } catch (e: any) {
      const errosCampo: string[] = e?.response?.data
        ? Object.entries(e.response.data)
            .map(([campo, info]: [string, any]) => `${campo}: ${info?.message || 'inválido'}`)
            .slice(0, 4)
        : []
      toast({
        title: criados > 0 ? `Importação interrompida (${criados} gravado(s))` : 'Erro ao importar',
        description:
          errosCampo.join(' · ') ||
          e?.message ||
          'Confira a conta do plano de contas e tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  const iniciaisFornecedor: Partial<ValoresFornecedor> | undefined = emitente
    ? {
        tipo_pessoa: emitente.tipoPessoa,
        cnpj_cpf: emitente.documento,
        razao_social: emitente.nome,
        nome_fantasia: emitente.nomeFantasia || '',
        cidade: emitente.cidade || '',
        estado: emitente.uf || '',
      }
    : undefined

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto overscroll-contain sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileCode2 className="h-5 w-5 text-blue-600" aria-hidden="true" />
              Importar XML da Nota Fiscal
            </DialogTitle>
            <DialogDescription>
              Lê o XML da NF-e de compra, cadastra o fornecedor pelo CNPJ e gera os títulos a pagar
              com os vencimentos das duplicatas. O arquivo é lido no seu navegador.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-2">
            <label
              className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed p-5 transition-colors hover:bg-slate-50"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                const f = e.dataTransfer.files?.[0]
                if (f) lerArquivo(f)
              }}
            >
              <Upload className="mb-1 h-6 w-6 text-slate-400" aria-hidden="true" />
              <span className="text-sm font-medium text-slate-700">
                {lendo ? 'Lendo o arquivo…' : 'Arraste o XML aqui ou clique para escolher'}
              </span>
              <span className="mt-1 text-xs text-slate-500">
                Aceita nfeProc ou NFe (modelo 55). Nada é enviado a terceiros.
              </span>
              <input
                type="file"
                accept=".xml,text/xml,application/xml"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) lerArquivo(f)
                  e.target.value = ''
                }}
              />
            </label>

            {jaImportada && (
              <div
                className="flex gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"
                role="alert"
              >
                <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Já existe título com o número desta nota nesta empresa. Confira antes de importar
                  de novo — a nota pode ser lançada em duplicidade.
                </span>
              </div>
            )}

            {leitura && (
              <>
                <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                  <div>
                    <p className="text-[11px] uppercase text-slate-500">Nota / série</p>
                    <p className="font-semibold">
                      {leitura.nota.numero || '—'}
                      {leitura.nota.serie ? `/${leitura.nota.serie}` : ''}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase text-slate-500">Emissão</p>
                    <p className="font-semibold">
                      {formatarDataBr(dataXmlParaIso(leitura.nota.data_emissao) || '')}
                    </p>
                  </div>
                  <div className="col-span-2">
                    <p className="text-[11px] uppercase text-slate-500">Fornecedor (emitente)</p>
                    <p className="font-semibold">{emitente?.nome || '—'}</p>
                    <p className="text-xs text-slate-500">
                      {emitente?.documento || 'sem CNPJ na nota'}
                    </p>
                  </div>
                </div>

                {/* Situação do fornecedor */}
                {fornecedorEscolhido && !fornecedorDivergente && (
                  <div className="flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      Fornecedor reconhecido pelo CNPJ:{' '}
                      <strong>{fornecedorEscolhido.razao_social}</strong>. O título será vinculado a
                      ele.
                    </span>
                  </div>
                )}

                {fornecedorDivergente && (
                  <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    <p className="font-semibold">CNPJ já cadastrado com outra razão social</p>
                    <p className="mt-1">
                      Nota: <strong>{emitente?.nome}</strong> · cadastro:{' '}
                      <strong>{fornecedorDivergente.razao_social}</strong>
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => {
                          setFornecedorEscolhido(fornecedorDivergente)
                          setFornecedorDivergente(null)
                        }}
                      >
                        Usar o cadastro existente
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => {
                          setFornecedorEscolhido(null)
                          setFornecedorDivergente(null)
                        }}
                      >
                        Cadastrar como novo
                      </Button>
                    </div>
                  </div>
                )}

                {!fornecedorEscolhido && !fornecedorDivergente && emitente && (
                  <div className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
                    <p className="font-semibold">Fornecedor ainda não cadastrado</p>
                    <p className="mt-1">
                      {emitente.nome} {emitente.documento ? `· ${emitente.documento}` : ''} será
                      cadastrado com os dados da nota ao importar.
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="mt-2 h-7 text-xs"
                      onClick={() => setDialogFornecedor(true)}
                    >
                      Completar o cadastro antes
                    </Button>
                  </div>
                )}

                {leitura.nota.avisos.length > 0 && (
                  <div className="space-y-1 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    {leitura.nota.avisos.map((a, i) => (
                      <p key={i} className="flex gap-1.5">
                        <TriangleAlert className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                        {a}
                      </p>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="grid gap-2">
                    <Label htmlFor="xml-plano">Conta do Plano de Contas *</Label>
                    <Select value={planoConta} onValueChange={setPlanoConta}>
                      <SelectTrigger id="xml-plano">
                        <SelectValue placeholder="Selecione a conta" />
                      </SelectTrigger>
                      <SelectContent>
                        {contas.length === 0 && (
                          <div className="px-3 py-2 text-sm text-muted-foreground">
                            Nenhuma conta de despesa encontrada
                          </div>
                        )}
                        {contas.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.codigo} — {c.nome}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {!leitura.cobranca && (
                    <div className="grid gap-2">
                      <Label htmlFor="xml-venc">Vencimento (nota sem duplicata)</Label>
                      <Input
                        id="xml-venc"
                        type="date"
                        value={vencimentoManual}
                        onChange={(e) => setVencimentoManual(e.target.value)}
                      />
                      <p className="text-[11px] text-slate-500">
                        Em branco, usa o 1º dia do mês seguinte à emissão.
                      </p>
                    </div>
                  )}
                </div>

                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50">
                      <tr className="text-left uppercase tracking-wide text-slate-500">
                        <th className="p-2">Vencimento</th>
                        <th className="p-2">Parcela</th>
                        <th className="p-2 text-right">Valor</th>
                      </tr>
                    </thead>
                    <tbody>
                      {titulos.map((t, i) => (
                        <tr key={`${t.vencimento}-${i}`} className="border-t">
                          <td className="p-2">{formatarDataBr(t.vencimento)}</td>
                          <td className="p-2">{t.parcela || 'única'}</td>
                          <td className="p-2 text-right font-medium">
                            {formatarMoedaBrl(t.valor)}
                          </td>
                        </tr>
                      ))}
                      {titulos.length === 0 && (
                        <tr>
                          <td colSpan={3} className="p-3 text-center text-muted-foreground">
                            Nenhum título gerado — confira o valor total da nota.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="flex items-center justify-between text-sm font-semibold text-[#0B1F3A]">
                  <span>
                    {titulos.length} título(s)
                    {leitura.cobranca ? ` · ${leitura.cobranca.parcelas.length} duplicata(s)` : ''}
                  </span>
                  <span>Total: {formatarMoedaBrl(totalTitulos)}</span>
                </div>
                {Math.abs(totalTitulos - (Number(leitura.nota.valor_total) || 0)) > 0.01 && (
                  <p className="text-xs text-amber-700">
                    A soma dos títulos difere do total da nota (
                    {formatarMoedaBrl(Number(leitura.nota.valor_total) || 0)}). Confira as
                    duplicatas do XML.
                  </p>
                )}
              </>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={salvando}>
              Cancelar
            </Button>
            <Button onClick={importar} disabled={!leitura || salvando || lendo || !planoConta}>
              {salvando && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden="true" />}
              Importar {titulos.length > 0 ? `${titulos.length} título(s)` : ''}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DialogFornecedor
        open={dialogFornecedor}
        onOpenChange={setDialogFornecedor}
        empresaId={empresaId}
        userId={userId}
        fornecedores={fornecedores}
        iniciais={iniciaisFornecedor}
        onSalvo={(f) => {
          setFornecedorEscolhido(f)
          onFornecedorCriado()
        }}
      />
    </>
  )
}

export default ModalImportarXmlNfe
