// Forwards the projector device to the current game. The PC stores the encrypted link on the "link" branch.
const sources = [
  ['https://api.github.com/repos/eren-a/tv/contents/link.json?ref=link', { Accept: 'application/vnd.github.raw+json' }],
  ['https://raw.githubusercontent.com/eren-a/tv/link/link.json', {}], // Up to five minutes old
]
const el = (id) => document.getElementById(id)
const key = 'double-take-tv-pin'
const clean = (pin) => pin.toLowerCase().replace(/[^a-z0-9]/g, '')
let timer, target

function show(text, ...visible) {
  el('status').textContent = text
  for (const id of ['form', 'go', 'retry', 'forget']) el(id).hidden = !visible.includes(id)
}

// Returns undefined if no link was ever stored. Throws if GitHub cannot be reached.
async function download() {
  for (const [url, headers] of sources) {
    try {
      const res = await fetch(url, { headers, cache: 'no-store', signal: AbortSignal.timeout(10000) })
      if (res.status === 404) return
      if (res.ok) return await res.json()
    } catch {}
  }
  throw Error('offline')
}

async function decrypt({ salt, iv, data }, pin) {
  const bytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
  const secret = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey'])
  const aes = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: bytes(salt), iterations: 600000 },
    secret,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt'],
  )
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(iv) }, aes, bytes(data)))
}

// A closed tunnel loses its address, so the request fails.
const reachable = (link) =>
  fetch(link.split('#')[0], { mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(10000) }).then(
    () => true,
    () => false,
  )

async function connect(pin, first) {
  clearTimeout(timer)
  show('Suche das Spiel …')
  let box
  try {
    box = await download()
  } catch {
    return wait(pin, first, 'Keine Verbindung. Prüfe das Internet.')
  }
  if (!box) return wait(pin, first, 'Noch kein Spiel online.')
  let link
  try {
    link = await decrypt(box, pin)
  } catch {
    localStorage.removeItem(key)
    return show('Diese PIN passt nicht. Versuche es noch einmal.', 'form')
  }
  localStorage.setItem(key, pin)
  if (!/^https:\/\/[a-z0-9-]+\.trycloudflare\.com\/#projector=[a-f0-9-]{36}$/.test(link))
    return show('Der gespeicherte Link ist ungültig. Starte das Spiel am PC neu.', 'forget')
  if (!(await reachable(link)))
    return wait(
      pin,
      false,
      'Gerade ist kein Spiel online.' +
        (first ? ' Speichere diese Seite schon mal mit Strg + D als Lesezeichen.' : ''),
    )
  target = link
  if (!first) return location.replace(link)
  show('Verbunden! Drücke jetzt Strg + D, um diese Seite als Lesezeichen zu speichern. Nächstes Mal reicht ein Klick darauf.', 'go')
}

// GitHub allows 60 anonymous requests per hour.
function wait(pin, first, text) {
  show(text + ' Diese Seite öffnet das Spiel von selbst, sobald es startet.', 'retry', 'forget')
  timer = setTimeout(() => connect(pin, first), 90000)
  el('retry').onclick = () => connect(pin, first)
}

el('form').onsubmit = (event) => {
  event.preventDefault()
  connect(clean(el('pin').value), true)
}
el('go').onclick = () => location.replace(target)
el('forget').onclick = () => {
  clearTimeout(timer)
  localStorage.removeItem(key)
  show('Gib die PIN ein.', 'form')
  el('pin').focus()
}

const saved = localStorage.getItem(key)
if (saved) connect(saved, false)
else {
  show('Gib einmal die PIN ein. Dieses Gerät merkt sie sich.', 'form')
  el('pin').focus()
}
