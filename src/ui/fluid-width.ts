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

        const target = width + inset(root)
        if (!visible) {
            visible = true
            lastWidth = null
            apply(target, false)
            return
        }
        if (!forceSnap && lastWidth !== null && Math.abs(target - lastWidth) < 0.05) return
        apply(target, armed && !forceSnap)
    }

    onMounted(() => {
        measure()
        if (typeof ResizeObserver !== 'undefined' && sizer.value) {
            observer = new ResizeObserver(() => measure())
            observer.observe(sizer.value)
        }
        resizeHandler = () => measure(true)
        window.addEventListener('resize', resizeHandler)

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
        if (armFrame !== 0) window.cancelAnimationFrame(armFrame)
        armFrame = 0
    })

    return { measure: () => measure() }
}
