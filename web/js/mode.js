// Where the data lives. The page says so explicitly: index.html ships as
// "local" (everything stays in this browser) and the Go server rewrites it to
// "server" when it serves the app. It is never guessed from a failed request,
// so a server that is merely down can't be mistaken for "no server".
export const LOCAL = document.querySelector('meta[name="habits-mode"]')?.content === 'local';

export const standalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
export const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
