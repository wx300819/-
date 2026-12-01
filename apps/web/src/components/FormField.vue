<script setup lang="ts">
import { computed, useId } from 'vue';

const props = withDefaults(
  defineProps<{
    label: string;
    modelValue: string;
    type?: 'text' | 'password' | 'email' | 'tel' | 'number';
    placeholder?: string;
    autocomplete?: string;
    error?: string;
    hint?: string;
    maxlength?: number;
    inputmode?: 'text' | 'numeric' | 'tel' | 'email' | 'decimal';
    required?: boolean;
    disabled?: boolean;
  }>(),
  { type: 'text', placeholder: '', autocomplete: 'off', error: '', hint: '', required: false, disabled: false },
);

const emit = defineEmits<{ 'update:modelValue': [value: string] }>();

const id = useId();
const describedBy = computed(() => (props.error ? `${id}-error` : props.hint ? `${id}-hint` : undefined));

function onInput(event: Event): void {
  emit('update:modelValue', (event.target as HTMLInputElement).value);
}
</script>

<template>
  <div class="field" :class="{ 'has-error': !!error }">
    <label class="field__label" :for="id">
      {{ label }}
      <span v-if="required" class="field__required" aria-hidden="true">*</span>
    </label>
    <input
      :id="id"
      class="field__input"
      :type="type"
      :value="modelValue"
      :placeholder="placeholder"
      :autocomplete="autocomplete"
      :maxlength="maxlength"
      :inputmode="inputmode"
      :disabled="disabled"
      :aria-invalid="error ? 'true' : 'false'"
      :aria-describedby="describedBy"
      @input="onInput"
    />
    <p v-if="error" :id="`${id}-error`" class="field__error">{{ error }}</p>
    <p v-else-if="hint" :id="`${id}-hint`" class="field__hint">{{ hint }}</p>
  </div>
</template>

<style scoped>
.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.field__label {
  font-size: 13px;
  font-weight: 600;
  color: var(--c-text-2);
}

.field__required {
  color: var(--c-danger);
  margin-left: 2px;
}

.field__input {
  height: 46px;
  padding: 0 14px;
  border-radius: 12px;
  border: 1px solid var(--c-border);
  background: #fff;
  font-size: 16px; /* 16px 以下 iOS Safari 会自动放大页面 */
  color: var(--c-text);
  outline: none;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.field__input:focus {
  border-color: var(--c-primary);
  box-shadow: 0 0 0 3px var(--c-primary-soft);
}

.field.has-error .field__input {
  border-color: var(--c-danger);
  box-shadow: 0 0 0 3px rgba(220, 38, 38, 0.1);
}

.field__error {
  margin: 0;
  font-size: 12px;
  color: var(--c-danger);
}

.field__hint {
  margin: 0;
  font-size: 12px;
  color: var(--c-text-muted);
}
</style>
