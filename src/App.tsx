import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  CalendarDays,
  Check,
  Clapperboard,
  Heart,
  ImagePlus,
  LockKeyhole,
  LogOut,
  MessageCircle,
  Music2,
  Play,
  Plus,
  Send,
  Settings,
  Trash2,
  Video,
  X,
} from 'lucide-react'
import { io, type Socket } from 'socket.io-client'
import { MoodPage, type MoodEntry } from './MoodPage'
import { getMoodAppearance } from './moods'
import './App.css'

type User = { id: string; username: string; displayName: string }
type DateMessage = { id: string; userId: string; text: string; createdAt: string }
type DateItem = {
  id: string
  title: string
  date: string
  detail: string
  createdBy: string
  messages: DateMessage[]
}
type Memory = {
  id: string
  filename: string
  originalName: string
  mimetype: string
  caption: string
  dateId?: string
  uploadedBy: string
  createdAt: string
}
type Film = {
  id: string
  title: string
  url: string
  status: 'À voir' | 'En cours' | 'Vu'
  addedBy: string
  createdAt: string
  watchedAt: string | null
}
type Comment = { id: string; userId: string; text: string; createdAt: string }
type Note = {
  id: string
  userId: string
  text: string
  createdAt: string
  likes: string[]
  comments: Comment[]
}
type Song = {
  title: string
  artist: string
  listening: boolean
  updatedBy: string
}
type AppData = {
  users: User[]
  dates: DateItem[]
  memories: Memory[]
  films: Film[]
  notes: Note[]
  moods: MoodEntry[]
  song: Song
}
type WatchState = { source: string; currentTime: number; playing: boolean; updatedAt: number }
type CallSignal = { from: User; payload?: RTCSessionDescriptionInit | RTCIceCandidateInit }
type Page = 'accueil' | 'dates' | 'souvenirs' | 'galerie-secrete' | 'films' | 'notes' | 'musique' | 'emotions'

const navigation: { id: Page; label: string; icon: typeof Heart }[] = [
  { id: 'accueil', label: 'Accueil', icon: Heart },
  { id: 'dates', label: 'Nos dates', icon: CalendarDays },
  { id: 'souvenirs', label: 'Souvenirs', icon: ImagePlus },
  { id: 'galerie-secrete', label: 'Galerie secrète', icon: LockKeyhole },
  { id: 'films', label: 'Films ensemble', icon: Clapperboard },
  { id: 'notes', label: 'Nos notes', icon: MessageCircle },
  { id: 'musique', label: 'Musique', icon: Music2 },
  { id: 'emotions', label: 'Nos émotions', icon: Heart },
]

async function api<T>(url: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(url, {
    ...options,
    credentials: 'same-origin',
    headers: options.body instanceof FormData
      ? options.headers
      : { 'Content-Type': 'application/json', ...options.headers },
  })

  if (!response.ok) {
    const result = await response.json().catch(() => ({ error: 'Une erreur est survenue.' }))
    throw new Error(result.error ?? 'Une erreur est survenue.')
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

function jsonBody(value: unknown): RequestInit {
  return { method: 'POST', body: JSON.stringify(value) }
}

function errorMessage(reason: unknown) {
  return reason instanceof Error ? reason.message : 'Une erreur est survenue.'
}

function displayDate(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('fr-FR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        hour: value.includes('T') ? '2-digit' : undefined,
        minute: value.includes('T') ? '2-digit' : undefined,
      }).format(date)
}

function LoginPage({ onLogin }: { onLogin: (user: User, mustChange: boolean) => void }) {
  const [username, setUsername] = useState('matheo')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      const result = await api<{ user: User; mustChangePassword: boolean }>(
        '/api/login',
        jsonBody({ username, password }),
      )
      onLogin(result.user, result.mustChangePassword)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'La connexion a échoué.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <img className="auth-logo" src="/logo.png" alt="LoveApp" />
        <p className="eyebrow">Votre espace privé à deux</p>
        <h1>Bienvenue sur LoveApp</h1>
        <p className="auth-copy">Connectez-vous pour retrouver votre petit monde.</p>

        <div className="account-choices" aria-label="Choisir un compte">
          {[
            { username: 'matheo', name: 'Mathéo', initial: 'M' },
            { username: 'lena', name: 'Léna', initial: 'L' },
          ].map((account) => (
            <button
              key={account.username}
              type="button"
              className={`account-choice ${username === account.username ? 'selected' : ''}`}
              onClick={() => setUsername(account.username)}
            >
              <span>{account.initial}</span>
              {account.name}
            </button>
          ))}
        </div>

        <form className="stack-form" onSubmit={submit}>
          <label>
            Identifiant
            <input
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              required
            />
          </label>
          <label>
            Mot de passe
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button button-primary full-width" type="submit" disabled={busy}>
            {busy ? 'Connexion…' : 'Se connecter'}
          </button>
        </form>

        <p className="temporary-hint">
          Premier accès ? Mot de passe provisoire : <strong>Love2026!</strong>
          <br />Vous devrez le remplacer immédiatement.
        </p>
      </section>
    </main>
  )
}

function ChangePasswordPage({
  user,
  onComplete,
}: {
  user: User
  onComplete: () => void
}) {
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (password.length < 8) {
      setError('Choisissez au moins 8 caractères.')
      return
    }
    if (password !== confirmation) {
      setError('Les deux mots de passe ne correspondent pas.')
      return
    }
    setBusy(true)
    try {
      await api('/api/change-password', jsonBody({ password }))
      onComplete()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Le changement du mot de passe a échoué.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="auth-brand"><Settings size={22} /></div>
        <p className="eyebrow">Première connexion</p>
        <h1>À toi de choisir ton mot de passe</h1>
        <p className="auth-copy">
          Bienvenue {user.displayName} ! Remplace le mot de passe provisoire avant d’accéder à votre espace.
        </p>
        <form className="stack-form" onSubmit={submit}>
          <label>
            Nouveau mot de passe
            <input
              type="password"
              autoComplete="new-password"
              minLength={8}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </label>
          <label>
            Confirmer le mot de passe
            <input
              type="password"
              autoComplete="new-password"
              minLength={8}
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              required
            />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button button-primary full-width" type="submit" disabled={busy}>
            {busy ? 'Enregistrement…' : 'Enregistrer mon mot de passe'}
          </button>
        </form>
        <p className="temporary-hint">Votre nouveau mot de passe est enregistré dans le fichier JSON du serveur.</p>
      </section>
    </main>
  )
}

function App() {
  const [user, setUser] = useState<User | null>(null)
  const [checked, setChecked] = useState(false)
  const [mustChangePassword, setMustChangePassword] = useState(false)

  useEffect(() => {
    let active = true
    api<{ user: User; mustChangePassword: boolean }>('/api/me')
      .then((result) => {
        if (!active) return
        setUser(result.user)
        setMustChangePassword(result.mustChangePassword)
      })
      .catch((reason: unknown) => {
        if (reason instanceof Error && !reason.message.includes('Connectez-vous')) {
          console.error('Impossible de vérifier la session :', reason)
        }
      })
      .finally(() => {
        if (active) setChecked(true)
      })
    return () => { active = false }
  }, [])

  if (!checked) {
    return <main className="auth-page"><p>Ouverture de votre espace…</p></main>
  }
  if (!user) {
    return (
      <LoginPage
        onLogin={(nextUser, mustChange) => {
          setUser(nextUser)
          setMustChangePassword(mustChange)
        }}
      />
    )
  }
  if (mustChangePassword) {
    return <ChangePasswordPage user={user} onComplete={() => setMustChangePassword(false)} />
  }
  return <CoupleApp key={user.id} user={user} onLogout={() => setUser(null)} />
}

function CoupleApp({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [data, setData] = useState<AppData | null>(null)
  const [page, setPage] = useState<Page>('accueil')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [onlineIds, setOnlineIds] = useState<string[]>([])
  const onlineIdsRef = useRef<string[]>([])
  const [socket, setSocket] = useState<Socket | null>(null)
  const [watchState, setWatchState] = useState<WatchState>({
    source: '', currentTime: 0, playing: false, updatedAt: Date.now(),
  })
  const [watchUrl, setWatchUrl] = useState('')
  const [incomingCall, setIncomingCall] = useState<User | null>(null)
  const [callState, setCallState] = useState('')
  const [localStream, setLocalStream] = useState<MediaStream | null>(null)
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const localVideoRef = useRef<HTMLVideoElement>(null)
  const remoteVideoRef = useRef<HTMLVideoElement>(null)
  const peerRef = useRef<RTCPeerConnection | null>(null)
  const localStreamRef = useRef<MediaStream | null>(null)
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([])
  const remoteUpdateRef = useRef(false)
  const callTimeoutRef = useRef<number | null>(null)
  const iceRestartTimeoutRef = useRef<number | null>(null)
  const callInitiatorRef = useRef(false)
  const iceRestartPendingRef = useRef(false)
  const iceRestartNegotiatingRef = useRef(false)
  const wakeLockRef = useRef<WakeLockSentinel | null>(null)

  const refresh = useCallback(async () => {
    const result = await api<AppData>('/api/data')
    setData(result)
    if (result.song) setSongForm({ title: result.song.title, artist: result.song.artist, listening: result.song.listening })
  }, [])
  const [songForm, setSongForm] = useState({ title: '', artist: '', listening: false })

  useEffect(() => {
    refresh().catch((reason: unknown) => {
      setError(reason instanceof Error ? reason.message : 'Impossible de charger les données.')
    })
  }, [refresh])

  useEffect(() => {
    const connection = io()
    let hasConnected = false
    setSocket(connection)
    connection.on('connect', () => {
      setError('')
      if (hasConnected && peerRef.current && callInitiatorRef.current
        && peerRef.current.connectionState !== 'connected') {
        iceRestartPendingRef.current = false
        setCallState('Réseau rétabli, reconnexion de l’appel…')
        void createOffer(connection, true)
      }
      hasConnected = true
    })
    connection.on('disconnect', () => {
      if (peerRef.current) setCallState('Connexion interrompue, reconnexion au serveur…')
    })
    connection.on('presence', (users: User[]) => {
      const userIds = users.map((item) => item.id)
      const partnerWasOnline = onlineIdsRef.current.some((id) => id !== user.id)
      const partnerIsOnline = userIds.some((id) => id !== user.id)
      onlineIdsRef.current = userIds
      setOnlineIds(userIds)
      if (partnerIsOnline && !partnerWasOnline && peerRef.current
        && callInitiatorRef.current && peerRef.current.connectionState !== 'connected') {
        iceRestartPendingRef.current = false
        void createOffer(connection, true)
      }
    })
    connection.on('data:changed', () => {
      refresh().catch((reason: unknown) => setError(errorMessage(reason)))
    })
    connection.on('watch:state', (state: WatchState) => {
      setWatchUrl(state.source)
      setWatchState(state)
    })
    connection.on('call:invite', ({ from }: CallSignal) => {
      setIncomingCall(from)
      setCallState(`Appel entrant de ${from.displayName}`)
    })
    connection.on('call:accepted', () => {
      clearCallTimeout()
      setIncomingCall(null)
      setCallState('Connexion audio/vidéo en cours…')
      void createOffer(connection)
    })
    connection.on('call:declined', ({ from }: CallSignal) => {
      setCallState(`${from.displayName} ne peut pas répondre.`)
    })
    connection.on('call:offer', ({ payload }: CallSignal) => {
      if (payload && 'type' in payload) {
        void answerOffer(connection, payload as RTCSessionDescriptionInit)
      }
    })
    connection.on('call:answer', ({ payload }: CallSignal) => {
      if (payload && 'type' in payload && peerRef.current) {
        void peerRef.current.setRemoteDescription(payload as RTCSessionDescriptionInit)
          .then(() => drainIceCandidates())
          .then(() => {
            iceRestartPendingRef.current = false
            setCallState('Appel reconnecté')
          })
          .catch((reason: unknown) => setError(errorMessage(reason)))
      }
    })
    connection.on('call:ice', ({ payload }: CallSignal) => {
      if (payload && 'candidate' in payload) void addIceCandidate(payload as RTCIceCandidateInit)
    })
    connection.on('call:hangup', () => endCall(false))
    connection.on('connect_error', (reason: Error) => {
      setError(`Connexion au serveur d’appel impossible : ${reason.message}`)
    })
    return () => {
      connection.disconnect()
      closeCall()
    }
    // Socket event handlers intentionally capture only stable refs and state setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refresh])

  useEffect(() => {
    if (localVideoRef.current) localVideoRef.current.srcObject = localStream
  }, [localStream])
  useEffect(() => {
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remoteStream
  }, [remoteStream])

  useEffect(() => {
    function keepScreenAwake() {
      if (document.visibilityState === 'visible' && localStreamRef.current) {
        void acquireScreenWakeLock()
      }
    }

    document.addEventListener('visibilitychange', keepScreenAwake)
    return () => document.removeEventListener('visibilitychange', keepScreenAwake)
  }, [])

  useEffect(() => {
    const video = videoRef.current
    if (!video || !watchState.source || video.readyState < 1) return
    remoteUpdateRef.current = true
    if (Math.abs(video.currentTime - watchState.currentTime) > 2) {
      video.currentTime = watchState.currentTime
    }
    if (watchState.playing) {
      void video.play().catch(() => setNotice('Appuie sur lecture pour démarrer la vidéo sur cet appareil.'))
    } else {
      video.pause()
    }
    window.setTimeout(() => { remoteUpdateRef.current = false }, 250)
  }, [watchState])

  function showError(reason: unknown) {
    setNotice('')
    setError(errorMessage(reason))
  }

  async function perform(action: () => Promise<unknown>, success?: string): Promise<boolean> {
    setError('')
    setNotice('')
    try {
      await action()
      if (success) setNotice(success)
      await refresh()
      return true
    } catch (reason) {
      showError(reason)
      return false
    }
  }

  async function logout() {
    try {
      await api('/api/logout', { method: 'POST' })
      onLogout()
    } catch (reason) {
      showError(reason)
    }
  }

  async function navigate(nextPage: Page) {
    if (page === 'galerie-secrete' && nextPage !== 'galerie-secrete') {
      try {
        await api('/api/private-gallery/lock', { method: 'POST' })
      } catch (reason) {
        showError(reason)
        return
      }
    }
    setPage(nextPage)
  }

  async function createDate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    if (await perform(
      () => api('/api/dates', jsonBody({
        title: form.get('title'),
        date: form.get('date'),
        detail: form.get('detail'),
      })),
      'Votre date est ajoutée à l’agenda.',
    )) formElement.reset()
  }

  async function uploadMemory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    if (await perform(
      () => api('/api/memories', { method: 'POST', body: form }),
      'Votre souvenir est ajouté à la galerie.',
    )) formElement.reset()
  }

  async function addFilm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    if (await perform(
      () => api('/api/films', jsonBody({ title: form.get('title'), url: form.get('url') })),
      'Le film a été ajouté à votre liste.',
    )) formElement.reset()
  }

  async function addNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    if (await perform(
      () => api('/api/notes', jsonBody({ text: form.get('text') })),
      'Votre note est publiée.',
    )) formElement.reset()
  }

  async function addDateMessage(event: FormEvent<HTMLFormElement>, dateId: string) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    if (await perform(
      () => api(`/api/dates/${dateId}/messages`, jsonBody({ text: form.get('text') })),
      'Votre petit mot est enregistré.',
    )) formElement.reset()
  }

  async function addComment(event: FormEvent<HTMLFormElement>, noteId: string) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    if (await perform(
      () => api(`/api/notes/${noteId}/comments`, jsonBody({ text: form.get('text') })),
      'Votre commentaire est envoyé.',
    )) formElement.reset()
  }

  async function updateSong(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    await perform(
      () => api('/api/song', { method: 'PATCH', body: JSON.stringify(songForm) }),
      'La musique écoutée est mise à jour.',
    )
  }

  function syncMovie(event: FormEvent<HTMLVideoElement>, playing: boolean) {
    if (remoteUpdateRef.current || !socket || !watchState.source) return
    socket.emit('watch:sync', {
      source: watchState.source,
      currentTime: event.currentTarget.currentTime,
      playing,
    })
  }

  function setMovieSource() {
    if (!/^https?:\/\//i.test(watchUrl)) {
      setError('Collez le lien direct d’une vidéo MP4/WebM que vous avez le droit de regarder.')
      return
    }
    setError('')
    setNotice('Le lien vidéo est partagé avec votre partenaire.')
    socket?.emit('watch:sync', { source: watchUrl, currentTime: 0, playing: false })
    setWatchState({ source: watchUrl, currentTime: 0, playing: false, updatedAt: Date.now() })
  }

  function startWatchFilm(film: Film) {
    if (!film.url) {
      setNotice('Ajoutez un lien direct vers votre vidéo MP4/WebM pour la regarder à deux.')
      setWatchUrl('')
      return
    }
    setWatchUrl(film.url)
    socket?.emit('watch:sync', { source: film.url, currentTime: 0, playing: false })
    setWatchState({ source: film.url, currentTime: 0, playing: false, updatedAt: Date.now() })
  }

  function makePeer(connection: Socket, iceServers: RTCIceServer[]) {
    peerRef.current?.close()
    const peer = new RTCPeerConnection({
      iceServers,
      iceCandidatePoolSize: 2,
    })
    peerRef.current = peer
    localStreamRef.current?.getTracks().forEach((track) => peer.addTrack(track, localStreamRef.current!))
    peer.ontrack = (event) => setRemoteStream(event.streams[0] ?? null)
    peer.onicecandidate = (event) => {
      if (event.candidate) connection.emit('call:ice', event.candidate.toJSON())
    }
    peer.onconnectionstatechange = () => {
      if (peer.connectionState === 'connected') {
        clearCallTimeout()
        setCallState('Appel connecté')
      } else if (peer.connectionState === 'failed') {
        setCallState('Réseau perdu, tentative de reconnexion…')
        scheduleIceRestart(connection, peer)
      } else if (peer.connectionState === 'disconnected') {
        setCallState('Réseau instable, tentative de reconnexion…')
        scheduleIceRestart(connection, peer)
      }
    }
    peer.onsignalingstatechange = () => {
      if (peer.signalingState === 'stable'
        && peer.connectionState !== 'connected'
        && (peer.connectionState === 'failed' || peer.connectionState === 'disconnected')) {
        scheduleIceRestart(connection, peer)
      }
    }
    return peer
  }

  async function loadIceServers() {
    const config = await api<{ iceServers: RTCIceServer[] }>('/api/webrtc-config')
    return config.iceServers
  }

  async function enableCamera() {
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Caméra/micro bloqués par le navigateur : ouvrez LoveApp en HTTPS (obligatoire sur téléphone), puis réessayez.')
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 20, max: 24 },
        },
      })
      localStreamRef.current = stream
      setLocalStream(stream)
      void acquireScreenWakeLock()
      return true
    } catch (reason) {
      if (reason instanceof DOMException) {
        const messages: Record<string, string> = {
          NotAllowedError: 'Autorisez la caméra et le microphone pour LoveApp dans votre navigateur, puis réessayez.',
          NotFoundError: 'Aucune caméra ou aucun microphone compatible n’a été trouvé sur cet appareil.',
          NotReadableError: 'La caméra ou le microphone est déjà utilisé par une autre application.',
          OverconstrainedError: 'La caméra de cet appareil ne prend pas en charge les réglages demandés.',
          SecurityError: 'Le navigateur bloque la caméra : LoveApp doit être ouvert en HTTPS.',
        }
        showError(messages[reason.name] ?? reason.message)
      } else {
        showError(reason)
      }
      return false
    }
  }

  async function callPartner() {
    if (!socket?.connected) {
      setError('Le serveur d’appel est déconnecté. Actualisez la page et réessayez.')
      return
    }
    if (!onlineIds.some((id) => id !== user.id)) {
      setError('Votre partenaire doit être connecté pour recevoir l’appel.')
      return
    }
    if (await enableCamera()) {
      callInitiatorRef.current = true
      setCallState('Appel envoyé, en attente de réponse…')
      socket.emit('call:invite')
      callTimeoutRef.current = window.setTimeout(() => {
        if (peerRef.current) return
        socket.emit('call:hangup')
        setCallState('Pas de réponse. Vérifiez que votre partenaire est connecté, puis réessayez.')
        localStreamRef.current?.getTracks().forEach((track) => track.stop())
        localStreamRef.current = null
        setLocalStream(null)
      }, 45_000)
    }
  }

  async function acceptCall() {
    if (!socket || !(await enableCamera())) return
    callInitiatorRef.current = false
    setIncomingCall(null)
    setCallState('Connexion à l’appel…')
    socket.emit('call:accepted')
  }

  async function createOffer(connection: Socket, iceRestart = false) {
    if (iceRestart && iceRestartNegotiatingRef.current) return
    if (iceRestart) iceRestartNegotiatingRef.current = true
    try {
      if (iceRestart && iceRestartPendingRef.current) return
      if (iceRestart) iceRestartPendingRef.current = true
      setCallState(iceRestart ? 'Reconnexion de l’appel…' : 'Connexion au réseau…')
      const peer = iceRestart
        ? peerRef.current
        : makePeer(connection, await loadIceServers())
      if (iceRestart && peer?.signalingState === 'have-local-offer') {
        await peer.setLocalDescription({ type: 'rollback' })
      }
      if (!peer || peer.signalingState !== 'stable') {
        iceRestartPendingRef.current = false
        return
      }
      armConnectionTimeout(connection)
      const offer = await peer.createOffer(iceRestart ? { iceRestart: true } : undefined)
      await peer.setLocalDescription(offer)
      connection.emit('call:offer', peer.localDescription)
    } catch (reason) {
      iceRestartPendingRef.current = false
      if (iceRestart) {
        setCallState('Reconnexion impossible pour le moment. Vérifiez le réseau et réessayez.')
      } else {
        showError(reason)
        endCall(true)
      }
    } finally {
      if (iceRestart) iceRestartNegotiatingRef.current = false
    }
  }

  async function answerOffer(connection: Socket, offer: RTCSessionDescriptionInit) {
    if (!localStreamRef.current && !(await enableCamera())) return
    try {
      const existingPeer = peerRef.current
      const peer = existingPeer ?? makePeer(connection, await loadIceServers())
      setCallState(existingPeer ? 'Rétablissement de l’appel…' : 'Connexion audio/vidéo en cours…')
      armConnectionTimeout(connection)
      await peer.setRemoteDescription(offer)
      await drainIceCandidates()
      const answer = await peer.createAnswer()
      await peer.setLocalDescription(answer)
      connection.emit('call:answer', peer.localDescription)
      setCallState(existingPeer ? 'Appel reconnecté' : 'Appel en cours')
    } catch (reason) {
      showError(reason)
      endCall(true)
    }
  }

  async function addIceCandidate(candidate: RTCIceCandidateInit) {
    const peer = peerRef.current
    if (!peer || !peer.remoteDescription) {
      pendingIceRef.current.push(candidate)
      return
    }
    try {
      await peer.addIceCandidate(candidate)
    } catch (reason) {
      showError(reason)
    }
  }

  async function drainIceCandidates() {
    const candidates = pendingIceRef.current.splice(0)
    for (const candidate of candidates) await addIceCandidate(candidate)
  }

  function closeCall() {
    clearCallTimeout()
    if (iceRestartTimeoutRef.current !== null) {
      window.clearTimeout(iceRestartTimeoutRef.current)
      iceRestartTimeoutRef.current = null
    }
    callInitiatorRef.current = false
    iceRestartPendingRef.current = false
    iceRestartNegotiatingRef.current = false
    void wakeLockRef.current?.release()
    wakeLockRef.current = null
    peerRef.current?.close()
    peerRef.current = null
    localStreamRef.current?.getTracks().forEach((track) => track.stop())
    localStreamRef.current = null
    setLocalStream(null)
    setRemoteStream(null)
    setIncomingCall(null)
    pendingIceRef.current = []
    setCallState('')
  }

  async function acquireScreenWakeLock() {
    if (document.visibilityState !== 'visible' || !localStreamRef.current
      || !('wakeLock' in navigator) || wakeLockRef.current) return
    try {
      wakeLockRef.current = await navigator.wakeLock.request('screen')
      wakeLockRef.current.addEventListener('release', () => {
        wakeLockRef.current = null
      }, { once: true })
    } catch {
      // Screen Wake Lock is optional and may be denied by the device.
    }
  }

  function clearCallTimeout() {
    if (callTimeoutRef.current !== null) {
      window.clearTimeout(callTimeoutRef.current)
      callTimeoutRef.current = null
    }
  }

  function armConnectionTimeout(connection: Socket) {
    clearCallTimeout()
    callTimeoutRef.current = window.setTimeout(() => {
      if (peerRef.current?.connectionState === 'connected') return
      connection.emit('call:hangup')
      closeCall()
      setCallState('Connexion bloquée par le réseau. Vérifiez HTTPS, puis configurez TURN si besoin.')
    }, 45_000)
  }

  function scheduleIceRestart(connection: Socket, peer: RTCPeerConnection) {
    if (!callInitiatorRef.current || iceRestartPendingRef.current || iceRestartTimeoutRef.current !== null) return
    iceRestartTimeoutRef.current = window.setTimeout(() => {
      iceRestartTimeoutRef.current = null
      if (peerRef.current !== peer
        || !connection.connected
        || peer.connectionState === 'connected'
        || peer.signalingState !== 'stable') return
      void createOffer(connection, true)
    }, 3_000)
  }

  function endCall(notifyPartner: boolean) {
    if (notifyPartner) socket?.emit('call:hangup')
    closeCall()
  }

  if (!data) {
    return (
      <main className="auth-page">
        <p>{error || 'Chargement de votre espace…'}</p>
        {error && <button className="button button-primary" onClick={() => refresh().catch(showError)}>Réessayer</button>}
      </main>
    )
  }

  const partner = data.users.find((item) => item.id !== user.id)
  const partnerOnline = Boolean(partner && onlineIds.includes(partner.id))
  const pageTitle = navigation.find((item) => item.id === page)?.label ?? 'Accueil'
  const pageSubtitle: Record<Page, string> = {
    accueil: 'Votre petit monde, à remplir ensemble.',
    dates: 'Planifiez les prochaines belles journées.',
    souvenirs: 'Vos photos et vidéos restent entre vous.',
    'galerie-secrete': 'Un album séparé, protégé par votre code PIN.',
    films: 'Construisez votre liste et lancez une séance à distance.',
    notes: 'Des petits mots, des likes et des commentaires.',
    musique: 'Dites à l’autre ce qui accompagne votre moment.',
    emotions: 'Posez des mots sur vos émotions et regardez-les ensemble.',
  }

  return (
    <div className="app-layout">
      <aside className="sidebar">
        <div className="side-brand">
          <img src="/logo.png" alt="LoveApp" />
        </div>
        <nav className="side-nav" aria-label="Navigation principale">
          {navigation.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={`nav-link ${page === id ? 'active' : ''}`}
              onClick={() => void navigate(id)}
              type="button"
            >
              <Icon size={18} />{label}
            </button>
          ))}
        </nav>
        <select
          className="mobile-section-select"
          value={page}
          aria-label="Choisir une section"
          onChange={(event) => {
            const selectedPage = navigation.find(({ id }) => id === event.currentTarget.value)
            if (selectedPage) void navigate(selectedPage.id)
          }}
        >
          {navigation.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </select>
        <div className="sidebar-bottom">
          <div className="couple-status">
            <span className={`status-dot ${partnerOnline ? 'online' : ''}`} />
            <div><strong>{partner?.displayName ?? 'Partenaire'}</strong><span>{partnerOnline ? 'En ligne' : 'Hors ligne'}</span></div>
          </div>
          <button type="button" className="nav-link logout-link" onClick={() => void logout()}>
            <LogOut size={18} />Se déconnecter
          </button>
        </div>
      </aside>

      <main className="main-area">
        <header className="main-header">
          <div>
            <p className="eyebrow">Bonjour {user.displayName} ♡</p>
            <h1>{pageTitle}</h1>
            <p className="page-subtitle">{pageSubtitle[page]}</p>
          </div>
          <div className="header-couple">
            <span className={`status-dot ${partnerOnline ? 'online' : ''}`} />
            <span>{partnerOnline ? `${partner?.displayName} est là` : 'Espace privé à deux'}</span>
          </div>
        </header>

        {error && <div className="alert error-alert" role="alert">{error}<button onClick={() => setError('')} aria-label="Fermer"><X size={16} /></button></div>}
        {notice && <div className="alert success-alert" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Fermer"><X size={16} /></button></div>}

        {page === 'accueil' && <Dashboard
          user={user} data={data} partner={partner} partnerOnline={partnerOnline}
          setPage={setPage} callState={callState} callPartner={() => void callPartner()}
        />}
        {page === 'dates' && <DatesPage data={data} onCreate={createDate} onMessage={addDateMessage}
          onDelete={(id) => void perform(() => api(`/api/dates/${id}`, { method: 'DELETE' }), 'La date a été supprimée.')} />}
        {page === 'souvenirs' && <MemoriesPage data={data} onUpload={uploadMemory}
          onDelete={(id) => void perform(() => api(`/api/memories/${id}`, { method: 'DELETE' }), 'Le souvenir a été supprimé.')} />}
        {page === 'galerie-secrete' && <PrivateGalleryPage users={data.users} onExit={() => void navigate('accueil')} />}
        {page === 'films' && <FilmsPage
          data={data} watchState={watchState} watchUrl={watchUrl} setWatchUrl={setWatchUrl}
          videoRef={videoRef} onAdd={addFilm} onSetSource={setMovieSource} onStartFilm={startWatchFilm}
          onNotice={setNotice}
          onSync={(event, playing) => syncMovie(event, playing)}
          onStatus={(id, status) => void perform(() => api(`/api/films/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }), 'Le statut du film est mis à jour.')}
          onDelete={(id) => void perform(() => api(`/api/films/${id}`, { method: 'DELETE' }), 'Le film a été retiré de la liste.')}
        />}
        {page === 'notes' && <NotesPage data={data} user={user} onCreate={addNote} onComment={addComment}
          onLike={(id) => void perform(() => api(`/api/notes/${id}/like`, { method: 'POST' }))} />}
        {page === 'musique' && <MusicPage data={data} user={user} songForm={songForm}
          setSongForm={setSongForm} onSave={updateSong} />}
        {page === 'emotions' && <MoodPage
          moods={data.moods ?? []}
          users={data.users}
          user={user}
          onCreate={(mood) => perform(() => api('/api/moods', jsonBody(mood)), 'Votre émotion est ajoutée au bocal.')}
          onDelete={(id) => perform(() => api(`/api/moods/${id}`, { method: 'DELETE' }), 'Votre émotion a été supprimée.')}
        />}

        <section className="call-dock">
          <div className="call-dock-copy">
            <div className="call-dock-icon"><Video size={19} /></div>
            <div><strong>Un petit appel ?</strong><span>Retrouvez-vous en audio et vidéo.</span></div>
          </div>
          {callState && <span className="call-state">{callState}</span>}
          {incomingCall && (
            <div className="call-actions">
              <button className="button button-primary" onClick={() => void acceptCall()}><Video size={16} />Répondre</button>
              <button className="icon-button" aria-label="Refuser" onClick={() => { socket?.emit('call:declined'); setIncomingCall(null); setCallState('') }}><X size={18} /></button>
            </div>
          )}
          {localStream ? (
            <button className="button button-secondary" onClick={() => endCall(true)}>Raccrocher</button>
          ) : !incomingCall && (
            <button className="button button-primary" onClick={() => void callPartner()} disabled={!partnerOnline}>
              <Video size={16} />{partnerOnline ? 'Appeler' : 'En attente'}
            </button>
          )}
          {localStream && (
            <div className="call-video-grid">
              <video ref={localVideoRef} autoPlay muted playsInline aria-label="Votre caméra" />
              <video ref={remoteVideoRef} autoPlay playsInline aria-label="Caméra du partenaire" />
            </div>
          )}
        </section>
        {!window.isSecureContext && (
          <p className="secure-call-hint" role="note">
            Pour appeler depuis un téléphone ou un autre appareil, ouvrez le site avec HTTPS.
            Les navigateurs bloquent caméra et micro sur une adresse HTTP du réseau local.
          </p>
        )}
        <footer className="app-footer">Un espace doux, privé, rien qu’à vous deux <Heart size={14} fill="currentColor" /></footer>
      </main>
    </div>
  )
}

function Dashboard({
  user, data, partner, partnerOnline, setPage, callState, callPartner,
}: {
  user: User
  data: AppData
  partner?: User
  partnerOnline: boolean
  setPage: (page: Page) => void
  callState: string
  callPartner: () => void
}) {
  const nextDate = [...data.dates].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())[0]
  const recentMemories = data.memories.slice(0, 3)
  const latestNote = data.notes[0]
  const partnerMood = partner
    ? data.moods
      .filter((entry) => entry.userId === partner.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0]
    : undefined
  const partnerMoodAppearance = partnerMood ? getMoodAppearance(partnerMood.moodLevel) : undefined
  const [randomMemoryId, setRandomMemoryId] = useState('')

  function chooseRandomMemory() {
    if (!data.memories.length) return
    const next = data.memories[Math.floor(Math.random() * data.memories.length)]
    setRandomMemoryId(next.id)
  }
  const randomMemory = data.memories.find((memory) => memory.id === randomMemoryId)

  return (
    <div className="page-content">
      <section className="welcome-banner">
        <div>
          <span className="soft-chip"><Heart size={14} /> Votre espace privé</span>
          <h2>Les plus beaux souvenirs<br />sont ceux qu’on crée à deux.</h2>
          <p>Un endroit à vous, prêt à se remplir de dates, d’images et de petits mots.</p>
          <div className="welcome-actions">
            <button className="button button-primary" onClick={() => setPage('dates')}><Plus size={16} />Préparer un moment</button>
            <button className="button button-white" onClick={() => setPage('souvenirs')}><ImagePlus size={16} />Ajouter une photo</button>
          </div>
        </div>
        <div className="welcome-art" aria-hidden="true">
          <div className="floating-heart heart-one">♡</div>
          <div className="couple-circle"><span>{user.displayName[0]}</span><Heart size={20} fill="currentColor" /><span>{partner?.displayName[0] ?? '?'}</span></div>
          <span className="floating-heart heart-two">✦</span>
        </div>
      </section>

      <section className="stat-grid">
        <Stat icon={<CalendarDays size={18} />} label="Dates prévues" value={data.dates.length} />
        <Stat icon={<ImagePlus size={18} />} label="Souvenirs" value={data.memories.length} />
        <Stat icon={<Clapperboard size={18} />} label="Films à voir" value={data.films.filter((film) => film.status !== 'Vu').length} />
        <Stat icon={<Heart size={18} />} label="Petits mots" value={data.notes.length} />
      </section>

      <div className="dashboard-grid">
        <section className="content-card next-date-card">
          <CardHeading eyebrow="À vos agendas" title="Prochain rendez-vous" action="Voir les dates" onAction={() => setPage('dates')} />
          {nextDate ? (
            <div className="next-date-content">
              <div className="calendar-tile"><span>{new Date(nextDate.date).toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '')}</span><strong>{new Date(nextDate.date).getDate()}</strong></div>
              <div><h3>{nextDate.title}</h3><p>{displayDate(nextDate.date)}</p><span>{nextDate.detail || 'Un nouveau souvenir à créer ensemble.'}</span></div>
            </div>
          ) : <EmptyState text="Aucun rendez-vous prévu. Imaginez votre prochaine sortie." />}
        </section>

        <section className="content-card little-note-card">
          <CardHeading eyebrow="Une petite pensée" title="Le mot du moment" />
          {latestNote ? (
            <><blockquote>“{latestNote.text}”</blockquote><span className="byline">— {data.users.find((item) => item.id === latestNote.userId)?.displayName ?? 'Vous deux'}</span></>
          ) : <EmptyState text="Laissez-vous un petit mot à retrouver ici." />}
          <button className="text-button" onClick={() => setPage('notes')}>Ouvrir vos notes <span>→</span></button>
        </section>

        <section className="content-card memory-widget">
          <CardHeading eyebrow="Galerie privée" title="Un souvenir au hasard" action="Voir la galerie" onAction={() => setPage('souvenirs')} />
          {randomMemory ? <MemoryPreview memory={randomMemory} /> : recentMemories[0] ? <MemoryPreview memory={recentMemories[0]} /> : <EmptyState text="Votre première photo attend ici." />}
          {data.memories.length > 1 && <button className="text-button" onClick={chooseRandomMemory}>Changer de souvenir <span>↻</span></button>}
        </section>

        <section className="content-card music-widget">
          <CardHeading eyebrow="En ce moment" title="La musique de l’autre" action="Modifier" onAction={() => setPage('musique')} />
          <div className="song-summary">
            <div className="song-art"><Music2 size={24} /></div>
            <div><strong>{data.song.title || 'Votre chanson du moment'}</strong><span>{data.song.artist || 'Ajoutez un titre à écouter'}</span></div>
            <span className={`listening-dot ${data.song.listening ? 'active' : ''}`} />
          </div>
          <p className="song-owner">{data.song.updatedBy === user.id ? 'Ajoutée par toi' : data.song.title ? 'Partagée par ton partenaire' : 'Aucune musique partagée'}</p>
        </section>

        <section className="content-card partner-mood-widget">
          <CardHeading
            eyebrow={partner?.displayName ?? 'Votre partenaire'}
            title="Sa dernière émotion"
            action="Voir les bocaux"
            onAction={() => setPage('emotions')}
          />
          {partnerMood && partnerMoodAppearance ? (
            <div className="partner-mood-summary">
              <span className="partner-mood-face" style={{ background: partnerMoodAppearance.color }}>
                {partnerMoodAppearance.face}
              </span>
              <div>
                <strong>{partnerMood.moodLabel}</strong>
                <span>{displayDate(partnerMood.createdAt)}</span>
              </div>
            </div>
          ) : <EmptyState text="Aucune émotion partagée pour le moment." />}
        </section>

        <section className="content-card presence-widget">
          <CardHeading eyebrow="À deux" title="Toujours connectés" />
          <p>{partnerOnline ? `${partner?.displayName} est en ligne. C’est le bon moment pour se retrouver.` : 'Votre espace est prêt quand vous le serez tous les deux.'}</p>
          {callState && <span className="call-state">{callState}</span>}
          <button className="button button-primary" onClick={callPartner} disabled={!partnerOnline}><Video size={16} />{partnerOnline ? 'Démarrer un appel' : 'En attente de ton partenaire'}</button>
        </section>
      </div>
    </div>
  )
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return <article className="stat-card"><span className="stat-icon">{icon}</span><span className="stat-label">{label}</span><strong>{value}</strong></article>
}

function CardHeading({
  eyebrow, title, action, onAction,
}: { eyebrow: string; title: string; action?: string; onAction?: () => void }) {
  return <div className="card-heading"><div><p className="eyebrow">{eyebrow}</p><h2>{title}</h2></div>{action && onAction && <button className="text-button" onClick={onAction}>{action} <span>→</span></button>}</div>
}

function EmptyState({ text }: { text: string }) {
  return <div className="empty-state"><span><Heart size={18} /></span><p>{text}</p></div>
}

function MemoryPreview({ memory }: { memory: Memory }) {
  return <div className="memory-preview">
    {memory.mimetype.startsWith('video/')
      ? <video src={`/api/uploads/${encodeURIComponent(memory.filename)}`} controls />
      : <img src={`/api/uploads/${encodeURIComponent(memory.filename)}`} alt={memory.caption || memory.originalName} />}
    {memory.caption && <p>{memory.caption}</p>}
  </div>
}

function DatesPage({
  data, onCreate, onMessage, onDelete,
}: {
  data: AppData
  onCreate: (event: FormEvent<HTMLFormElement>) => void
  onMessage: (event: FormEvent<HTMLFormElement>, dateId: string) => void
  onDelete: (id: string) => void
}) {
  return <div className="page-content two-column-page">
    <section className="content-card">
      <CardHeading eyebrow="Créer un souvenir" title="Planifier une date" />
      <form className="stack-form" onSubmit={onCreate}>
        <label>Nom du rendez-vous<input name="title" placeholder="Pique-nique au coucher du soleil" maxLength={100} required /></label>
        <label>Date et heure<input name="date" type="datetime-local" required /></label>
        <label>Petit détail<textarea name="detail" placeholder="Un lieu, une surprise ou une idée à ne pas oublier…" maxLength={500} rows={3} /></label>
        <button className="button button-primary"><Plus size={16} />Ajouter au calendrier</button>
      </form>
    </section>
    <section className="content-card">
      <CardHeading eyebrow="Votre calendrier" title="Nos prochaines dates" />
      {data.dates.length ? <div className="date-list">
        {[...data.dates].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()).map((date) => (
          <article className="date-card" key={date.id}>
            <div className="date-card-top"><div className="calendar-tile small-tile"><span>{new Date(date.date).toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '')}</span><strong>{new Date(date.date).getDate()}</strong></div><div className="date-card-title"><h3>{date.title}</h3><p>{displayDate(date.date)}</p>{date.detail && <span>{date.detail}</span>}</div><button className="icon-button" onClick={() => onDelete(date.id)} aria-label="Supprimer cette date"><Trash2 size={16} /></button></div>
            <div className="date-messages">
              {date.messages.map((message) => <p key={message.id}><strong>{data.users.find((item) => item.id === message.userId)?.displayName ?? 'Nous'} :</strong> {message.text}</p>)}
              <form className="inline-form" onSubmit={(event) => onMessage(event, date.id)}><input name="text" aria-label={`Petit mot pour ${date.title}`} placeholder={`Un petit mot pour ${date.title}…`} maxLength={500} required /><button className="icon-button" aria-label="Envoyer"><Send size={16} /></button></form>
            </div>
          </article>
        ))}
      </div> : <EmptyState text="Les dates que vous ajouterez apparaîtront ici." />}
      <p className="muted-note">Chaque date peut recevoir les messages de Mathéo et Léna ainsi que des souvenirs dans la galerie.</p>
    </section>
  </div>
}

function MemoriesPage({ data, onUpload, onDelete }: {
  data: AppData
  onUpload: (event: FormEvent<HTMLFormElement>) => void
  onDelete: (id: string) => void
}) {
  return <div className="page-content">
    <section className="content-card">
      <CardHeading eyebrow="Albums privés" title="Ajouter un souvenir" />
      <form className="upload-form" onSubmit={onUpload}>
        <label className="file-picker"><ImagePlus size={21} /><span>Choisir une photo ou vidéo</span><small>JPG, PNG, GIF, MP4… (50 Mo max)</small><input type="file" name="file" accept="image/*,video/*" required /></label>
        <input name="caption" placeholder="Une légende pour ce souvenir…" maxLength={300} aria-label="Légende" />
        <select name="dateId" defaultValue="" aria-label="Lier à une date"><option value="">Sans date associée</option>{data.dates.map((date) => <option value={date.id} key={date.id}>{date.title}</option>)}</select>
        <button className="button button-primary"><Plus size={16} />Ajouter à notre galerie</button>
      </form>
    </section>
    <section className="content-card">
      <CardHeading eyebrow="Rien qu’à vous" title={`Votre galerie · ${data.memories.length} souvenir${data.memories.length === 1 ? '' : 's'}`} />
      {data.memories.length ? <div className="memory-grid">
        {data.memories.map((memory) => <article className="memory-card" key={memory.id}>
          <MemoryPreview memory={memory} />
          <div className="memory-card-footer"><div><strong>{memory.caption || memory.originalName}</strong><span>{displayDate(memory.createdAt)} · {data.users.find((item) => item.id === memory.uploadedBy)?.displayName ?? 'Vous deux'}</span>{memory.dateId && <small>📅 {data.dates.find((date) => date.id === memory.dateId)?.title}</small>}</div><button className="icon-button" onClick={() => onDelete(memory.id)} aria-label="Supprimer ce souvenir"><Trash2 size={16} /></button></div>
        </article>)}
      </div> : <EmptyState text="Votre galerie privée est vide. Ajoutez votre première photo ou vidéo." />}
    </section>
  </div>
}

function PrivateGalleryPage({ users, onExit }: { users: User[]; onExit: () => void }) {
  const [unlocked, setUnlocked] = useState(false)
  const [pin, setPin] = useState('')
  const [memories, setMemories] = useState<Memory[]>([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setNotice('')
    setBusy(true)
    try {
      const items = await api<Memory[]>('/api/private-gallery/unlock', jsonBody({ pin }))
      setMemories(items)
      setPin('')
      setUnlocked(true)
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setBusy(false)
    }
  }

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    setError('')
    setNotice('')
    setBusy(true)
    try {
      await api('/api/private-gallery', { method: 'POST', body: new FormData(formElement) })
      setMemories(await api<Memory[]>('/api/private-gallery'))
      setNotice('Votre souvenir est ajouté à la galerie secrète.')
      formElement.reset()
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setBusy(false)
    }
  }

  async function deleteMemory(id: string) {
    setError('')
    setNotice('')
    try {
      await api(`/api/private-gallery/${id}`, { method: 'DELETE' })
      setMemories(await api<Memory[]>('/api/private-gallery'))
      setNotice('Le souvenir a été supprimé.')
    } catch (reason) {
      setError(errorMessage(reason))
    }
  }

  async function lock() {
    setError('')
    try {
      await api('/api/private-gallery/lock', { method: 'POST' })
      setMemories([])
      setUnlocked(false)
      setPin('')
      setNotice('La galerie secrète est verrouillée.')
    } catch (reason) {
      setError(errorMessage(reason))
    }
  }

  if (!unlocked) {
    return <div className="page-content private-gallery-page">
      <section className="content-card pin-card">
        <div className="pin-lock-icon"><LockKeyhole size={26} /></div>
        <p className="eyebrow">Album séparé</p>
        <h2>Galerie secrète</h2>
        <p>Entrez le code PIN à 4 chiffres pour déverrouiller cet album privé.</p>
        <form className="pin-form" onSubmit={(event) => void unlock(event)}>
          <label htmlFor="private-gallery-pin">Code PIN</label>
          <input
            id="private-gallery-pin"
            autoComplete="off"
            inputMode="numeric"
            maxLength={4}
            pattern="[0-9]{4}"
            type="password"
            value={pin}
            onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 4))}
            placeholder="••••"
            required
          />
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button button-primary full-width" type="submit" disabled={busy || pin.length !== 4}>
            <LockKeyhole size={16} />{busy ? 'Vérification…' : 'Déverrouiller la galerie'}
          </button>
        </form>
        <small>Après déverrouillage, l’accès expire automatiquement au bout de 30 minutes.</small>
        <button type="button" className="text-button pin-back-button" onClick={onExit}>Retour à l’accueil</button>
      </section>
    </div>
  }

  return <div className="page-content">
    {error && <div className="alert error-alert" role="alert">{error}<button onClick={() => setError('')} aria-label="Fermer"><X size={16} /></button></div>}
    {notice && <div className="alert success-alert" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Fermer"><X size={16} /></button></div>}
    <section className="content-card private-gallery-toolbar">
      <div>
        <p className="eyebrow">Verrou PIN actif</p>
        <h2>Votre galerie secrète</h2>
        <p>Ses photos et vidéos sont stockées séparément et ne figurent pas dans la galerie normale.</p>
      </div>
      <button className="button button-secondary" onClick={() => void lock()}><LockKeyhole size={16} />Verrouiller</button>
    </section>
    <section className="content-card">
      <CardHeading eyebrow="Album privé" title="Ajouter un souvenir secret" />
      <form className="upload-form" onSubmit={(event) => void upload(event)}>
        <label className="file-picker"><LockKeyhole size={21} /><span>Choisir une photo ou vidéo</span><small>JPG, PNG, GIF, MP4… (50 Mo max)</small><input type="file" name="file" accept="image/*,video/*" required /></label>
        <input name="caption" placeholder="Une légende pour ce souvenir…" maxLength={300} aria-label="Légende du souvenir secret" />
        <button className="button button-primary" disabled={busy}><Plus size={16} />Ajouter à l’album secret</button>
      </form>
    </section>
    <section className="content-card">
      <CardHeading eyebrow="Accès verrouillé par PIN" title={`Album secret · ${memories.length} souvenir${memories.length === 1 ? '' : 's'}`} />
      {memories.length ? <div className="memory-grid">
        {memories.map((memory) => <article className="memory-card" key={memory.id}>
          <PrivateMemoryPreview memory={memory} />
          <div className="memory-card-footer">
            <div><strong>{memory.caption || memory.originalName}</strong><span>{displayDate(memory.createdAt)} · {users.find((item) => item.id === memory.uploadedBy)?.displayName ?? 'Vous deux'}</span></div>
            <button className="icon-button" onClick={() => void deleteMemory(memory.id)} aria-label="Supprimer ce souvenir secret"><Trash2 size={16} /></button>
          </div>
        </article>)}
      </div> : <EmptyState text="Votre galerie secrète est vide. Seuls les contenus ajoutés après le déverrouillage apparaîtront ici." />}
    </section>
  </div>
}

function PrivateMemoryPreview({ memory }: { memory: Memory }) {
  const source = `/api/private-gallery/uploads/${encodeURIComponent(memory.filename)}`
  return <div className="memory-preview">
    {memory.mimetype.startsWith('video/')
      ? <video src={source} controls />
      : <img src={source} alt={memory.caption || memory.originalName} />}
    {memory.caption && <p>{memory.caption}</p>}
  </div>
}

function FilmsPage({
  data, watchState, watchUrl, setWatchUrl, videoRef, onAdd, onSetSource, onStartFilm, onSync, onStatus, onDelete,
  onNotice,
}: {
  data: AppData
  watchState: WatchState
  watchUrl: string
  setWatchUrl: (url: string) => void
  videoRef: React.RefObject<HTMLVideoElement | null>
  onAdd: (event: FormEvent<HTMLFormElement>) => void
  onSetSource: () => void
  onStartFilm: (film: Film) => void
  onNotice: (message: string) => void
  onSync: (event: FormEvent<HTMLVideoElement>, playing: boolean) => void
  onStatus: (id: string, status: Film['status']) => void
  onDelete: (id: string) => void
}) {
  const queue = data.films.filter((film) => film.status !== 'Vu')
  const history = data.films.filter((film) => film.status === 'Vu')
  return <div className="page-content">
    <section className="content-card movie-room-card">
      <CardHeading eyebrow="Salle de cinéma à deux" title="Regarder ensemble, même à distance" />
      <p className="section-description">Collez un lien direct vers une vidéo MP4 ou WebM accessible par vous deux. Lecture, pause et position sont partagées en direct. Les catalogues payants et vidéos protégées par DRM ne peuvent pas être intégrés à ce lecteur.</p>
      <div className="room-link-form"><input value={watchUrl} onChange={(event) => setWatchUrl(event.target.value)} placeholder="https://exemple.com/video.mp4" aria-label="Lien direct de la vidéo" /><button className="button button-primary" onClick={onSetSource}><Play size={16} />Préparer le film</button></div>
      {watchState.source && <div className="video-room">
        <video
          ref={videoRef}
          key={watchState.source}
          src={watchState.source}
          controls
          playsInline
          onLoadedMetadata={(event) => {
            const video = event.currentTarget
            if (watchState.currentTime > 0) video.currentTime = watchState.currentTime
            if (watchState.playing) {
              void video.play().catch(() => onNotice('Appuie sur lecture pour démarrer la vidéo sur cet appareil.'))
            }
          }}
          onPlay={(event) => onSync(event, true)}
          onPause={(event) => onSync(event, false)}
          onSeeked={(event) => onSync(event, !event.currentTarget.paused)}
        />
        <p>Astuce : chaque personne doit avoir accès à la même adresse vidéo. Les commandes de lecture et la position sont synchronisées.</p>
      </div>}
    </section>

    <section className="content-card">
      <CardHeading eyebrow="Votre liste commune" title="Films à regarder" />
      <form className="film-add-form" onSubmit={onAdd}>
        <input name="title" placeholder="Titre du film ou de la série" maxLength={150} required />
        <input name="url" type="url" placeholder="Lien vidéo MP4/WebM (facultatif)" />
        <button className="button button-primary"><Plus size={16} />Ajouter à la liste</button>
      </form>
      {queue.length ? <div className="film-list">{queue.map((film) => <article className="film-row" key={film.id}>
        <span className="film-icon"><Clapperboard size={18} /></span>
        <div className="film-info"><strong>{film.title}</strong><span>Ajouté par {data.users.find((item) => item.id === film.addedBy)?.displayName ?? 'vous'} · {film.status}</span></div>
        <select aria-label={`Statut de ${film.title}`} value={film.status} onChange={(event) => onStatus(film.id, event.target.value as Film['status'])}><option>À voir</option><option>En cours</option><option>Vu</option></select>
        <button className="icon-button" aria-label={`Regarder ${film.title}`} onClick={() => onStartFilm(film)}><Play size={16} /></button>
        <button className="icon-button" aria-label={`Retirer ${film.title}`} onClick={() => onDelete(film.id)}><Trash2 size={16} /></button>
      </article>)}</div> : <EmptyState text="Votre liste est vide. Ajoutez le premier film que vous voulez découvrir à deux." />}
    </section>

    <section className="content-card">
      <CardHeading eyebrow="Vos soirées passées" title="Historique des films regardés" />
      {history.length ? <div className="film-list">{history.map((film) => <article className="film-row" key={film.id}><span className="film-icon watched"><Check size={18} /></span><div className="film-info"><strong>{film.title}</strong><span>{film.watchedAt ? `Vu le ${displayDate(film.watchedAt)}` : 'Déjà vu'}</span></div><button className="icon-button" onClick={() => onStatus(film.id, 'À voir')} aria-label={`Remettre ${film.title} à voir`}><Heart size={16} /></button></article>)}</div> : <EmptyState text="Les films que vous marquerez comme vus apparaîtront ici." />}
    </section>
  </div>
}

function NotesPage({ data, user, onCreate, onComment, onLike }: {
  data: AppData
  user: User
  onCreate: (event: FormEvent<HTMLFormElement>) => void
  onComment: (event: FormEvent<HTMLFormElement>, noteId: string) => void
  onLike: (id: string) => void
}) {
  return <div className="page-content notes-page">
    <section className="content-card">
      <CardHeading eyebrow="Votre petit journal à deux" title="Partager une pensée" />
      <form className="note-compose" onSubmit={onCreate}>
        <div className="note-avatar">{user.displayName[0]}</div>
        <textarea name="text" placeholder="Une pensée, un souvenir, un petit mot pour l’autre…" maxLength={1000} rows={3} required />
        <button className="button button-primary"><Send size={16} />Publier</button>
      </form>
    </section>
    {data.notes.length ? data.notes.map((note) => {
      const author = data.users.find((item) => item.id === note.userId)
      return <article className="content-card social-note" key={note.id}>
        <header className="note-header"><div className="note-avatar">{author?.displayName[0] ?? '♡'}</div><div><strong>{author?.displayName ?? 'Vous deux'}</strong><span>{displayDate(note.createdAt)}</span></div></header>
        <p className="note-text">{note.text}</p>
        <div className="note-toolbar"><button className={`like-button ${note.likes.includes(user.id) ? 'liked' : ''}`} onClick={() => onLike(note.id)}><Heart size={17} fill={note.likes.includes(user.id) ? 'currentColor' : 'none'} />{note.likes.length} J’aime</button><span><MessageCircle size={16} />{note.comments.length} commentaire{note.comments.length === 1 ? '' : 's'}</span></div>
        {note.comments.map((comment) => <p className="note-comment" key={comment.id}><strong>{data.users.find((item) => item.id === comment.userId)?.displayName ?? 'Vous deux'}</strong> {comment.text}</p>)}
        <form className="inline-form comment-form" onSubmit={(event) => onComment(event, note.id)}><input name="text" placeholder="Écrire un commentaire…" maxLength={500} required /><button className="icon-button" aria-label="Envoyer le commentaire"><Send size={16} /></button></form>
      </article>
    }) : <section className="content-card"><EmptyState text="Pas encore de notes. Écrivez-vous votre premier petit mot." /></section>}
  </div>
}

function MusicPage({ data, user, songForm, setSongForm, onSave }: {
  data: AppData
  user: User
  songForm: { title: string; artist: string; listening: boolean }
  setSongForm: (form: { title: string; artist: string; listening: boolean }) => void
  onSave: (event: FormEvent<HTMLFormElement>) => void
}) {
  return <div className="page-content two-column-page">
    <section className="content-card music-feature">
      <div className="large-song-art"><Music2 size={42} /></div>
      <p className="eyebrow">{data.song.listening ? 'En écoute maintenant' : 'Dernière musique partagée'}</p>
      <h2>{data.song.title || 'Votre bande-son à deux'}</h2>
      <p>{data.song.artist || 'Chaque chanson peut devenir un souvenir.'}</p>
      <span className={`music-presence ${data.song.listening ? 'active' : ''}`}><span className="listening-dot" />{data.song.listening ? 'En train d’écouter' : 'Pas en écoute'}</span>
      <small>{data.song.updatedBy === user.id ? 'Mis à jour par toi' : data.song.title ? 'Mis à jour par ton partenaire' : 'À vous de commencer'}</small>
    </section>
    <section className="content-card">
      <CardHeading eyebrow="Partager en direct" title="Qu’est-ce que tu écoutes ?" />
      <p className="section-description">LoveApp ne lit pas directement Spotify ou Apple Music : écrivez le titre ici pour le partager avec votre partenaire.</p>
      <form className="stack-form" onSubmit={onSave}>
        <label>Titre<input value={songForm.title} onChange={(event) => setSongForm({ ...songForm, title: event.target.value })} maxLength={150} placeholder="Le titre de la chanson" /></label>
        <label>Artiste<input value={songForm.artist} onChange={(event) => setSongForm({ ...songForm, artist: event.target.value })} maxLength={150} placeholder="Artiste ou album" /></label>
        <label className="check-label"><input type="checkbox" checked={songForm.listening} onChange={(event) => setSongForm({ ...songForm, listening: event.target.checked })} />Je suis en train d’écouter</label>
        <button className="button button-primary"><Music2 size={16} />Partager ma musique</button>
      </form>
    </section>
    <section className="content-card music-tip"><Heart size={18} /><p>Besoin d’une chanson à envoyer ? Choisissez-la dans votre application musicale, puis partagez le titre ici pour la faire apparaître sur le tableau de bord.</p></section>
  </div>
}

export default App
