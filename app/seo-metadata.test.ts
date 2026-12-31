// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { jsonLdHtml } from '@/lib/seo';

const files = (readdirSync('app', { recursive: true }) as string[])
  .filter((path) => /(^|\/)(page|layout)\.tsx$/.test(path))
  .map((path): [string, string] => [`app/${path}`, readFileSync(`app/${path}`, 'utf8')]);

describe('page metadata', () => {
  it('scans the pages', () => expect(files.length).toBeGreaterThan(40));

  // The root title template already appends the site name.
  it.each(files.filter(([path]) => path !== 'app/layout.tsx'))('%s does not repeat the site name in its title', (_path, source) => {
    expect(source.split('openGraph: {')[0]).not.toMatch(/^ {2,4}title: ['"`].*서울 테니스['"`],$/m);
  });

  // A page-level openGraph replaces the root one, including its image.
  it.each(files.filter(([path, source]) => path !== 'app/layout.tsx' && source.includes('openGraph: {')))('%s keeps the share image', (_path, source) => {
    expect(source).toMatch(/openGraph: \{\n\s+\.\.\.OG_DEFAULTS,/);
  });

  it.each(files.filter(([, source]) => source.includes('application/ld+json')))('%s escapes its JSON-LD', (_path, source) => {
    expect(source).toContain('dangerouslySetInnerHTML={jsonLdHtml(jsonLd)}');
  });
});

it('JSON-LD text cannot close its script tag and still parses to the same data', () => {
  const data = { name: '코트</script><script>alert(1)</script>' };
  const { __html } = jsonLdHtml(data);
  expect(__html).not.toContain('<');
  expect(JSON.parse(__html)).toEqual(data);
});
