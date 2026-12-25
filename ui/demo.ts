import type { Avance, Encargo, Peticiones } from '../logica/tipos';
import type { Puente } from './puente';

/** Un GitHub y un aparato inventados, para ver el Hub sin instalar nada (npm run demo). Al buscar otra vez salen cosas nuevas */
export function demo(movil: boolean): Puente {
  let miradas = 0, avanzar: (a: Avance) => void = () => {}, cortar = false;
  const instaladas: Record<string, string> = { elo: '0.1.55', download: movil ? '1.9.12' : '1.9.40', log: '0.2.7' };
  const pausa = (ms: number) => new Promise(si => setTimeout(si, ms));
  const v = (tag: string, ...n: string[]) => ({ tag_name: tag, assets: n.map((name, i) => ({ name, size: 60e6 + i * 9e6 + name.length * 1e6, digest: 'sha256:' + '0'.repeat(64), browser_download_url: 'https://github.com/bc-builds/atomic-demo/' + name })) });
  const repos = (): Record<string, unknown[]> => ({
    'atomic-convert': [v('v0.2.18', 'Atomic-Convert-Instalador-0.2.18.exe', 'Atomic-Convert-0.2.18-arm64-v8a.apk')],
    'atomic-download': [v('v1.9.17', 'atomic-download-1.9.17-arm64-v8a.apk'), v('pc-v1.9.46', 'Atomic-Download-Instalador-1.9.46.exe')],
    'atomic-elo': [v('v0.1.55', 'Atomic-Elo-Instalador-0.1.55.exe')],
    'atomic-french-descargas': [v('v0.1.44', 'Atomic-French-Instalador-0.1.44.exe', 'Atomic-French-0.1.44.apk'), v('voces')],
    'atomic-log': [miradas > 1 ? v('v0.2.9', 'Atomic-Log-Instalador-0.2.9.exe', 'Atomic-Log-0.2.9.apk') : v('v0.2.7', 'Atomic-Log-Instalador-0.2.7.exe', 'Atomic-Log-0.2.7.apk')],
    'atomic-player': [v('v0.1.20', 'Atomic-Player-Instalador-0.1.20.exe')],
    'atomic-send': [v('v0.2.8', 'Atomic-Send-0.2.8.exe')],
    'atomic-space': [v('v0.1.12', 'Atomic-Space-Instalador-0.1.12.exe', 'atomic-space-0.1.12.apk')],
    'atomic-sub': [v('v0.2.27', 'Atomic-Sub-Instalador-0.2.27.exe')],
    ...(miradas > 1 ? { 'atomic-mando': [v('v0.1.3', 'Atomic-Mando-Instalador-0.1.3.exe', 'Atomic-Mando-0.1.3.apk')] } : {}),
  });
  const hacer: { [K in keyof Peticiones]: (x: any) => Promise<Peticiones[K][1]> } = {
    estado: async () => ({ plataforma: movil ? 'android' : 'pc', version: '0.1.0', abis: movil ? ['arm64-v8a', 'armeabi-v7a'] : [], instaladas: { ...instaladas }, lista: '' }),
    async leer({ de, ruta }: { de: string; ruta: string }) {
      await pausa(300);
      if (location.hash.includes('sinred')) throw Error();
      if (de === 'crudo') return ruta.endsWith('.svg') ? { codigo: 200, texto: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path d="M12 24h40v16H12zM24 12h16v40H24z" fill="#ededed"/></svg>' }
        : { codigo: 200, texto: '<img src="ui/logo.svg" width="120">\n\n# Atomic Mando\n\nManeja el PC desde el móvil: ratón, teclado y volumen. Por la wifi, sin cuentas.' };
      if (ruta.startsWith('users/')) { miradas++; return { codigo: 200, texto: JSON.stringify(Object.keys(repos()).map(name => ({ name, pushed_at: new Date().toISOString(), default_branch: 'main' }))) }; }
      return { codigo: 200, texto: JSON.stringify(repos()[ruta.split('/')[2]]) };
    },
    async instalar(x: Encargo) {
      cortar = false;
      for (let i = 0; i <= 20; i++) { if (cortar) throw Error('Cancelada.'); avanzar({ id: x.id, fase: 'bajar', hecho: x.bytes * i / 20, total: x.bytes }); await pausa(90); }
      avanzar({ id: x.id, fase: movil ? 'confirmar' : 'instalar', hecho: x.bytes, total: x.bytes });
      await pausa(1200);
      instaladas[x.id] = x.version;
      return null;
    },
    cancelar: async () => { cortar = true; return null; },
    abrir: async () => null, preparar: async () => null, actualizar: async () => null,
  };
  return { pedir: ((q: keyof Peticiones, x: unknown) => hacer[q](x)) as Puente['pedir'], alAvanzar: f => { avanzar = f; }, alCambiar: () => {} };
}
