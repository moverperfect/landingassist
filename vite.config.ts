import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  // On Cloudflare, stop rather than deploy a site with no aerial photos
  const key = loadEnv(mode, process.cwd()).VITE_ESRI_KEY ?? ''
  if (process.env.WORKERS_CI !== undefined && key === '') {
    throw new Error('Set the build variable VITE_ESRI_KEY (Worker > Settings > Build): the map has no aerial photos without it.')
  }
  return { build: { rollupOptions: { input: ['index.html', 'terms.html'] } } }
})
