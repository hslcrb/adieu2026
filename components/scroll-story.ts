import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

// The natural document and the sticky scene occupy exactly the same height.
// The browser owns scrolling, history and the two anchor positions.
export function startStory(root: HTMLElement, select: (station: boolean) => void) {
  gsap.registerPlugin(ScrollTrigger)
  const stage = root.querySelector<HTMLElement>('[data-stage]')!
  const memories = root.querySelector<HTMLElement>('[data-memories]')!
  const station = root.querySelector<HTMLElement>('[data-office]')!
  const media = gsap.matchMedia()
  media.add(
    '(min-height: 611px) and (prefers-reduced-motion: no-preference)',
    () => {
      root.dataset.enhanced = ''
      let current: boolean | undefined
      const update = (progress: number) => {
        const next = progress >= 0.49
        if (current === next) return
        current = next
        memories.inert = next
        station.inert = !next
        select(next)
      }
      const timeline = gsap.timeline({
        defaults: { ease: 'none' },
        scrollTrigger: {
          trigger: root,
          start: 'top top',
          end: () => '+=' + stage.offsetHeight,
          scrub: true,
          invalidateOnRefresh: true,
          onUpdate: ({ progress }) => update(progress),
          onRefresh: ({ progress }) => update(progress),
        },
      })
      timeline
        .to('[data-invitation]', { opacity: 0, yPercent: -20, duration: 0.29 }, 0.04)
        .to('[data-down]', { opacity: 0, y: 13, duration: 0.14 }, 0)
        .to(
          '[data-memory]',
          {
            x: (_, el: HTMLElement) => (stage.clientWidth - el.offsetWidth) / 2 - el.offsetLeft,
            y: (_, el: HTMLElement) => (stage.clientHeight - el.offsetHeight) / 2 - el.offsetTop,
            scale: 0.04,
            rotation: (i) => (i % 2 ? 13 : -12),
            opacity: 0,
            duration: 0.51,
            stagger: 0.009,
            ease: 'power1.in',
          },
          0,
        )
        .fromTo(station, { opacity: 0 }, { opacity: 1, duration: 0.49 }, 0.18)
        .from('[data-fells]', { yPercent: 18, scale: 1.12, duration: 0.61 }, 0.24)
        .from('[data-village]', { yPercent: 44, duration: 0.64, ease: 'power1.out' }, 0.28)
        .from('[data-greeting]', { y: 36, opacity: 0, duration: 0.33 }, 0.45)
        .from('[data-stops]', { y: 28, opacity: 0, duration: 0.28 }, 0.72)
      update(timeline.scrollTrigger!.progress)
      return () => {
        delete root.dataset.enhanced
        station.inert = memories.inert = false
      }
    },
    root,
  )
  return () => media.revert()
}
