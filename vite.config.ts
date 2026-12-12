import { defineConfig, Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// Which build this is: the commit, from the deploy (APP_VERSION build arg),
// or the moment of building when there is none. Baked into the bundle and
// written beside it as version.json, so an open page can tell that a newer
// one has been deployed under it.
const APP_VERSION = process.env.APP_VERSION || new Date().toISOString()

function versionFile(): Plugin {
    return {
        name: 'deck-version-file',
        apply: 'build',
        generateBundle() {
            this.emitFile({
                type: 'asset',
                fileName: 'version.json',
                source: JSON.stringify({ version: APP_VERSION }),
            })
        },
    }
}

export default defineConfig({
    plugins: [react(), versionFile()],
    define: {
        // Това заменя всяко извикване на 'global' с 'window'
        global: 'window',
        __APP_VERSION__: JSON.stringify(APP_VERSION),
    },
    server: {
        // Pinned: the backend's dev profile allows exactly http://localhost:3000
        // for the WebSocket handshake, so another port breaks the socket.
        port: 3000,
    },
})