import { Injectable } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { NamespacedCache, NamespaceResets } from '@wepublish/kv-ttl-cache/api';
import { UpdateWebsiteSettingsInput } from './website-settings.model';
import { assertTheme } from './theme-guard';
import { assertFonts } from './font-guard';
import {
  SETTINGS_CACHE_TTL_SECONDS,
  WEBSITE_SETTINGS_CACHE_NAMESPACE,
} from '../settings-cache';

const cleanSearchParams = (params: string[] | null | undefined) =>
  params ?
    [...new Set(params.map(param => param.trim()).filter(Boolean))]
  : undefined;

@Injectable()
export class WebsiteSettingsService {
  constructor(
    private prisma: PrismaClient,
    private kv: NamespacedCache,
    private resets: NamespaceResets
  ) {}

  async getSettings() {
    return this.kv.getOrLoadNs(
      WEBSITE_SETTINGS_CACHE_NAMESPACE,
      'current',
      () => this.prisma.websiteSettings.findFirst({}),
      SETTINGS_CACHE_TTL_SECONDS
    );
  }

  async updateSettings(input: UpdateWebsiteSettingsInput) {
    if (input.theme != null) {
      assertTheme(input.theme);
    }

    const settings = await this.prisma.websiteSettings.findFirstOrThrow({});

    if (input.fonts != null) {
      assertFonts(input.fonts, settings.fonts);
    }

    const updated = await this.prisma.websiteSettings.update({
      where: {
        id: settings.id,
      },
      data: {
        // Analytics
        analyticsGAEnabled:
          input.analytics?.googleAnalytics.enabled ??
          settings.analyticsGAEnabled,
        analyticsGAId: input.analytics?.googleAnalytics.key,

        analyticsGTMEnabled:
          input.analytics?.googleTagManager.enabled ??
          settings.analyticsGTMEnabled,
        analyticsGTMId: input.analytics?.googleTagManager.key,

        analyticsPAEnabled:
          input.analytics?.plausible.enabled ?? settings.analyticsPAEnabled,
        analyticsPAId: input.analytics?.plausible.key,

        analyticsPiwikEnabled:
          input.analytics?.piwik.enabled ?? settings.analyticsPiwikEnabled,
        analyticsPiwikId: input.analytics?.piwik.key,

        analyticsUmamiEnabled:
          input.analytics?.umami.enabled ?? settings.analyticsUmamiEnabled,
        analyticsUmamiId: input.analytics?.umami.key,
        analyticsUmamiExcludedSearchParams: cleanSearchParams(
          input.analytics?.umami.excludedSearchParams
        ),

        // Ads
        adsSparkLoopEnabled:
          input.ads?.sparkLoop.enabled ?? settings.adsSparkLoopEnabled,
        adsSparkLoopId: input.ads?.sparkLoop.key,

        // Theme
        theme: input.theme as any,
        fonts: input.fonts as any,
      },
    });
    await this.resets.reset(WEBSITE_SETTINGS_CACHE_NAMESPACE);

    return updated;
  }
}
