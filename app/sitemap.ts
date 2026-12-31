import { MetadataRoute } from 'next';
import { DISTRICTS, KOREAN_TO_SLUG } from '@/lib/constants/districts';
import { fetchTennisAvailability, getServedDataMeta, INDEPENDENT_FALLBACK_IDS, SNAPSHOT_MIN_SEOUL_COURTS } from '@/lib/seoulApi';
import { isIndependentCourt } from '@/lib/data/independentCourts';
import { pickFacilityRepresentatives } from '@/lib/utils/sitemapCourts';

// Court URLs change with every booking round, so the list must refresh without a deploy.
// Regeneration needs a request; the popular-courts cron makes one.
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = 'https://seoul-tennis.com';

  const staticPages: MetadataRoute.Sitemap = [
    {
      url: baseUrl,
      changeFrequency: 'daily',
      priority: 1,
    },
    {
      url: `${baseUrl}/today`,
      changeFrequency: 'hourly',
      priority: 0.9,
    },
    {
      url: `${baseUrl}/compare`,
      changeFrequency: 'daily',
      priority: 0.9,
    },
    {
      url: `${baseUrl}/trends`,
      changeFrequency: 'hourly',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/calendar`,
      changeFrequency: 'daily',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/login`,
      changeFrequency: 'monthly',
      priority: 0.5,
    },
    {
      url: `${baseUrl}/privacy`,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
    {
      url: `${baseUrl}/terms`,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
    {
      url: `${baseUrl}/about`,
      changeFrequency: 'monthly',
      priority: 0.5,
    },
    {
      url: `${baseUrl}/map`,
      changeFrequency: 'daily',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/records`,
      changeFrequency: 'daily',
      priority: 0.7,
    },
    {
      url: `${baseUrl}/matching`,
      changeFrequency: 'daily',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/ladder`,
      changeFrequency: 'daily',
      priority: 0.7,
    },
    {
      url: `${baseUrl}/transfers`,
      changeFrequency: 'daily',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/tournaments`,
      changeFrequency: 'monthly',
      priority: 0.7,
    },
    {
      url: `${baseUrl}/contact`,
      changeFrequency: 'monthly',
      priority: 0.5,
    },
    {
      url: `${baseUrl}/sitemap-page`,
      changeFrequency: 'monthly',
      priority: 0.3,
    },
  ];

  const districtPages: MetadataRoute.Sitemap = DISTRICTS.map((district) => ({
    url: `${baseUrl}/${district.slug}`,
    changeFrequency: 'hourly' as const,
    priority: 0.8,
  }));

  const guidePages: MetadataRoute.Sitemap = DISTRICTS.map((district) => ({
    url: `${baseUrl}/guide/${district.slug}`,
    changeFrequency: 'daily' as const,
    priority: 0.7,
  }));

  const standaloneGuidePages: MetadataRoute.Sitemap = [
    {
      url: `${baseUrl}/guide`,
      changeFrequency: 'monthly' as const,
      priority: 0.7,
    },
    {
      url: `${baseUrl}/guide/school-courts`,
      changeFrequency: 'monthly' as const,
      priority: 0.7,
    },
    {
      url: `${baseUrl}/guide/reservation`,
      changeFrequency: 'monthly' as const,
      priority: 0.7,
    },
    {
      url: `${baseUrl}/guide/records`,
      changeFrequency: 'monthly' as const,
      priority: 0.6,
    },
    {
      url: `${baseUrl}/guide/matching`,
      changeFrequency: 'monthly' as const,
      priority: 0.6,
    },
    {
      url: `${baseUrl}/guide/ladder`,
      changeFrequency: 'monthly' as const,
      priority: 0.6,
    },
    {
      url: `${baseUrl}/guide/transfers`,
      changeFrequency: 'monthly' as const,
      priority: 0.6,
    },
    {
      url: `${baseUrl}/guide/tournaments`,
      changeFrequency: 'monthly' as const,
      priority: 0.6,
    },
  ];

  const isBuild = process.env.NEXT_PHASE === 'phase-production-build';
  let courtPages: MetadataRoute.Sitemap = [];
  try {
    const courts = await fetchTennisAvailability();
    const { isStale, isPartial } = getServedDataMeta();
    const isSparse = courts.filter((c) => !isIndependentCourt(c.SVCID)).length < SNAPSHOT_MIN_SEOUL_COURTS;
    if (!isBuild && (isStale || isPartial || isSparse)) throw new Error('Sitemap: Seoul API data is incomplete');
    courtPages = pickFacilityRepresentatives(courts, INDEPENDENT_FALLBACK_IDS)
      .map((court) => {
        const slug = KOREAN_TO_SLUG[court.AREANM];
        if (!slug) return null;
        return {
          url: `${baseUrl}/${slug}/${encodeURIComponent(court.SVCID)}`,
          changeFrequency: 'daily' as const,
          priority: 0.6,
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  } catch (error) {
    // At runtime, failing makes Next.js keep the last good sitemap and retry later.
    // A build has no earlier version to keep, so it uses whatever it could get.
    if (!isBuild) throw error;
  }

  return [...staticPages, ...districtPages, ...guidePages, ...standaloneGuidePages, ...courtPages];
}
