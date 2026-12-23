import scopeToForm from './scripts/scopeToForm.js'
import oldWebView from './scripts/oldWebView.js'

export default {
  plugins: [
    (await import('tailwindcss')).default,
    (await import('autoprefixer')).default,
    scopeToForm,
    oldWebView,
  ],
}
