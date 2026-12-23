// Sonda temporaria: descobre o formato devolvido por $security.hs256/$security.sha256
// no runtime goja do Skip Cloud (base64 ou hex) antes de assinar chamadas Shopee/TikTok.
routerAdd('GET', '/backend/v1/ecom-probe', (e) => {
  let hs = ''
  let sha = ''
  try {
    hs = String($security.hs256('abc', 'key'))
  } catch (err) {
    hs = 'ERR:' + String(err)
  }
  try {
    sha = String($security.sha256('abc'))
  } catch (err) {
    sha = 'ERR:' + String(err)
  }
  return e.json(200, { hs256: hs, len: hs.length, sha256: sha })
})
