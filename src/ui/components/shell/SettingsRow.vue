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

<style scoped>
.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 0;
  border-bottom: 1px solid rgba(255, 255, 255, 0.05);
}

.row__label {
  font-size: 12px;
  font-weight: 600;
  color: #d7deea;
}

.row__pills {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  justify-content: flex-end;
}

.row__pill {
  padding: 5px 10px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: #232c3d;
  color: #cbd5e1;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}

.row__pill--active {
  background: #2f4a75;
  border-color: #3b90ff;
  color: #ffffff;
}
</style>
