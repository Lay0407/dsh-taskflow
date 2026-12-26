window.__ModuleLoader__.load({
  id: '@layhwang/dsh-taskflow',
  factory: (require) => {
    const React = require('react')
    const PANEL_ID = 'taskflow'
    const NS = 'taskflow'
    // 与宿主同源挂载路径（DSH webServer 注册，经域名 / 远程访问同样可达）
    const PANEL_PATH = '/__taskflow/'
    // 桌面端自定义协议（dsh-app://）或同源路由不可用时的本机回退地址
    const FALLBACK_URL = 'http://127.0.0.1:13090/'
    const inject = ['slots', 'locale']

    function resolvePanelUrl() {
      try {
        const { protocol, origin } = window.location
        if (origin && origin !== 'null' && (protocol === 'http:' || protocol === 'https:' || protocol === 'dsh-app:')) {
          return origin + PANEL_PATH
        }
      } catch (error) {}
      return FALLBACK_URL
    }

    function TaskflowIcon() {
      return React.createElement('svg', {
        width: 16,
        height: 16,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.8,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
      },
        React.createElement('rect', { x: 3, y: 4, width: 18, height: 17, rx: 2 }),
        React.createElement('path', { d: 'M8 2v4M16 2v4M3 10h18' }),
        React.createElement('path', { d: 'm8 15 2 2 4-4' }),
      )
    }

    function TaskflowPage() {
      const [src, setSrc] = React.useState(resolvePanelUrl)
      const handleError = React.useCallback(() => {
        setSrc((current) => (current === FALLBACK_URL ? current : FALLBACK_URL))
      }, [])
      return React.createElement('iframe', {
        src,
        title: '待办清单',
        onError: handleError,
        style: { width: '100%', height: '100%', border: '0', display: 'block' },
      })
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, {
        zh: { panel: '待办' },
        en: { panel: 'Tasks' },
      }), 'dsh-taskflow: dictionaries')
      const t = ctx.locale.bind(NS)
      ctx.slots.inject('main', function* () {
        yield ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
        }, TaskflowPage)
      })
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: PANEL_ID,
        order: 20,
        label: () => t('panel'),
        locale: NS,
      }, TaskflowIcon))
    }

    return { name: 'dsh-taskflow-client', inject, apply }
  },
})
