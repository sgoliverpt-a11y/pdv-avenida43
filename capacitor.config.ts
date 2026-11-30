import type { CapacitorConfig } from '@capacitor/cli'

// APK do PDV: abre o mesmo PDV do link (as atualizações continuam chegando pelo link,
// sem reinstalar) e acrescenta só a ponte nativa das impressoras (android/.../ImpressoraPlugin.java).
const config: CapacitorConfig = {
  appId: 'br.com.avenida43.pdv',
  appName: 'PDV Avenida 43',
  webDir: 'apk-www',
  server: {
    url: 'https://pdv-avenida43.vercel.app/pdv',
    // página mostrada se o PDV nunca abriu neste celular e está sem internet
    errorPath: 'sem-internet.html',
  },
  android: {
    backgroundColor: '#ffffff',
  },
}

export default config
