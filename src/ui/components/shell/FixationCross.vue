<script setup lang="ts">
defineProps<{ state: 'visible' | 'dimmed' | 'hidden'; size: number }>()
</script>

<template>
  <div
    class="cross"
    :class="`cross--${state}`"
    :style="{ fontSize: `${size}px` }"
    aria-hidden="true"
  >
    <span class="cross__h"></span>
    <span class="cross__v"></span>
  </div>
</template>

<style scoped>
.cross {
  position: absolute;
  top: 50%;
  left: 50%;
  z-index: 2;
  width: 0.7em;
  height: 0.7em;
  transform: translate(-50%, -50%);
  pointer-events: none;
  transition: opacity 0.15s ease;
}

.cross__h,
.cross__v {
  position: absolute;
  background: #2c2c2c;
  border-radius: 1px;
  box-shadow: 0 0 0 1px rgba(200, 200, 200, 0.8);
}

.cross__h {
  top: 50%;
  left: 50%;
  width: 0.44em;
  height: 0.055em;
  transform: translate(-50%, -50%);
}

.cross__v {
  top: 50%;
  left: 50%;
  width: 0.055em;
  height: 0.44em;
  transform: translate(-50%, -50%);
}

.cross--dimmed {
  opacity: 0.22;
}

.cross--hidden {
  opacity: 0;
  visibility: hidden;
}
</style>

