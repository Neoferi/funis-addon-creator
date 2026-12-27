/** Prepara el idioma y después carga la aplicación. */
const lang = window.funis.lang;
document.documentElement.lang = { zh: 'zh-Hans', pt: 'pt-BR' }[lang] ?? lang;
const load = (src) => new Promise((done) => { const s = document.createElement('script'); s.src = src; s.onload = s.onerror = done; document.head.append(s); });
await Promise.all([lang !== 'es' && load(`./i18n/${lang}.js`), lang !== 'en' && load(`./i18n/monaco-${lang}.js`)]);
await import('./app.js');
