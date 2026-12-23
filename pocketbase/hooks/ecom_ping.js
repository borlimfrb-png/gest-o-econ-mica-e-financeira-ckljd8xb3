routerAdd('GET', '/backend/v1/ecom-ping', (e) => {
  return e.json(200, { ok: true })
})
