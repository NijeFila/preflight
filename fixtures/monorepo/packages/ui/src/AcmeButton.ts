import { defineComponent, h } from 'vue'

export default defineComponent({
  name: 'AcmeButton',
  props: {
    label: { type: String, required: true },
  },
  setup(props) {
    return () => h('button', { class: 'acme-button', type: 'button' }, props.label)
  },
})
