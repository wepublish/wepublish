const CONCEPTS: [words: string, terms: string][] = [
  ['artikel beitrag beitrage article story stories post', 'article'],
  ['seite seiten page', 'page'],
  [
    'autor autorin autoren auteur author writer journalist redaktor byline',
    'author',
  ],
  [
    'schlagwort schlagworter stichwort kategorie rubrik ressort theme thema themen dossier tag tags mot categorie category topic',
    'tag',
  ],
  ['kommentar leserbrief commentaire comment', 'comment'],
  ['veranstaltung anlass agenda termin evenement event konzert', 'event'],
  ['umfrage abstimmung sondage poll vote', 'poll'],
  ['bild bilder foto photo image picture', 'image'],
  [
    'benutzer nutzer leser kunde kunden kundin konto person personen utilisateur lecteur client compte reader customer account user member mitglied membre',
    'user',
  ],
  [
    'abo abos abonnement abonnent abonnentin abonne subscription subscriber membership mitgliedschaft mitglied member adhesion',
    'subscription subscriber',
  ],
  [
    'kundigung gekundigt abgang abgange churn cancellation cancel canceled cancelled kundigen resiliation desabonnement lost',
    'deactivation cancel',
  ],
  [
    'neuabo neuabos zugang zugange wachstum growth acquisition',
    'newsubscriber',
  ],
  ['verlangerung erneuerung verlangern renewal renew renouvellement', 'renew'],
  [
    'umsatz einnahmen ertrag erlos verdient revenue income sales turnover earnings mrr chiffre recettes revenu',
    'revenue',
  ],
  ['rechnung rechnungen facture invoice bill mahnung', 'invoice'],
  [
    'zahlung bezahlt bezahlung zahlungsart paiement payment paid pay',
    'payment',
  ],
  [
    'abotyp abotypen aboplan aboplane angebot angebote tarif preis preise price pricing formule prix plan plans',
    'memberplan',
  ],
  [
    'statistik statistiken stats statistics statistic kennzahl kennzahlen kpi kpis zahlen analytics analyse auswertung dashboard statistique metric metrics figures anzahl',
    'stats summary revenue',
  ],
  [
    'beliebt beliebte beliebteste most meist meistgelesen meistgelesene popular trending trend populaire top gelesen views aufrufe traffic',
    'trending',
  ],
  ['newsletter kampagne campaign infolettre mailchimp', 'newsletter mailchimp'],
  ['mail mails email brief briefe lettre letter nachricht message', 'mail'],
  ['einstellung einstellungen parametre reglage setting config', 'setting'],
  [
    'design aussehen farbe farben hauptfarbe primarfarbe hintergrundfarbe akzentfarbe markenfarbe schriftfarbe couleur couleurs color colour colors palette schrift schriften schriftart police font fonts typografie typography logo theme',
    'website peerprofile',
  ],
  [
    'tracking analytics google plausible umami matomo piwik tagmanager gtm',
    'website analytics',
  ],
  [
    'bounce rebond unzustellbar zustellbarkeit zustellung zugestellt',
    'evidence maillog',
  ],
  [
    'zustellkanal zustellvorschlag zustellvorschlage lieferung livraison delivery',
    'delivery',
  ],
  ['wepublish one onechannel', 'onechannel'],
  [
    'verbindung verbindungen connection connections connexion',
    'onechannel peer',
  ],
  ['captcha turnstile hcaptcha spamschutz challenge', 'challenge'],
  ['prolitteris litteris pixel zahlpixel zaehlpixel trackingpixel', 'articles'],
  [
    'druck druckausgabe druckerei exemplar exemplare auflage heft nachlieferung impression imprime imprimerie numero exemplaire print',
    'print',
  ],
  ['podcast horbeitrag folge episode', 'audio'],
  ['mediathek', 'audio video image'],
  [
    'briefpapier briefkopf fusszeile courrier postal letterhead',
    'letterlayout letter',
  ],
  ['ablauf ablaufe kommunikation flow workflow', 'flow'],
  ['banniere banner', 'banner'],
  [
    'rolle rollen recht rechte berechtigung berechtigungen droit droits permission role',
    'role permission',
  ],
  ['suche suchen volltext fulltext recherche search find', 'phrase search'],
  ['menu menue navigation', 'navigation'],
  [
    'rabatt rabattcode gutschein coupon remise discount voucher',
    'discount gift',
  ],
  ['geschenk geschenkabo cadeau gift', 'gift goodie'],
  ['pramie goodie prime', 'goodie'],
  ['spende spenden don donation crowdfunding', 'crowdfunding'],
  ['protokoll audit journal verlauf history', 'audit'],
  ['entwurf entwurfe draft brouillon', 'draft revision patch'],
  [
    'redigieren redigier lektorat lektorieren korrektorat gegenlesen proofread proofreading relecture relire assistent assistant fachassistent',
    'editorial',
  ],
  ['hausregel hausregeln regel regeln regle regles rule', 'rule'],
  ['vorlage vorlagen template modele', 'template'],
  ['bezahlschranke paywall', 'paywall'],
  [
    'veroffentlichen publizieren publier publish published live schalten',
    'publish',
  ],
  ['loschen entfernen supprimer delete remove', 'delete'],
  ['erstellen anlegen hinzufugen creer ajouter create add', 'create'],
  ['andern bearbeiten anpassen modifier edit change update', 'update patch'],
];

const FILLERS = new Set(
  `a about all alle aller alles als an and are au aux avec by combien count current das de den der des die do du ein eine einen einer es est et for from fur get gibt haben hat have how i ich im in is ist je jetzt kann la le les liste list lister m many me mes mir mit nach nous number of on or our par per pour pro quel quelle quels show sind sur the to un und une uns unsere unserer viele von was we welche welcher welches wer what when wie wieviele with wir zeig zeige zu zum zur`.split(
    ' '
  )
);

const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/ß/g, 'ss')
    .toLowerCase();

const singular = (word: string) =>
  word.length > 3 ? word.replace(/s$/, '') : word;

const LOOKUP = CONCEPTS.map(([words, terms]) => ({
  words: words.split(' '),
  terms: terms.split(' '),
}));

const isMeant = (word: string, known: string) =>
  word === known ||
  (known.length > 3 && word.startsWith(known)) ||
  (word.length > 3 && known.startsWith(word)) ||
  (known.length > 5 && word.endsWith(known)) ||
  (known === 'abo' && word.startsWith('abo'));

export type SearchWord = { word: string; terms: string[] };

export function searchWords(text: string): SearchWord[] {
  const words = [
    ...new Set(
      normalize(
        text
          .replace(/\bwe\W?publish\b/giu, 'wepublish')
          .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
      )
        .split(/[^\p{L}\p{N}]+/u)
        .filter(Boolean)
    ),
  ];
  const meant = words.filter(word => !FILLERS.has(word));

  return (meant.length ? meant : words).flatMap(word => {
    const exact = LOOKUP.filter(({ words }) => words.includes(word));

    if (exact.length) {
      return {
        word: singular(word),
        terms: [...new Set(exact.flatMap(({ terms }) => terms))],
      };
    }

    const parts = LOOKUP.filter(({ words }) =>
      words.some(known => isMeant(word, known))
    );

    return parts.length ?
        parts.map(({ terms }) => ({ word: singular(word), terms }))
      : { word: singular(word), terms: [] };
  });
}
