import './index.web.css';
import './legal.web.css';

import { useLocalSearchParams } from 'expo-router';
import Head from 'expo-router/head';
import { Asset } from 'expo-asset';
import { useEffect, useState, type CSSProperties } from 'react';
import { Colors } from '@/constants/theme';
import { useLanguage } from '@/hooks/use-language';
import { translateUi, uiEnglishPending } from '@/i18n';

import { LEGAL_DOCUMENTS, type LegalDocument, type LegalDocumentSlug } from '@/lib/legal-documents';
import { LEGAL_DOCUMENTS_EN } from '@/lib/legal-documents-en';

const LEGAL_LINKS = [
  { slug: 'terms', label: '이용약관' },
  { slug: 'privacy', label: '개인정보처리방침' },
  { slug: 'account-deletion', label: '계정 삭제' },
  { slug: 'child-safety', label: '아동 안전' },
] as const;
const wordmark = Asset.fromModule(require('@/assets/brand/gling-3d-wordmark.png')).uri;

export function generateStaticParams() {
  return LEGAL_LINKS.map(({ slug }) => ({ document: slug }));
}

export default function LegalDocumentPage() {
  const { document, lang } = useLocalSearchParams<{ document: string; lang?: string }>();
  // The app opens these pages in the phone's browser, so it passes its own language as ?lang=; otherwise follow the visitor's language.
  const { language } = useLanguage();
  const english = lang === 'en' || (lang !== 'ko' && language === 'en');
  // ?lang=en can differ from the visitor's language, so fetch the English labels here too; the document itself switches at once.
  const [, setUiEnglishLoaded] = useState(false);
  useEffect(() => { if (english) void uiEnglishPending()?.then(() => setUiEnglishLoaded(true)); }, [english]);
  const tr = (text: string, ...values: unknown[]) => translateUi(english ? 'en' : 'ko', text, ...values);
  const slug = document as LegalDocumentSlug;
  const page = (english ? LEGAL_DOCUMENTS_EN : LEGAL_DOCUMENTS)[slug] as LegalDocument | undefined;
  const query = lang === 'en' || lang === 'ko' ? `?lang=${lang}` : '';

  if (!page) {
    return (
      <main className="legal-missing">
        <h1>{tr('페이지를 찾을 수 없어요.')}</h1>
        <a href="./">{tr('gling으로 돌아가기')}</a>
      </main>
    );
  }

  return (
    <div className="site-page legal-page" lang={english ? 'en' : 'ko'} style={{
      // Same light palette as the app, so opening terms from Settings doesn't flip to a dark page.
      '--bg': Colors.light.background,
      '--panel': Colors.light.card,
      '--text': Colors.light.text,
      '--muted': Colors.light.textSecondary,
      '--line': Colors.light.line,
      '--line-strong': Colors.light.backgroundSelected,
      '--accent': Colors.light.accent,
      '--accent-fill': Colors.light.accent,
      '--accent-ink': Colors.light.accentInk,
      '--accent-soft': Colors.light.backgroundSelected,
      '--navy': Colors.light.navy,
    } as CSSProperties}>
      <Head>
        <title>{`${page.title} | gling`}</title>
        <meta name="description" content={page.summary} />
      </Head>

      <div className="legal-shell">
        <header className="legal-topbar">
          <a className="legal-brand" href="./" aria-label={tr('gling 홈')}>
            <img src={wordmark} width="96" alt="gling" />
          </a>
          <nav aria-label={tr('법적 문서')}>
            {LEGAL_LINKS.map((link) => (
              <a key={link.slug} href={`./${link.slug}${query}`} aria-current={link.slug === slug ? 'page' : undefined}>
                {tr(link.label)}
              </a>
            ))}
          </nav>
        </header>

        <main>
          <header className="legal-hero">
            <span>{page.eyebrow}</span>
            <h1>{page.title}</h1>
            <p>{page.summary}</p>
            <small>{tr('시행일 {0}', page.effectiveDate)}</small>
            {slug === 'account-deletion' && (
              <a className="legal-request" href={`mailto:gling@ej-entertainment.com?subject=${encodeURIComponent(tr('gling 계정 삭제 요청'))}`}>
                {tr('계정 삭제 요청 이메일 보내기')}
              </a>
            )}
          </header>

          <div className="legal-layout">
            <aside aria-label={tr('문서 목차')}>
              <strong>{tr('목차')}</strong>
              {page.sections.map((section, index) => (
                <a key={section.title} href={`#section-${index + 1}`}>
                  {section.title}
                </a>
              ))}
            </aside>

            <article className="legal-content">
              {page.sections.map((section, index) => (
                <section key={section.title} id={`section-${index + 1}`}>
                  <h2>{section.title}</h2>
                  {section.paragraphs?.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                  {section.bullets && (
                    <ul>
                      {section.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}
                    </ul>
                  )}
                </section>
              ))}
            </article>
          </div>
        </main>

        <footer className="legal-footer">
          <img src={wordmark} width="92" alt="gling" />
          <a href="mailto:gling@ej-entertainment.com">gling@ej-entertainment.com</a>
        </footer>
      </div>
    </div>
  );
}
