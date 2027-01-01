// Every user-facing string, one table per language; code asks for them by key with t().
// Proper nouns (Paper Plane, the planet names) stay out of the tables. Pure (no DOM).
// A translation must carry every English key: tests/strings.test.js fails otherwise.
export const STRINGS = {
  en: {
    'menu.fly': 'Fly',
    'menu.resume': 'Resume',
    'menu.quit': 'Quit',
    'menu.zen': 'Zen Mode',
    'menu.quality': 'Quality',
    'menu.language': 'Language',
    'menu.pitch': 'Up/Down',
    'menu.music': 'Music',
    'menu.sounds': 'Sounds',
    'menu.paused': 'Paused',
    'menu.options': 'Options',
    'menu.back': 'Back',
    'value.on': 'On',
    'value.off': 'Off',
    'value.normal': 'Normal',
    'value.inverted': 'Inverted',
    'quality.low': 'Low',
    'quality.medium': 'Medium',
    'quality.high': 'High',
    'time.label': 'Time',
    'time.noon': 'Noon',
    'time.sunset': 'Sunset',
    'time.night': 'Night',
    'time.10min': '10 Min',
    'time.30min': '30 Min',
    'time.fallback': 'Time: {s}s',
    'scene.picker': 'Scene',
    'scene.islands': 'Islands',
    'scene.candy': 'Candy Kingdom',
    'scene.space': 'Deep Space',
    'tilt.on': 'Tilt: on',
    'tilt.enable': 'Enable tilt',
    'tilt.denied': 'Tilt permission denied. Drag to steer.',
    'toast.recentred': 'Re-centred',
    'hint.stalled': 'Move the remote a little to keep steering',
    'hint.wake': 'Shake the remote to take off',
    'help.remote': 'Tilt the remote: roll to turn, tip up or down to climb or dive · Wheel: speed · OK: re-centre · Back: pause',
    'help.remoteStart': 'Centred: hold the remote like this to fly level',
    'help.mouse': 'Steer with the mouse or arrow keys · Scroll: speed · Esc: pause',
    'help.mouseStart': 'Steer with the mouse or the arrow keys',
    'help.tilt': 'Tilt to steer: roll to turn, tip up or down to climb or dive',
    'help.tiltStart': 'Tilt to fly — hold the phone comfortably',
    'help.dragTilt': 'Drag to steer · Enable tilt in the menu to fly by tilting',
    'help.dragTiltStart': 'Drag to steer the plane',
    'help.drag': 'Drag anywhere to steer the plane',
    'help.dragStart': 'Drag to steer the plane',
  },
  'pt-BR': {
    'menu.fly': 'Voar',
    'menu.resume': 'Continuar',
    'menu.quit': 'Sair',
    'menu.zen': 'Modo Zen',
    'menu.quality': 'Qualidade',
    'menu.language': 'Idioma',
    'menu.pitch': 'Cima/Baixo',
    'menu.music': 'Música',
    'menu.sounds': 'Sons',
    'menu.paused': 'Pausado',
    'menu.options': 'Opções',
    'menu.back': 'Voltar',
    'value.on': 'Ligado',
    'value.off': 'Desligado',
    'value.normal': 'Normal',
    'value.inverted': 'Invertido',
    'quality.low': 'Baixa',
    'quality.medium': 'Média',
    'quality.high': 'Alta',
    'time.label': 'Tempo',
    'time.noon': 'Meio-dia',
    'time.sunset': 'Pôr do sol',
    'time.night': 'Noite',
    'time.10min': '10 min',
    'time.30min': '30 min',
    'time.fallback': 'Tempo: {s}s',
    'scene.picker': 'Cenário',
    'scene.islands': 'Ilhas',
    'scene.candy': 'Reino dos Doces',
    'scene.space': 'Espaço Profundo',
    'tilt.on': 'Inclinação: ligada',
    'tilt.enable': 'Ativar inclinação',
    'tilt.denied': 'Permissão de inclinação negada. Arraste para pilotar.',
    'toast.recentred': 'Centralizado',
    'hint.stalled': 'Mova um pouco o controle para continuar pilotando',
    'hint.wake': 'Balance o controle para decolar',
    'help.remote': 'Incline o controle: role para girar, incline para cima ou baixo para subir ou mergulhar · Roda: velocidade · OK: centralizar · Voltar: pausar',
    'help.remoteStart': 'Centralizado: segure o controle assim para voar nivelado',
    'help.mouse': 'Use o mouse ou as setas · Rolar: velocidade · Esc: pausar',
    'help.mouseStart': 'Voe com o mouse ou as setas',
    'help.tilt': 'Incline para pilotar: role para girar, incline para subir ou mergulhar',
    'help.tiltStart': 'Incline para voar — segure o celular com conforto',
    'help.dragTilt': 'Arraste para pilotar · Ative a inclinação no menu para voar inclinando',
    'help.dragTiltStart': 'Arraste para pilotar o avião',
    'help.drag': 'Toque e arraste em qualquer lugar para pilotar',
    'help.dragStart': 'Arraste para pilotar o avião',
  },
};

// The supported language a tag asks for, matched on its primary subtag in any case (pt, pt-br → pt-BR).
function match(raw) {
  const primary = String(raw ?? '').toLowerCase().split(/[-_]/)[0];
  return Object.keys(STRINGS).find((lang) => lang.split('-')[0] === primary);
}

export const LANGUAGES = ['en', 'pt-BR'];

// Each language names itself in its own voice, the way menu language lists do.
export const languageName = (lang) => (lang === 'pt-BR' ? 'Português' : 'English');

// The first candidate naming a supported language, else English.
export function resolveLocale(...candidates) {
  for (const raw of candidates) {
    const lang = match(raw);
    if (lang) return lang;
  }
  return 'en';
}

export function t(lang, key, vars) {
  const text = STRINGS[resolveLocale(lang)][key] ?? STRINGS.en[key] ?? key;
  return vars ? text.replace(/\{(\w+)\}/g, (hole, name) => vars[name] ?? hole) : text;
}
