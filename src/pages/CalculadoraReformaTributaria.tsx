/**
 * Calculadora — Reforma Tributária (CBS / IBS / Imposto Seletivo).
 *
 * Usa o MOTOR OFICIAL da Receita Federal (Calculadora de Tributos do Consumo,
 * consumo.tributos.gov.br): a operação é montada aqui, enviada pelo backend do
 * sistema (proxy sem CORS) e o resultado — valores, alíquotas efetivas, memória
 * de cálculo e erros por item — vem todo do motor. Nada é recalculado por
 * conta própria e nada é gravado.
 *
 * Ligada ao filtro global (empresa e exercício): o município/UF vêm do código
 * IBGE do cadastro da empresa; a data do fato gerador parte do exercício
 * selecionado.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Building2,
  Calculator,
  Calendar,
  CheckCircle2,
  ChevronDown,
  FileSpreadsheet,
  Info,
  Landmark,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  Scale,
  Trash2,
} from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useFilter } from '@/contexts/FilterContext'
import { useMinhaEmpresa } from '@/contexts/MinhaEmpresaContext'
import { useToast } from '@/hooks/use-toast'
import {
  calcularNoMotorOficial,
  exigeAliquotasNominais,
  formatarMoeda,
  formatarPercentual,
  getAliquotaMunicipio,
  getAliquotaUf,
  getAliquotaUniao,
  getClassificacoes,
  getCstCbsIbs,
  getMunicipios,
  getUfs,
  getVersaoMotor,
  numeroApi,
  parseValor,
  TIPOS_DOCUMENTO,
  ufDoCodigoIbge,
  type ClassificacaoTributaria,
  type CstGrupo,
  type ItemRtc,
  type MunicipioRtc,
  type ObjetoResultadoRtc,
  type OperacaoRtc,
  type TotalIbscbs,
  type UfRtc,
  type VersaoMotorRtc,
} from '@/services/calculadoraRtcService'

const labelCls = 'text-[10px] text-slate-500 font-semibold uppercase tracking-wide'
const inputCls =
  'w-full h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500'

type ItemForm = {
  id: string
  descricao: string
  nomenclatura: 'ncm' | 'nbs'
  codigo: string
  cst: string
  cClassTrib: string
  baseCalculo: string
  quantidade: string
  unidade: string
  pctCbs: string
  pctIbsEstadual: string
  pctIbsMunicipal: string
}

function novoItemForm(): ItemForm {
  return {
    id: `it-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    descricao: '',
    nomenclatura: 'ncm',
    codigo: '',
    cst: '000',
    cClassTrib: '000001',
    baseCalculo: '',
    quantidade: '',
    unidade: 'UN',
    pctCbs: '8,8',
    pctIbsEstadual: '0,10',
    pctIbsMunicipal: '0',
  }
}

function dataBR(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso
  const [a, m, d] = iso.split('-')
  return `${d}/${m}/${a}`
}

export default function CalculadoraReformaTributaria() {
  const {
    empresas,
    selectedEmpresaId,
    setSelectedEmpresaId,
    selectedAno,
    setSelectedAno,
    anosDisponiveis,
    selectedEmpresa,
  } = useFilter()
  const { minhaEmpresa, logoUrl } = useMinhaEmpresa()
  const { toast } = useToast()

  const [dataFatoGerador, setDataFatoGerador] = useState(`${selectedAno}-12-31`)
  const [uf, setUf] = useState('SP')
  const [municipioCodigo, setMunicipioCodigo] = useState('')
  const [tpDoc, setTpDoc] = useState(55)
  const [itens, setItens] = useState<ItemForm[]>([novoItemForm()])

  const [ufs, setUfs] = useState<UfRtc[]>([])
  const [municipios, setMunicipios] = useState<MunicipioRtc[]>([])
  const [cstGrupos, setCstGrupos] = useState<CstGrupo[]>([])
  const [classificacoes, setClassificacoes] = useState<ClassificacaoTributaria[]>([])
  const [versao, setVersao] = useState<VersaoMotorRtc | null>(null)
  const [aliquotas, setAliquotas] = useState<{
    uniao: number | null
    uf: number | null
    municipio: number | null
  }>({ uniao: null, uf: null, municipio: null })

  const [carregandoTabelas, setCarregandoTabelas] = useState(false)
  const [calculando, setCalculando] = useState(false)
  const [resultado, setResultado] = useState<ObjetoResultadoRtc[] | null>(null)
  const [total, setTotal] = useState<TotalIbscbs | null>(null)
  const [erroGeral, setErroGeral] = useState<string | null>(null)
  const [memoriasAbertas, setMemoriasAbertas] = useState<Record<number, boolean>>({})

  const exigeNominais = exigeAliquotasNominais(dataFatoGerador)
  const codigoIbgeCadastro = (minhaEmpresa?.codigo_ibge || '').replace(/\D/g, '')
  const ufCadastro = ufDoCodigoIbge(codigoIbgeCadastro)
  const ufSelecionada = useMemo(() => ufs.find((u) => u.sigla === uf), [ufs, uf])

  // Exercício do filtro global → data do fato gerador (31/12 do exercício).
  useEffect(() => {
    setDataFatoGerador(`${selectedAno}-12-31`)
  }, [selectedAno])

  // Município e UF do cadastro da empresa (quando preenchidos).
  useEffect(() => {
    if (ufCadastro) setUf(ufCadastro)
    if (codigoIbgeCadastro.length === 7) setMunicipioCodigo(codigoIbgeCadastro)
  }, [ufCadastro, codigoIbgeCadastro])

  /* -------------------------------- tabelas -------------------------------- */

  const carregarTabelas = useCallback(
    async (data: string) => {
      setCarregandoTabelas(true)
      try {
        const [rUfs, rCst, rClas, rVersao] = await Promise.all([
          getUfs(),
          getCstCbsIbs(data),
          getClassificacoes(data),
          getVersaoMotor(),
        ])
        if (Array.isArray(rUfs.dados)) setUfs(rUfs.dados)
        if (Array.isArray(rCst.dados)) setCstGrupos(rCst.dados)
        if (Array.isArray(rClas.dados)) setClassificacoes(rClas.dados)
        if (rVersao.dados) setVersao(rVersao.dados)
      } catch (erro) {
        console.error('Falha ao carregar as tabelas oficiais da Receita', erro)
        toast({
          variant: 'destructive',
          title: 'Tabelas oficiais indisponíveis',
          description: 'Não foi possível consultar as tabelas da Receita agora.',
        })
      } finally {
        setCarregandoTabelas(false)
      }
    },
    [toast],
  )

  useEffect(() => {
    void carregarTabelas(dataFatoGerador)
  }, [carregarTabelas, dataFatoGerador])

  // Municípios da UF escolhida (o motor exige o código IBGE do município).
  useEffect(() => {
    let ativo = true
    if (!uf) {
      setMunicipios([])
      return
    }
    void (async () => {
      const r = await getMunicipios(uf)
      if (ativo && Array.isArray(r.dados)) setMunicipios(r.dados)
    })()
    return () => {
      ativo = false
    }
  }, [uf])

  // Alíquotas de referência vigentes na data (podem não existir: 404).
  useEffect(() => {
    let ativo = true
    void (async () => {
      const [uniao, ufRef, munRef] = await Promise.all([
        getAliquotaUniao(dataFatoGerador),
        ufSelecionada ? getAliquotaUf(String(ufSelecionada.codigo), dataFatoGerador) : null,
        municipioCodigo.length === 7
          ? getAliquotaMunicipio(municipioCodigo, dataFatoGerador)
          : null,
      ])
      if (ativo) setAliquotas({ uniao, uf: ufRef, municipio: munRef })
    })()
    return () => {
      ativo = false
    }
  }, [dataFatoGerador, ufSelecionada, municipioCodigo])

  /* --------------------------------- itens --------------------------------- */

  const atualizarItem = (id: string, campo: keyof ItemForm, valor: string) =>
    setItens((prev) => prev.map((it) => (it.id === id ? { ...it, [campo]: valor } : it)))

  const adicionarItem = () => setItens((prev) => [...prev, novoItemForm()])
  const removerItem = (id: string) =>
    setItens((prev) => (prev.length > 1 ? prev.filter((it) => it.id !== id) : prev))
  const duplicarItem = (id: string) =>
    setItens((prev) => {
      const idx = prev.findIndex((it) => it.id === id)
      if (idx < 0) return prev
      const copia: ItemForm = {
        ...prev[idx],
        id: `it-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      }
      const novo = [...prev]
      novo.splice(idx + 1, 0, copia)
      return novo
    })

  const classificacoesDoCst = useCallback(
    (cst: string) => {
      const prefixo = (cst || '').slice(0, 3)
      const daTabela = classificacoes.filter((c) => c.codigo.startsWith(prefixo))
      if (daTabela.length > 0) return daTabela
      const grupo = cstGrupos.find((g) => g.codigo === prefixo)
      return (grupo?.classificacoesTributarias ?? []).map((c) => ({
        codigo: c.codigo,
        descricao: c.descricao,
      })) as ClassificacaoTributaria[]
    },
    [classificacoes, cstGrupos],
  )

  /* ------------------------------- cálculo -------------------------------- */

  async function calcular() {
    setErroGeral(null)
    setResultado(null)
    setTotal(null)

    if (municipioCodigo.length !== 7) {
      setErroGeral(
        'Escolha o município da operação: o motor da Receita exige o código IBGE com 7 dígitos.',
      )
      return
    }
    const semCodigo = itens.findIndex((it) => !/^\d{8}$/.test(it.codigo.trim()))
    if (semCodigo >= 0) {
      setErroGeral(
        `Item ${semCodigo + 1}: informe o ${itens[semCodigo].nomenclatura === 'ncm' ? 'NCM' : 'NBS'} com 8 dígitos.`,
      )
      return
    }
    const semBase = itens.findIndex((it) => parseValor(it.baseCalculo) <= 0)
    if (semBase >= 0) {
      setErroGeral(`Item ${semBase + 1}: informe a base de cálculo (valor maior que zero).`)
      return
    }

    const operacao: OperacaoRtc = {
      id: `sim-${Date.now()}`,
      versao: '1.0.0',
      dhFatoGerador: `${dataFatoGerador}T12:00:00-03:00`,
      municipio: Number(municipioCodigo),
      uf,
      tpDoc,
      itens: itens.map<ItemRtc>((it, idx) => {
        const item: ItemRtc = {
          numero: idx + 1,
          cst: it.cst,
          cClassTrib: it.cClassTrib,
          baseCalculo: parseValor(it.baseCalculo),
        }
        if (it.nomenclatura === 'ncm') item.ncm = it.codigo.trim()
        else item.nbs = it.codigo.trim()
        const qtd = parseValor(it.quantidade)
        if (qtd > 0) {
          item.quantidade = qtd
          item.unidade = it.unidade || 'UN'
        }
        if (exigeNominais) {
          item.aliquotasNominais = {
            cbs: parseValor(it.pctCbs),
            ibsEstadual: parseValor(it.pctIbsEstadual),
            ibsMunicipal: parseValor(it.pctIbsMunicipal),
          }
        }
        return item
      }),
    }

    setCalculando(true)
    try {
      const resposta = await calcularNoMotorOficial(operacao, 'observabilidade')
      const corpo = resposta?.resultado as
        | {
            objetos?: ObjetoResultadoRtc[]
            total?: { tribCalc?: { IBSCBSTot?: TotalIbscbs } }
            detail?: string
            title?: string
          }
        | null
        | undefined

      if (!corpo) {
        setErroGeral('O motor da Receita respondeu sem resultado. Tente novamente.')
        return
      }
      if (!corpo.objetos) {
        setErroGeral(
          corpo.detail ||
            corpo.title ||
            'O motor recusou a operação. Confira a data, o município e os códigos dos itens.',
        )
        return
      }

      setResultado(corpo.objetos)
      const totalMotor = corpo.total?.tribCalc?.IBSCBSTot
      setTotal(totalMotor ?? null)

      const algumErro = corpo.objetos.some((o) => !o.tribCalc?.IBSCBS)
      toast({
        variant: algumErro ? 'destructive' : undefined,
        title: algumErro ? 'Cálculo com inconsistências' : 'Cálculo concluído',
        description: algumErro
          ? 'O motor apontou erro em pelo menos um item — veja abaixo.'
          : 'Resultado devolvido pelo motor oficial da Receita.',
      })
    } catch (erro) {
      console.error('Falha na chamada ao motor oficial', erro)
      const mensagem =
        (erro as { message?: string })?.message ||
        'Não foi possível falar com o motor de cálculo da Receita agora.'
      setErroGeral(mensagem)
    } finally {
      setCalculando(false)
    }
  }

  /* ------------------------------ exportação ------------------------------ */

  const exportarExcel = useCallback(async () => {
    if (!resultado || resultado.length === 0) return
    try {
      const XLSX = await import('xlsx')
      const linhas: (string | number)[][] = [
        ['BORLIM CONSULTORIA EMPRESARIAL'],
        ['CALCULADORA DA REFORMA TRIBUTÁRIA — CBS / IBS / IS (motor oficial da Receita)'],
        [`Empresa: ${selectedEmpresa?.nome || minhaEmpresa?.razao_social || '—'}`],
        [`Exercício: ${selectedAno}`],
        [`Data do fato gerador: ${dataBR(dataFatoGerador)}`],
        [`UF: ${uf}  |  Município (IBGE): ${municipioCodigo}`],
        [`Motor: Receita Federal — ${versao?.versaoApp || '—'} (base ${versao?.versaoDb || '—'})`],
        [],
        [
          'Item',
          'Descrição',
          'NCM/NBS',
          'CST',
          'cClassTrib',
          'Base (R$)',
          'CBS',
          'IBS UF',
          'IBS Mun',
          'IBS total',
        ],
      ]

      for (const obj of resultado) {
        const g = obj.tribCalc?.IBSCBS?.gIBSCBS
        const item = itens[(obj.nObj ?? 1) - 1]
        if (!g) {
          linhas.push([
            obj.nObj ?? '',
            item?.descricao || `Item ${obj.nObj ?? ''}`,
            item?.codigo || '',
            item?.cst || '',
            item?.cClassTrib || '',
            'ERRO: ' + (obj.erros ?? []).map((e) => `${e.code} ${e.title}`).join(' | '),
          ])
          continue
        }
        linhas.push([
          obj.nObj ?? '',
          item?.descricao || `Item ${obj.nObj ?? ''}`,
          item?.codigo || '',
          item?.cst || '',
          item?.cClassTrib || '',
          numeroApi(g.vBC),
          numeroApi(g.gCBS?.vCBS),
          numeroApi(g.gIBSUF?.vIBSUF),
          numeroApi(g.gIBSMun?.vIBSMun),
          numeroApi(g.vIBS),
        ])
      }

      if (total) {
        linhas.push([])
        linhas.push(['TOTAL DA OPERAÇÃO'])
        linhas.push(['Base CBS/IBS', numeroApi(total.vBCIBSCBS)])
        linhas.push(['CBS', numeroApi(total.gCBS?.vCBS)])
        linhas.push(['IBS estadual', numeroApi(total.gIBS?.gIBSUF?.vIBSUF)])
        linhas.push(['IBS municipal', numeroApi(total.gIBS?.gIBSMun?.vIBSMun)])
        linhas.push(['IBS total', numeroApi(total.gIBS?.vIBS)])
      }

      linhas.push([])
      linhas.push([
        'Cálculo executado pelo motor oficial da Receita Federal (Calculadora de Tributos do Consumo).',
      ])

      const ws = XLSX.utils.aoa_to_sheet(linhas)
      ws['!cols'] = [
        { wch: 6 },
        { wch: 34 },
        { wch: 12 },
        { wch: 7 },
        { wch: 11 },
        { wch: 14 },
        { wch: 13 },
        { wch: 13 },
        { wch: 13 },
        { wch: 13 },
      ]
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, ws, 'Calculadora Reforma')
      const nome = (selectedEmpresa?.nome || minhaEmpresa?.razao_social || 'Empresa').replace(
        /[^a-zA-Z0-9_-]/g,
        '_',
      )
      XLSX.writeFile(wb, `Calculadora_Reforma_Tributaria_${nome}_${selectedAno}.xlsx`)
      toast({
        title: 'Planilha gerada',
        description: 'Resultado do motor oficial exportado em Excel.',
      })
    } catch (erro) {
      console.error('Falha ao exportar', erro)
      toast({
        variant: 'destructive',
        title: 'Erro na exportação',
        description: 'Não foi possível gerar a planilha.',
      })
    }
  }, [
    resultado,
    total,
    itens,
    dataFatoGerador,
    uf,
    municipioCodigo,
    versao,
    selectedEmpresa,
    minhaEmpresa,
    selectedAno,
    toast,
  ])

  /* --------------------------------- render -------------------------------- */

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Cabeçalho */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="flex items-center gap-2.5">
          {logoUrl ? (
            <img
              src={logoUrl}
              alt="Logo"
              className="w-10 h-10 object-contain rounded-xl border border-slate-200 bg-white p-1 shrink-0"
            />
          ) : (
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs shrink-0">
              <Scale className="w-5 h-5" />
            </div>
          )}
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-extrabold text-[#0B1F3A] tracking-tight">
                Calculadora — Reforma Tributária
              </h1>
              <Badge className="bg-indigo-100 text-indigo-800 border-indigo-200 text-xs font-bold">
                LC 214/2025
              </Badge>
              <Badge
                variant="outline"
                className="bg-emerald-50 text-emerald-700 border-emerald-200 text-xs"
              >
                Motor oficial da Receita
              </Badge>
            </div>
            <p className="text-xs sm:text-sm text-slate-500">
              CBS, IBS e Imposto Seletivo calculados pelo motor da Receita Federal
              {versao
                ? ` — versão ${versao.versaoApp || '—'} (base ${versao.versaoDb || '—'})`
                : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs shadow-2xs">
            <Building2 className="w-4 h-4 text-blue-600 shrink-0" />
            <div className="flex flex-col">
              <span className={labelCls}>Empresa</span>
              <Select value={selectedEmpresaId} onValueChange={(id) => setSelectedEmpresaId(id)}>
                <SelectTrigger className="h-6 border-none shadow-none bg-transparent text-xs font-bold text-slate-800 p-0 focus:ring-0 w-[180px]">
                  <SelectValue placeholder="Selecione a empresa" />
                </SelectTrigger>
                <SelectContent>
                  {empresas.map((emp) => (
                    <SelectItem key={emp.id} value={emp.id} className="text-xs">
                      {emp.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs shadow-2xs">
            <Calendar className="w-4 h-4 text-blue-600 shrink-0" />
            <div className="flex flex-col">
              <span className={labelCls}>Exercício</span>
              <Select
                value={String(selectedAno)}
                onValueChange={(val) => setSelectedAno(Number(val))}
              >
                <SelectTrigger className="h-6 border-none shadow-none bg-transparent text-xs font-bold text-slate-800 p-0 focus:ring-0 w-[70px]">
                  <SelectValue placeholder="Ano" />
                </SelectTrigger>
                <SelectContent>
                  {anosDisponiveis.map((ano) => (
                    <SelectItem key={ano} value={String(ano)} className="text-xs">
                      {ano}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void carregarTabelas(dataFatoGerador)}
            disabled={carregandoTabelas}
            className="h-8 text-xs font-semibold border-slate-200 hover:bg-slate-50 text-slate-700 gap-1.5"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-slate-500 ${carregandoTabelas ? 'animate-spin' : ''}`}
            />
            Atualizar tabelas
          </Button>
        </div>
      </div>

      {/* Dados da operação */}
      <Card className="border-slate-200 shadow-xs">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
            <MapPin className="w-4 h-4 text-blue-600" />
            Dados da operação
          </CardTitle>
          <CardDescription className="text-xs">
            O motor exige a data do fato gerador, a UF e o código IBGE do município. Quando o
            cadastro da empresa tem o código IBGE, ele já vem preenchido.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className={labelCls} htmlFor="rtc-data">
                Data do fato gerador
              </label>
              <input
                id="rtc-data"
                type="date"
                value={dataFatoGerador}
                onChange={(e) => setDataFatoGerador(e.target.value)}
                className={inputCls}
              />
              <p className="text-[10px] text-slate-400 mt-1">{dataBR(dataFatoGerador)}</p>
            </div>

            <div>
              <label className={labelCls} htmlFor="rtc-uf">
                UF
              </label>
              <select
                id="rtc-uf"
                value={uf}
                onChange={(e) => setUf(e.target.value)}
                className={inputCls}
              >
                {(ufs.length ? ufs : [{ sigla: 'SP', codigo: 35, nome: 'São Paulo' }]).map((u) => (
                  <option key={u.sigla} value={u.sigla}>
                    {u.sigla} — {u.nome}
                  </option>
                ))}
              </select>
              <p className="text-[10px] text-slate-400 mt-1">
                {ufSelecionada ? `IBGE ${ufSelecionada.codigo}` : 'destino do consumo'}
              </p>
            </div>

            <div>
              <label className={labelCls} htmlFor="rtc-municipio">
                Município (IBGE)
              </label>
              <select
                id="rtc-municipio"
                value={municipioCodigo}
                onChange={(e) => setMunicipioCodigo(e.target.value)}
                className={inputCls}
              >
                <option value="">
                  {municipios.length ? 'Selecione…' : 'Carregando municípios…'}
                </option>
                {municipios.map((m) => (
                  <option key={m.codigo} value={m.codigo}>
                    {m.nome}
                  </option>
                ))}
              </select>
              <p className="text-[10px] text-slate-400 mt-1">
                {municipioCodigo ? `código ${municipioCodigo}` : 'obrigatório'}
              </p>
            </div>

            <div>
              <label className={labelCls} htmlFor="rtc-tpdoc">
                Documento fiscal
              </label>
              <select
                id="rtc-tpdoc"
                value={tpDoc}
                onChange={(e) => setTpDoc(Number(e.target.value))}
                className={inputCls}
              >
                {TIPOS_DOCUMENTO.map((t) => (
                  <option key={t.valor} value={t.valor}>
                    {t.rotulo}
                  </option>
                ))}
              </select>
              <p className="text-[10px] text-slate-400 mt-1">amarra o cClassTrib ao modelo</p>
            </div>
          </div>

          <div className="mt-4 rounded-xl bg-slate-50 border border-slate-200 p-3">
            <div className="flex items-center gap-2 mb-2">
              <Info className="w-3.5 h-3.5 text-blue-600" />
              <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                Alíquotas de referência em {dataBR(dataFatoGerador)}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <div className="flex items-baseline justify-between sm:block">
                <span className="text-slate-500">CBS (União)</span>
                <span className="font-bold text-slate-800 block">
                  {aliquotas.uniao === null ? 'não publicada' : formatarPercentual(aliquotas.uniao)}
                </span>
              </div>
              <div className="flex items-baseline justify-between sm:block">
                <span className="text-slate-500">IBS estadual ({uf})</span>
                <span className="font-bold text-slate-800 block">
                  {aliquotas.uf === null ? 'não publicada' : formatarPercentual(aliquotas.uf)}
                </span>
              </div>
              <div className="flex items-baseline justify-between sm:block">
                <span className="text-slate-500">IBS municipal</span>
                <span className="font-bold text-slate-800 block">
                  {aliquotas.municipio === null
                    ? 'não publicada'
                    : formatarPercentual(aliquotas.municipio)}
                </span>
              </div>
            </div>
            {aliquotas.uniao === null && (
              <p className="text-[11px] text-slate-500 mt-2 leading-relaxed">
                Para datas a partir de 2027 o motor ainda não publica alíquota de referência: nesse
                caso as alíquotas nominais de cada item passam a ser obrigatórias e você as informa
                abaixo.
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Itens */}
      <Card className="border-slate-200 shadow-xs">
        <CardHeader className="pb-3 flex flex-row items-start justify-between gap-3">
          <div>
            <CardTitle className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
              <Calculator className="w-4 h-4 text-blue-600" />
              Itens da operação
            </CardTitle>
            <CardDescription className="text-xs">
              Cada item precisa de NCM (mercadoria) ou NBS (serviço), CST e cClassTrib.
            </CardDescription>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={adicionarItem}
            className="h-8 text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            Adicionar item
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {itens.map((item, idx) => {
            const opcoesClas = classificacoesDoCst(item.cst)
            return (
              <div key={item.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    Item {idx + 1}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => duplicarItem(item.id)}
                      className="px-2 py-1 rounded text-[10px] font-bold uppercase tracking-wide text-slate-600 hover:text-blue-700 hover:bg-white border border-transparent hover:border-slate-300 transition-colors"
                    >
                      Duplicar
                    </button>
                    <button
                      type="button"
                      onClick={() => removerItem(item.id)}
                      disabled={itens.length === 1}
                      className="p-1.5 rounded text-slate-500 hover:text-red-600 hover:bg-white border border-transparent hover:border-red-200 disabled:opacity-30 transition-colors"
                      aria-label={`Remover item ${idx + 1}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <div className="lg:col-span-2">
                    <label className={labelCls}>Descrição (só para você)</label>
                    <input
                      type="text"
                      value={item.descricao}
                      onChange={(e) => atualizarItem(item.id, 'descricao', e.target.value)}
                      placeholder="Ex.: Cerveja de malte, 12 unidades"
                      className={inputCls}
                    />
                  </div>

                  <div>
                    <label className={labelCls}>Nomenclatura</label>
                    <select
                      value={item.nomenclatura}
                      onChange={(e) => atualizarItem(item.id, 'nomenclatura', e.target.value)}
                      className={inputCls}
                    >
                      <option value="ncm">NCM — mercadoria</option>
                      <option value="nbs">NBS — serviço</option>
                    </select>
                  </div>

                  <div>
                    <label className={labelCls}>
                      Código {item.nomenclatura === 'ncm' ? 'NCM' : 'NBS'}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={item.codigo}
                      onChange={(e) => atualizarItem(item.id, 'codigo', e.target.value)}
                      placeholder={item.nomenclatura === 'ncm' ? '22030000' : '122011200'}
                      className={inputCls}
                    />
                  </div>

                  <div>
                    <label className={labelCls}>CST</label>
                    <select
                      value={item.cst}
                      onChange={(e) => atualizarItem(item.id, 'cst', e.target.value)}
                      className={inputCls}
                    >
                      {(cstGrupos.length
                        ? cstGrupos
                        : [{ codigo: '000', descricao: 'Tributação integral' }]
                      ).map((g) => (
                        <option key={g.codigo} value={g.codigo}>
                          {g.codigo} — {g.descricao}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="lg:col-span-2">
                    <label className={labelCls}>Classificação tributária (cClassTrib)</label>
                    <select
                      value={item.cClassTrib}
                      onChange={(e) => atualizarItem(item.id, 'cClassTrib', e.target.value)}
                      className={inputCls}
                    >
                      {opcoesClas.length === 0 && (
                        <option value={item.cClassTrib}>{item.cClassTrib}</option>
                      )}
                      {opcoesClas.map((c) => (
                        <option key={c.codigo} value={c.codigo}>
                          {c.codigo} — {c.descricao}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className={labelCls}>Base de cálculo (R$)</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={item.baseCalculo}
                      onChange={(e) => atualizarItem(item.id, 'baseCalculo', e.target.value)}
                      placeholder="1.000,00"
                      className={inputCls}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className={labelCls}>Qtd.</label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={item.quantidade}
                        onChange={(e) => atualizarItem(item.id, 'quantidade', e.target.value)}
                        placeholder="—"
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Unid.</label>
                      <input
                        type="text"
                        value={item.unidade}
                        onChange={(e) => atualizarItem(item.id, 'unidade', e.target.value)}
                        placeholder="UN"
                        className={inputCls}
                      />
                    </div>
                  </div>
                </div>

                {exigeNominais && (
                  <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-3 gap-2.5 rounded-lg bg-amber-50 border border-amber-200 p-2.5">
                    <div className="sm:col-span-3 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <span className="text-[11px] text-amber-800 leading-snug">
                        Fato gerador a partir de 01/01/2027: as alíquotas nominais são obrigatórias
                        e o motor recusa o item sem elas.
                      </span>
                    </div>
                    <div>
                      <label className={labelCls}>CBS (%)</label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={item.pctCbs}
                        onChange={(e) => atualizarItem(item.id, 'pctCbs', e.target.value)}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>IBS estadual (%)</label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={item.pctIbsEstadual}
                        onChange={(e) => atualizarItem(item.id, 'pctIbsEstadual', e.target.value)}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>IBS municipal (%)</label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={item.pctIbsMunicipal}
                        onChange={(e) => atualizarItem(item.id, 'pctIbsMunicipal', e.target.value)}
                        className={inputCls}
                      />
                    </div>
                  </div>
                )}
              </div>
            )
          })}

          {erroGeral && (
            <div className="rounded-xl bg-red-50 border border-red-200 p-3 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <p className="text-xs text-red-700 leading-relaxed">{erroGeral}</p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button
              type="button"
              onClick={() => void calcular()}
              disabled={calculando}
              className="h-9 text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white gap-2"
            >
              {calculando ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Calculator className="w-4 h-4" />
              )}
              {calculando ? 'Calculando na Receita…' : 'Calcular no motor da Receita'}
            </Button>
            <span className="text-[11px] text-slate-500">
              Nada é gravado: a operação é enviada, calculada e devolvida.
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Resultado */}
      {resultado && (
        <Card className="border-slate-200 shadow-xs">
          <CardHeader className="pb-3 flex flex-row items-start justify-between gap-3">
            <div>
              <CardTitle className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
                <Scale className="w-4 h-4 text-blue-600" />
                Resultado do motor oficial
              </CardTitle>
              <CardDescription className="text-xs">
                Valores, alíquotas efetivas e memória de cálculo devolvidos pela Receita.
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void exportarExcel()}
              className="h-8 text-xs font-semibold border-emerald-300 hover:bg-emerald-50 text-emerald-700 gap-1.5 shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              Excel (.xlsx)
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {total && (
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
                {[
                  { rotulo: 'Base CBS/IBS', valor: formatarMoeda(numeroApi(total.vBCIBSCBS)) },
                  { rotulo: 'CBS', valor: formatarMoeda(numeroApi(total.gCBS?.vCBS)) },
                  {
                    rotulo: 'IBS estadual',
                    valor: formatarMoeda(numeroApi(total.gIBS?.gIBSUF?.vIBSUF)),
                  },
                  {
                    rotulo: 'IBS municipal',
                    valor: formatarMoeda(numeroApi(total.gIBS?.gIBSMun?.vIBSMun)),
                  },
                  {
                    rotulo: 'CBS + IBS',
                    valor: formatarMoeda(numeroApi(total.gCBS?.vCBS) + numeroApi(total.gIBS?.vIBS)),
                  },
                ].map((c) => (
                  <div
                    key={c.rotulo}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-2.5"
                  >
                    <p className="text-[10px] uppercase tracking-wide text-slate-500 font-semibold">
                      {c.rotulo}
                    </p>
                    <p className="text-sm font-bold text-[#0B1F3A] mt-0.5">{c.valor}</p>
                  </div>
                ))}
              </div>
            )}

            {resultado.map((obj) => {
              const g = obj.tribCalc?.IBSCBS?.gIBSCBS
              const ibs = obj.tribCalc?.IBSCBS
              const memoria = ibs?.memoriaCalculo ?? {}
              const item = itens[(obj.nObj ?? 1) - 1]
              const aberto = Boolean(memoriasAbertas[obj.nObj ?? 0])
              const ok = Boolean(g)

              return (
                <div key={obj.nObj} className="rounded-xl border border-slate-200">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-slate-100 bg-slate-50/60">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                        Item {obj.nObj}
                      </span>
                      {item?.descricao && (
                        <span className="text-xs font-semibold text-slate-700 truncate">
                          · {item.descricao}
                        </span>
                      )}
                      {item?.codigo && (
                        <span className="text-[10px] text-slate-400">
                          ({item.nomenclatura.toUpperCase()} {item.codigo})
                        </span>
                      )}
                    </div>
                    <Badge
                      className={
                        ok
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-200 text-[10px] gap-1'
                          : 'bg-red-100 text-red-800 border-red-200 text-[10px] gap-1'
                      }
                    >
                      {ok ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : (
                        <AlertTriangle className="w-3 h-3" />
                      )}
                      {ok
                        ? obj.estadoItem === 'CALCULO_SIMULADO'
                          ? 'Calculado (simulado)'
                          : 'Calculado'
                        : 'Inconsistência de entrada'}
                    </Badge>
                  </div>

                  <div className="p-3">
                    {g ? (
                      <>
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="text-left text-[10px] uppercase tracking-wide text-slate-500">
                                <th className="pb-1.5 pr-2">Componente</th>
                                <th className="pb-1.5 pr-2">CST / cClassTrib</th>
                                <th className="pb-1.5 pr-2">Base</th>
                                <th className="pb-1.5 pr-2">Alíquota</th>
                                <th className="pb-1.5 pr-2">Redução</th>
                                <th className="pb-1.5 pr-2">Alíq. efetiva</th>
                                <th className="pb-1.5 text-right">Valor</th>
                              </tr>
                            </thead>
                            <tbody className="text-slate-800">
                              {[
                                {
                                  nome: 'CBS',
                                  grupo: g.gCBS,
                                  campoPct: g.gCBS?.pCBS,
                                  campoValor: g.gCBS?.vCBS,
                                },
                                {
                                  nome: 'IBS estadual',
                                  grupo: g.gIBSUF,
                                  campoPct: g.gIBSUF?.pIBSUF,
                                  campoValor: g.gIBSUF?.vIBSUF,
                                },
                                {
                                  nome: 'IBS municipal',
                                  grupo: g.gIBSMun,
                                  campoPct: g.gIBSMun?.pIBSMun,
                                  campoValor: g.gIBSMun?.vIBSMun,
                                },
                              ].map((linha) => (
                                <tr key={linha.nome} className="border-t border-slate-100">
                                  <td className="py-1.5 pr-2 font-semibold">{linha.nome}</td>
                                  <td className="py-1.5 pr-2">
                                    {ibs?.CST} / {ibs?.cClassTrib}
                                  </td>
                                  <td className="py-1.5 pr-2">{formatarMoeda(numeroApi(g.vBC))}</td>
                                  <td className="py-1.5 pr-2">
                                    {formatarPercentual(numeroApi(linha.campoPct))}
                                  </td>
                                  <td className="py-1.5 pr-2">
                                    {linha.grupo?.gRed
                                      ? formatarPercentual(numeroApi(linha.grupo.gRed.pRedAliq))
                                      : '—'}
                                  </td>
                                  <td className="py-1.5 pr-2">
                                    {linha.grupo?.gRed
                                      ? formatarPercentual(numeroApi(linha.grupo.gRed.pAliqEfet))
                                      : formatarPercentual(numeroApi(linha.campoPct))}
                                  </td>
                                  <td className="py-1.5 text-right font-bold">
                                    {formatarMoeda(numeroApi(linha.campoValor))}
                                  </td>
                                </tr>
                              ))}
                              <tr className="border-t-2 border-slate-200">
                                <td className="py-2 font-bold" colSpan={6}>
                                  IBS total do item
                                </td>
                                <td className="py-2 text-right font-bold">
                                  {formatarMoeda(numeroApi(g.vIBS))}
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </div>

                        {Object.keys(memoria).length > 0 && (
                          <div className="mt-2">
                            <button
                              type="button"
                              onClick={() =>
                                setMemoriasAbertas((prev) => ({
                                  ...prev,
                                  [obj.nObj ?? 0]: !prev[obj.nObj ?? 0],
                                }))
                              }
                              className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-blue-700 hover:text-blue-800"
                            >
                              <ChevronDown
                                className={`w-3.5 h-3.5 transition-transform ${aberto ? 'rotate-180' : ''}`}
                              />
                              Memória de cálculo (Receita Federal)
                            </button>
                            {aberto && (
                              <div className="mt-1.5 space-y-2 rounded-lg bg-slate-50 border border-slate-200 p-2.5">
                                {Object.entries(memoria).map(([chave, texto]) => (
                                  <div key={chave}>
                                    <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                                      {chave}
                                    </p>
                                    <p className="text-xs text-slate-700 leading-relaxed">
                                      {texto}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="space-y-2">
                        {(obj.erros ?? []).length === 0 && (
                          <p className="text-xs text-slate-600">
                            O motor não devolveu valores para este item.
                          </p>
                        )}
                        {(obj.erros ?? []).map((e, i) => (
                          <div
                            key={`${e.code}-${i}`}
                            className="rounded-lg bg-red-50 border border-red-200 p-2.5"
                          >
                            <p className="text-xs font-bold text-red-800">
                              {e.code} — {e.title}
                            </p>
                            <p className="text-xs text-red-700 mt-0.5 leading-relaxed">
                              {e.detail}
                            </p>
                            {e.pointer && (
                              <p className="text-[10px] text-red-600 mt-0.5">Campo: {e.pointer}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )
            })}

            <p className="text-[11px] text-slate-500 leading-relaxed flex items-start gap-1.5">
              <Landmark className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
              Resultado calculado pelo motor oficial da Receita Federal. A memória de cálculo e a
              fundamentação legal de cada passo são as devolvidas pelo próprio motor — este sistema
              não as reescreve.
            </p>
          </CardContent>
        </Card>
      )}

      {/* Escopo */}
      <Card className="border-slate-200 shadow-xs">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-bold text-[#0B1F3A]">
            O que esta calculadora faz — e o que fica fora
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="space-y-1 text-xs text-slate-700 leading-relaxed">
            <li>
              <strong>Faz:</strong> cálculo de CBS, IBS (estadual e municipal) e Imposto Seletivo no
              regime regular, com memória de cálculo, alíquotas efetivas, reduções e erros por item.
            </li>
            <li>
              <strong>Faz:</strong> usa as tabelas oficiais de CST, cClassTrib, NCM, NBS, municípios
              e alíquotas de referência, consultadas na hora na fonte.
            </li>
            <li>
              <strong>Fica fora:</strong> Simples Nacional e Simples Híbrido (o motor do regime
              regular não cobre), geração do XML da nota e apuração assistida (débitos, créditos e
              DARF), que são APIs separadas da Receita.
            </li>
            <li>
              <strong>Fica fora por decisão:</strong> nada é gravado. Cada simulação existe só na
              tela; para guardar, use a exportação em Excel.
            </li>
          </ul>
        </CardContent>
      </Card>
    </div>
  )
}
