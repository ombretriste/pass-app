// Se carga en <head> antes de pintar. Está en un archivo aparte (y no dentro de index.html)
// porque la política de seguridad (CSP, en vercel.json) no permite scripts en línea.
// Aplica el modo claro u oscuro antes de pintar (evita un destello del tema equivocado).
// Sin Vercel Analytics, a diferencia de las demás apps: aquí no se carga nada que no sea imprescindible.
try {
  var d = JSON.parse(localStorage.getItem('passctrl:display') || '{}');
  var light = d.theme === 'light' || (d.theme !== 'dark' && matchMedia('(prefers-color-scheme: light)').matches);
  document.documentElement.dataset.theme = light ? 'light' : 'dark';
} catch (e) {}
