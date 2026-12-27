type Redirect = { location: string; status: 308 };

type Rule = [pattern: RegExp, destination: string, requiredQuery?: string];

// Next matched next.config.js sources case-insensitively.
const exact = (path: string) =>
  new RegExp(`^${path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');

const PRINT_LINKS: Record<string, string> = {
  auftakt: 'geld-und-geist-one',
  burgerbesitz: 'geld-und-geist-two',
  muehlheim: 'interview-barbara-muehlheim-burgergemeinde-bern',
  burgerfinanzen: 'gute-rendite-wenig-klimaschutz',
  burgerpolitik: 'burgergemeinde-in-der-politik',
  kulturburger: 'kulturburger',
  burgerwald:
    'wald-burgergemeinde-bern-holz-klima-wandel-biodiversitaet-wirtschaft',
  zuenfte: 'zuenfte',
  einburgern: 'einburgern-burgergemeinde',
  burgerzukunft: 'vorschlaege-zukunft-burgergemeinde-bern',
  liechti: 'portraet-schauspieler-manfred-liechti-spielt-kneubuehl',
  kmu: 'kleiner-machtloser-unternehmer',
  keramik: 'portraetkolumne-eva-vogelsang',
  nachtleben: 'nachtleben',
  vercetti: 'interview-geld-tommy-vercetti',
  lebenshof: 'burrens-wollen-nicht-mehr-metzgen-lebenshof-liebewil-koeniz',
  downtown: 'harrys-home-ostermundigen',
  lehrplan: 'aufklarungsunterricht',
  '1000grad': 'ziegelei-rapperswil-ist-auf-russisches-gas-angewiesen',
  ruecken: 'fragen-aus-dem-bern-movement-lab',
  klima: 'kultur-und-klima',
  kulturklima: 'kultur-und-klima',
  klimakultur: 'kultur-und-klima',
  prixgaranti: 'phanomen-prix-garanti',
};

// The non-ASCII sources never matched the percent-encoded path Next saw, so they stay dead.
const TAG_PAGES = [
  'politik',
  'gesellschaft',
  'kolumnen',
  'hauptstadt-brief',
  'breitsch_spezial',
  'zukunftsangst',
  'durch_das_berner_bauernjahr',
  'ostermundigen-spezial',
  'Stadtlandwirtschaft',
  'verkehrswende',
  'zollikofen_spezial',
  'fachkräftemangel',
  'muri_spezial',
  'geld',
  'bern_west_spezial',
  'inklusion',
  'altstadt_spezial',
  'wabern_spezial',
  'wahlen_2023',
  'bernapark_stettlen',
  'uni_bern_spezial',
  'kehrsatz_spezial',
  'sommer-serie',
  'unsichtbare_arbeit',
  '«hauptstadt»_auf_der_Bühne',
  'wahlen_2024',
  'europaplatz_spezial',
  'köniz_spezial',
  'ittigen_spezial',
];

// next.config.js#redirects(), in its order; every rule there was permanent.
const RULES: Rule[] = [
  [exact('/profile/subscription'), '/profile'],
  [exact('/profile/dashboard'), '/login', 'jwt'],
  [exact('/profile/dashboard'), '/profile'],
  [/^\/a\/((?!tag|id).*)\/([^/]+)$/i, '/a/$2'],
  [/^\/p\/([^/]+)$/i, '/$1'],
  [exact('/l/etikette'), '/unsere-etikette'],
  [/^\/article\/([^/]+)$/i, '/a/$1'],
  [/^\/page\/([^/]+)$/i, '/$1'],
  ...Object.entries(PRINT_LINKS).map(([link, slug]): Rule => [
    exact(`/l/${link}`),
    `/a/${slug}`,
  ]),
  [exact('/abo'), '/mitmachen'],
  [exact('/a-stadtrat-brief'), '/a/tag/stadtrat-brief'],
  ...TAG_PAGES.map((tag): Rule => [exact(`/${tag}`), `/a/tag/${tag}`]),
];

export const resolveRedirect = (
  pathname: string,
  search: string
): Redirect | null => {
  const canonical = pathname.replace(/\/{2,}/g, '/').replace(/(.)\/$/, '$1');

  if (canonical !== pathname) {
    return { location: canonical + search, status: 308 };
  }

  const query = new URLSearchParams(search);

  for (const [pattern, destination, requiredQuery] of RULES) {
    if (
      pattern.test(pathname) &&
      (!requiredQuery || query.get(requiredQuery))
    ) {
      return {
        location: pathname.replace(pattern, destination) + search,
        status: 308,
      };
    }
  }

  return null;
};
