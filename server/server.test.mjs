import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { after, before, test } from 'node:test'
import { io as connectSocket } from 'socket.io-client'

let serverProcess
let dataDirectory
let baseUrl
const sockets = []

async function unusedPort() {
  const listener = createServer()
  listener.listen(0, '127.0.0.1')
  await once(listener, 'listening')
  const { port } = listener.address()
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()))
  return port
}

async function waitForServer() {
  const deadline = Date.now() + 10_000
  while (Date.now() < deadline) {
    if (serverProcess.exitCode !== null) throw new Error('Le serveur de test s’est arrêté avant de démarrer.')
    try {
      const response = await fetch(`${baseUrl}/api/me`)
      if (response.status === 401) return
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
  }
  throw new Error('Le serveur de test ne répond pas.')
}

async function login(username, password) {
  const response = await fetch(`${baseUrl}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })
  return {
    response,
    result: await response.json(),
    cookie: response.headers.get('set-cookie')?.split(';')[0],
  }
}

async function request(pathname, cookie, options = {}) {
  const response = await fetch(`${baseUrl}${pathname}`, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...options.headers,
    },
  })
  const result = response.status === 204 ? null : await response.json()
  return { response, result }
}

async function connectAuthenticatedSocket(cookie) {
  const socket = connectSocket(baseUrl, {
    extraHeaders: { Cookie: cookie },
    reconnection: false,
  })
  sockets.push(socket)
  await once(socket, 'connect')
  return socket
}

before(async () => {
  dataDirectory = await mkdtemp(path.join(os.tmpdir(), 'loveapp-test-'))
  const port = await unusedPort()
  baseUrl = `http://127.0.0.1:${port}`
  serverProcess = spawn(process.execPath, [path.join(import.meta.dirname, 'index.mjs')], {
    env: {
      ...process.env,
      LOVEAPP_DATA_DIR: dataDirectory,
      LOVEAPP_INITIAL_PASSWORD: 'TemporaryTestPassword!',
      LOVEAPP_TURN_SERVERS: JSON.stringify([{
        urls: 'turn:turn.example.test:3478',
        username: 'test-user',
        credential: 'test-credential',
      }]),
      PORT: String(port),
    },
    stdio: 'ignore',
  })
  await waitForServer()
})

after(async () => {
  for (const socket of sockets) socket.disconnect()
  if (serverProcess?.exitCode === null) {
    serverProcess.kill()
    await once(serverProcess, 'exit')
  }
  if (dataDirectory) await rm(dataDirectory, { recursive: true, force: true })
})

test('comptes, changement obligatoire, données partagées et événements temps réel', async () => {
  const unauthorized = await request('/api/data')
  assert.equal(unauthorized.response.status, 401)
  const unauthorizedPin = await request('/api/private-gallery/unlock', null, {
    method: 'POST',
    body: JSON.stringify({ pin: '0607' }),
  })
  assert.equal(unauthorizedPin.response.status, 401)

  const firstLogin = await login('Mathéo', 'TemporaryTestPassword!')
  assert.equal(firstLogin.response.status, 200)
  assert.equal(firstLogin.result.user.displayName, 'Mathéo')
  assert.equal(firstLogin.result.mustChangePassword, true)
  assert.match(firstLogin.cookie, /^loveapp_session=/)
  assert.match(firstLogin.response.headers.get('set-cookie'), /HttpOnly/)
  const blockedData = await request('/api/data', firstLogin.cookie)
  assert.equal(blockedData.response.status, 403)
  const blockedRtcConfig = await request('/api/webrtc-config', firstLogin.cookie)
  assert.equal(blockedRtcConfig.response.status, 403)

  const updatedPassword = await request('/api/change-password', firstLogin.cookie, {
    method: 'POST',
    body: JSON.stringify({ password: 'MathéoPrivatePassword!' }),
  })
  assert.equal(updatedPassword.response.status, 200)
  assert.equal(updatedPassword.result.mustChangePassword, false)

  const persisted = JSON.parse(await readFile(path.join(dataDirectory, 'loveapp.json'), 'utf8'))
  const persistedMathéo = persisted.users.find((user) => user.username === 'matheo')
  assert.ok(persistedMathéo.hash)
  assert.notEqual(persistedMathéo.hash, 'MathéoPrivatePassword!')
  assert.notEqual(persistedMathéo.hash, 'TemporaryTestPassword!')

  const oldPassword = await login('matheo', 'TemporaryTestPassword!')
  assert.equal(oldPassword.response.status, 401)
  const lenaLogin = await login('Léna', 'TemporaryTestPassword!')
  assert.equal(lenaLogin.result.mustChangePassword, true)
  const lenaPassword = await request('/api/change-password', lenaLogin.cookie, {
    method: 'POST',
    body: JSON.stringify({ password: 'LénaPrivatePassword!' }),
  })
  assert.equal(lenaPassword.response.status, 200)

  const date = await request('/api/dates', firstLogin.cookie, {
    method: 'POST',
    body: JSON.stringify({ title: 'Notre pique-nique', date: '2026-12-01T18:00', detail: 'Prendre une couverture' }),
  })
  assert.equal(date.response.status, 201)
  await request(`/api/dates/${date.result.id}/messages`, lenaLogin.cookie, {
    method: 'POST',
    body: JSON.stringify({ text: 'Je prépare les fraises !' }),
  })
  const film = await request('/api/films', firstLogin.cookie, {
    method: 'POST',
    body: JSON.stringify({ title: 'Notre film', url: 'https://example.test/film.mp4' }),
  })
  await request(`/api/films/${film.result.id}`, lenaLogin.cookie, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'Vu' }),
  })
  const note = await request('/api/notes', firstLogin.cookie, {
    method: 'POST',
    body: JSON.stringify({ text: 'Vivement notre prochaine soirée.' }),
  })
  await request(`/api/notes/${note.result.id}/like`, lenaLogin.cookie, { method: 'POST' })
  await request(`/api/notes/${note.result.id}/comments`, lenaLogin.cookie, {
    method: 'POST',
    body: JSON.stringify({ text: 'Moi aussi !' }),
  })
  await request('/api/song', firstLogin.cookie, {
    method: 'PATCH',
    body: JSON.stringify({ title: 'Notre chanson', artist: 'Nous', listening: true }),
  })
  const sharedData = await request('/api/data', lenaLogin.cookie)
  const rtcConfig = await request('/api/webrtc-config', firstLogin.cookie)
  assert.equal(rtcConfig.response.status, 200)
  assert.ok(rtcConfig.result.iceServers.some((server) => server.urls.startsWith('stun:')))
  assert.ok(rtcConfig.result.iceServers.some((server) => server.urls === 'turn:turn.example.test:3478'))
  assert.equal(sharedData.response.status, 200)
  assert.equal(sharedData.result.dates[0].messages[0].text, 'Je prépare les fraises !')
  assert.equal(sharedData.result.films[0].status, 'Vu')
  assert.equal(sharedData.result.notes[0].likes.length, 1)
  assert.equal(sharedData.result.notes[0].comments[0].text, 'Moi aussi !')
  assert.equal(sharedData.result.song.title, 'Notre chanson')
  assert.deepEqual(sharedData.result.moods, [])

  const mood = await request('/api/moods', firstLogin.cookie, {
    method: 'POST',
    body: JSON.stringify({
      moodLevel: 5,
      moodLabel: 'Très bon',
      selectedFeelings: ['Joyeux', 'Aimé'],
      impactCategories: ['Relationnel'],
      note: 'Une très belle soirée ensemble.',
    }),
  })
  assert.equal(mood.response.status, 201)
  assert.equal(mood.result.userId, persistedMathéo.id)
  assert.equal(mood.result.note, 'Une très belle soirée ensemble.')


  const normalData = await request('/api/data', firstLogin.cookie)
  assert.equal(Object.hasOwn(normalData.result, 'privateGallery'), false)
  const lockedGallery = await request('/api/private-gallery', firstLogin.cookie)
  assert.equal(lockedGallery.response.status, 423)
  const lockedMedia = await fetch(`${baseUrl}/api/private-gallery/uploads/unknown.png`, {
    headers: { Cookie: firstLogin.cookie },
  })
  assert.equal(lockedMedia.status, 423)

  const wrongPin = await request('/api/private-gallery/unlock', firstLogin.cookie, {
    method: 'POST',
    body: JSON.stringify({ pin: '1234' }),
  })
  assert.equal(wrongPin.response.status, 401)
  const unlockedGallery = await request('/api/private-gallery/unlock', firstLogin.cookie, {
    method: 'POST',
    body: JSON.stringify({ pin: '0607' }),
  })
  assert.equal(unlockedGallery.response.status, 200)
  const galleryCookie = unlockedGallery.response.headers.get('set-cookie')?.split(';')[0]
  assert.match(galleryCookie, /^loveapp_gallery=/)
  const authorizedCookies = `${firstLogin.cookie}; ${galleryCookie}`
  assert.deepEqual(await request('/api/private-gallery', authorizedCookies).then(({ result }) => result), [])

  const privateForm = new FormData()
  privateForm.append('file', new Blob(['private image bytes'], { type: 'image/png' }), 'private.png')
  privateForm.append('caption', 'Notre petit secret')
  const privateUpload = await fetch(`${baseUrl}/api/private-gallery`, {
    method: 'POST',
    headers: { Cookie: authorizedCookies },
    body: privateForm,
  })
  assert.equal(privateUpload.status, 201)
  const privateMemory = await privateUpload.json()
  assert.equal(privateMemory.caption, 'Notre petit secret')
  const privateFile = await fetch(
    `${baseUrl}/api/private-gallery/uploads/${encodeURIComponent(privateMemory.filename)}`,
    { headers: { Cookie: authorizedCookies } },
  )
  assert.equal(privateFile.status, 200)
  assert.equal(await privateFile.text(), 'private image bytes')
  const normalGalleryMedia = await fetch(`${baseUrl}/api/uploads/${encodeURIComponent(privateMemory.filename)}`, {
    headers: { Cookie: firstLogin.cookie },
  })
  assert.equal(normalGalleryMedia.status, 404)
  const persistedPrivateGallery = JSON.parse(await readFile(path.join(dataDirectory, 'loveapp.json'), 'utf8'))
  assert.equal(persistedPrivateGallery.privateGallery[0].caption, 'Notre petit secret')
  const lockGallery = await request('/api/private-gallery/lock', authorizedCookies, { method: 'POST' })
  assert.equal(lockGallery.response.status, 204)
  const relockedGallery = await request('/api/private-gallery', authorizedCookies)
  assert.equal(relockedGallery.response.status, 423)

  const mathéoSocket = await connectAuthenticatedSocket(firstLogin.cookie)
  const lénaSocket = await connectAuthenticatedSocket(lenaLogin.cookie)
  const invalidMood = await request('/api/moods', lenaLogin.cookie, {
    method: 'POST',
    body: JSON.stringify({
      moodLevel: 6,
      moodLabel: 'Impossible',
      selectedFeelings: [],
      impactCategories: [],
      note: '',
    }),
  })
  assert.equal(invalidMood.response.status, 400)
  const moodsSeenByLena = await request('/api/moods', lenaLogin.cookie)
  assert.equal(moodsSeenByLena.response.status, 200)
  assert.equal(moodsSeenByLena.result[0].moodLabel, 'Très bon')
  const unauthorizedMoodDelete = await request(`/api/moods/${mood.result.id}`, lenaLogin.cookie, { method: 'DELETE' })
  assert.equal(unauthorizedMoodDelete.response.status, 403)
  const moodNotification = once(lénaSocket, 'data:changed')
  const deletedMood = await request(`/api/moods/${mood.result.id}`, firstLogin.cookie, { method: 'DELETE' })
  assert.equal(deletedMood.response.status, 204)
  await moodNotification
  const dataNotification = once(lénaSocket, 'data:changed')
  await request('/api/song', firstLogin.cookie, {
    method: 'PATCH',
    body: JSON.stringify({ title: 'Une chanson partagée en direct', artist: 'Nous', listening: true }),
  })
  await dataNotification

  const watchState = once(lénaSocket, 'watch:state')
  mathéoSocket.emit('watch:sync', {
    source: 'https://example.test/shared.mp4',
    currentTime: 42,
    playing: true,
  })
  const [sharedWatchState] = await watchState
  assert.equal(sharedWatchState.source, 'https://example.test/shared.mp4')
  assert.equal(sharedWatchState.currentTime, 42)

  const incomingCall = once(lénaSocket, 'call:invite')
  mathéoSocket.emit('call:invite')
  const [call] = await incomingCall
  assert.equal(call.from.displayName, 'Mathéo')
  for (const [event, payload] of [
    ['call:accepted', undefined],
    ['call:offer', { type: 'offer', sdp: 'test-offer' }],
    ['call:answer', { type: 'answer', sdp: 'test-answer' }],
    ['call:ice', { candidate: 'test-candidate' }],
    ['call:hangup', undefined],
  ]) {
    const forwarded = once(lénaSocket, event)
    mathéoSocket.emit(event, payload)
    const [signal] = await forwarded
    assert.equal(signal.from.displayName, 'Mathéo')
    assert.deepEqual(signal.payload, payload ?? null)
  }

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const failedUnlock = await request('/api/private-gallery/unlock', firstLogin.cookie, {
      method: 'POST',
      body: JSON.stringify({ pin: '9999' }),
    })
    assert.equal(failedUnlock.response.status, 401)
  }
  const rateLimitedUnlock = await request('/api/private-gallery/unlock', firstLogin.cookie, {
    method: 'POST',
    body: JSON.stringify({ pin: '0607' }),
  })
  assert.equal(rateLimitedUnlock.response.status, 429)
})
