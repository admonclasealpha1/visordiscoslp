// Ejecutar sólo contra demo-discolp. Las cuentas temporales no usan credenciales reales.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { chromium, firefox, webkit } from 'playwright-core'

const base = process.env.COLLECTION_PREVIEW === '1' ? 'http://127.0.0.1:5175' : 'http://127.0.0.1:5174'
const engines = { chromium, firefox, webkit }
const button = (p, name) => p.getByRole('button', { name, exact: true }).click()
const fill = (p, name, value) => p.getByLabel(name, { exact: true }).fill(value)
const save = async p => {
  await button(p, 'Guardar')
  await p.locator('dialog[open]').waitFor({ state: 'hidden' })
}

async function test(name) {
  const password = randomUUID(), email = randomUUID() + '@example.test'
  const result = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-discolp', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  })
  assert.ok(result.ok)
  const { localId } = await result.json()
  const seed = await fetch('http://127.0.0.1:8080/v1/projects/demo-discolp/databases/(default)/documents/users/' + localId, {
    method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { preferences: { mapValue: { fields: { startPage: { stringValue: 'my-collection' } } } } } }),
  })
  assert.ok(seed.ok)
  const browser = await engines[name].launch(name === 'chromium' ? { channel: 'chrome' } : {})
  const errors = []
  const reads = []
  const requests = []
  async function login() {
    const p = await browser.newPage({ viewport: { width: 1220, height: 1250 }, serviceWorkers: 'block' })
    p.setDefaultTimeout(10000)
    p.on('pageerror', e => errors.push(e.message))
    await p.route('**/*', route => {
      const request = route.request()
      const url = new URL(request.url())
      if (url.hostname !== '127.0.0.1' && url.protocol !== 'blob:') {
        errors.push(url.hostname)
        return route.abort()
      }
      if (request.method() === 'POST' && url.port === '8080' && url.pathname.endsWith(':batchGet')) {
        const docs = request.postDataJSON().documents || []
        requests.push(...docs.filter(path => path.includes('/physicalCollection/')))
      }
      if (url.port === '9199' && request.method() === 'GET') {
        assert.ok(!url.searchParams.has('token'))
        reads.push(decodeURIComponent(url.pathname).split('/').at(-1))
      }
      return route.continue()
    })
    await p.goto(base + '/mi-coleccion')
    await p.waitForURL(base + '/login')
    await p.locator('input[type=email]').fill(email)
    await p.locator('input[type=password]').fill(password)
    await p.locator('button[type=submit]').click()
    await p.waitForURL(base + '/mi-coleccion')
    await p.getByText('Firebase local · Datos de prueba').waitFor()
    return p
  }
  try {
    const a = await login()
    const picture = await a.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 1600
      canvas.height = 900
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#164665'
      ctx.fillRect(0, 0, 1600, 900)
      ctx.fillStyle = '#fbbf24'
      ctx.fillRect(60, 60, 500, 230)
      return canvas.toDataURL('image/jpeg').split(',')[1]
    })
    async function attach() {
      await a.locator('dialog[open] input[type=file]').setInputFiles({
        name: 'ejemplo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(picture, 'base64'),
      })
      await a.locator('dialog[open] img[src]').first().waitFor()
    }
    await button(a, 'Portada e historia')
    await fill(a, 'Historia de la colección', 'Historia de prueba')
    await fill(a, 'Año de inicio', '1992')
    await attach()
    await save(a)
    for (const room of ['Sala', 'Estudio']) {
      await button(a, '+ Agregar espacio')
      await fill(a, 'Nombre del espacio', room)
      if (room === 'Sala') await attach()
      await save(a)
    }
    await button(a, '+ Agregar equipo')
    await fill(a, 'Marca', 'Equipo')
    await fill(a, 'Modelo', 'Uno')
    await attach()
    await save(a)
    async function images(p) {
      await p.waitForFunction(() => [...document.querySelectorAll('img.panorama,.strip img,img.thumb')].filter(i => i.naturalWidth).length === 3)
    }
    await images(a)
    assert.equal(reads.length, 0)
    requests.length = 0
    const b = await login()
    await images(b)
    assert.deepEqual([...reads].sort(), ['photo.webp', 'thumb.webp', 'thumb.webp'])
    await button(b, 'Ampliar foto 1 de Sala')
    await b.locator('dialog[open] img[src]').waitFor()
    await button(b, 'Cerrar galería')
    assert.equal(reads.length, 4)
    const cold = requests.length
    requests.length = 0
    await b.goto(base + '/gestion')
    await b.waitForURL(base + '/mi-coleccion')
    await images(b)
    assert.equal(reads.length, 4)
    const warm = requests.length
    assert.equal(cold, 4)
    assert.equal(warm, 1)
    await b.locator('.settings-button').click()
    await b.locator('input[name=appearance][value=dark]').evaluate(el => el.click())
    await b.locator('html[data-theme=dark]').waitFor()
    await b.keyboard.press('Escape')
    for (const width of [320, 390, 768, 1280]) {
      await b.setViewportSize({ width, height: 820 })
      assert.ok(await b.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Desbordamiento a ' + width)
    }
    await b.setViewportSize({ width: 390, height: 844 })
    await button(b, 'Respaldo y migración')
    const secret = randomUUID()
    await fill(b, 'Contraseña del respaldo', secret)
    await fill(b, 'Repetir contraseña', secret)
    const download = b.waitForEvent('download')
    await button(b, 'Descargar copia cifrada')
    const path = await (await download).path()
    await b.locator('dialog[open] select').selectOption('restore')
    await b.locator('dialog[open] input[type=file]').setInputFiles(path)
    await fill(b, 'Contraseña del respaldo', secret)
    await button(b, 'Revisar respaldo')
    await b.getByText('No hay elementos nuevos para importar.').waitFor()
    await button(b, 'Cerrar')
    await button(b, 'Editar espacio Sala')
    await button(b, 'Eliminar')
    await button(b, 'Confirmar eliminación')
    await b.getByText('Traslada los equipos', { exact: false }).waitFor()
    await button(b, 'Cancelar')
    await button(b, 'Editar equipo Equipo')
    await b.locator('dialog[open] select').first().selectOption({ label: 'Estudio' })
    await save(b)
    requests.length = 0
    await button(a, 'Actualizar')
    await a.getByText('Estudio (1)').waitFor()
    assert.equal(requests.length, 2)
    // La caída de red permite consultar la caché. Un permiso denegado debe ocultarla.
    const database = 'http://127.0.0.1:8080/**'
    let status = 503
    await a.route(database, route => {
      const request = route.request()
      if (request.method() !== 'POST' || !request.url().includes('batchGet')) return route.fallback()
      return route.fulfill({
        status, headers: { 'Access-Control-Allow-Origin': base, 'Access-Control-Allow-Credentials': 'true' },
        json: { error: { code: status, status: status === 403 ? 'PERMISSION_DENIED' : 'UNAVAILABLE', message: 'Prueba local' } },
      })
    })
    await button(a, 'Actualizar')
    await a.getByText('Mostrando la copia local', { exact: false }).waitFor({ timeout: 30000 })
    assert.ok(await a.getByRole('button', { name: 'Portada e historia' }).isDisabled())
    status = 403
    await button(a, 'Actualizar')
    await a.getByText('No tienes acceso a esta colección.', { exact: false }).waitFor()
    assert.equal(await a.locator('.hero,.space').count(), 0)
    await a.unroute(database)
    await button(a, 'Actualizar')
    await a.getByText('Estudio (1)').waitFor()
    await a.locator('.settings-button').click()
    await button(a, 'Cerrar sesión')
    await a.waitForURL(base + '/login')
    assert.equal(await a.locator('.collection').count(), 0)
    assert.deepEqual(errors, [])
    console.log(name, browser.version(), 'OK · 3 descargas iniciales, 1 ampliación, 0 al volver')
  } finally {
    await browser.close()
  }
}

for (const name of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(engines)) {
  try { await test(name) } catch (e) {
    console.error(name, e)
    process.exitCode = 1
  }
}
