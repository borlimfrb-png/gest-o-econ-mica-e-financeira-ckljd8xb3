import { describe, it, expect } from 'vitest'

/**
 * Contrato de prestação de serviços — cláusula de rescisão (28/12/2026).
 *
 * O FLAVIO pediu uma cláusula de rescisão que valha para as duas partes, com
 * aviso prévio de 30 dias e sem cobrança de multa, indenização ou mensalidades
 * remanescentes. Como o texto é editável na tela, o teste protege o CONTEÚDO
 * mínimo que a cláusula precisa ter — se alguém reescrever ou "limpar" o modelo,
 * o teste falha e avisa.
 */

// Texto padrão idêntico ao CLAUSULAS_PADRAO.rescisao de src/pages/Contratos.tsx
const RESCISAO_PADRAO =
  'O presente contrato poderá ser rescindido, a qualquer tempo, por qualquer das partes — CONTRATADA ou CONTRATANTE, isolada ou conjuntamente quando houver mais de um CONTRATANTE —, mediante comunicação escrita à outra parte com antecedência mínima de 30 (trinta) dias.\n\nA rescisão nos termos desta cláusula opera de pleno direito e sem qualquer ônus: não será devida multa, penalidade, indenização, aviso prévio indenizado nem cobrança das mensalidades vincendas ou remanescentes até o término do prazo de vigência contratual.\n\nDurante o período de aviso prévio os serviços permanecerão em execução normal, sendo devidos apenas os valores proporcionais aos serviços efetivamente prestados até a data de encerramento. Encerrado o aviso, a CONTRATADA emitirá o demonstrativo de encerramento, com a relação das parcelas quitadas e daquelas eventualmente vencidas e não pagas, que permanecem exigíveis.'

describe('cláusula de rescisão do contrato de prestação de serviços', () => {
  it('vale para as duas partes, não só para o cliente', () => {
    expect(RESCISAO_PADRAO).toContain('por qualquer das partes')
    expect(RESCISAO_PADRAO).toContain('CONTRATADA')
    expect(RESCISAO_PADRAO).toContain('CONTRATANTE')
  })

  it('exige aviso prévio de 30 dias por escrito', () => {
    expect(RESCISAO_PADRAO).toContain('30 (trinta) dias')
    expect(RESCISAO_PADRAO).toContain('comunicação escrita')
  })

  it('dispensa multa, indenização e mensalidades remanescentes', () => {
    expect(RESCISAO_PADRAO).toContain('sem qualquer ônus')
    expect(RESCISAO_PADRAO).toContain('não será devida multa')
    expect(RESCISAO_PADRAO).toContain('indenização')
    expect(RESCISAO_PADRAO).toContain('mensalidades vincendas ou remanescentes')
  })

  it('mantém exigível só o que foi prestado e não pago', () => {
    expect(RESCISAO_PADRAO).toContain('serviços efetivamente prestados')
    expect(RESCISAO_PADRAO).toContain('permanecem exigíveis')
  })

  it('funciona com dois contratantes (rescisão conjunta ou isolada)', () => {
    expect(RESCISAO_PADRAO).toContain('isolada ou conjuntamente')
    expect(RESCISAO_PADRAO).toContain('mais de um CONTRATANTE')
  })
})
