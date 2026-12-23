/**
 * Modal de lançamento manual de caixa (Fluxo de Caixa / tesouraria).
 * Cria ou edita (quando recebe `lancamento`) um registro em
 * lancamentos_caixa: tipo entrada/saida, data, valor, descrição,
 * categoria opcional e centro de custo opcional.
 *
 * Padrão do projeto: Dialog com max-h-[90dvh] overflow-y-auto
 * overscroll-contain, sem overlay manual.
 */
import { useEffect, useState } from 'react'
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
import { parseNumeroBrl } from '@/lib/inputValorBrl'
import { caixaService, type LancamentoCaixaRecord } from '@/services/titulosService'
import type { CentroOpcao } from './useTitulosFinanceiro'

interface Props {
  aberto: boolean
  onFechar: () => void
  lancamento: LancamentoCaixaRecord | null
  empresaId: string
  userId: string
  centros: CentroOpcao[]
  onSalvo: () => void
}

export function ModalLancamentoCaixa({
  aberto,
  onFechar,
  lancamento,
  empresaId,
  userId,
  centros,
  onSalvo,
}: Props) {
  const [tipo, setTipo] = useState<'entrada' | 'saida'>('entrada')
  const [data, setData] = useState('')
  const [valorTexto, setValorTexto] = useState('')
  const [descricao, setDescricao] = useState('')
  const [categoria, setCategoria] = useState('')
  const [centroId, setCentroId] = useState('nenhum')
  const [salvando, setSalvando] = useState(false)
  const { toast } = useToast()

  const editando = !!lancamento

  useEffect(() => {
    if (!aberto) return
    if (lancamento) {
      setTipo(lancamento.tipo)
      setData((lancamento.data || '').slice(0, 10))
      setValorTexto(String((Number(lancamento.valor) || 0).toFixed(2)).replace('.', ','))
      setDescricao(lancamento.descricao || '')
      setCategoria(lancamento.categoria || '')
      setCentroId(lancamento.centro || 'nenhum')
    } else {
      setTipo('entrada')
      setData(new Date().toISOString().slice(0, 10))
      setValorTexto('')
      setDescricao('')
      setCategoria('')
      setCentroId('nenhum')
    }
  }, [aberto, lancamento])

  const valorLido = parseNumeroBrl(valorTexto) ?? 0
  const invalido = valorLido <= 0 || !data || !descricao.trim() || !empresaId || !userId || salvando

  async function salvar() {
    if (invalido) return
    setSalvando(true)
    try {
      const dados = {
        empresa: empresaId,
        user: userId,
        tipo,
        data,
        valor: valorLido,
        descricao: descricao.trim(),
        ...(categoria.trim() ? { categoria: categoria.trim() } : {}),
        ...(centroId !== 'nenhum' ? { centro: centroId } : {}),
      }
      if (editando && lancamento) {
        await caixaService.editarLancamento(lancamento.id, dados)
      } else {
        await caixaService.criarLancamento(dados)
      }
      toast({
        title: editando ? 'Lançamento atualizado' : 'Lançamento registrado',
        description: `${tipo === 'entrada' ? 'Entrada' : 'Saída'} de R$ ${valorLido.toFixed(2).replace('.', ',')} em ${data.split('-').reverse().join('/')}`,
      })
      onSalvo()
      onFechar()
    } catch {
      toast({
        title: 'Erro ao salvar lançamento',
        description: 'Não foi possível gravar o lançamento. Tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog
      open={aberto}
      onOpenChange={(abrir) => {
        if (!abrir) onFechar()
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto overscroll-contain sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {editando ? 'Editar lançamento de caixa' : 'Novo lançamento de caixa'}
          </DialogTitle>
          <DialogDescription>
            Lançamentos manuais entram no fluxo do mês da data informada, junto com as baixas de
            títulos.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 py-1">
          <div className="grid gap-1.5">
            <Label htmlFor="caixa-tipo">Tipo</Label>
            <Select value={tipo} onValueChange={(v) => setTipo(v as 'entrada' | 'saida')}>
              <SelectTrigger id="caixa-tipo">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="entrada">Entrada</SelectItem>
                <SelectItem value="saida">Saída</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="caixa-data">Data</Label>
              <Input
                id="caixa-data"
                type="date"
                value={data}
                onChange={(e) => setData(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="caixa-valor">Valor (R$)</Label>
              <Input
                id="caixa-valor"
                inputMode="decimal"
                placeholder="0,00"
                value={valorTexto}
                onChange={(e) => setValorTexto(e.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="caixa-descricao">Descrição</Label>
            <Input
              id="caixa-descricao"
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="Ex.: depósito, retirada, aporte…"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="caixa-categoria">Categoria (opcional)</Label>
              <Input
                id="caixa-categoria"
                value={categoria}
                onChange={(e) => setCategoria(e.target.value)}
                placeholder="Ex.: bancário"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="caixa-centro">Centro de custo (opcional)</Label>
              <Select value={centroId} onValueChange={setCentroId}>
                <SelectTrigger id="caixa-centro">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="nenhum">Nenhum</SelectItem>
                  {centros.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onFechar} disabled={salvando}>
            Cancelar
          </Button>
          <Button type="button" onClick={salvar} disabled={invalido}>
            {salvando ? 'Salvando…' : editando ? 'Salvar alterações' : 'Registrar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
