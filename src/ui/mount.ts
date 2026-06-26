import { createApp, type Component } from 'vue'

export interface ShadowMount {
  host: HTMLDivElement
  shadow: ShadowRoot
  unmount: () => void
}

/**
 * 把 Vue 组件挂载到独立的 Shadow DOM 中，并将样式注入 shadow root 以隔离页面样式。
 * @param component 待挂载的 Vue 组件。
 * @param styleEl 由 `?style` 导入得到的样式元素，会被克隆进 shadow root。
 * @param props 传给组件的 props，默认空对象。
 * @returns 宿主元素、shadow root 及卸载函数。
 */
export function mountInShadow(
  component: Component,
  styleEl: HTMLStyleElement,
  props: Record<string, unknown> = {},
): ShadowMount {
  const host = document.createElement('div')
  const shadow = host.attachShadow({ mode: 'open' })
  shadow.appendChild(styleEl.cloneNode(true))
  const mountPoint = document.createElement('div')
  shadow.appendChild(mountPoint)
  document.body.appendChild(host)

  const app = createApp(component, props)
  app.mount(mountPoint)

  return {
    host,
    shadow,
    unmount: () => {
      app.unmount()
      host.remove()
    },
  }
}
