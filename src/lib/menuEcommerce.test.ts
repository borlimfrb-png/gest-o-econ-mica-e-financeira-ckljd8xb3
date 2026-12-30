import { describe, it, expect } from 'vitest'
import { MENU_GRUPOS, filtrarMenuPorPerfil } from './menuNavigationConfig'
import { perfilTemAcesso } from './permissoesPerfis'
import { CATALOGO_FERRAMENTAS } from './ferramentasCatalogo'

describe('Menu E-Commerce', () => {
  it('existe o grupo ecommerce com os quatro itens', () => {
    const grupo = MENU_GRUPOS.find((g) => g.id === 'ecommerce')
    expect(grupo).toBeDefined()
    expect(grupo?.label).toBe('E-Commerce')
    const ids = (grupo?.itens || []).map((i) => i.id)
    expect(ids).toEqual([
      'ecom-conciliacao',
      'ecom-pedidos',
      'ecom-repasses',
      'ecom-canais',
      'ecom-marketplace',
      'ecom-integracoes',
    ])
    expect(grupo?.itens?.every((i) => i.modulo === 'ecommerce')).toBe(true)
  })

  it('o item Marketplace é exclusivo do administrador', () => {
    const grupo = MENU_GRUPOS.find((g) => g.id === 'ecommerce')
    const marketplace = (grupo?.itens || []).find((i) => i.id === 'ecom-marketplace')
    expect(marketplace).toBeDefined()
    expect(marketplace?.adminOnly).toBe(true)
    expect(marketplace?.path).toBe('/ecommerce/marketplace')
  })

  it('aparece para o admin e some para o cliente', () => {
    const admin = filtrarMenuPorPerfil(MENU_GRUPOS, 'admin', true, '/empresas')
    const cliente = filtrarMenuPorPerfil(MENU_GRUPOS, 'cliente', false, '/empresas')
    expect(admin.some((g) => g.id === 'ecommerce')).toBe(true)
    expect(cliente.some((g) => g.id === 'ecommerce')).toBe(false)
  })

  it('libera o módulo para admin, empresa e financeiro; bloqueia cliente e comercial', () => {
    expect(perfilTemAcesso('admin', 'ecommerce')).toBe(true)
    expect(perfilTemAcesso('empresa', 'ecommerce')).toBe(true)
    expect(perfilTemAcesso('financeiro', 'ecommerce')).toBe(true)
    expect(perfilTemAcesso('cliente', 'ecommerce')).toBe(false)
    expect(perfilTemAcesso('comercial', 'ecommerce')).toBe(false)
  })

  it('a ferramenta ecommerce está no catálogo de toggles do admin', () => {
    const f = CATALOGO_FERRAMENTAS.find((x) => x.id === 'ecommerce')
    expect(f).toBeDefined()
    expect(f?.rota).toBe('/ecommerce')
  })
})
