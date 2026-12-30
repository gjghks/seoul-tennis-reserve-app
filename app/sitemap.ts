import { MetadataRoute } from 'next';
import { DISTRICTS, KOREAN_TO_SLUG } from '@/lib/constants/districts';
import { fetchTennisAvailability, getServedDataMeta, INDEPENDENT_FALLBACK_IDS, SNAPSHOT_MIN_SEOUL_COURTS } from '@/lib/seoulApi';
import { isIndependentCourt } from '@/lib/data/independentCourts';
import { pickFacilityRepresentatives } from '@/lib/utils/sitemapCourts';

// Court URLs change with every booking round, so the list must refresh without a deploy.
// Regeneration needs a request; the popular-courts cron makes one.
export const revalidate = 3600;

const LAST_MODIFIED = new Date('2026-03-09T00:00:00Z');

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = 'https://seoul-tennis.com';

  const staticPages: MetadataRoute.Sitemap = [
    {
      url: baseUrl,
      lastModified: LAST_MODIFIED,
      changeFrequency: 'daily',
      priority: 1,
    },
    {
      url: `${baseUrl}/today`,
      lastModified: LAST_MODIFIED,
      changeFrequency: 'hourly',
      priority: 0.9,
    },
    {
      url: `${baseUrl}/compare`,
      lastModified: LAST_MODIFIED,
      changeFrequency: 'daily',
      priority: 0.9,
    },
    {
      url: `${baseUrl}/trends`,
      lastModified: LAST_MODIFIED,
      changeFrequency: 'hourly',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/calendar`,
      lastModified: LAST_MODIFIED,
      changeFrequency: 'daily',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/login`,
      lastModified: LAST_MODIFIED,
      changeFrequency: 'monthly',
      priority: 0.5,
    },
    {
      url: `${baseUrl}/privacy`,
      lastModified: LAST_MODIFIED,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
    {
      url: `${baseUrl}/terms`,
      lastModified: LAST_MODIFIED,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
    {
      url: `${baseUrl}/about`,
      lastModified: LAST_MODIFIED,
      changeFrequency: 'monthly',
      priority: 0.5,
    },
    {
      url: `${baseUrl}/map`,
      lastModified: LAST_MODIFIED,
      changeFrequency: 'daily',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/records`,
      lastModified: LAST_MODIFIED,
      changeFrequency: 'daily',
      priority: 0.7,
    },
    {
      url: `${baseUrl}/matching`,
      lastModified: LAST_MODIFIED,
      changeFrequency: 'daily',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/ladder`,
      lastModified: LAST_MODIFIED,
      changeFrequency: 'daily',
      priority: 0.7,
    },
    {
      url: `${baseUrl}/transfers`,
      lastModified: LAST_MODIFIED,
      changeFrequency: 'daily',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/contact`,
      lastModified: LAST_MODIFIED,
      changeFrequency: 'monthly',
      priority: 0.5,
    },
    {
      url: `${baseUrl}/sitemap-page`,
      lastModified: LAST_MODIFIED,
      changeFrequency: 'monthly',
      priority: 0.3,
    },
  ];

  const districtPages: MetadataRoute.Sitemap = DISTRICTS.map((district) => ({
    url: `${baseUrl}/${district.slug}`,
    lastModified: LAST_MODIFIED,
    changeFrequency: 'hourly' as const,
    priority: 0.8,
  }));

  const guidePages: MetadataRoute.Sitemap = DISTRICTS.map((district) => ({
    url: `${baseUrl}/guide/${district.slug}`,
    lastModified: LAST_MODIFIED,
    changeFrequency: 'daily' as const,
    priority: 0.7,
  }));

  const standaloneGuidePages: MetadataRoute.Sitemap = [
    {
      url: `${baseUrl}/guide`,
      lastModified: LAST_MODIFIED,
      changeFrequency: 'monthly' as const,
      priority: 0.7,
    },
    {
      url: `${baseUrl}/guide/school-courts`,
      lastModified: LAST_MODIFIED,
      changeFrequency: 'monthly' as const,
      priority: 0.7,
    },
    {
      url: `${baseUrl}/guide/reservation`,
      lastModified: LAST_MODIFIED,
      changeFrequency: 'monthly' as const,
      priority: 0.7,
    },
    {
      url: `${baseUrl}/guide/records`,
      lastModified: LAST_MODIFIED,
      changeFrequency: 'monthly' as const,
      priority: 0.6,
    },
    {
      url: `${baseUrl}/guide/matching`,
      lastModified: LAST_MODIFIED,
      changeFrequency: 'monthly' as const,
      priority: 0.6,
    },
    {
      url: `${baseUrl}/guide/ladder`,
      lastModified: LAST_MODIFIED,
      changeFrequency: 'monthly' as const,
      priority: 0.6,
    },
    {
      url: `${baseUrl}/guide/transfers`,
      lastModified: LAST_MODIFIED,
      changeFrequency: 'monthly' as const,
      priority: 0.6,
    },
    {
      url: `${baseUrl}/guide/tournaments`,
      lastModified: LAST_MODIFIED,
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
          lastModified: LAST_MODIFIED,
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
