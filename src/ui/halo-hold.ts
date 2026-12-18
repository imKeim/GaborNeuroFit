import { ref } from 'vue'

/**
 * True while the primary Start trigger is held down. The Arena halo reads it so
 * a press-and-hold keeps the rotating ring alive even before the session starts.
 */
export const startHeld = ref(false)
