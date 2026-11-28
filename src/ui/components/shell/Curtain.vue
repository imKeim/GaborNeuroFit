<script setup lang="ts">
defineProps<{ active: boolean }>()
</script>

<template>
  <div class="curtain" :class="{ 'curtain--active': active }" aria-hidden="true"></div>
</template>

<style scoped>
.curtain {
  position: absolute;
  inset: 0;
  z-index: 3;
  background: #7f7f7f;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.25s cubic-bezier(0.25, 0.8, 0.25, 1);
}

.curtain--active {
  opacity: 1;
}
</style>
