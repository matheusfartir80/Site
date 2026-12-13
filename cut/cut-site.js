// A mesma preferência de idioma vale para a apresentação e as páginas de apoio.
(() => {
  'use strict'
  const config = window.CUT_CONFIG
  const links = Array.from(document.links)
    .filter(a => a.matches('a[href$="index.html"]'))
    .filter(a => document.body.dataset.page !== 'home' || a.getAttribute('href') !== '../index.html')

  window.addEventListener('cut:i18n-applied', ({detail}) => {
    const {lang} = detail
    const amount = Number(config.PRECO_VALOR ?? 19)
    const price = new Intl.NumberFormat(lang, {
      style: 'currency', currency: config.MOEDA || 'USD',
      minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2
    }).format(amount)
    document.querySelectorAll('[data-price]').forEach(tag => { tag.textContent = price })

    // Arquivos abertos pelo disco podem não compartilhar localStorage.
    if (location.protocol === 'file:') {
      for (const link of links) {
        const url = new URL(link.href)
        url.searchParams.set('lang', lang)
        link.href = url.href
      }
    }
    const current = new URL(location.href)
    if (current.searchParams.has('lang') && current.searchParams.get('lang') !== lang) {
      current.searchParams.set('lang', lang)
      try { history.replaceState(history.state, '', current) } catch { /* Navegação local privada */ }
    }
  })
})()
