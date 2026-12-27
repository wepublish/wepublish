import { resolveRedirect } from './redirects';

const article = 'hier-wird-rodrigo-abols-mehr-gebraucht-als-in-der-nhl';

describe('resolveRedirect', () => {
  it.each([
    ['/profile/subscription', '', '/profile'],
    ['/profile/subscription', '?foo=bar', '/profile?foo=bar'],
    ['/profile/dashboard', '?jwt=abc', '/login?jwt=abc'],
    ['/profile/dashboard', '?jwt=abc&x=1', '/login?jwt=abc&x=1'],
    ['/profile/dashboard', '', '/profile'],
    ['/profile/dashboard', '?jwt=', '/profile?jwt='],
    ['/profile/dashboard', '?x=1', '/profile?x=1'],
    [`/a/123/${article}`, '', `/a/${article}`],
    [
      `/a/01a2609a-5fc2-7295-823d-18a092c5c096/${article}`,
      '?x=1',
      `/a/${article}?x=1`,
    ],
    ['/a/x/y/z', '', '/a/z'],
    ['/A/123/foo', '', '/a/foo'],
    ['/a/123/m%C3%BCnchen', '', '/a/m%C3%BCnchen'],
    ['/p/stadtrat-brief', '', '/stadtrat-brief'],
    ['/p/stadtrat-brief', '?x=1', '/stadtrat-brief?x=1'],
    ['/l/etikette', '', '/unsere-etikette'],
    ['/article/foo', '', '/a/foo'],
    ['/page/stadtrat-brief', '', '/stadtrat-brief'],
    ['/l/auftakt', '', '/a/geld-und-geist-one'],
    ['/l/burgerbesitz', '', '/a/geld-und-geist-two'],
    ['/l/muehlheim', '', '/a/interview-barbara-muehlheim-burgergemeinde-bern'],
    ['/l/burgerfinanzen', '', '/a/gute-rendite-wenig-klimaschutz'],
    ['/l/burgerpolitik', '', '/a/burgergemeinde-in-der-politik'],
    ['/l/kulturburger', '', '/a/kulturburger'],
    [
      '/l/burgerwald',
      '',
      '/a/wald-burgergemeinde-bern-holz-klima-wandel-biodiversitaet-wirtschaft',
    ],
    ['/l/zuenfte', '', '/a/zuenfte'],
    ['/l/einburgern', '', '/a/einburgern-burgergemeinde'],
    ['/l/burgerzukunft', '', '/a/vorschlaege-zukunft-burgergemeinde-bern'],
    [
      '/l/liechti',
      '',
      '/a/portraet-schauspieler-manfred-liechti-spielt-kneubuehl',
    ],
    ['/l/kmu', '', '/a/kleiner-machtloser-unternehmer'],
    ['/l/keramik', '', '/a/portraetkolumne-eva-vogelsang'],
    ['/l/nachtleben', '', '/a/nachtleben'],
    ['/l/vercetti', '', '/a/interview-geld-tommy-vercetti'],
    [
      '/l/lebenshof',
      '',
      '/a/burrens-wollen-nicht-mehr-metzgen-lebenshof-liebewil-koeniz',
    ],
    ['/l/downtown', '', '/a/harrys-home-ostermundigen'],
    ['/l/lehrplan', '', '/a/aufklarungsunterricht'],
    [
      '/l/1000grad',
      '',
      '/a/ziegelei-rapperswil-ist-auf-russisches-gas-angewiesen',
    ],
    ['/l/ruecken', '', '/a/fragen-aus-dem-bern-movement-lab'],
    ['/l/klima', '', '/a/kultur-und-klima'],
    ['/l/kulturklima', '', '/a/kultur-und-klima'],
    ['/l/klimakultur', '', '/a/kultur-und-klima'],
    ['/l/prixgaranti', '', '/a/phanomen-prix-garanti'],
    ['/abo', '', '/mitmachen'],
    ['/abo', '?memberPlanBySlug=x', '/mitmachen?memberPlanBySlug=x'],
    ['/politik', '', '/a/tag/politik'],
    ['/Politik', '', '/a/tag/politik'],
    ['/gesellschaft', '', '/a/tag/gesellschaft'],
    ['/kolumnen', '', '/a/tag/kolumnen'],
    ['/hauptstadt-brief', '', '/a/tag/hauptstadt-brief'],
    ['/a-stadtrat-brief', '', '/a/tag/stadtrat-brief'],
    ['/breitsch_spezial', '', '/a/tag/breitsch_spezial'],
    ['/zukunftsangst', '', '/a/tag/zukunftsangst'],
    ['/durch_das_berner_bauernjahr', '', '/a/tag/durch_das_berner_bauernjahr'],
    ['/ostermundigen-spezial', '', '/a/tag/ostermundigen-spezial'],
    ['/Stadtlandwirtschaft', '', '/a/tag/Stadtlandwirtschaft'],
    ['/stadtlandwirtschaft', '', '/a/tag/Stadtlandwirtschaft'],
    ['/verkehrswende', '', '/a/tag/verkehrswende'],
    ['/zollikofen_spezial', '', '/a/tag/zollikofen_spezial'],
    ['/muri_spezial', '', '/a/tag/muri_spezial'],
    ['/geld', '', '/a/tag/geld'],
    ['/bern_west_spezial', '', '/a/tag/bern_west_spezial'],
    ['/inklusion', '', '/a/tag/inklusion'],
    ['/altstadt_spezial', '', '/a/tag/altstadt_spezial'],
    ['/wabern_spezial', '', '/a/tag/wabern_spezial'],
    ['/wahlen_2023', '', '/a/tag/wahlen_2023'],
    ['/bernapark_stettlen', '', '/a/tag/bernapark_stettlen'],
    ['/uni_bern_spezial', '', '/a/tag/uni_bern_spezial'],
    ['/kehrsatz_spezial', '', '/a/tag/kehrsatz_spezial'],
    ['/sommer-serie', '', '/a/tag/sommer-serie'],
    ['/unsichtbare_arbeit', '', '/a/tag/unsichtbare_arbeit'],
    ['/wahlen_2024', '', '/a/tag/wahlen_2024'],
    ['/europaplatz_spezial', '', '/a/tag/europaplatz_spezial'],
    ['/ittigen_spezial', '', '/a/tag/ittigen_spezial'],
  ])('sends %s%s to %s with a 308', (pathname, search, location) => {
    expect(resolveRedirect(pathname, search)).toEqual({
      location,
      status: 308,
    });
  });

  // Next's own canonicalisation, before any next.config.js rule.
  it.each([
    ['/a/', '', '/a'],
    ['/a/tag/politik/', '', '/a/tag/politik'],
    ['/author/', '?page=2', '/author?page=2'],
    ['/abo/', '', '/abo'],
    ['//politik', '', '/politik'],
    ['/a//slug', '', '/a/slug'],
  ])('drops the extra slashes of %s%s', (pathname, search, location) => {
    expect(resolveRedirect(pathname, search)).toEqual({
      location,
      status: 308,
    });
  });

  it.each([
    '/',
    `/a/${article}`,
    '/a/tag/politik',
    '/a/tag/kultur',
    '/a/id/01a2609a-5fc2-7295-823d-18a092c5c096',
    '/a/idee/foo',
    '/a/tagx/foo',
    '/archive/ausgang-in-bern-261202',
    '/ausgang-in-bern',
    '/p',
    '/p/a/b',
    '/l/unknown',
    '/l/etikette/foo',
    '/article',
    '/politik/foo',
    '/profile',
    '/profile/subscription/abc',
    '/profile/dashboard/foo',
    '/mitmachen',
    '/unsere-etikette',
    // Next compared the percent-encoded path, which these sources never matched.
    '/fachkr%C3%A4ftemangel',
    '/k%C3%B6niz_spezial',
    '/%C2%ABhauptstadt%C2%BB_auf_der_B%C3%BChne',
  ])('leaves %s alone', pathname => {
    expect(resolveRedirect(pathname, '')).toBeNull();
  });
});
