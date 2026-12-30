/**
 * Cadastro de fornecedor dentro do Contas a Pagar.
 *
 * O mesmo formulário serve aos três caminhos que geram fornecedor nesta tela:
 * - digitar o CNPJ e trazer os dados da Receita (rota oficial do backend);
 * - cadastrar a partir do emitente de um XML de NF-e importado;
 * - editar um cadastro existente.
 *
 * Duplicidade é tratada antes de salvar: CNPJ já cadastrado na mesma empresa
 * aponta o fornecedor existente em vez de criar um segundo registro com o mesmo
 * documento — o título precisa de um credor único para o histórico fechar.
 *
 * Se a consulta de CNPJ não estiver configurada no servidor, o formulário NÃO
 * trava: avisa e segue aceitando o preenchimento manual (validação do CNPJ
 * continua local).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Building2, Loader2, Search, TriangleAlert, CheckCircle2 } from 'lucide-react'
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
import { cnpjValido, mascararCnpj, somenteDigitos, type DadosCnpj } from '@/lib/cnpjCep'
import { buscarCnpj } from '@/services/cnpjService'
import { fornecedoresService } from '@/services/gestaoFinanceiraService'
import { normalizarNome } from '@/lib/importacaoNfeTitulo'
import type { FornecedorRecord } from '@/types/gestaoFinanceira'

export interface ValoresFornecedor {
  tipo_pessoa: 'PJ' | 'PF'
  cnpj_cpf: string
  razao_social: string
  nome_fantasia: string
  inscricao_estadual: string
  email: string
  telefone: string
  cep: string
  logradouro: string
  numero: string
  complemento: string
  bairro: string
  cidade: string
  estado: string
  prazo_entrega_dias: string
  observacoes: string
}

export const FORNECEDOR_VAZIO: ValoresFornecedor = {
  tipo_pessoa: 'PJ',
  cnpj_cpf: '',
  razao_social: '',
  nome_fantasia: '',
  inscricao_estadual: '',
  email: '',
  telefone: '',
  cep: '',
  logradouro: '',
  numero: '',
  complemento: '',
  bairro: '',
  cidade: '',
  estado: '',
  prazo_entrega_dias: '',
  observacoes: '',
}

interface Props {
  open: boolean
  onOpenChange: (aberto: boolean) => void
  /** Empresa em que o fornecedor será criado (relation obrigatória). */
  empresaId: string
  userId: string
  /** Fornecedores já cadastrados nas empresas ativas — usados no anti-duplicidade. */
  fornecedores: FornecedorRecord[]
  /** Registro em edição; null cria um novo. */
  fornecedor?: FornecedorRecord | null
  /** Dados iniciais (ex.: emitente do XML importado). */
  iniciais?: Partial<ValoresFornecedor>
  onSalvo: (fornecedor: FornecedorRecord) => void
}

export function DialogFornecedor({
  open,
  onOpenChange,
  empresaId,
  userId,
  fornecedores,
  fornecedor,
  iniciais,
  onSalvo,
}: Props) {
  const { toast } = useToast()
  const [valores, setValores] = useState<ValoresFornecedor>(FORNECEDOR_VAZIO)
  const [salvando, setSalvando] = useState(false)
  const [consultando, setConsultando] = useState(false)
  const [avisoConsulta, setAvisoConsulta] = useState('')
  const consultaRef = useRef(0)

  const set = (campo: keyof ValoresFornecedor, v: string) =>
    setValores((atual) => ({ ...atual, [campo]: v }))

  // Abre com os dados do registro em edição, dos iniciais (XML) ou vazio.
  useEffect(() => {
    if (!open) return
    setAvisoConsulta('')
    if (fornecedor) {
      setValores({
        tipo_pessoa: fornecedor.tipo_pessoa || 'PJ',
        cnpj_cpf: fornecedor.cnpj_cpf || '',
        razao_social: fornecedor.razao_social || '',
        nome_fantasia: fornecedor.nome_fantasia || '',
        inscricao_estadual: fornecedor.inscricao_estadual || '',
        email: fornecedor.email || '',
        telefone: fornecedor.telefone || '',
        cep: fornecedor.cep || '',
        logradouro: fornecedor.logradouro || '',
        numero: fornecedor.numero || '',
        complemento: fornecedor.complemento || '',
        bairro: fornecedor.bairro || '',
        cidade: fornecedor.cidade || '',
        estado: fornecedor.estado || '',
        prazo_entrega_dias: fornecedor.prazo_entrega_dias
          ? String(fornecedor.prazo_entrega_dias)
          : '',
        observacoes: fornecedor.observacoes || '',
      })
      return
    }
    setValores({ ...FORNECEDOR_VAZIO, ...(iniciais || {}) })
  }, [open, fornecedor, iniciais])

  const documentoDigitos = somenteDigitos(valores.cnpj_cpf)
  const documentoCompleto =
    valores.tipo_pessoa === 'PJ' ? documentoDigitos.length === 14 : documentoDigitos.length === 11

  /**
   * Fornecedor que já tem o mesmo documento (ou o mesmo nome, quando não há
   * documento). Ignora o próprio registro em edição.
   */
  const duplicado = useMemo(() => {
    const outros = fornecedores.filter((f) => f.id !== fornecedor?.id)
    if (documentoDigitos.length >= 11) {
      return outros.find((f) => somenteDigitos(f.cnpj_cpf || '') === documentoDigitos) || null
    }
    const nome = normalizarNome(valores.razao_social)
    if (nome.length < 4) return null
    return outros.find((f) => normalizarNome(f.razao_social) === nome) || null
  }, [fornecedores, fornecedor?.id, documentoDigitos, valores.razao_social])

  function aplicarDadosReceita(d: DadosCnpj) {
    setValores((atual) => ({
      ...atual,
      razao_social: d.razaoSocial || atual.razao_social,
      nome_fantasia: d.nomeFantasia || atual.nome_fantasia,
      cep: d.cep || atual.cep,
      logradouro: d.logradouro || atual.logradouro,
      numero: d.numero || atual.numero,
      complemento: d.complemento || atual.complemento,
      bairro: d.bairro || atual.bairro,
      cidade: d.cidade || atual.cidade,
      estado: d.estado || atual.estado,
      telefone: d.telefone || atual.telefone,
      email: d.email || atual.email,
    }))
  }

  /**
   * Consulta a Receita ao completar o CNPJ. A resposta antiga é descartada se o
   * usuário já digitou outro número (consultaRef), para não sobrescrever o que
   * ele está preenchendo agora.
   */
  async function consultarCnpj() {
    if (valores.tipo_pessoa !== 'PJ') return
    const digitos = somenteDigitos(valores.cnpj_cpf)
    if (digitos.length !== 14 || !cnpjValido(digitos)) return

    const minha = ++consultaRef.current
    setConsultando(true)
    setAvisoConsulta('')
    try {
      const r = await buscarCnpj(digitos)
      if (minha !== consultaRef.current) return
      if (r.ok) {
        aplicarDadosReceita(r.dados)
        if (r.dados.situacao && r.dados.situacao !== 'Ativa') {
          setAvisoConsulta(`Situação na Receita: ${r.dados.situacao}. Confira antes de salvar.`)
        }
        return
      }
      if (r.motivo === 'nao_configurado') {
        setAvisoConsulta(
          'A consulta automática de CNPJ não está ativa neste servidor. Os dados continuam sendo preenchidos à mão — o CNPJ é validado aqui mesmo.',
        )
      } else if (r.motivo === 'nao_encontrado') {
        setAvisoConsulta('CNPJ não encontrado na base da Receita. Confira o número.')
      } else if (r.motivo === 'invalido') {
        setAvisoConsulta('CNPJ inválido: os dígitos verificadores não conferem.')
      } else {
        setAvisoConsulta(
          'Não foi possível consultar a Receita agora. Preencha os dados manualmente e salve.',
        )
      }
    } finally {
      if (minha === consultaRef.current) setConsultando(false)
    }
  }

  async function salvar() {
    if (!empresaId || empresaId.startsWith('grupo-')) {
      toast({
        title: 'Empresa não definida',
        description: 'Selecione uma empresa no filtro global antes de cadastrar o fornecedor.',
        variant: 'destructive',
      })
      return
    }
    if (!valores.razao_social.trim()) {
      toast({
        title: 'Informe a razão social',
        description: 'A razão social (ou o nome) é obrigatória para o fornecedor.',
        variant: 'destructive',
      })
      return
    }
    // Duplicidade NUNCA passa em silencio: um segundo cadastro com o mesmo
    // documento divide o historico de titulos do credor. O aviso azul oferece
    // o cadastro existente; gravar assim mesmo exige confirmacao explicita
    // (caso real: mesmo CNPJ para duas filiais/empresas diferentes).
    if (!fornecedor && duplicado) {
      const mesmoCNPJ =
        documentoDigitos.length >= 11 &&
        somenteDigitos(duplicado.cnpj_cpf || '') === documentoDigitos
      const rotulo = duplicado.cnpj_cpf
        ? `${duplicado.razao_social} (${duplicado.cnpj_cpf})`
        : duplicado.razao_social
      const seguir = window.confirm(
        `Ja existe um fornecedor cadastrado com ${mesmoCNPJ ? 'este mesmo documento' : 'este mesmo nome'}:\n\n${rotulo}\n\n` +
          'Se for o mesmo fornecedor, cancele e clique em "Usar este fornecedor" — dois cadastros dividem o historico de titulos.\n\n' +
          'Cadastrar mesmo assim?',
      )
      if (!seguir) return
    }
    if (valores.cnpj_cpf.trim()) {
      const doc = somenteDigitos(valores.cnpj_cpf)
      const esperado = valores.tipo_pessoa === 'PJ' ? 14 : 11
      if (doc.length !== esperado) {
        toast({
          title: 'Documento incompleto',
          description:
            valores.tipo_pessoa === 'PJ'
              ? 'O CNPJ precisa ter 14 dígitos.'
              : 'O CPF precisa ter 11 dígitos.',
          variant: 'destructive',
        })
        return
      }
      if (valores.tipo_pessoa === 'PJ' && !cnpjValido(doc)) {
        toast({
          title: 'CNPJ inválido',
          description: 'Os dígitos verificadores não conferem. Confira o número.',
          variant: 'destructive',
        })
        return
      }
    }

    setSalvando(true)
    try {
      const corpo = {
        tipo_pessoa: valores.tipo_pessoa,
        cnpj_cpf: valores.cnpj_cpf.trim() || undefined,
        razao_social: valores.razao_social.trim(),
        nome_fantasia: valores.nome_fantasia.trim() || undefined,
        inscricao_estadual: valores.inscricao_estadual.trim() || undefined,
        email: valores.email.trim() || undefined,
        telefone: valores.telefone.trim() || undefined,
        cep: somenteDigitos(valores.cep) || undefined,
        logradouro: valores.logradouro.trim() || undefined,
        numero: valores.numero.trim() || undefined,
        complemento: valores.complemento.trim() || undefined,
        bairro: valores.bairro.trim() || undefined,
        cidade: valores.cidade.trim() || undefined,
        estado: valores.estado.trim().toUpperCase() || undefined,
        prazo_entrega_dias: valores.prazo_entrega_dias
          ? Number(valores.prazo_entrega_dias)
          : undefined,
        observacoes: valores.observacoes.trim() || undefined,
        ativo: true,
      }

      let salvo: FornecedorRecord
      if (fornecedor) {
        salvo = await fornecedoresService.atualizar(fornecedor.id, corpo)
        toast({ title: 'Fornecedor atualizado', description: corpo.razao_social })
      } else {
        salvo = await fornecedoresService.criar({
          ...corpo,
          empresaId,
          userId,
        })
        toast({ title: 'Fornecedor cadastrado', description: corpo.razao_social })
      }
      onSalvo(salvo)
      onOpenChange(false)
    } catch (e: any) {
      const errosCampo: string[] = e?.response?.data
        ? Object.entries(e.response.data)
            .map(([campo, info]: [string, any]) => `${campo}: ${info?.message || 'inválido'}`)
            .slice(0, 4)
        : []
      toast({
        title: 'Erro ao salvar fornecedor',
        description: errosCampo.join(' · ') || e?.message || 'Tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto overscroll-contain sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-blue-600" aria-hidden="true" />
            {fornecedor ? 'Editar fornecedor' : 'Novo fornecedor'}
          </DialogTitle>
          <DialogDescription>
            O fornecedor fica ligado ao título a pagar, para o histórico por credor. O CNPJ é
            validado e, se a consulta estiver ativa, os dados vêm da Receita.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-2">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="grid gap-2">
              <Label htmlFor="forn-tipo">Tipo</Label>
              <Select
                value={valores.tipo_pessoa}
                onValueChange={(v) => set('tipo_pessoa', v as 'PJ' | 'PF')}
              >
                <SelectTrigger id="forn-tipo">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="PJ">Pessoa jurídica (CNPJ)</SelectItem>
                  <SelectItem value="PF">Pessoa física (CPF)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor="forn-doc">{valores.tipo_pessoa === 'PJ' ? 'CNPJ' : 'CPF'}</Label>
              <div className="flex gap-2">
                <Input
                  id="forn-doc"
                  value={valores.cnpj_cpf}
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder={
                    valores.tipo_pessoa === 'PJ' ? '00.000.000/0000-00' : '000.000.000-00'
                  }
                  onChange={(e) =>
                    set(
                      'cnpj_cpf',
                      valores.tipo_pessoa === 'PJ'
                        ? mascararCnpj(e.target.value)
                        : e.target.value.replace(/\D/g, '').slice(0, 11),
                    )
                  }
                  onBlur={() => {
                    if (documentoCompleto) consultarCnpj()
                  }}
                />
                {valores.tipo_pessoa === 'PJ' && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={consultarCnpj}
                    disabled={!documentoCompleto || consultando}
                    title="Buscar os dados do CNPJ na Receita"
                  >
                    {consultando ? (
                      <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Search className="mr-1 h-4 w-4" aria-hidden="true" />
                    )}
                    Buscar
                  </Button>
                )}
              </div>
              {valores.tipo_pessoa === 'PJ' &&
                documentoDigitos.length === 14 &&
                !cnpjValido(documentoDigitos) && (
                  <p className="text-xs text-red-600">CNPJ inválido: os dígitos não conferem.</p>
                )}
            </div>
          </div>

          {avisoConsulta && (
            <div
              className="flex gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200"
              role="status"
            >
              <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{avisoConsulta}</span>
            </div>
          )}

          {duplicado && (
            <div
              className="rounded-md border border-blue-300 bg-blue-50 px-3 py-2 text-xs text-blue-900 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-100"
              role="alert"
            >
              <p className="flex items-center gap-1.5 font-semibold">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Este fornecedor já está cadastrado
              </p>
              <p className="mt-1">
                {duplicado.razao_social}
                {duplicado.cnpj_cpf ? ` · ${duplicado.cnpj_cpf}` : ''}. Se for o mesmo, use o
                cadastro existente em vez de criar outro — dois cadastros com o mesmo CNPJ dividem o
                histórico de títulos.
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="mt-2 h-7 text-xs"
                onClick={() => {
                  onSalvo(duplicado)
                  onOpenChange(false)
                }}
              >
                Usar este fornecedor
              </Button>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="forn-razao">Razão social / nome *</Label>
              <Input
                id="forn-razao"
                value={valores.razao_social}
                onChange={(e) => set('razao_social', e.target.value)}
                autoComplete="off"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="forn-fantasia">Nome fantasia</Label>
              <Input
                id="forn-fantasia"
                value={valores.nome_fantasia}
                onChange={(e) => set('nome_fantasia', e.target.value)}
                autoComplete="off"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="grid gap-2">
              <Label htmlFor="forn-ie">Inscrição estadual</Label>
              <Input
                id="forn-ie"
                value={valores.inscricao_estadual}
                onChange={(e) => set('inscricao_estadual', e.target.value)}
                autoComplete="off"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="forn-email">E-mail</Label>
              <Input
                id="forn-email"
                type="email"
                value={valores.email}
                onChange={(e) => set('email', e.target.value)}
                autoComplete="off"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="forn-fone">Telefone</Label>
              <Input
                id="forn-fone"
                value={valores.telefone}
                onChange={(e) => set('telefone', e.target.value)}
                autoComplete="off"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="grid gap-2">
              <Label htmlFor="forn-cep">CEP</Label>
              <Input
                id="forn-cep"
                value={valores.cep}
                inputMode="numeric"
                onChange={(e) => set('cep', e.target.value)}
                autoComplete="off"
              />
            </div>
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor="forn-logradouro">Logradouro</Label>
              <Input
                id="forn-logradouro"
                value={valores.logradouro}
                onChange={(e) => set('logradouro', e.target.value)}
                autoComplete="off"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="forn-numero">Número</Label>
              <Input
                id="forn-numero"
                value={valores.numero}
                onChange={(e) => set('numero', e.target.value)}
                autoComplete="off"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="grid gap-2">
              <Label htmlFor="forn-compl">Complemento</Label>
              <Input
                id="forn-compl"
                value={valores.complemento}
                onChange={(e) => set('complemento', e.target.value)}
                autoComplete="off"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="forn-bairro">Bairro</Label>
              <Input
                id="forn-bairro"
                value={valores.bairro}
                onChange={(e) => set('bairro', e.target.value)}
                autoComplete="off"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="forn-cidade">Cidade</Label>
              <Input
                id="forn-cidade"
                value={valores.cidade}
                onChange={(e) => set('cidade', e.target.value)}
                autoComplete="off"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="forn-uf">UF</Label>
              <Input
                id="forn-uf"
                maxLength={2}
                value={valores.estado}
                onChange={(e) => set('estado', e.target.value.toUpperCase())}
                autoComplete="off"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="forn-prazo">Prazo de entrega (dias)</Label>
              <Input
                id="forn-prazo"
                type="number"
                min={0}
                value={valores.prazo_entrega_dias}
                onChange={(e) => set('prazo_entrega_dias', e.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="forn-obs">Observações</Label>
              <Textarea
                id="forn-obs"
                rows={2}
                value={valores.observacoes}
                onChange={(e) => set('observacoes', e.target.value)}
              />
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={salvando}>
            Cancelar
          </Button>
          <Button onClick={salvar} disabled={salvando || consultando}>
            {salvando && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden="true" />}
            {fornecedor ? 'Salvar alterações' : 'Cadastrar fornecedor'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default DialogFornecedor
