// NEXDEPT – Cloudflare Worker vor den statischen Dateien.
// nexdebt.andrerer.org (englische Schreibweise) leitet dauerhaft auf nexdept.andrerer.org weiter,
// damit es nur EINE Adresse gibt (Anmeldung und Daten im Browser hängen an der Adresse).
// Alles andere liefert die Dateien aus public/ aus.
const CANONICAL = 'nexdept.andrerer.org';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname.startsWith('nexdebt.')) {
      url.hostname = CANONICAL;
      url.protocol = 'https:';
      url.port = '';
      return Response.redirect(url.toString(), 301);
    }
    return env.ASSETS.fetch(request);
  },
};
