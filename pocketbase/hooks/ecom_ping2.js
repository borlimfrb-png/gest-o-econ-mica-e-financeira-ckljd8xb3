routerAdd('GET', '/backend/v1/ecommerce/ping', (e) => {
  return e.json(200, { ok: true })
})
