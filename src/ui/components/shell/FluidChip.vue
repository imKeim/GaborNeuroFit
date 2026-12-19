<script setup lang="ts">
import { ref } from 'vue'
import { useFluidWidth } from '../../fluid-width'

/**
 * A score chip whose outer width follows its real content. The inner sizer is
 * measured by ResizeObserver; the `.badge` stylesheet transitions the width, so
 * neighbours glide while the pill grows and shrinks without fixed reservations.
 */
const host = ref<HTMLElement | null>(null)
const sizer = ref<HTMLElement | null>(null)
useFluidWidth(host, sizer)
</script>

<template>
  <span ref="host" class="badge">
    <span ref="sizer" class="badge__content"><slot /></span>
  </span>
</template>
