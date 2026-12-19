/**
 * @file fluid-width.ts
 * @description Measures the natural width of a chip's content and writes it to a
 * CSS custom property on the chip, leaving the actual grow/shrink animation to CSS.
 * The measurement is driven by ResizeObserver, so font load, locale changes and
 * responsive padding updates all converge on the real layout width.
 */

import { onBeforeUnmount, onMounted, type Ref } from 'vue'

export interface FluidWidthOptions {
    /** CSS custom property written on the host element. */
    property?: string
    /** Horizontal chrome on the animated host that wraps the measured sizer. */
    inset?: (host: HTMLElement) => number
}

export function horizontalInset(host: HTMLElement): number {
    const style = getComputedStyle(host)
    const value = (name: string): number => Number.parseFloat(style.getPropertyValue(name)) || 0
    return (
        value('padding-left') +
        value('padding-right') +
        value('border-left-width') +
        value('border-right-width')
    )
}

/**
 * Keeps a host's width equal to `sizer + inset`. First paint, hidden panels,
 * resizes and the late webfont swap snap into place; changes to the live content
 * animate through the CSS transition on `width`.
 */
export function useFluidWidth(
    host: Ref<HTMLElement | null>,
    sizer: Ref<HTMLElement | null>,
    options: FluidWidthOptions = {}
): { measure: () => void } {
    const property = options.property ?? '--chip-width'
    const inset = options.inset ?? horizontalInset

    let observer: ResizeObserver | null = null
    let resizeHandler: (() => void) | null = null
    let armFrame = 0
    let armed = false
    let visible = false
    let lastWidth: number | null = null
    let lastViewportWidth = typeof window !== 'undefined' ? window.innerWidth : 0
    let lastViewportHeight = typeof window !== 'undefined' ? window.innerHeight : 0
    let snapUntil = 0
    let snapHandler: (() => void) | null = null

    const now = (): number =>
        typeof performance !== 'undefined' ? performance.now() : Date.now()

    function apply(width: number, animate: boolean): void {
        const root = host.value
        if (!root) return
        const value = `${width.toFixed(3)}px`
        if (!animate) {
            const previousTransition = root.style.transition
            root.style.transition = 'none'
            root.style.setProperty(property, value)
            // Flush the width while transitions are suppressed, then hand the host
            // back to the stylesheet transition for subsequent content changes.
            void root.offsetWidth
            root.style.transition = previousTransition
        } else {
            root.style.setProperty(property, value)
        }
        lastWidth = width
    }

    function measure(forceSnap = false): void {
        const root = host.value
        const inner = sizer.value
        if (!root || !inner) return

        const width = inner.getBoundingClientRect().width
        if (width <= 0) {
            visible = false
            return
        }

        const viewportChanged =
            typeof window !== 'undefined' &&
            (window.innerWidth !== lastViewportWidth || window.innerHeight !== lastViewportHeight)
        if (viewportChanged && typeof window !== 'undefined') {
            lastViewportWidth = window.innerWidth
            lastViewportHeight = window.innerHeight
            snapUntil = now() + 120
        }
        const target = width + inset(root)
        if (!visible) {
            visible = true
            lastWidth = null
            apply(target, false)
            return
        }
        if (!forceSnap && lastWidth !== null && Math.abs(target - lastWidth) < 0.05) return
        const snap = forceSnap || viewportChanged || now() <= snapUntil
        apply(target, armed && !snap)
    }

    onMounted(() => {
        measure()
        if (typeof ResizeObserver !== 'undefined' && sizer.value) {
            observer = new ResizeObserver(() => measure())
            observer.observe(sizer.value)
        }
        resizeHandler = () => {
            snapUntil = now() + 120
            measure(true)
        }
        window.addEventListener('resize', resizeHandler)
        snapHandler = () => {
            snapUntil = now() + 120
            measure(true)
        }
        window.addEventListener('gnf-fluid-snap', snapHandler)

        const arm = (): void => {
            armFrame = window.requestAnimationFrame(() => {
                armed = true
                armFrame = 0
            })
        }
        if (document.fonts?.ready) {
            void document.fonts.ready.then(arm, arm)
        } else {
            arm()
        }
    })

    onBeforeUnmount(() => {
        observer?.disconnect()
        observer = null
        if (resizeHandler) window.removeEventListener('resize', resizeHandler)
        resizeHandler = null
        if (snapHandler) window.removeEventListener('gnf-fluid-snap', snapHandler)
        snapHandler = null
        if (armFrame !== 0) window.cancelAnimationFrame(armFrame)
        armFrame = 0
    })

    return { measure: () => measure() }
}
