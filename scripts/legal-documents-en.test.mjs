import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { CONTACT_EMAIL, LEGAL_DOCUMENTS } from '../src/lib/legal-documents.ts';
import { LEGAL_DOCUMENTS_EN } from '../src/lib/legal-documents-en.ts';

const numbers = text => (text.match(/(?<!제)\d+(?:\.\d+)?/g) ?? []).filter(n => !/^20\d\d$/.test(n)).sort();

test('the English legal documents mirror the Korean ones section by section', () => {
  assert.deepEqual(Object.keys(LEGAL_DOCUMENTS_EN), Object.keys(LEGAL_DOCUMENTS));
  for (const [slug, ko] of Object.entries(LEGAL_DOCUMENTS)) {
    const en = LEGAL_DOCUMENTS_EN[slug];
    assert.equal(en.sections.length, ko.sections.length, slug);
    ko.sections.forEach((section, index) => {
      const other = en.sections[index];
      assert.equal(!!other.paragraphs, !!section.paragraphs, `${slug} §${index + 1} paragraphs`);
      assert.equal(!!other.bullets, !!section.bullets, `${slug} §${index + 1} bullets`);
      // English may add clauses, but every figure in the Korean text must still be there.
      const missing = numbers(JSON.stringify(section)).filter(n => !numbers(JSON.stringify(other)).includes(n));
      assert.deepEqual(missing, [], `${slug} §${index + 1} figures`);
    });
    assert.equal(JSON.stringify(en).includes(CONTACT_EMAIL), JSON.stringify(ko).includes(CONTACT_EMAIL), slug);
    assert.doesNotMatch(JSON.stringify(en), /[가-힣]/, `${slug} has no Korean left`);
  }
});

test('app legal links carry the app language and the web page follows it', () => {
  const page = readFileSync(new URL('../src/app/[document].web.tsx', import.meta.url), 'utf8');
  assert.match(page, /english \? LEGAL_DOCUMENTS_EN : LEGAL_DOCUMENTS/);
  for (const file of ['../src/app/profile/settings.tsx', '../src/components/login-panel.tsx', '../src/components/profile-onboarding.tsx', '../src/app/profile/membership.tsx']) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /publicSiteUrl\}\/(terms|privacy|\$\{(slug|path)\})`/, file);
    assert.match(source, /\?lang=\$\{language\}/, file);
  }
});
