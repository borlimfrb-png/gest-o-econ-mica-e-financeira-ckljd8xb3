/**
 * Modal de criação/edição de título (Contas a Pagar ou Contas a Receber).
 * Amarra o título a uma conta do Plano de Contas (obrigatório) e a um centro
 * de custo (opcional). Valores em R$ com vírgula (padrão pt-BR dos modais).
 *
 * Conta bancária (opcional, relation contas_bancarias): pré-selecionada
 * automaticamente quando um boleto foi aplicado — encontrarContaDoBanco casa o
 * banco emissor da linha digitável com as contas do Controle Bancário. Boleto
 * de arrecadação não tem banco emissor: nenhuma pré-seleção e nenhum aviso.
 *
 * Fornecedor (Contas a Pagar): o campo "Fornecedor / credor" deixou de ser só
 * texto livre. Agora lista os fornecedores cadastrados, busca por nome/CNPJ e
 * permite cadastrar um novo sem sair do modal. O boleto NÃO traz o nome do
 * beneficiário, então quando o campo está vazio a tela mostra o checklist do
 * que falta para gravar — antes o botão simplesmente não salvava e o usuário
 * não sabia por quê.
 */
import { useEffect, useMemo, useState } from 'react'
import { Building2, ListTree, Plus, ScanLine } from 'lucide-react'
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
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { parseNumeroBrl } from '@/lib/inputValorBrl'
import { garantirSessaoValida } from '@/lib/sessao'
import { pendenciasDoTitulo } from '@/lib/importacaoNfeTitulo'
import { titulosService, type TipoTitulo, type TituloRecord } from '@/services/titulosService'
import type { BoletoInterpretado } from '@/lib/boletoFebraban'
import type { FornecedorRecord } from '@/types/gestaoFinanceira'
import { DialogFornecedor } from './DialogFornecedor'
import { DialogConsultarPlanoCentro } from './DialogConsultarPlanoCentro'
import {
  encontrarContaDoBanco,
  type ContaBancariaLike,
  type MatchContaBancaria,
} from '@/lib/matchContaBancaria'
import { formatarDataBr } from './formatarDatas'

export interface ContaPlanoOpcao {
  id: string
  codigo: string
  nome: string
}

export interface CentroOpcao {
  id: string
  nome: string
}

export interface TituloFormValores {
  parte: string
  descricao: string
  documento: string
  valor: string
  data_emissao: string
  vencimento: string
  plano_conta: string
  centro: string
  forma_pagamento: string
  observacoes: string
  conta_bancaria: string
  /** Relation opcional → fornecedores (migração 0136). */
  fornecedor: string
}

const vazio: TituloFormValores = {
  parte: '',
  descricao: '',
  documento: '',
  valor: '',
  data_emissao: new Date().toISOString().slice(0, 10),
  vencimento: '',
  plano_conta: '',
  centro: '',
  forma_pagamento: '',
  observacoes: '',
  conta_bancaria: '',
  fornecedor: '',
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Dados lidos no leitor de boleto (estado da TELA, sobrevive a remontagens). */
  boletoPendente: BoletoInterpretado | null
  /** Consome o boleto pendente após aplicá-lo (a tela limpa o estado). */
  onBoletoAplicado: () => void
  /** Abre o leitor de boleto que vive na TELA (fora deste Dialog) — evita o
   * bug do Dialog aninhado: ao fechar o leitor interno, o modal do título
   * fechava junto e o usuário perdia os dados lidos ("clico em usar e nada
   * acontece"). O clique em "usar" agora sempre reabre este formulário. */
  onLerBoleto: () => void
  tipo: TipoTitulo
  titulo: TituloRecord | null
  contas: ContaPlanoOpcao[]
  centros: CentroOpcao[]
  /** Contas bancárias do Controle Bancário (filtro global aplicado pela tela). */
  contasBancarias: ContaBancariaLike[]
  /** Fornecedores cadastrados das empresas ativas (só Contas a Pagar). */
  fornecedores: FornecedorRecord[]
  /** Recarrega a lista de fornecedores depois de um cadastro novo. */
  onFornecedorSalvo: (f: FornecedorRecord) => void
  /** Recarrega centros de custo depois de criar um dentro do título. */
  onCentroCriado: (centro: { id: string; nome: string }) => void
  empresaId: string
  userId: string
  onSalvo: () => void
}

export function ModalTituloFinanceiro({
  open,
  onOpenChange,
  boletoPendente,
  onBoletoAplicado,
  onLerBoleto,
  tipo,
  titulo,
  contas,
  centros,
  contasBancarias,
  fornecedores,
  onFornecedorSalvo,
  onCentroCriado,
  empresaId,
  userId,
  onSalvo,
}: Props) {
  const { toast } = useToast()
  const isPagar = tipo === 'pagar'
  const [valores, setValores] = useState<TituloFormValores>(vazio)
  const [salvando, setSalvando] = useState(false)
  const [boletoAplicado, setBoletoAplicado] = useState(false)
  /** Resultado do casamento banco do boleto × contas cadastradas (aviso). */
  const [matchBanco, setMatchBanco] = useState<MatchContaBancaria | null>(null)

  /** Busca do fornecedor e cadastro rápido sem sair do título. */
  const [buscaFornecedor, setBuscaFornecedor] = useState('')
  const [listaFornecedorAberta, setListaFornecedorAberta] = useState(false)
  const [dialogFornecedor, setDialogFornecedor] = useState(false)
  /** Consulta de plano de contas e centro de custo sem sair do título. */
  const [dialogConsulta, setDialogConsulta] = useState(false)
  /** Por que o título ainda não pode ser gravado (lista vazia = pode). */
  const pendencias = pendenciasDoTitulo({
    parte: valores.parte,
    descricao: valores.descricao,
    valor: parseNumeroBrl(valores.valor),
    vencimento: valores.vencimento,
    plano_conta: valores.plano_conta,
  })

  /** Fornecedores filtrados pela busca (nome, fantasia ou CNPJ/CPF). */
  const fornecedoresFiltrados = useMemo(() => {
    const termo = buscaFornecedor.trim().toLowerCase()
    const digitos = termo.replace(/\D/g, '')
    if (!termo) return fornecedores.slice(0, 20)
    return fornecedores
      .filter((f) => {
        const nome = `${f.razao_social} ${f.nome_fantasia || ''}`.toLowerCase()
        const doc = (f.cnpj_cpf || '').replace(/\D/g, '')
        return nome.includes(termo) || (digitos.length >= 3 && doc.includes(digitos))
      })
      .slice(0, 20)
  }, [fornecedores, buscaFornecedor])

  useEffect(() => {
    setBoletoAplicado(false)
    if (!open) return
    if (titulo) {
      setValores({
        parte: titulo.parte || '',
        descricao: titulo.descricao || '',
        documento: titulo.documento || '',
        valor: titulo.valor ? String(titulo.valor).replace('.', ',') : '',
        data_emissao: titulo.data_emissao ? titulo.data_emissao.slice(0, 10) : '',
        vencimento: titulo.vencimento ? titulo.vencimento.slice(0, 10) : '',
        plano_conta: titulo.plano_conta || '',
        centro: titulo.centro || '',
        forma_pagamento: titulo.forma_pagamento || '',
        observacoes: titulo.observacoes || '',
        conta_bancaria: titulo.conta_bancaria || '',
        fornecedor: titulo.fornecedor || '',
      })
    } else {
      setValores(vazio)
    }
    setMatchBanco(null)
  }, [open, titulo])

  const set = (campo: keyof TituloFormValores, v: string) =>
    setValores((atual) => ({ ...atual, [campo]: v }))

  /** Aplica os dados lidos do boleto ao formulário — o usuário confere antes de salvar. */
  function aplicarBoleto(dados: BoletoInterpretado) {
    setValores((atual) => ({
      ...atual,
      valor:
        dados.valor !== null && dados.valor > 0
          ? dados.valor.toFixed(2).replace('.', ',')
          : atual.valor,
      vencimento: dados.vencimento || atual.vencimento,
      forma_pagamento: atual.forma_pagamento.trim() || 'Boleto',
      descricao: atual.descricao.trim() || `Boleto ${dados.bancoNome || dados.banco}`.trim(),
      observacoes: [
        atual.observacoes?.trim() || '',
        `Linha digitável: ${dados.linhaDigitavelFormatada}`,
      ]
        .filter(Boolean)
        .join('\n'),
    }))
    // Pré-seleciona a conta bancária do banco emissor do boleto (opcional —
    // nunca bloqueia o salvar). Arrecadação: match volta arrecadacao=true e
    // conta null, sem aviso.
    const match = encontrarContaDoBanco(dados.linhaDigitavel || dados.codigoBarras, contasBancarias)
    setMatchBanco(match)
    if (match.conta) {
      const contaId = match.conta.id
      setValores((atual) => ({ ...atual, conta_bancaria: contaId }))
    }
  }

  // Aplica o boleto lido no leitor da tela. O estado pendente mora na TELA:
  // mesmo que este modal tenha sido fechado/desmontado durante a leitura
  // (re-login inline, realtime, quirk do Dialog aninhado), o clique em "usar"
  // reabre o formulário com valor e vencimento preenchidos — e os demais
  // campos continuam editáveis abaixo.
  useEffect(() => {
    if (!open || !boletoPendente) return
    aplicarBoleto(boletoPendente)
    setBoletoAplicado(true)
    onBoletoAplicado()
    // aplicarBoleto é estável o suficiente: roda só quando um novo boleto
    // pendente chega com o modal aberto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, boletoPendente])

  const valorNumerico = useMemo(() => parseNumeroBrl(valores.valor), [valores.valor])

  const validaErros = useMemo(() => {
    const erros: string[] = []
    if (!valores.parte.trim()) erros.push(isPagar ? 'Fornecedor/credor' : 'Cliente')
    if (!valores.descricao.trim()) erros.push('Descrição')
    if (!valorNumerico || valorNumerico <= 0) erros.push('Valor')
    if (!valores.vencimento) erros.push('Vencimento')
    if (!valores.plano_conta) erros.push('Conta do Plano de Contas')
    return erros
  }, [valores, valorNumerico, isPagar])

  async function salvar() {
    if (validaErros.length) {
      toast({
        title: 'Preencha os campos obrigatórios',
        description: validaErros.join(', '),
        variant: 'destructive',
      })
      return
    }
    // A coleção exige relation real de empresas: sem empresa resolvida (ou um
    // id 'grupo-XXX') o create falharia no backend — bloqueia aqui com mensagem
    // clara e o modal aberto, em vez de morrer silenciosamente.
    if (!empresaId || empresaId.startsWith('grupo-')) {
      toast({
        title: 'Empresa não definida',
        description:
          'Selecione uma empresa no filtro global antes de salvar o título (não é possível gravar com um grupo selecionado).',
        variant: 'destructive',
      })
      return
    }
    if (!userId) {
      toast({
        title: 'Usuário não autenticado',
        description: 'Refaça o login para salvar o título.',
        variant: 'destructive',
      })
      return
    }
    setSalvando(true)
    try {
      // Renova o token antes de gravar quando perto de expirar. Sem isso o
      // create saía com token vencido (ou o guard de auth expulsava o usuário
      // para "/" antes do POST) — o boleto era lido e nada era gravado.
      const sessao = await garantirSessaoValida()
      if (!sessao.ok) {
        toast({
          title: 'Sessão expirada — faça login novamente',
          description:
            'Refaça o login no aviso exibido para continuar. O modal permanece aberto e os dados do boleto foram preservados.',
          variant: 'destructive',
        })
        return
      }
      const dados = {
        empresa: empresaId,
        user: userId,
        parte: valores.parte.trim(),
        descricao: valores.descricao.trim(),
        documento: valores.documento.trim() || undefined,
        valor: valorNumerico,
        data_emissao: valores.data_emissao || undefined,
        vencimento: valores.vencimento,
        plano_conta: valores.plano_conta,
        centro: valores.centro || undefined,
        forma_pagamento: valores.forma_pagamento.trim() || undefined,
        observacoes: valores.observacoes.trim() || undefined,
        // Relation opcional contas_bancarias — o vínculo bancário NUNCA
        // bloqueia o salvar: falha de match apenas não pré-seleciona.
        conta_bancaria: valores.conta_bancaria || undefined,
        // Relation opcional fornecedores (migração 0136). Só vai quando o credor
        // foi escolhido/cadastrado — título com nome livre continua válido.
        fornecedor: valores.fornecedor || undefined,
      }
      if (titulo) {
        await titulosService.atualizar(tipo, titulo.id, dados)
        toast({ title: 'Título atualizado com sucesso' })
      } else {
        await titulosService.criar(tipo, dados)
        toast({ title: `Título a ${isPagar ? 'pagar' : 'receber'} cadastrado com sucesso` })
      }
      onOpenChange(false)
      onSalvo()
    } catch (e: any) {
      // Erros de campo do PocketBase (validação da coleção) chegam como
      // response.data.{campo}.message — mostrar o campo afetado, não só o genérico.
      const errosCampo: string[] = e?.response?.data
        ? Object.entries(e.response.data)
            .map(([campo, info]: [string, any]) => `${campo}: ${info?.message || 'inválido'}`)
            .slice(0, 5)
        : []
      toast({
        title: 'Erro ao salvar título',
        description:
          errosCampo.join(' · ') || e?.message || 'Tente novamente — o título não foi gravado.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto overscroll-contain sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {titulo ? 'Editar' : 'Novo'} título a {isPagar ? 'pagar' : 'receber'}
            </DialogTitle>
            <DialogDescription>
              {isPagar
                ? 'Cadastre a obrigação financeira amarrada ao Plano de Contas e ao centro de custo.'
                : 'Cadastre o direito de recebimento amarrado ao Plano de Contas e ao centro de custo.'}
            </DialogDescription>
            {isPagar && (
              <div className="flex justify-end pt-1">
                <Button type="button" size="sm" variant="outline" onClick={onLerBoleto}>
                  <ScanLine className="mr-1 h-4 w-4" aria-hidden="true" />
                  Ler boleto
                </Button>
              </div>
            )}
            {isPagar && boletoAplicado && (
              <div
                className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
                role="status"
              >
                Dados do boleto aplicados: valor e vencimento preenchidos. Complete os demais campos
                (fornecedor, descrição, Plano de Contas) e clique em “Cadastrar título”.
              </div>
            )}
            {isPagar &&
              boletoAplicado &&
              matchBanco &&
              !matchBanco.arrecadacao &&
              matchBanco.bancoCodigo &&
              !matchBanco.conta && (
                <div
                  className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200"
                  role="alert"
                >
                  Banco {matchBanco.bancoCodigo}
                  {matchBanco.bancoNome ? ` — ${matchBanco.bancoNome}` : ''} não está cadastrado no
                  Controle Bancário — selecione a conta manualmente abaixo ou cadastre-a depois.
                </div>
              )}
          </DialogHeader>

          <div className="grid gap-4 py-2">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="relative grid gap-2">
                <Label htmlFor="titulo-parte">
                  {isPagar ? 'Fornecedor / credor *' : 'Cliente *'}
                </Label>
                <div className="flex gap-2">
                  <Input
                    id="titulo-parte"
                    value={valores.parte}
                    onChange={(e) => {
                      set('parte', e.target.value)
                      set('fornecedor', '')
                      if (isPagar) {
                        setBuscaFornecedor(e.target.value)
                        setListaFornecedorAberta(true)
                      }
                    }}
                    onFocus={() => isPagar && setListaFornecedorAberta(true)}
                    placeholder={
                      isPagar ? 'Busque o fornecedor ou digite o nome' : 'Ex.: Cliente XYZ S.A.'
                    }
                    autoComplete="off"
                  />
                  {isPagar && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setDialogFornecedor(true)}
                      title="Cadastrar um fornecedor novo"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  )}
                </div>
                {isPagar && listaFornecedorAberta && fornecedores.length > 0 && (
                  <div className="absolute top-full z-20 max-h-56 w-full overflow-y-auto rounded-md border bg-white shadow-md dark:bg-slate-900">
                    {fornecedoresFiltrados.length === 0 && (
                      <p className="px-3 py-2 text-xs text-muted-foreground">
                        Nenhum fornecedor com esse nome ou CNPJ.
                      </p>
                    )}
                    {fornecedoresFiltrados.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        className="flex w-full flex-col items-start px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800"
                        onClick={() => {
                          setValores((atual) => ({
                            ...atual,
                            parte: f.razao_social,
                            fornecedor: f.id,
                            documento: atual.documento || f.cnpj_cpf || '',
                          }))
                          setBuscaFornecedor('')
                          setListaFornecedorAberta(false)
                        }}
                      >
                        <span className="font-medium">{f.razao_social}</span>
                        {f.cnpj_cpf && (
                          <span className="text-[11px] text-muted-foreground">{f.cnpj_cpf}</span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="grid gap-2">
                <Label htmlFor="titulo-descricao">Descrição *</Label>
                <Input
                  id="titulo-descricao"
                  value={valores.descricao}
                  onChange={(e) => set('descricao', e.target.value)}
                  placeholder="Ex.: Compra de matéria-prima"
                  autoComplete="off"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="grid gap-2">
                <Label htmlFor="titulo-documento">Documento / nº nota</Label>
                <Input
                  id="titulo-documento"
                  value={valores.documento}
                  onChange={(e) => set('documento', e.target.value)}
                  placeholder="Opcional"
                  autoComplete="off"
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="titulo-valor">Valor (R$) *</Label>
                <Input
                  id="titulo-valor"
                  inputMode="decimal"
                  value={valores.valor}
                  onChange={(e) => set('valor', e.target.value)}
                  placeholder="0,00"
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="titulo-emissao">Data de emissão</Label>
                <Input
                  id="titulo-emissao"
                  type="date"
                  value={valores.data_emissao}
                  onChange={(e) => set('data_emissao', e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="grid gap-2">
                <Label htmlFor="titulo-vencimento">Vencimento *</Label>
                <Input
                  id="titulo-vencimento"
                  type="date"
                  value={valores.vencimento}
                  onChange={(e) => set('vencimento', e.target.value)}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="titulo-plano">
                  Conta do Plano de Contas ({isPagar ? 'despesa/saída' : 'receita/entrada'}) *
                </Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 justify-start px-2 text-xs"
                  onClick={() => setDialogConsulta(true)}
                >
                  <ListTree className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                  Consultar plano e centro de custo
                </Button>
                <Select value={valores.plano_conta} onValueChange={(v) => set('plano_conta', v)}>
                  <SelectTrigger id="titulo-plano">
                    <SelectValue placeholder="Selecione a conta" />
                  </SelectTrigger>
                  <SelectContent>
                    {contas.length === 0 && (
                      <div className="px-3 py-2 text-sm text-muted-foreground">
                        Nenhuma conta {isPagar ? 'de despesa/saída' : 'de receita/entrada'}{' '}
                        encontrada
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
              <div className="grid gap-2">
                <Label htmlFor="titulo-centro">Centro de custo</Label>
                <Select
                  value={valores.centro}
                  onValueChange={(v) => set('centro', v === 'none' ? '' : v)}
                >
                  <SelectTrigger id="titulo-centro">
                    <SelectValue placeholder="Opcional" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sem centro</SelectItem>
                    {centros.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="titulo-conta-bancaria">Conta bancária (opcional)</Label>
                <Select
                  value={valores.conta_bancaria}
                  onValueChange={(v) => set('conta_bancaria', v === 'none' ? '' : v)}
                >
                  <SelectTrigger id="titulo-conta-bancaria">
                    <SelectValue placeholder="Opcional — usada na baixa/conciliação" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sem conta bancária</SelectItem>
                    {contasBancarias.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.apelido || c.banco}
                        {c.banco && c.apelido ? ` (${c.banco})` : ''}
                        {c.agencia || c.conta
                          ? ` · ${[c.agencia, c.conta].filter(Boolean).join('/')}`
                          : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="titulo-forma">
                  Forma de {isPagar ? 'pagamento' : 'recebimento'}
                </Label>
                <Input
                  id="titulo-forma"
                  value={valores.forma_pagamento}
                  onChange={(e) => set('forma_pagamento', e.target.value)}
                  placeholder="Opcional (PIX, boleto, transferência…)"
                  autoComplete="off"
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="titulo-obs">Observações</Label>
                <Textarea
                  id="titulo-obs"
                  value={valores.observacoes}
                  onChange={(e) => set('observacoes', e.target.value)}
                  rows={2}
                  placeholder="Opcional"
                />
              </div>
            </div>

            {titulo && (
              <p className="text-xs text-muted-foreground">
                Cadastrado em {formatarDataBr(titulo.created)}.
              </p>
            )}
          </div>

          <DialogFooter>
            <div className="mr-auto text-xs text-amber-700" role="status">
              {pendencias.length > 0 && (
                <>
                  <span className="font-semibold">Falta para salvar: </span>
                  {pendencias.join(' · ')}
                </>
              )}
            </div>
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={salvando}>
              Cancelar
            </Button>
            <Button onClick={salvar} disabled={salvando}>
              {salvando ? 'Salvando…' : titulo ? 'Salvar alterações' : 'Cadastrar título'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DialogConsultarPlanoCentro
        open={dialogConsulta}
        onOpenChange={setDialogConsulta}
        empresaId={empresaId}
        userId={userId}
        contas={contas}
        centros={centros}
        contaSelecionada={valores.plano_conta}
        tipoCentroSugerido={isPagar ? 'Despesa' : 'Receita'}
        onEscolherConta={(id) => set('plano_conta', id)}
        onCentroCriado={(centro) => {
          onCentroCriado(centro)
          set('centro', centro.id)
        }}
      />

      <DialogFornecedor
        open={dialogFornecedor}
        onOpenChange={setDialogFornecedor}
        empresaId={empresaId}
        userId={userId}
        fornecedores={fornecedores}
        onSalvo={(f) => {
          // Cadastro novo dentro do título: já preenche o credor com ele.
          setValores((atual) => ({
            ...atual,
            parte: f.razao_social,
            fornecedor: f.id,
            documento: atual.documento || f.cnpj_cpf || '',
          }))
          setListaFornecedorAberta(false)
          onFornecedorSalvo(f)
        }}
      />
    </>
  )
}
