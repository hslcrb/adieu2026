'use client'
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import dynamic from 'next/dynamic'
import { ArrowBigLeft, CornerDownLeft, Volume2, VolumeX } from 'lucide-react'
import { keyRows, typewriterKey } from '../lib/typewriter'
import type { Typewriter3DHandle } from './Typewriter3D'
import post from './Postal.module.css'

const Typewriter3D = dynamic(() => import('./Typewriter3D').then((m) => m.Typewriter3D), { ssr: false })

export type Mechanism = { strike: (key: string, fraction?: number) => void }

// A short mechanical double impact and a carriage-return bell. Audio is
// created only by pressing the physical sound switch on the machine.
function machineSound() {
  const audio = new AudioContext()
  const tick = audio.createBuffer(1, Math.ceil(audio.sampleRate * 0.073), audio.sampleRate)
  const samples = tick.getChannelData(0)
  for (let i = 0; i < samples.length; i++) {
    const t = i / audio.sampleRate
    const contact = Math.exp(-205 * t) + (t > 0.024 ? 0.42 * Math.exp(-135 * (t - 0.024)) : 0)
    samples[i] = 0.063 * contact * (Math.random() - 0.5 + Math.sin(2 * Math.PI * t * 515))
  }
  function play(key: string) {
    const source = audio.createBufferSource()
    source.buffer = tick
    source.playbackRate.value = key === 'Space' ? 0.62 : 0.92 + Math.random() * 0.12
    source.connect(audio.destination)
    source.start()
    if (key !== 'Enter') return
    for (const frequency of [1350, 2030]) {
      const oscillator = audio.createOscillator()
      const gain = audio.createGain()
      oscillator.frequency.value = frequency
      const start = audio.currentTime + 0.025
      gain.gain.setValueAtTime(0.026, start)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.48)
      oscillator.connect(gain).connect(audio.destination)
      oscillator.start(start)
      oscillator.stop(start + 0.5)
    }
  }
  return { play, close: () => void audio.close().catch(() => {}) }
}

export function Typewriter({ ref }: { ref: Ref<Mechanism> }) {
  const machine = useRef<HTMLDivElement>(null)
  const machine3d = useRef<Typewriter3DHandle>(null)
  const sound = useRef<ReturnType<typeof machineSound> | null>(null)
  const [audible, toggle] = useState(false)
  const [available, allow] = useState(true)
  const [fallback2D, setFallback2D] = useState(false)
  useEffect(() => () => sound.current?.close(), [])

  const onFallback = useCallback(() => setFallback2D(true), [])

  function listen() {
    if (sound.current) {
      sound.current.close()
      sound.current = null
    } else {
      try {
        sound.current = machineSound()
        sound.current.play('Space')
      } catch {
        sound.current?.close()
        sound.current = null
        allow(false)
      }
    }
    toggle(!!sound.current)
  }

  useImperativeHandle(ref, () => ({
    strike(letter, fraction) {
      const key = typewriterKey(letter)
      sound.current?.play(key)
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
      if (!fallback2D) {
        machine3d.current?.press(key, fraction)
        return
      }
      const base = machine.current
      if (!base) return
      if (key) {
        const cap = base.querySelector<HTMLElement>('[data-key="' + key + '"]')
        cap?.animate(
          [
            { transform: 'translateY(3px)', background: '#e5b46d', boxShadow: 'inset 0 2px 5px #6d331e66' },
            { transform: 'translateY(-.5px)', offset: 0.72 },
            { transform: 'none' },
          ],
          { duration: 175 },
        )
      }
      const cursor = base.querySelector<HTMLElement>('.' + post.rail + ' i:last-child')
      if (cursor && fraction !== undefined) cursor.style.left = 4 + 91 * Math.min(1, fraction) + '%'
    },
  }))

  if (!fallback2D) {
    return (
      <div className={post.machine3d}>
        <Typewriter3D
          ref={machine3d}
          onFallback={onFallback}
          onKeyTap={(k) => sound.current?.play(k)}
        />
        {available && (
          <button
            className={post.sound}
            type="button"
            onClick={listen}
            aria-pressed={audible}
            aria-label="타자기 소리"
            title={audible ? '타자기 소리 끄기' : '타자기 소리 켜기'}
          >
            {audible ? <Volume2 size={14} /> : <VolumeX size={14} />}
          </button>
        )}
      </div>
    )
  }

  return (
    <div ref={machine} className={post.machine}>
      <i className={post.platen} aria-hidden="true" />
      <div className={post.rail} aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <div className={post.ribbon} aria-hidden="true">
        <i />
        <b>
          Adieu <em>26</em>
        </b>
        <i />
      </div>
      {available && (
        <button
          className={post.sound}
          type="button"
          onClick={listen}
          aria-pressed={audible}
          aria-label="타자기 소리"
          title={audible ? '타자기 소리 끄기' : '타자기 소리 켜기'}
        >
          {audible ? <Volume2 size={14} /> : <VolumeX size={14} />}
        </button>
      )}
      <div className={post.keys} aria-hidden="true">
        {keyRows.map((row, i) => (
          <div key={row}>
            {Array.from(row).map((key) => (
              <i key={key} data-key={key}>
                {key}
              </i>
            ))}
            {i === 0 && (
              <i data-key="Backspace">
                <ArrowBigLeft />
              </i>
            )}
            {i === 1 && (
              <i data-key="Enter">
                <CornerDownLeft />
              </i>
            )}
          </div>
        ))}
        <div>
          <i className={post.space} data-key="Space" />
        </div>
      </div>
    </div>
  )
}
