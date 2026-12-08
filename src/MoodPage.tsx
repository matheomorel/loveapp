import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Check, ChevronDown, Plus, Trash2, Volume2, VolumeX } from 'lucide-react'
import { getMoodAppearance, moodChoices, type Mood } from './moods'

export type MoodEntry = {
  id: string
  userId: string
  moodLevel: number
  moodLabel: string
  selectedFeelings: string[]
  impactCategories: string[]
  note: string
  createdAt: string
}

type User = { id: string; username: string; displayName: string }
type Particle = { id: string; x: number; y: number; vx: number; vy: number; r: number; roll: number }
type GyroStatus = 'checking' | 'enabled' | 'needs-gesture' | 'denied' | 'unavailable'

function getGyroStatus(): GyroStatus {
  const orientation = typeof window === 'undefined'
    ? undefined
    : window.DeviceOrientationEvent as
      (typeof DeviceOrientationEvent & { requestPermission?: () => Promise<'granted' | 'denied'> }) | undefined
  if (typeof window === 'undefined' || !window.isSecureContext || !orientation) return 'unavailable'
  return typeof orientation.requestPermission === 'function' ? 'needs-gesture' : 'checking'
}

function jarWallInsetAt(y: number, width: number, height: number) {
  const topRadiusX = width * 0.24
  const topRadiusY = height * 0.19
  const bottomRadiusX = width * 0.16
  const bottomRadiusY = height * 0.11
  const topProgress = Math.max(0, Math.min(1, (topRadiusY - y) / topRadiusY))
  const bottomProgress = Math.max(0, Math.min(1, (y - (height - bottomRadiusY)) / bottomRadiusY))
  const topInset = topRadiusX * (1 - Math.sqrt(1 - topProgress ** 2))
  const bottomInset = bottomRadiusX * (1 - Math.sqrt(1 - bottomProgress ** 2))
  return Math.max(topInset, bottomInset) + 5
}

function constrainParticleToJar(particle: Particle, width: number, height: number) {
  const minY = particle.r + 4
  const maxY = height - particle.r - 22
  if (particle.y < minY) {
    particle.y = minY
    particle.vy = Math.max(0, particle.vy)
  } else if (particle.y > maxY) {
    particle.y = maxY
    particle.vy = Math.min(0, particle.vy)
  }

  const inset = Math.max(
    jarWallInsetAt(particle.y - particle.r, width, height),
    jarWallInsetAt(particle.y, width, height),
    jarWallInsetAt(particle.y + particle.r, width, height),
  )
  const minX = particle.r + inset
  const maxX = width - particle.r - inset
  if (particle.x < minX) {
    particle.x = minX
    particle.vx = Math.max(0, particle.vx)
  } else if (particle.x > maxX) {
    particle.x = maxX
    particle.vx = Math.min(0, particle.vx)
  }
}

const impacts = ['Relationnel', 'Travail', 'Vie', 'Sentiments personnels', 'Santé / Corps']
const impactsList = impacts
function monthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

const initialMonth = (() => {
  return monthKey(new Date())
})()
const extraImpacts = ['Famille', 'Argent', 'Repos', 'Amis', 'Loisirs']

type JarProps = {
  moods: MoodEntry[]
  arrivingId: string | null
  soundEnabled: boolean
  onToggleSound: () => void
  onPlaySound: () => void
  editable: boolean
  ownerName: string
}

function EmotionJar({
  moods: entries,
  arrivingId,
  soundEnabled,
  onToggleSound,
  onPlaySound,
  editable,
  ownerName,
}: JarProps) {
  const jarRef = useRef<HTMLDivElement>(null)
  const bubbleRefs = useRef<(HTMLDivElement | null)[]>([])
  const particles = useRef<Particle[]>([])
  const draggedRef = useRef<{ index: number; pointerId: number; x: number; y: number; time: number } | null>(null)
  const positionedArrivalRef = useRef<string | null>(null)
  const orientationSeenRef = useRef(false)
  const tiltRef = useRef({ x: 0, y: 0 })
  const [gyroStatus, setGyroStatus] = useState<GyroStatus>(getGyroStatus)
  const [gyroEnabled, setGyroEnabled] = useState(() => gyroStatus === 'checking')
  const reducedMotion = useRef(false)

  function renderParticle(particle: Particle, index: number) {
    bubbleRefs.current[index]?.style.setProperty(
      'transform',
      `translate3d(${particle.x - particle.r}px, ${particle.y - particle.r}px, 0) rotate(${particle.roll}deg)`,
    )
  }

  useEffect(() => {
    if (arrivingId && entries.some((entry) => entry.id === arrivingId) && soundEnabled) onPlaySound()
  }, [arrivingId, entries, soundEnabled, onPlaySound])

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => { reducedMotion.current = query.matches }
    update()
    query.addEventListener?.('change', update)
    return () => query.removeEventListener?.('change', update)
  }, [])

  useEffect(() => {
    const jar = jarRef.current
    if (!jar) return
    const width = jar.clientWidth
    const compact = window.matchMedia('(max-width: 760px)').matches
    const previous = new Map(particles.current.map((particle) => [particle.id, particle]))
    particles.current = entries.map((entry, index) => {
      const current = previous.get(entry.id)
      if (current) {
        if (entry.id === arrivingId && positionedArrivalRef.current !== arrivingId) {
          current.y = current.r + 10
          current.vx = 0
          current.vy = 0.2
          positionedArrivalRef.current = arrivingId
        }
        return current
      }
      const r = compact ? 18 : 22
      const columns = Math.max(3, Math.floor((width - 40) / (r * 2.25)))
      if (entry.id === arrivingId) positionedArrivalRef.current = arrivingId
      return {
        id: entry.id,
        x: 24 + r + (index % columns) * ((width - 48 - r * 2) / Math.max(1, columns - 1)),
        y: (entry.id === arrivingId ? 12 : 58) + r + Math.floor(index / columns) * (r * 2.15),
        vx: ((index % 3) - 1) * 0.18,
        vy: 0.2,
        r,
        roll: 0,
      }
    })
    particles.current.forEach(renderParticle)
  }, [entries, arrivingId])

  useEffect(() => {
    let frame = 0
    let previous = performance.now()
    let lastTime = 0
    function animate(now: number) {
      if (document.visibilityState !== 'visible') {
        previous = now
        frame = requestAnimationFrame(animate)
        return
      }
      if (now - lastTime < 16) {
        frame = requestAnimationFrame(animate)
        return
      }
      lastTime = now
      const jar = jarRef.current
      const dt = Math.min(2.2, (now - previous) / 16.667)
      previous = now
      if (jar) {
        const width = jar.clientWidth
        const height = jar.clientHeight
        const tilt = tiltRef.current
        const particlesList = particles.current
        for (let index = 0; index < particlesList.length; index += 1) {
          const particle = particlesList[index]
          if (draggedRef.current?.index !== index) {
            if (!reducedMotion.current) {
              particle.vx += tilt.x * 0.5 * dt
              particle.vy += (0.42 + tilt.y * 0.8) * dt
            }
            particle.vx *= 0.993
            particle.vy *= 0.995
            particle.vx = Math.max(-7.5, Math.min(7.5, particle.vx))
            particle.vy = Math.max(-7.5, Math.min(7.5, particle.vy))
            particle.x += particle.vx * dt
            particle.y += particle.vy * dt
          }
        }

        for (let iteration = 0; iteration < 6; iteration += 1) {
          for (let i = 0; i < particlesList.length; i += 1) {
            for (let j = i + 1; j < particlesList.length; j += 1) {
              const a = particlesList[i]
              const b = particlesList[j]
              const dx = b.x - a.x
              const dy = b.y - a.y
              const distance = Math.hypot(dx, dy)
              const minimum = a.r + b.r
              if (distance >= minimum) continue

              const angle = distance > 0.001 ? 0 : (i * 17 + j * 31) * Math.PI / 23
              const nx = distance > 0.001 ? dx / distance : Math.cos(angle)
              const ny = distance > 0.001 ? dy / distance : Math.sin(angle)
              const inverseMassA = draggedRef.current?.index === i ? 0 : 1
              const inverseMassB = draggedRef.current?.index === j ? 0 : 1
              const inverseMassTotal = inverseMassA + inverseMassB
              if (inverseMassTotal === 0) continue

              const overlap = minimum - distance
              a.x -= nx * overlap * inverseMassA / inverseMassTotal
              a.y -= ny * overlap * inverseMassA / inverseMassTotal
              b.x += nx * overlap * inverseMassB / inverseMassTotal
              b.y += ny * overlap * inverseMassB / inverseMassTotal

              const relative = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny
              if (relative < 0) {
                const impulse = relative * 0.28 / inverseMassTotal
                a.vx += impulse * nx * inverseMassA
                a.vy += impulse * ny * inverseMassA
                b.vx -= impulse * nx * inverseMassB
                b.vy -= impulse * ny * inverseMassB
              }
            }
          }
          particlesList.forEach((particle) => constrainParticleToJar(particle, width, height))
        }
        particlesList.forEach((particle, index) => {
          particle.roll = (particle.roll + ((particle.vx - particle.vy) / particle.r) * (180 / Math.PI) * dt) % 360
          renderParticle(particle, index)
        })
      }
      frame = requestAnimationFrame(animate)
    }
    frame = requestAnimationFrame(animate)
    return () => cancelAnimationFrame(frame)
  }, [])

  useEffect(() => {
    if (!editable || !gyroEnabled) return
    let baseBeta: number | null = null
    let baseGamma: number | null = null
    let filteredX = 0
    let filteredY = 0
    orientationSeenRef.current = false
    function onOrientation(event: DeviceOrientationEvent) {
      if (event.beta === null || event.gamma === null) return
      if (!orientationSeenRef.current) {
        orientationSeenRef.current = true
        setGyroStatus('enabled')
      }
      if (baseBeta === null) {
        baseBeta = event.beta
        baseGamma = event.gamma
      }
      const gamma = event.gamma - (baseGamma ?? event.gamma)
      const beta = event.beta - (baseBeta ?? event.beta)
      const screenAngle = (window.screen.orientation?.angle ?? 0) * Math.PI / 180
      const screenCos = Math.cos(screenAngle)
      const screenSin = Math.sin(screenAngle)
      const screenX = gamma * screenCos + beta * screenSin
      const screenY = beta * screenCos - gamma * screenSin
      filteredX += (Math.max(-30, Math.min(30, screenX)) - filteredX) * 0.12
      filteredY += (Math.max(-30, Math.min(30, screenY)) - filteredY) * 0.12
      tiltRef.current = { x: filteredX / 30, y: filteredY / 30 }
    }
    window.addEventListener('deviceorientation', onOrientation)
    const timeout = window.setTimeout(() => {
      if (!orientationSeenRef.current) {
        setGyroEnabled(false)
        setGyroStatus('unavailable')
      }
    }, 2500)
    return () => {
      window.removeEventListener('deviceorientation', onOrientation)
      window.clearTimeout(timeout)
    }
  }, [editable, gyroEnabled])

  function requestGyroscopePermission() {
    const orientation = window.DeviceOrientationEvent as
      (typeof DeviceOrientationEvent & { requestPermission?: () => Promise<'granted' | 'denied'> }) | undefined
    if (!window.isSecureContext || !orientation) {
      setGyroStatus('unavailable')
      return
    }
    if (typeof orientation.requestPermission !== 'function') {
      setGyroStatus('checking')
      setGyroEnabled(true)
      return
    }
    try {
      const permission = orientation.requestPermission()
      void permission.then((result) => {
        if (result !== 'granted') {
          setGyroEnabled(false)
          setGyroStatus('denied')
          return
        }
        orientationSeenRef.current = false
        setGyroStatus('checking')
        setGyroEnabled(true)
      }).catch(() => {
        setGyroEnabled(false)
        setGyroStatus('denied')
      })
    } catch {
      setGyroEnabled(false)
      setGyroStatus('denied')
    }
  }

  function startDragging(index: number, event: PointerEvent<HTMLDivElement>) {
    if (!editable) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    if (gyroStatus === 'needs-gesture' && event.pointerType === 'touch') requestGyroscopePermission()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    const particle = particles.current[index]
    if (!particle) return
    draggedRef.current = {
      index,
      pointerId: event.pointerId,
      x: particle.x,
      y: particle.y,
      time: performance.now(),
    }
    particle.vx = 0
    particle.vy = 0
  }

  function dragBubble(index: number, event: PointerEvent<HTMLDivElement>) {
    const drag = draggedRef.current
    const particle = particles.current[index]
    const jar = jarRef.current
    if (!drag || drag.index !== index || drag.pointerId !== event.pointerId || !particle || !jar) return
    event.stopPropagation()
    const bounds = jar.getBoundingClientRect()
    const nextX = Math.max(particle.r + 8, Math.min(bounds.width - particle.r - 8, event.clientX - bounds.left))
    const nextY = Math.max(particle.r + 4, Math.min(bounds.height - particle.r - 22, event.clientY - bounds.top))
    const now = performance.now()
    const dt = Math.max(1, now - drag.time)
    const deltaX = nextX - drag.x
    const deltaY = nextY - drag.y
    particle.vx = Math.max(-7.5, Math.min(7.5, deltaX / dt * 22))
    particle.vy = Math.max(-7.5, Math.min(7.5, deltaY / dt * 22))
    particle.roll = (particle.roll + ((deltaX - deltaY) / particle.r) * (180 / Math.PI)) % 360
    particle.x = nextX
    particle.y = nextY
    constrainParticleToJar(particle, bounds.width, bounds.height)
    renderParticle(particle, index)
    drag.x = particle.x
    drag.y = particle.y
    drag.time = now
  }

  function stopDragging(index: number, event: PointerEvent<HTMLDivElement>) {
    const drag = draggedRef.current
    if (drag?.index !== index || drag.pointerId !== event.pointerId) return
    event.stopPropagation()
    draggedRef.current = null
  }

  function moveBubbleWithKeyboard(index: number, event: KeyboardEvent<HTMLDivElement>) {
    const particle = particles.current[index]
    const jar = jarRef.current
    const movement = 14
    if (!particle || !jar || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return
    event.preventDefault()
    const bounds = jar.getBoundingClientRect()
    const deltaX = event.key === 'ArrowLeft' ? -movement : event.key === 'ArrowRight' ? movement : 0
    const deltaY = event.key === 'ArrowUp' ? -movement : event.key === 'ArrowDown' ? movement : 0
    particle.x += deltaX
    particle.y += deltaY
    particle.roll = (particle.roll + ((deltaX - deltaY) / particle.r) * (180 / Math.PI)) % 360
    particle.x = Math.max(particle.r + 8, Math.min(bounds.width - particle.r - 8, particle.x))
    particle.y = Math.max(particle.r + 8, Math.min(bounds.height - particle.r - 22, particle.y))
    particle.vx = 0
    particle.vy = 0
    renderParticle(particle, index)
  }

  const hasArrivingMood = entries.some((entry) => entry.id === arrivingId)
  return (
    <div className={`jar-column ${editable ? 'editable-jar' : 'readonly-jar'}`}>
      <div className="person-jar-heading">
        <h3>{ownerName}</h3>
      </div>
      <div className="jar-toolbar">
        {editable ? (
          <>
            {gyroStatus === 'checking' && <span className="gyro-fallback">Recherche du gyroscope…</span>}
            {gyroStatus === 'enabled' && <span className="gyro-live">Gyroscope actif sur X et Y · incline le téléphone</span>}
            {gyroStatus === 'needs-gesture' && <span className="gyro-fallback">Touchez le bocal pour autoriser le gyroscope.</span>}
            {gyroStatus === 'denied' && <span className="gyro-fallback">Accès refusé : le déplacement tactile reste disponible.</span>}
            {gyroStatus === 'unavailable' && <span className="gyro-fallback">Gyroscope indisponible : le déplacement tactile reste disponible.</span>}
            <button type="button" className="sound-button" onClick={onToggleSound} aria-label={soundEnabled ? 'Désactiver les sons' : 'Activer les sons'} title={soundEnabled ? 'Désactiver les sons' : 'Activer les sons'}>
              {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
              Sons {soundEnabled ? 'activés' : 'désactivés'}
            </button>
          </>
        ) : <span className="readonly-badge">Consultation seulement</span>}
      </div>
      <div
        className={`emotion-jar ${hasArrivingMood ? 'jar-opening' : ''}`}
        onPointerDown={editable && gyroStatus === 'needs-gesture' ? requestGyroscopePermission : undefined}
      >
        <div className={`jar-lid ${hasArrivingMood ? 'jar-lid-open' : ''}`}><span /></div>
        <div className="jar-glass" ref={jarRef}>
          <div className="jar-shine jar-shine-left" />
          <div className="jar-shine jar-shine-right" />
          {entries.map((entry, index) => {
            const mood = getMoodAppearance(entry.moodLevel)
            const isArriving = entry.id === arrivingId
            return (
              <div
                className={`emotion-bubble ${!editable ? 'readonly' : ''} ${isArriving ? 'emotion-bubble-arriving' : ''}`}
                ref={(element) => { bubbleRefs.current[index] = element }}
                key={entry.id}
                style={{ '--bubble-color': mood.color } as React.CSSProperties}
                title={mood.label}
                role={editable ? 'button' : 'img'}
                tabIndex={editable ? 0 : undefined}
                aria-label={editable
                  ? `Bille ${mood.label}, faire glisser ou utiliser les flèches`
                  : `Bille ${mood.label} de ${ownerName}`}
                onPointerDown={editable ? (event) => startDragging(index, event) : undefined}
                onPointerMove={editable ? (event) => dragBubble(index, event) : undefined}
                onPointerUp={editable ? (event) => stopDragging(index, event) : undefined}
                onPointerCancel={editable ? (event) => stopDragging(index, event) : undefined}
                onKeyDown={editable ? (event) => moveBubbleWithKeyboard(index, event) : undefined}
              >
                <span className={isArriving ? 'bubble-arriving' : ''}>{mood.face}</span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

export function MoodPage({
  moods: entries,
  users,
  user,
  onCreate,
  onDelete,
}: {
  moods: MoodEntry[]
  users: User[]
  user: User
  onCreate: (mood: Omit<MoodEntry, 'id' | 'userId' | 'createdAt'>) => Promise<boolean>
  onDelete: (id: string) => Promise<boolean>
}) {
  const [month, setMonth] = useState(initialMonth)
  const [selected, setSelected] = useState<Mood | null>(null)
  const [feelings, setFeelings] = useState<string[]>([])
  const [impacts, setImpacts] = useState<string[]>([])
  const [note, setNote] = useState('')
  const [showFeelings, setShowFeelings] = useState(false)
  const [showImpacts, setShowImpacts] = useState(false)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [arrivingId, setArrivingId] = useState<string | null>(null)
  const [soundEnabled, setSoundEnabled] = useState(true)
  const [saving, setSaving] = useState(false)
  const [currentMonth, setCurrentMonth] = useState(initialMonth)
  const audioContextRef = useRef<AudioContext | null>(null)
  const arrivalTimerRef = useRef<number | null>(null)
  const seenMoodIdsRef = useRef(new Set(entries.map((entry) => entry.id)))
  const partner = users.find((item) => item.id !== user.id)

  useEffect(() => {
    const now = new Date()
    const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1)
    const monthChanged = monthKey(now) !== currentMonth
    const delay = monthChanged ? 0 : nextMonth.getTime() - now.getTime() + 500
    const timer = window.setTimeout(() => setCurrentMonth(monthKey(new Date())), delay)
    return () => window.clearTimeout(timer)
  }, [currentMonth])

  const monthOptions = useMemo(() => {
    const previousMonths = Array.from(new Set(entries
      .map((entry) => entry.createdAt.slice(0, 7))
      .filter((entryMonth) => /^\d{4}-\d{2}$/.test(entryMonth) && entryMonth < currentMonth)))
      .sort((a, b) => b.localeCompare(a))
    return [currentMonth, ...previousMonths]
  }, [entries, currentMonth])
  const selectedMonth = monthOptions.includes(month) ? month : currentMonth
  const canAddMood = selectedMonth === currentMonth
  const filtered = useMemo(
    () => entries.filter((entry) => entry.createdAt.slice(0, 7) === selectedMonth),
    [entries, selectedMonth],
  )
  const ownEntries = useMemo(() => filtered.filter((entry) => entry.userId === user.id), [filtered, user.id])
  const partnerEntries = useMemo(
    () => filtered.filter((entry) => entry.userId === partner?.id),
    [filtered, partner?.id],
  )

  useEffect(() => {
    const newEntry = entries.find((entry) => !seenMoodIdsRef.current.has(entry.id))
    for (const entry of entries) seenMoodIdsRef.current.add(entry.id)
    if (!newEntry || newEntry.createdAt.slice(0, 7) !== selectedMonth) return
    setArrivingId(newEntry.id)
    if (arrivalTimerRef.current !== null) window.clearTimeout(arrivalTimerRef.current)
    arrivalTimerRef.current = window.setTimeout(() => {
      setArrivingId(null)
      arrivalTimerRef.current = null
    }, 1650)
  }, [entries, selectedMonth])

  useEffect(() => () => {
    if (arrivalTimerRef.current !== null) window.clearTimeout(arrivalTimerRef.current)
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      void audioContextRef.current.close()
    }
  }, [])

  const warmMoodSfx = useCallback(() => {
    if (!soundEnabled || !window.AudioContext) return
    const context = audioContextRef.current ?? new window.AudioContext()
    audioContextRef.current = context
    if (context.state === 'suspended') void context.resume().catch(() => undefined)
  }, [soundEnabled])

  const playMoodSfx = useCallback(() => {
    const context = audioContextRef.current
    if (!soundEnabled || !context || context.state !== 'running') return
    const start = context.currentTime
    for (const [index, delay] of [0, 0.1].entries()) {
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      const noteStart = start + delay
      oscillator.type = 'triangle'
      oscillator.frequency.setValueAtTime(index === 0 ? 620 : 880, noteStart)
      oscillator.frequency.exponentialRampToValueAtTime(index === 0 ? 940 : 560, noteStart + 0.12)
      gain.gain.setValueAtTime(0.0001, noteStart)
      gain.gain.exponentialRampToValueAtTime(0.035, noteStart + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.0001, noteStart + 0.17)
      oscillator.connect(gain)
      gain.connect(context.destination)
      oscillator.start(noteStart)
      oscillator.stop(noteStart + 0.18)
    }
  }, [soundEnabled])

  function closeQuestionnaire() {
    setSelected(null)
    setFeelings([])
    setImpacts([])
    setNote('')
    setShowFeelings(false)
    setShowImpacts(false)
  }

  function changeMonth(nextMonth: string) {
    setMonth(nextMonth)
    if (nextMonth !== currentMonth) closeQuestionnaire()
  }

  async function finish() {
    if (!selected || !canAddMood || saving) return
    setSaving(true)
    try {
      warmMoodSfx()
      const saved = await onCreate({
        moodLevel: selected.level,
        moodLabel: selected.label,
        selectedFeelings: feelings,
        impactCategories: impacts,
        note,
      })
      if (saved) closeQuestionnaire()
    } finally {
      setSaving(false)
    }
  }

  function toggleItem(value: string, values: string[], setter: (values: string[]) => void) {
    setter(values.includes(value) ? values.filter((item) => item !== value) : [...values, value])
  }

  return (
    <section className="mood-page">
      <div className="mood-top-layout">
        <div className="mood-selector-card">
          <p className="eyebrow">Comment vous sentez-vous ?</p>
          <h2>Notre palette du jour</h2>
          {!canAddMood && <p className="month-locked-note">La saisie est réservée au mois en cours. Revenez au mois actuel pour ajouter une émotion.</p>}
          <div className="mood-selector">
            {moodChoices.map((mood) => (
              <button
                type="button"
                key={mood.level}
                className={`mood-choice ${selected?.level === mood.level ? 'selected' : ''}`}
                disabled={!canAddMood}
                onClick={() => {
                  setSelected(mood)
                  setFeelings([])
                }}
              >
                <span className="mood-face" style={{ '--mood-color': mood.color } as React.CSSProperties}>{mood.face}</span>
                <span>{mood.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="jar-pair">
          <EmotionJar
            moods={ownEntries}
            arrivingId={arrivingId}
            soundEnabled={soundEnabled}
            onToggleSound={() => setSoundEnabled((enabled) => !enabled)}
            onPlaySound={playMoodSfx}
            editable
            ownerName={`Bocal de ${user.displayName}`}
          />
          {partner && <EmotionJar
            moods={partnerEntries}
            arrivingId={arrivingId}
            soundEnabled={soundEnabled}
            onToggleSound={() => setSoundEnabled((enabled) => !enabled)}
            onPlaySound={playMoodSfx}
            editable={false}
            ownerName={`Bocal de ${partner.displayName}`}
          />}
        </div>
      </div>

      {selected && canAddMood && (
        <div className="mood-questionnaire" style={{ '--question-color': selected.color } as React.CSSProperties}>
          <div className="questionnaire-heading">
            <div>
              <p className="eyebrow">Votre humeur {selected.label.toLowerCase()}</p>
              <h2>Qu’est-ce qui décrit le mieux ce sentiment ?</h2>
            </div>
            <button type="button" className="icon-button" aria-label="Annuler" onClick={closeQuestionnaire}>×</button>
          </div>
          <div className="choice-pills">
            {selected.feelings.map((feeling) => (
              <button type="button" className={feelings.includes(feeling) ? 'selected' : ''} key={feeling}
                onClick={() => toggleItem(feeling, feelings, setFeelings)}>{feelings.includes(feeling) && <Check size={14} />}{feeling}</button>
            ))}
            {showFeelings && selected.extras.map((feeling) => (
              <button type="button" className={feelings.includes(feeling) ? 'selected' : ''} key={feeling}
                onClick={() => toggleItem(feeling, feelings, setFeelings)}>{feelings.includes(feeling) && <Check size={14} />}{feeling}</button>
            ))}
          </div>
          <button type="button" className="text-button mood-more" onClick={() => setShowFeelings((value) => !value)}>
            {showFeelings ? 'Afficher moins' : 'Afficher plus'} <ChevronDown size={15} />
          </button>

          <h3>Qu’est-ce qui a le plus d’impact sur vous ?</h3>
          <div className="choice-pills">
            {impactsList.map((impact) => (
              <button type="button" className={impacts.includes(impact) ? 'selected' : ''} key={impact}
                onClick={() => toggleItem(impact, impacts, setImpacts)}>{impacts.includes(impact) && <Check size={14} />}{impact}</button>
            ))}
            {showImpacts && extraImpacts.map((impact) => (
              <button type="button" className={impacts.includes(impact) ? 'selected' : ''} key={impact}
                onClick={() => toggleItem(impact, impacts, setImpacts)}>{impacts.includes(impact) && <Check size={14} />}{impact}</button>
            ))}
          </div>
          <button type="button" className="text-button mood-more" onClick={() => setShowImpacts((value) => !value)}>
            {showImpacts ? 'Afficher moins' : 'Afficher plus'} <ChevronDown size={15} />
          </button>

          <label className="mood-note">
            Ajouter une note
            <textarea value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} placeholder="Quelques mots pour vous souvenir…" />
            <small>{note.length}/500</small>
          </label>
          <div className="questionnaire-actions">
            <button type="button" className="button button-white" onClick={closeQuestionnaire}>Annuler</button>
            <button type="button" className="button button-primary" onClick={() => void finish()} disabled={saving}><Plus size={16} />{saving ? 'Enregistrement…' : 'Fini'}</button>
          </div>
        </div>
      )}

      <div className="mood-history-header">
        <div>
          <p className="eyebrow">Votre histoire</p>
          <h2>Bocaux de {new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(new Date(`${selectedMonth}-01T12:00:00`))}</h2>
        </div>
        <select className="month-picker" value={selectedMonth} onChange={(event) => changeMonth(event.target.value)} aria-label="Mois et année">
          {monthOptions.map((monthOption) => (
            <option key={monthOption} value={monthOption}>
              {new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(new Date(`${monthOption}-01T12:00:00`))}
            </option>
          ))}
        </select>
      </div>
      <div className="mood-summary">
        {moodChoices.map((mood) => (
          <span key={mood.level}>
            <i style={{ background: mood.color }}>{mood.face}</i>
            <b>{filtered.filter((entry) => entry.moodLevel === mood.level).length}</b>
            {mood.label}
          </span>
        ))}
      </div>
      <div className="mood-history">
        {filtered.length === 0 && <div className="empty-history">Aucune émotion enregistrée pour ce mois.</div>}
        {filtered.map((entry) => {
          const mood = getMoodAppearance(entry.moodLevel)
          const author = users.find((item) => item.id === entry.userId)
          const isOpen = expanded === entry.id
          return (
            <article className="mood-history-entry" key={entry.id}>
              <button type="button" className="mood-history-summary" onClick={() => setExpanded(isOpen ? null : entry.id)}>
                <span className="history-mood-face" style={{ background: mood.color }}>{mood.face}</span>
                <span>
                  <strong>{mood.label}</strong>
                  <small>{new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(entry.createdAt))} · {author?.displayName ?? 'Votre partenaire'}</small>
                </span>
                <ChevronDown size={18} className={isOpen ? 'rotated' : ''} />
              </button>
              {isOpen && (
                <div className="mood-history-details">
                  {entry.selectedFeelings.length > 0 && <p><b>Sentiments :</b> {entry.selectedFeelings.join(', ')}</p>}
                  {entry.impactCategories.length > 0 && <p><b>Impact :</b> {entry.impactCategories.join(', ')}</p>}
                  {entry.note && <p><b>Note :</b> {entry.note}</p>}
                  {entry.userId === user.id && (
                    <button type="button" className="delete-mood" onClick={() => {
                      if (window.confirm('Supprimer définitivement cette émotion ?')) void onDelete(entry.id)
                    }}><Trash2 size={15} />Supprimer</button>
                  )}
                </div>
              )}
            </article>
          )
        })}
      </div>
    </section>
  )
}
