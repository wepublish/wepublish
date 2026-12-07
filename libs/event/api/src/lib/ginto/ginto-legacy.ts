export const GINTO_RATING_LEGACY_IDS: Record<string, number> = {
  completely_wheelchair_accessible: 1,
  toilet_completely_wheelchair_accessible: 2,
  parking_completely_wheelchair_accessible: 3,
  inductive_hearing_aid_available: 5,
  sign_language_available: 6,
  partially_wheelchair_accessible: 8,
  toilet_partially_wheelchair_accessible: 9,
  parking_partially_wheelchair_accessible: 10,
  not_wheelchair_accessible: 15,
  toilet_not_wheelchair_accessible: 16,
  parking_not_wheelchair_accessible: 17,
};

export interface GintoEntryNode {
  entryId: string;
  name: string;
  position?: {
    street?: string | null;
    housenumber?: string | null;
    postcode?: string | null;
    city?: string | null;
  } | null;
  accessibilityInfo?: {
    defaultRatings?: { key: string }[] | null;
  } | null;
  publication?: { linkUrl?: string | null } | null;
}

export interface GintoRatingNode {
  key: string;
  iconUrl?: string | null;
  descriptionDE?: string | null;
  descriptionFR?: string | null;
  descriptionIT?: string | null;
  descriptionEN?: string | null;
}

export interface LegacyPictogram {
  Id: number;
  Name: string;
  NameFr: string;
  NameIt: string;
  NameEn: string;
  LinkToPictogram: string | null;
  LinkToPictogramSvg: string | null;
  PictogramFileName: string;
}

export interface GintoEntryData {
  entryId: string;
  name: string;
  address: string | null;
  zip: string | null;
  city: string | null;
  detailUrl: string | null;
  pictograms: LegacyPictogram[];
}

const fileNameOf = (url: string | null) => {
  if (!url) {
    return '';
  }

  try {
    return new URL(url).pathname.split('/').pop() ?? '';
  } catch {
    return '';
  }
};

export const toLegacyPictograms = (
  ratings: GintoRatingNode[]
): LegacyPictogram[] =>
  ratings.flatMap(rating => {
    const Id = GINTO_RATING_LEGACY_IDS[rating.key];

    if (Id == null) {
      return [];
    }

    const iconUrl = rating.iconUrl ?? null;
    const pictogram: LegacyPictogram = {
      Id,
      Name: rating.descriptionDE ?? '',
      NameFr: rating.descriptionFR ?? '',
      NameIt: rating.descriptionIT ?? '',
      NameEn: rating.descriptionEN ?? '',
      LinkToPictogram: iconUrl,
      LinkToPictogramSvg: iconUrl,
      PictogramFileName: fileNameOf(iconUrl),
    };

    return [pictogram];
  });

export const pictogramsFor = (ids: number[], catalogue: LegacyPictogram[]) =>
  catalogue.filter(({ Id }) => ids.includes(Id)).sort((a, b) => a.Id - b.Id);

export const toGintoEntry = (
  entry: GintoEntryNode,
  catalogue: LegacyPictogram[]
): GintoEntryData => {
  const position = entry.position;
  const legacyIds = (entry.accessibilityInfo?.defaultRatings ?? [])
    .map(({ key }) => GINTO_RATING_LEGACY_IDS[key])
    .filter((id): id is number => id != null);

  return {
    entryId: entry.entryId,
    name: entry.name,
    address:
      [position?.street, position?.housenumber].filter(Boolean).join(' ') ||
      null,
    zip: position?.postcode ?? null,
    city: position?.city ?? null,
    detailUrl: entry.publication?.linkUrl ?? null,
    pictograms: pictogramsFor(legacyIds, catalogue),
  };
};
