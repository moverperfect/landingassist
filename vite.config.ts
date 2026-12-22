// PROTOTYPE (throwaway, never merge): API keys come from a file outside the repo.
import { homedir } from 'node:os'
import { defineConfig } from 'vite'

export default defineConfig({ envDir: `${homedir()}/.config/landingassist`, envPrefix: 'VITE_', server: { host: '0.0.0.0', port: 5175, strictPort: true } })
