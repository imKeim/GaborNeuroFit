<script setup lang="ts">
type RowValue = string | number | boolean

interface RowOption {
  value: RowValue
  label: string
}

defineProps<{
  label: string
  options: RowOption[]
  modelValue: RowValue
  setting: string
}>()

const emit = defineEmits<{ 'update:modelValue': [value: RowValue] }>()
</script>

<template>
  <div class="row">
    <span class="row__label">{{ label }}</span>
    <div class="row__pills">
      <button
        v-for="option in options"
        :key="String(option.value)"
        type="button"
        class="row__pill"
        :class="{ 'row__pill--active': option.value === modelValue }"
        :data-setting="setting"
        :data-value="String(option.value)"
        @click="emit('update:modelValue', option.value)"
      >{{ option.label }}</button>
    </div>
  </div>
</template>
