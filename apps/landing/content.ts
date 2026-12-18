type Material = {
  title: string
  text?: string
  image?: string
  alt?: string
  pdf?: string
}

export const content = {
  app: 'https://gruppe6bljai-production.up.railway.app/',
  demo: 'https://material-demo-production.up.railway.app/?praesentation=1',
  project: 'Basislehrjahr Mediamatik',
  headline: ['Scannen.', 'Ausleihen.', 'Loslegen.'],
  description: 'Von der Kamera bis zum Mikrofon. Finde freie Geräte und leihe sie direkt mit deinem Smartphone aus.',
  about: 'Die Materialausleihe verbindet Lernende und Büro im Basislehrjahr Mediamatik. Alle sehen, was verfügbar ist und wann ein Gerät für den nächsten Einsatz bereit sein muss.',
  features: [
    ['QR-Scanner', 'Scanne das Etikett am Gerät oder gib die Geräte-ID ein. So öffnest du direkt die passende Geräteseite.'],
    ['Ausleihe', 'Leihe freie Geräte aus und sieh unter «Meine Ausleihen», was du noch zurückbringen musst.'],
    ['Reservationen', 'Das Büro kann Geräte für einen bestimmten Zeitraum reservieren. Die App zeigt dir die nächste Rückgabefrist.'],
    ['Verwaltung', 'Admins pflegen den Gerätebestand, erstellen QR-Etiketten und kontrollieren die Rückgaben.']
  ],
  // Dateien unter apps/landing/public/medien/ ablegen. Leere Einträge bleiben unsichtbar.
  video: {
    file: '/medien/materialausleihe.mp4',
    poster: '/medien/kamera.webp',
    title: 'Vom Regal zum Dreh.',
    description: 'Scanne den QR-Code an der Canon EOS R6 und bestätige die Ausleihe auf deinem Smartphone. Schon kannst du loslegen.'
  },
  materials: [
    {
      title: 'Kamera leihen',
      image: '/medien/kamera-leihen.png',
      alt: 'Kamera leihen. Ohne Zettel. Eine Canon EOS R6 mit QR-Etikett.'
    },
    {
      title: 'Ausleihe und Rückgabe',
      image: '/medien/so-gehts.png',
      alt: 'App öffnen, QR-Code am Gerät scannen und «Jetzt ausleihen» antippen. Für die Rückgabe das Gerät erneut scannen.'
    }
  ] as Material[]
}
