// PROTOTYPE (throwaway, never merge): the Esri key comes from a file outside the repo.
import { homedir } from 'node:os'
import { defineConfig } from 'vite'
export default defineConfig({ envDir: `${homedir()}/.config/landingassist`, server: { host: '0.0.0.0', port: 5176, strictPort: true } })
