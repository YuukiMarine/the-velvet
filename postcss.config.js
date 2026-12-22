import scopeToForm from './scripts/scopeToForm.js'

export default {
  plugins: [
    (await import('tailwindcss')).default,
    (await import('autoprefixer')).default,
    scopeToForm,
  ],
}
