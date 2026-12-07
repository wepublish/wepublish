import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GintoEntryNode, GintoRatingNode } from './ginto-legacy';

export const GINTO_DEFAULT_API_URL = 'https://api.ginto.guide/graphql';

const REQUEST_TIMEOUT_MS = 15_000;

const ENTRY_FIELDS = `
  entryId
  name
  position {
    street
    housenumber
    postcode
    city
  }
  accessibilityInfo {
    defaultRatings {
      key
    }
  }
  publication {
    linkUrl
  }
`;

const ENTRY_QUERY = `
  query Entry($entryId: String) {
    entry(entryId: $entryId) {
      ${ENTRY_FIELDS}
    }
  }
`;

const SEARCH_QUERY = `
  query Search($query: String, $first: Int) {
    entriesBySearch(query: $query, first: $first) {
      nodes {
        ${ENTRY_FIELDS}
      }
    }
  }
`;

const RATINGS_QUERY = `
  query AvailableDefaultRatings {
    availableDefaultRatings {
      key
      iconUrl
      descriptionDE: description(locale: DE)
      descriptionFR: description(locale: FR)
      descriptionIT: description(locale: IT)
      descriptionEN: description(locale: EN)
    }
  }
`;

@Injectable()
export class GintoClient {
  constructor(private config: ConfigService) {}

  isConfigured() {
    return !!this.config.get<string>('GINTO_API_KEY');
  }

  async fetchEntry(entryId: string) {
    const data = await this.query<{ entry: GintoEntryNode | null }>(
      ENTRY_QUERY,
      { entryId }
    );

    return data.entry ?? null;
  }

  async searchEntries(query: string, first: number) {
    const data = await this.query<{
      entriesBySearch: { nodes: GintoEntryNode[] } | null;
    }>(SEARCH_QUERY, { query, first });

    return data.entriesBySearch?.nodes ?? [];
  }

  async fetchRatings() {
    const data = await this.query<{
      availableDefaultRatings: GintoRatingNode[] | null;
    }>(RATINGS_QUERY);

    return data.availableDefaultRatings ?? [];
  }

  private async query<T>(
    query: string,
    variables: Record<string, unknown> = {}
  ) {
    const apiKey = this.config.get<string>('GINTO_API_KEY');

    if (!apiKey) {
      throw new Error('Ginto is not configured, set GINTO_API_KEY.');
    }

    const response = await fetch(
      this.config.get<string>('GINTO_API_URL') || GINTO_DEFAULT_API_URL,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/graphql-response+json, application/json',
        },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      }
    );

    if (!response.ok) {
      throw new Error(`Ginto answered HTTP ${response.status}.`);
    }

    const payload = (await response.json()) as {
      data?: T;
      errors?: { message: string }[];
    };

    if (payload.errors?.length) {
      throw new Error(
        `Ginto answered with errors: ${payload.errors
          .map(({ message }) => message)
          .join('; ')}`
      );
    }

    if (!payload.data) {
      throw new Error('Ginto answered without data.');
    }

    return payload.data;
  }
}
