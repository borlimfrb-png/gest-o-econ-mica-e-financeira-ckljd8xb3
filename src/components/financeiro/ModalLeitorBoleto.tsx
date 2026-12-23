/**
 * Modal do leitor de boleto (Contas a Pagar): lê o código de barras pela
 * CÂMERA com a BarcodeDetector API nativa do navegador (Chrome/Edge Android
 * e desktop com Chrome 88+) e, quando indisponível, oferece o caminho manual:
 * colar/digitar a linha digitável (47) ou o código de barras (44).
 *
 * HTTPS obrigatório para a câmera (o preview e a produção são HTTPS).
 * Erro de permissão negada tem mensagem clara e mantém o caminho manual aberto.
 *
 * A interpretação FEBRABAN fica em src/lib/boletoFebraban.ts (testável).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Camera, Keyboard, ScanLine, Trash2 } from 'lucide-react'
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
import { useToast } from '@/hooks/use-toast'
import { interpretarBoleto, somenteDigitos, type BoletoInterpretado } from '@/lib/boletoFebraban'

interface BarcodeDetectorResultLike {
  rawValue: string
}

interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<BarcodeDetectorResultLike[]>
}

type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike

/** Formatos aceitos do boleto: ITF (código de barras impresso) e Code 128. */
const FORMATOS = ['itf', 'code_128', 'code_39', 'ean_13', 'codabar']

type StatusCamera = 'inativa' | 'iniciando' | 'ativa' | 'erro'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Recebe a linha digitável de 47 dígitos (mesmo quando a origem foi o barcode de 44). */
  onCapturado: (linhaDigitavel47: string, dados: BoletoInterpretado) => void
}

export function ModalLeitorBoleto({ open, onOpenChange, onCapturado }: Props) {
  const { toast } = useToast()
  const [modo, setModo] = useState<'camera' | 'manual'>('camera')
  const [statusCamera, setStatusCamera] = useState<StatusCamera>('inativa')
  const [erroCamera, setErroCamera] = useState<string>('')
  const [entradaManual, setEntradaManual] = useState('')
  const [interpretado, setInterpretado] = useState<BoletoInterpretado | null>(null)
  const [contadorLeituras, setContadorLeituras] = useState(0)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const rafRef = useRef<number | null>(null)
  const loopAtivoRef = useRef(false)

  const detectorDisponivel = useMemo(
    () => typeof window !== 'undefined' && 'BarcodeDetector' in window,
    [],
  )

  // Sem BarcodeDetector, começa direto no manual.
  useEffect(() => {
    if (open && !detectorDisponivel) setModo('manual')
  }, [open, detectorDisponivel])

  const pararCamera = useCallback(() => {
    loopAtivoRef.current = false
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    setStatusCamera('inativa')
    setErroCamera('')
  }, [])

  const processarTexto = useCallback(
    (texto: string) => {
      const dados = interpretarBoleto(texto)
      if (!dados) {
        toast({
          title: 'Código não reconhecido',
          description:
            'Não encontrei um boleto FEBRABAN (44 dígitos de código de barras ou 47 de linha digitável). Aponte para o código de barras do boleto ou use o modo manual.',
          variant: 'destructive',
        })
        return
      }
      setInterpretado(dados)
      setEntradaManual(dados.linhaDigitavel)
      pararCamera()
      return dados
    },
    [toast, pararCamera],
  )

  // Loop de detecção: desenha o frame no canvas (frame cinza) e detecta.
  const iniciarCamera = useCallback(async () => {
    setErroCamera('')
    if (!detectorDisponivel) {
      setModo('manual')
      return
    }
    setStatusCamera('iniciando')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
      })
      streamRef.current = stream
      const video = videoRef.current
      if (!video) return
      video.srcObject = stream
      await video.play()

      const Ctor = (window as unknown as { BarcodeDetector: BarcodeDetectorCtor }).BarcodeDetector
      const detector = new Ctor({ formats: FORMATOS })

      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      loopAtivoRef.current = true

      const tick = async () => {
        if (!loopAtivoRef.current || !video || video.readyState < 2) {
          rafRef.current = requestAnimationFrame(tick)
          return
        }
        // BarcodeDetector lê direto do elemento <video> (CanvasImageSource).
        try {
          const resultados = await detector.detect(video)
          if (resultados.length > 0) {
            const bruto = resultados[0].rawValue
            const dados = processarTexto(bruto)
            if (dados) return // para o loop com a leitura feita
          }
        } catch {
          /* frame instável — tenta o próximo */
        }
        rafRef.current = requestAnimationFrame(tick)
      }
      rafRef.current = requestAnimationFrame(tick)
      setStatusCamera('ativa')
    } catch (e: unknown) {
      setStatusCamera('erro')
      const nome = (e as { name?: string })?.name
      if (nome === 'NotAllowedError') {
        setErroCamera(
          'Permissão de câmera negada. Libere o acesso às câmeras nas permissões do site ou digite/cole a linha digitável no caminho manual abaixo.',
        )
      } else if (nome === 'NotFoundError' || nome === 'OverconstrainedError') {
        setErroCamera(
          'Nenhuma câmera acessível neste dispositivo. Use o caminho manual: digite ou cole a linha digitável do boleto.',
        )
      } else {
        setErroCamera(
          'Não foi possível abrir a câmera. Use o caminho manual: digite ou cole a linha digitável do boleto.',
        )
      }
      setModo('manual')
    }
  }, [detectorDisponivel, processarTexto])

  // Sobe a câmera ao entrar no modo câmera; desliga ao fechar o modal.
  useEffect(() => {
    if (open && modo === 'camera' && statusCamera === 'inativa') {
      iniciarCamera()
    }
    if (!open) {
      pararCamera()
      setEntradaManual('')
      setInterpretado(null)
      setModo(detectorDisponivel ? 'camera' : 'manual')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, modo])

  useEffect(() => pararCamera, [pararCamera])

  const confirmar = () => {
    if (!interpretado) return
    onCapturado(interpretado.linhaDigitavel, interpretado)
    toast({
      title: 'Boleto lido com sucesso',
      description: 'Confira valor e vencimento preenchidos no título.',
    })
    onOpenChange(false)
  }

  const aoDigitarManual = (texto: string) => {
    setEntradaManual(texto)
    const d = somenteDigitos(texto)
    if (d.length === 44 || d.length === 47) {
      const dados = interpretarBoleto(texto)
      if (dados) setInterpretado(dados)
      setContadorLeituras((c) => c + 1)
    } else {
      setInterpretado(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto overscroll-contain sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ScanLine className="h-5 w-5" aria-hidden="true" />
            Ler boleto — código de barras
          </DialogTitle>
          <DialogDescription>
            Aponte a câmera para o código de barras do boleto ou digite/cole a linha digitável (47
            dígitos). O valor e o vencimento são preenchidos automaticamente no título.
          </DialogDescription>
        </DialogHeader>

        {detectorDisponivel && (
          <div
            className="inline-flex rounded-md border border-slate-300 bg-white overflow-hidden self-start"
            role="group"
            aria-label="Modo de leitura"
          >
            <button
              type="button"
              onClick={() => setModo('camera')}
              aria-pressed={modo === 'camera'}
              className={`px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 ${
                modo === 'camera' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Camera className="h-3.5 w-3.5" aria-hidden="true" /> Câmera
            </button>
            <button
              type="button"
              onClick={() => setModo('manual')}
              aria-pressed={modo === 'manual'}
              className={`px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 ${
                modo === 'manual' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Keyboard className="h-3.5 w-3.5" aria-hidden="true" /> Manual
            </button>
          </div>
        )}

        {modo === 'camera' && detectorDisponivel && (
          <div className="grid gap-3">
            <div className="relative overflow-hidden rounded-lg border bg-black aspect-video">
              <video
                ref={videoRef}
                playsInline
                muted
                className="h-full w-full object-cover"
                aria-label="Pré-visualização da câmera para leitura do boleto"
              />
              <div
                className="pointer-events-none absolute inset-0 flex items-center justify-center"
                aria-hidden="true"
              >
                <div className="h-24 w-3/4 rounded-md border-2 border-white/70 shadow-[0_0_0_9999px_rgba(0,0,0,0.25)]" />
              </div>
              {statusCamera === 'iniciando' && (
                <p className="absolute bottom-2 left-2 rounded bg-black/60 px-2 py-1 text-xs text-white">
                  Iniciando câmera…
                </p>
              )}
              {statusCamera === 'ativa' && (
                <p className="absolute bottom-2 left-2 rounded bg-black/60 px-2 py-1 text-xs text-white">
                  Aponte para o código de barras do boleto
                </p>
              )}
              {statusCamera === 'erro' && (
                <p className="absolute inset-x-2 bottom-2 rounded bg-red-900/80 px-2 py-1 text-xs text-white">
                  {erroCamera}
                </p>
              )}
            </div>
            {erroCamera && statusCamera !== 'erro' && (
              <p className="text-xs text-red-600">{erroCamera}</p>
            )}
            {statusCamera === 'ativa' && (
              <Button variant="outline" onClick={pararCamera}>
                Parar câmera
              </Button>
            )}
          </div>
        )}

        {(modo === 'manual' || !detectorDisponivel) && (
          <div className="grid gap-3">
            <div className="grid gap-2">
              <Label htmlFor="boleto-linha">
                Linha digitável (47 dígitos) ou código de barras (44)
              </Label>
              <Input
                id="boleto-linha"
                value={entradaManual}
                onChange={(e) => aoDigitarManual(e.target.value)}
                inputMode="numeric"
                placeholder="Ex.: 03399.12345 12345.123456 12345.678901 4 56780000123456"
                autoComplete="off"
                className="font-mono"
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Cole os números impressos sob o código de barras do boleto — com ou sem pontos e
              espaços. Ao completar 44 ou 47 dígitos, o boleto é interpretado automaticamente.
            </p>
            {contadorLeituras > 0 && (
              <p className="text-xs text-muted-foreground" aria-live="polite">
                {contadorLeituras} leitura(s) interpretada(s) nesta sessão do modal.
              </p>
            )}
          </div>
        )}

        {interpretado && (
          <div
            className={`rounded-md border p-3 text-sm ${
              interpretado.dvValido
                ? 'border-emerald-300 bg-emerald-50'
                : 'border-amber-300 bg-amber-50'
            }`}
            aria-live="polite"
          >
            <p className="font-semibold">
              {interpretado.bancoNome || `Banco ${interpretado.banco}`} ·{' '}
              {interpretado.moeda === '9' ? 'Real (R$)' : `Moeda ${interpretado.moeda}`}
            </p>
            <p>
              Valor:{' '}
              <strong>
                {interpretado.valor !== null
                  ? interpretado.valor.toLocaleString('pt-BR', {
                      style: 'currency',
                      currency: 'BRL',
                    })
                  : '—'}
              </strong>
            </p>
            <p>
              Vencimento:{' '}
              <strong>
                {interpretado.vencimento
                  ? interpretado.vencimento.split('-').reverse().join('/')
                  : '— (informe manualmente)'}
              </strong>
            </p>
            <p className="mt-1 break-all font-mono text-xs text-muted-foreground">
              {interpretado.linhaDigitavelFormatada}
            </p>
            {interpretado.avisos.map((a) => (
              <p key={a} className="mt-1 text-xs text-amber-700">
                ⚠ {a}
              </p>
            ))}
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            variant="ghost"
            onClick={() => {
              setEntradaManual('')
              setInterpretado(null)
              setContadorLeituras(0)
            }}
            disabled={!entradaManual && !interpretado}
          >
            <Trash2 className="mr-1 h-4 w-4" aria-hidden="true" /> Limpar
          </Button>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={confirmar} disabled={!interpretado}>
            Usar no título
          </Button>
          {modo === 'camera' && !interpretado && (
            <Button variant="outline" onClick={() => setModo('manual')}>
              Digitar manualmente
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
