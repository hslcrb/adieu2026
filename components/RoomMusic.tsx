import { useEffect, useRef, useState } from 'react'
import { Music2, Pause, Play } from 'lucide-react'
import { furnishings } from '../lib/miniroom'
import { IconButton } from './ui/Button'
import css from './MiniHome.module.css'

// Three original 8-bar miniatures, written as MIDI notes. The resulting
// chimes play entirely on demand, without remote audio or tracking pixels.
const scores = [
  {
    beat: 0.35,
    bass: [48, 43, 45, 41, 48, 43, 41, 48],
    line: [
      76, 79, 84, 0, 83, 79, 74, 0, 76, 81, 79, 76, 72, 69, 72, 0, 76, 79, 84, 88, 86, 83, 79, 0, 81, 79, 76,
      74, 72, 0, 0, 0,
    ],
  },
  {
    beat: 0.28,
    bass: [50, 47, 43, 45, 50, 47, 43, 45],
    line: [
      74, 81, 78, 74, 71, 74, 78, 81, 79, 74, 71, 74, 73, 76, 81, 0, 86, 81, 78, 74, 83, 78, 74, 71, 79, 81,
      83, 86, 85, 81, 76, 0,
    ],
  },
  {
    beat: 0.41,
    bass: [53, 52, 50, 48, 46, 45, 43, 48],
    line: [
      69, 72, 76, 79, 77, 76, 72, 0, 74, 77, 81, 0, 79, 76, 72, 0, 70, 74, 77, 81, 84, 81, 79, 76, 74, 70, 69,
      67, 72, 0, 0, 0,
    ],
  },
]

function windUp(ctx: AudioContext, song: number) {
  const { line, bass, beat } = scores[song]
  const output = ctx.createGain()
  output.gain.value = 0.36
  output.connect(ctx.destination)
  let when = ctx.currentTime + 0.03
  let index = 0
  function chime(key: number, at: number, vol: number, tail: number) {
    const osc = ctx.createOscillator(),
      amp = ctx.createGain()
    osc.frequency.value = 440 * 2 ** ((key - 69) / 12)
    amp.gain.setValueAtTime(0.0001, at)
    amp.gain.exponentialRampToValueAtTime(vol, at + 0.013)
    amp.gain.exponentialRampToValueAtTime(0.0001, at + tail)
    osc.connect(amp).connect(output)
    osc.start(at)
    osc.stop(at + tail + 0.03)
  }
  function schedule() {
    when = Math.max(when, ctx.currentTime)
    while (when < ctx.currentTime + 0.45) {
      const key = line[index]
      if (key) {
        chime(key, when, 0.15, 1.2)
        chime(key + 12, when + 0.008, 0.043, 0.44)
        chime(key + 19, when, 0.02, 0.27)
      }
      if (index % 2 === 0) chime(bass[Math.floor(index / 4)] + (index % 4 === 0 ? 0 : 7), when, 0.12, 1.7)
      index = (index + 1) % line.length
      when += beat
    }
  }
  schedule()
  const timer = window.setInterval(schedule, 150)
  return () => {
    window.clearInterval(timer)
    output.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.025)
    window.setTimeout(() => output.disconnect(), 160)
  }
}

export function useRoomMusic(song: number) {
  const speaker = useRef<AudioContext | null>(null)
  const [playing, setPlaying] = useState(false)
  const [issue, notify] = useState(false)
  useEffect(
    () => () => {
      void speaker.current?.close()
      speaker.current = null
    },
    [],
  )
  useEffect(() => {
    if (playing && speaker.current) return windUp(speaker.current, song)
  }, [playing, song])
  function toggleMusic() {
    if (playing) {
      setPlaying(false)
      return
    }
    try {
      speaker.current ??= new AudioContext()
      const ctx = speaker.current
      void ctx
        .resume()
        .then(() => {
          if (ctx === speaker.current) {
            setPlaying(true)
            notify(false)
          }
        })
        .catch(() => notify(true))
    } catch {
      notify(true)
    }
  }
  return { song, playing, toggleMusic, issue }
}

export function RoomMusic({ song, playing, toggleMusic, issue }: ReturnType<typeof useRoomMusic>) {
  return (
    <div className={css.player} data-playing={playing}>
      <i aria-hidden />
      <div>
        <small>
          <Music2 size={12} aria-hidden /> BGM{' '}
          <span aria-hidden>
            {[0, 1, 2, 3, 4, 5, 6].map((i) => (
              <b key={i} />
            ))}
          </span>
        </small>
        <strong>{issue ? '재생할 수 없어요' : furnishings.song[song]}</strong>
      </div>
      <IconButton label={playing ? '배경 음악 멈추기' : '배경 음악 듣기'} onClick={toggleMusic}>
        {playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
      </IconButton>
    </div>
  )
}
