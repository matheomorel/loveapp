import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import compression from 'compression'
import express from 'express'
import multer from 'multer'
import { createServer } from 'node:http'
import { Server } from 'socket.io'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dataDirectory = path.resolve(process.env.LOVEAPP_DATA_DIR ?? path.join(root, 'server', 'data'))
const uploadDirectory = process.env.LOVEAPP_DATA_DIR
  ? path.join(dataDirectory, 'uploads')
  : path.join(root, 'server', 'uploads')
const privateUploadDirectory = path.join(dataDirectory, 'private-uploads')
const databasePath = path.join(dataDirectory, 'loveapp.json')
const port = Number(process.env.PORT ?? 3001)
const distDirectory = path.join(root, 'dist')
const sessionLifetime = 14 * 24 * 60 * 60 * 1000
const galleryGrantLifetime = 30 * 60 * 1000
const sessions = new Map()
const galleryGrants = new Map()
const galleryPinAttempts = new Map()
const onlineUsers = new Map()
const room = { source: '', currentTime: 0, playing: false, updatedAt: Date.now() }
let io
const galleryPinValue = process.env.LOVEAPP_GALLERY_PIN ?? '0607'
if (!/^\d{4}$/.test(galleryPinValue)) {
  throw new Error('LOVEAPP_GALLERY_PIN doit contenir exactement quatre chiffres.')
}
const galleryPin = hashPassword(galleryPinValue)
let turnServers = []
if (process.env.LOVEAPP_TURN_SERVERS) {
  try {
    turnServers = JSON.parse(process.env.LOVEAPP_TURN_SERVERS)
    if (!Array.isArray(turnServers) || turnServers.some((server) =>
      !server || typeof server.urls !== 'string'
        || !/^turns?:/i.test(server.urls)
        || typeof server.username !== 'string'
        || typeof server.credential !== 'string')) {
      throw new Error('Chaque serveur TURN doit fournir une URL turn:/turns:, username et credential.')
    }
  } catch (error) {
    throw new Error(`LOVEAPP_TURN_SERVERS est invalide : ${error.message}`)
  }
}

mkdirSync(dataDirectory, { recursive: true })
mkdirSync(uploadDirectory, { recursive: true })
mkdirSync(privateUploadDirectory, { recursive: true })

function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  const hash = scryptSync(password, salt, 64).toString('hex')
  return { salt, hash }
}

function seedUser(username, displayName, password) {
  return {
    id: randomUUID(),
    username,
    displayName,
    ...hashPassword(password),
    mustChangePassword: true,
  }
}

function emptyDatabase() {
  const temporaryPassword = process.env.LOVEAPP_INITIAL_PASSWORD ?? 'Love2026!'
  return {
    users: [
      seedUser('matheo', 'Mathéo', temporaryPassword),
      seedUser('lena', 'Léna', temporaryPassword),
    ],
    dates: [],
    memories: [],
    privateGallery: [],
    films: [],
    notes: [],
    moods: [],
    song: { title: '', artist: '', listening: false, updatedBy: '' },
  }
}

if (!existsSync(databasePath)) {
  writeFileSync(databasePath, `${JSON.stringify(emptyDatabase(), null, 2)}\n`, 'utf8')
}

let database
try {
  database = JSON.parse(readFileSync(databasePath, 'utf8'))
  for (const key of ['users', 'dates', 'memories', 'films', 'notes']) {
    if (!Array.isArray(database[key])) {
      throw new Error(`Le champ "${key}" manque dans server/data/loveapp.json.`)
    }
  }
  if (!Array.isArray(database.privateGallery)) database.privateGallery = []
  if (!Array.isArray(database.moods)) database.moods = []
  if (!database.song || typeof database.song !== 'object') {
    throw new Error('Le champ "song" manque dans server/data/loveapp.json.')
  }
} catch (error) {
  console.error('Impossible de lire server/data/loveapp.json :', error)
  process.exit(1)
}

function saveDatabase(notifyCouple = true) {
  writeFileSync(databasePath, `${JSON.stringify(database, null, 2)}\n`, 'utf8')
  if (notifyCouple) io?.emit('data:changed')
}

function normalizeUsername(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .toLowerCase()
}

function publicUser(user) {
  return { id: user.id, username: user.username, displayName: user.displayName }
}

function getSessionUser(request) {
  const token = request.cookies?.loveapp_session
  const session = token && sessions.get(token)
  if (!session || session.expiresAt < Date.now()) {
    if (token) sessions.delete(token)
    return null
  }
  return database.users.find((user) => user.id === session.userId) ?? null
}

function requireUser(request, response, next) {
  const user = getSessionUser(request)
  if (!user) {
    response.status(401).json({ error: 'Connectez-vous pour continuer.' })
    return
  }
  request.user = user
  next()
}

function requireCompletedSetup(request, response, next) {
  if (request.user.mustChangePassword) {
    response.status(403).json({ error: 'Changez votre mot de passe provisoire avant de continuer.' })
    return
  }
  next()
}

function cookieToken(request) {
  const cookie = request.headers.cookie?.split(';').map((part) => part.trim())
    .find((part) => part.startsWith('loveapp_session='))
  return cookie?.slice('loveapp_session='.length)
}

function findById(collection, id) {
  return collection.find((item) => item.id === id)
}

function requiredText(value, label, maximum = 500) {
  if (typeof value !== 'string' || value.trim().length === 0 || value.trim().length > maximum) {
    return `${label} est obligatoire (maximum ${maximum} caractères).`
  }
  return null
}

const app = express()
app.disable('x-powered-by')
app.use(compression())
app.use(express.json({ limit: '1mb' }))
app.use((request, response, next) => {
  const cookies = Object.fromEntries(
    (request.headers.cookie ?? '')
      .split(';')
      .filter(Boolean)
      .map((part) => {
        const separator = part.indexOf('=')
        return [part.slice(0, separator).trim(), decodeURIComponent(part.slice(separator + 1).trim())]
      }),
  )
  request.cookies = cookies
  next()
})

const storage = multer.diskStorage({
  destination: (_request, _file, callback) => callback(null, uploadDirectory),
  filename: (_request, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase()
    callback(null, `${randomUUID()}${extension}`)
  },
})
const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_request, file, callback) => {
    if (!file.mimetype.startsWith('image/') && !file.mimetype.startsWith('video/')) {
      callback(new Error('Seules les images et les vidéos sont acceptées.'))
      return
    }
    callback(null, true)
  },
})

app.post('/api/login', (request, response) => {
  const username = normalizeUsername(request.body?.username)
  const password = request.body?.password
  const user = database.users.find((candidate) => normalizeUsername(candidate.username) === username)
  if (!user || typeof password !== 'string') {
    response.status(401).json({ error: 'Identifiant ou mot de passe incorrect.' })
    return
  }

  const submittedHash = scryptSync(password, user.salt, 64)
  const storedHash = Buffer.from(user.hash, 'hex')
  if (storedHash.length !== submittedHash.length || !timingSafeEqual(storedHash, submittedHash)) {
    response.status(401).json({ error: 'Identifiant ou mot de passe incorrect.' })
    return
  }

  const token = randomBytes(32).toString('hex')
  sessions.set(token, { userId: user.id, expiresAt: Date.now() + sessionLifetime })
  const secure = request.secure || request.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''
  response.setHeader('Set-Cookie',
    `loveapp_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${sessionLifetime / 1000}${secure}`,
  )
  response.json({ user: publicUser(user), mustChangePassword: user.mustChangePassword })
})

app.get('/api/me', requireUser, (request, response) => {
  response.json({
    user: publicUser(request.user),
    mustChangePassword: request.user.mustChangePassword,
  })
})

app.post('/api/logout', requireUser, (request, response) => {
  const token = cookieToken(request)
  if (token) sessions.delete(token)
  for (const [grantToken, grant] of galleryGrants) {
    if (grant.userId === request.user.id) galleryGrants.delete(grantToken)
  }
  response.setHeader('Set-Cookie', [
    'loveapp_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0',
    'loveapp_gallery=; HttpOnly; SameSite=Strict; Path=/api/private-gallery; Max-Age=0',
  ])
  response.status(204).end()
})

app.post('/api/change-password', requireUser, (request, response) => {
  const password = request.body?.password
  const error = requiredText(password, 'Le nouveau mot de passe', 200)
  if (error || password.length < 8) {
    response.status(400).json({ error: error ?? 'Le mot de passe doit contenir au moins 8 caractères.' })
    return
  }
  const credentials = hashPassword(password)
  request.user.salt = credentials.salt
  request.user.hash = credentials.hash
  request.user.mustChangePassword = false
  saveDatabase(false)
  response.json({ user: publicUser(request.user), mustChangePassword: false })
})

app.use('/api', requireUser, requireCompletedSetup)

app.get('/api/data', (_request, response) => {
  response.json({
    users: database.users.map((user) => publicUser(user)),
    dates: database.dates,
    memories: database.memories,
    films: database.films,
    notes: database.notes,
    moods: database.moods,
    song: database.song,
  })
})

app.get('/api/moods', (_request, response) => {
  response.json(database.moods)
})

app.post('/api/moods', (request, response) => {
  const { moodLevel, moodLabel, selectedFeelings = [], impactCategories = [], note = '' } = request.body ?? {}
  const validLevels = [1, 2, 3, 4, 5]
  if (!validLevels.includes(moodLevel) || typeof moodLabel !== 'string'
    || moodLabel.trim().length === 0 || moodLabel.trim().length > 30) {
    response.status(400).json({ error: 'Choisissez une humeur valide.' })
    return
  }
  if (!Array.isArray(selectedFeelings) || !Array.isArray(impactCategories)
    || !selectedFeelings.every((value) => typeof value === 'string')
    || !impactCategories.every((value) => typeof value === 'string')) {
    response.status(400).json({ error: 'Les sentiments et catégories doivent être des listes.' })
    return
  }
  if (typeof note !== 'string') {
    response.status(400).json({ error: 'La note doit être du texte.' })
    return
  }
  const mood = {
    id: randomUUID(),
    userId: request.user.id,
    moodLevel,
    moodLabel: moodLabel.trim(),
    selectedFeelings: selectedFeelings.slice(0, 10).map((value) => value.trim().slice(0, 50)).filter(Boolean),
    impactCategories: impactCategories.slice(0, 10).map((value) => value.trim().slice(0, 50)).filter(Boolean),
    note: note.trim().slice(0, 500),
    createdAt: new Date().toISOString(),
  }
  database.moods.unshift(mood)
  saveDatabase()
  response.status(201).json(mood)
})

app.delete('/api/moods/:id', (request, response) => {
  const mood = findById(database.moods, request.params.id)
  if (!mood) {
    response.status(404).json({ error: 'Cette humeur n’existe pas.' })
    return
  }
  if (mood.userId !== request.user.id) {
    response.status(403).json({ error: 'Vous ne pouvez supprimer que vos propres humeurs.' })
    return
  }
  database.moods = database.moods.filter((item) => item.id !== mood.id)
  saveDatabase()
  response.status(204).end()
})

app.get('/api/webrtc-config', (_request, response) => {
  response.setHeader('Cache-Control', 'no-store')
  response.json({
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      ...turnServers,
    ],
  })
})

app.post('/api/dates', (request, response) => {
  const { title, date, detail = '' } = request.body ?? {}
  const error = requiredText(title, 'Le titre', 100)
    ?? requiredText(date, 'La date', 80)
  if (error) {
    response.status(400).json({ error })
    return
  }
  const item = {
    id: randomUUID(),
    title: title.trim(),
    date: date.trim(),
    detail: String(detail).trim().slice(0, 500),
    createdBy: request.user.id,
    messages: [],
  }
  database.dates.unshift(item)
  saveDatabase()
  response.status(201).json(item)
})

app.delete('/api/dates/:id', (request, response) => {
  const date = findById(database.dates, request.params.id)
  if (!date) {
    response.status(404).json({ error: 'Cette date n’existe pas.' })
    return
  }
  database.dates = database.dates.filter((item) => item.id !== date.id)
  for (const memory of database.memories) {
    if (memory.dateId === date.id) memory.dateId = ''
  }
  saveDatabase()
  response.status(204).end()
})

app.post('/api/dates/:id/messages', (request, response) => {
  const date = findById(database.dates, request.params.id)
  const text = request.body?.text
  const error = requiredText(text, 'Le message', 500)
  if (!date) {
    response.status(404).json({ error: 'Cette date n’existe pas.' })
    return
  }
  if (error) {
    response.status(400).json({ error })
    return
  }
  const message = {
    id: randomUUID(),
    userId: request.user.id,
    text: text.trim(),
    createdAt: new Date().toISOString(),
  }
  date.messages.push(message)
  saveDatabase()
  response.status(201).json(message)
})

app.post('/api/memories', upload.single('file'), (request, response) => {
  if (!request.file) {
    response.status(400).json({ error: 'Choisissez une photo ou une vidéo.' })
    return
  }
  const memory = {
    id: randomUUID(),
    filename: request.file.filename,
    originalName: request.file.originalname.slice(0, 150),
    mimetype: request.file.mimetype,
    caption: String(request.body?.caption ?? '').trim().slice(0, 300),
    dateId: String(request.body?.dateId ?? ''),
    uploadedBy: request.user.id,
    createdAt: new Date().toISOString(),
  }
  database.memories.unshift(memory)
  saveDatabase()
  response.status(201).json(memory)
})

app.get('/api/uploads/:filename', (request, response) => {
  const memory = database.memories.find((item) => item.filename === request.params.filename)
  if (!memory) {
    response.status(404).json({ error: 'Ce souvenir n’existe pas.' })
    return
  }
  response.sendFile(path.join(uploadDirectory, memory.filename))
})

app.delete('/api/memories/:id', (request, response) => {
  const memory = findById(database.memories, request.params.id)
  if (!memory) {
    response.status(404).json({ error: 'Ce souvenir n’existe pas.' })
    return
  }
  const filePath = path.join(uploadDirectory, memory.filename)
  if (existsSync(filePath)) unlinkSync(filePath)
  database.memories = database.memories.filter((item) => item.id !== memory.id)
  saveDatabase()
  response.status(204).end()
})

app.post('/api/films', (request, response) => {
  const { title, url = '' } = request.body ?? {}
  const error = requiredText(title, 'Le titre du film', 150)
  if (error || (url && !/^https?:\/\//i.test(url))) {
    response.status(400).json({ error: error ?? 'Le lien doit commencer par http:// ou https://.' })
    return
  }
  const film = {
    id: randomUUID(),
    title: title.trim(),
    url: String(url).trim().slice(0, 2000),
    status: 'À voir',
    addedBy: request.user.id,
    createdAt: new Date().toISOString(),
    watchedAt: null,
  }
  database.films.unshift(film)
  saveDatabase()
  response.status(201).json(film)
})

app.patch('/api/films/:id', (request, response) => {
  const film = findById(database.films, request.params.id)
  if (!film) {
    response.status(404).json({ error: 'Ce film n’existe pas.' })
    return
  }
  const statuses = ['À voir', 'En cours', 'Vu']
  if (!statuses.includes(request.body?.status)) {
    response.status(400).json({ error: 'Choisissez un statut valide.' })
    return
  }
  film.status = request.body.status
  film.watchedAt = film.status === 'Vu' ? new Date().toISOString() : null
  saveDatabase()
  response.json(film)
})

app.delete('/api/films/:id', (request, response) => {
  if (!findById(database.films, request.params.id)) {
    response.status(404).json({ error: 'Ce film n’existe pas.' })
    return
  }
  database.films = database.films.filter((film) => film.id !== request.params.id)
  saveDatabase()
  response.status(204).end()
})

app.post('/api/notes', (request, response) => {
  const text = request.body?.text
  const error = requiredText(text, 'La note', 1000)
  if (error) {
    response.status(400).json({ error })
    return
  }
  const note = {
    id: randomUUID(),
    userId: request.user.id,
    text: text.trim(),
    createdAt: new Date().toISOString(),
    likes: [],
    comments: [],
  }
  database.notes.unshift(note)
  saveDatabase()
  response.status(201).json(note)
})

app.post('/api/notes/:id/like', (request, response) => {
  const note = findById(database.notes, request.params.id)
  if (!note) {
    response.status(404).json({ error: 'Cette note n’existe pas.' })
    return
  }
  if (!Array.isArray(note.likes)) note.likes = []
  note.likes = note.likes.includes(request.user.id)
    ? note.likes.filter((id) => id !== request.user.id)
    : [...note.likes, request.user.id]
  saveDatabase()
  response.json(note)
})

app.post('/api/notes/:id/comments', (request, response) => {
  const note = findById(database.notes, request.params.id)
  const text = request.body?.text
  const error = requiredText(text, 'Le commentaire', 500)
  if (!note) {
    response.status(404).json({ error: 'Cette note n’existe pas.' })
    return
  }
  if (error) {
    response.status(400).json({ error })
    return
  }
  if (!Array.isArray(note.comments)) note.comments = []
  const comment = {
    id: randomUUID(),
    userId: request.user.id,
    text: text.trim(),
    createdAt: new Date().toISOString(),
  }
  note.comments.push(comment)
  saveDatabase()
  response.status(201).json(note)
})

app.patch('/api/song', (request, response) => {
  const { title, artist, listening } = request.body ?? {}
  if (typeof title !== 'string' || typeof artist !== 'string' || typeof listening !== 'boolean') {
    response.status(400).json({ error: 'Renseignez le titre, l’artiste et le statut d’écoute.' })
    return
  }
  database.song = {
    title: title.trim().slice(0, 150),
    artist: artist.trim().slice(0, 150),
    listening,
    updatedBy: request.user.id,
    updatedAt: new Date().toISOString(),
  }
  saveDatabase()
  response.json(database.song)
})

function getGalleryGrant(request) {
  const token = request.cookies?.loveapp_gallery
  const grant = token && galleryGrants.get(token)
  if (!grant || grant.userId !== request.user.id || grant.expiresAt < Date.now()) {
    if (token) galleryGrants.delete(token)
    return null
  }
  return grant
}

app.post('/api/private-gallery/unlock', requireUser, requireCompletedSetup, (request, response) => {
  const now = Date.now()
  const attempts = galleryPinAttempts.get(request.ip)
  if (attempts && attempts.resetAt <= now) galleryPinAttempts.delete(request.ip)
  const activeAttempts = galleryPinAttempts.get(request.ip)
  if (activeAttempts && activeAttempts.count >= 5) {
    response.status(429).json({ error: 'Trop de tentatives. Réessayez dans quelques minutes.' })
    return
  }

  const suppliedPin = request.body?.pin
  const isValidPin = typeof suppliedPin === 'string'
    && /^\d{4}$/.test(suppliedPin)
    && timingSafeEqual(
      scryptSync(suppliedPin, galleryPin.salt, 64),
      Buffer.from(galleryPin.hash, 'hex'),
    )
  if (!isValidPin) {
    const record = activeAttempts ?? { count: 0, resetAt: now + 15 * 60 * 1000 }
    record.count += 1
    galleryPinAttempts.set(request.ip, record)
    response.status(401).json({ error: 'Code PIN incorrect.' })
    return
  }

  galleryPinAttempts.delete(request.ip)
  for (const [grantToken, grant] of galleryGrants) {
    if (grant.userId === request.user.id) galleryGrants.delete(grantToken)
  }
  const session = sessions.get(request.cookies?.loveapp_session)
  const expiresAt = Math.min(now + galleryGrantLifetime, session?.expiresAt ?? now)
  const token = randomBytes(32).toString('hex')
  galleryGrants.set(token, { userId: request.user.id, expiresAt })
  const secure = request.secure || request.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''
  response.setHeader(
    'Set-Cookie',
    `loveapp_gallery=${token}; HttpOnly; SameSite=Strict; Path=/api/private-gallery; Max-Age=${Math.max(0, Math.floor((expiresAt - now) / 1000))}${secure}`,
  )
  response.json(database.privateGallery)
})

app.post('/api/private-gallery/lock', requireUser, requireCompletedSetup, (request, response) => {
  const token = request.cookies?.loveapp_gallery
  if (token) galleryGrants.delete(token)
  response.setHeader(
    'Set-Cookie',
    'loveapp_gallery=; HttpOnly; SameSite=Strict; Path=/api/private-gallery; Max-Age=0',
  )
  response.status(204).end()
})

app.use('/api/private-gallery', (request, response, next) => {
  if (!getGalleryGrant(request)) {
    response.status(423).json({ error: 'Déverrouillez la galerie secrète avec votre code PIN.' })
    return
  }
  next()
})

const privateStorage = multer.diskStorage({
  destination: (_request, _file, callback) => callback(null, privateUploadDirectory),
  filename: (_request, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase()
    callback(null, `${randomUUID()}${extension}`)
  },
})
const privateUpload = multer({
  storage: privateStorage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_request, file, callback) => {
    if (!file.mimetype.startsWith('image/') && !file.mimetype.startsWith('video/')) {
      callback(new Error('Seules les images et les vidéos sont acceptées.'))
      return
    }
    callback(null, true)
  },
})

app.get('/api/private-gallery', (_request, response) => {
  response.json(database.privateGallery)
})

app.post('/api/private-gallery', privateUpload.single('file'), (request, response) => {
  if (!request.file) {
    response.status(400).json({ error: 'Choisissez une photo ou une vidéo.' })
    return
  }
  const memory = {
    id: randomUUID(),
    filename: request.file.filename,
    originalName: request.file.originalname.slice(0, 150),
    mimetype: request.file.mimetype,
    caption: String(request.body?.caption ?? '').trim().slice(0, 300),
    uploadedBy: request.user.id,
    createdAt: new Date().toISOString(),
  }
  database.privateGallery.unshift(memory)
  saveDatabase()
  response.status(201).json(memory)
})

app.get('/api/private-gallery/uploads/:filename', (request, response) => {
  const memory = database.privateGallery.find((item) => item.filename === request.params.filename)
  if (!memory) {
    response.status(404).json({ error: 'Ce souvenir n’existe pas.' })
    return
  }
  response.sendFile(path.join(privateUploadDirectory, memory.filename))
})

app.delete('/api/private-gallery/:id', (request, response) => {
  const memory = findById(database.privateGallery, request.params.id)
  if (!memory) {
    response.status(404).json({ error: 'Ce souvenir n’existe pas.' })
    return
  }
  const filePath = path.join(privateUploadDirectory, memory.filename)
  if (existsSync(filePath)) unlinkSync(filePath)
  database.privateGallery = database.privateGallery.filter((item) => item.id !== memory.id)
  saveDatabase()
  response.status(204).end()
})

app.use(express.static(distDirectory, {
  maxAge: '1y',
  immutable: true,
  setHeaders(response, filename) {
    if (!filename.includes(`${path.sep}assets${path.sep}`)) {
      response.setHeader('Cache-Control', 'no-cache')
    }
  },
}))
app.get('*path', (_request, response) => {
  response.sendFile(path.join(distDirectory, 'index.html'))
})

app.use((error, _request, response, _next) => {
  if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
    response.status(413).json({ error: 'La taille maximale d’un fichier est de 50 Mo.' })
    return
  }
  if (error instanceof multer.MulterError || error.message === 'Seules les images et les vidéos sont acceptées.') {
    response.status(400).json({ error: error.message })
    return
  }
  console.error('Erreur serveur :', error)
  response.status(500).json({ error: 'Une erreur serveur est survenue.' })
})

const httpServer = createServer(app)
io = new Server(httpServer)

io.use((socket, next) => {
  const token = cookieToken({ headers: { cookie: socket.handshake.headers.cookie } })
  const session = token && sessions.get(token)
  const user = session && session.expiresAt >= Date.now()
    ? database.users.find((candidate) => candidate.id === session.userId)
    : null
  if (!user || user.mustChangePassword) {
    next(new Error('Authentification requise.'))
    return
  }
  socket.data.user = publicUser(user)
  next()
})

io.on('connection', (socket) => {
  const user = socket.data.user
  socket.join('couple')
  onlineUsers.set(user.id, user)
  io.emit('presence', [...onlineUsers.values()])
  socket.emit('watch:state', room)

  socket.on('watch:sync', (state) => {
    if (typeof state?.source !== 'string' || !/^https?:\/\//i.test(state.source)) return
    room.source = state.source.slice(0, 2000)
    room.currentTime = Number.isFinite(state.currentTime) ? Math.max(0, state.currentTime) : 0
    room.playing = Boolean(state.playing)
    room.updatedAt = Date.now()
    socket.to('couple').emit('watch:state', room)
  })

  for (const event of ['call:invite', 'call:accepted', 'call:declined', 'call:offer',
    'call:answer', 'call:ice', 'call:hangup']) {
    socket.on(event, (payload) => {
      socket.to('couple').emit(event, { from: user, payload })
    })
  }

  socket.on('disconnect', () => {
    const remaining = [...io.sockets.sockets.values()]
      .some((peer) => peer.data.user.id === user.id)
    if (!remaining) onlineUsers.delete(user.id)
    io.emit('presence', [...onlineUsers.values()])
  })
})

httpServer.listen(port, '0.0.0.0', () => {
  console.log(`LoveApp est disponible sur http://localhost:${port}`)
  console.log(`Comptes initialisés dans ${databasePath}`)
})
