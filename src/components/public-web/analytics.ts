import { useEffect } from 'react';
import { behavior, behaviorScreen, configureBehavior, flushBehavior, scrollThresholds } from '@/lib/behavior-analytics';
import { ACQUISITION_SOURCES, getAcquisitionSource, getReferrerSource, type AcquisitionSource } from '@/lib/product-analytics';

// First tagged entry for this tab, so a campaign link still counts after the visitor moves to another page.
export function webEntrySource(): AcquisitionSource {
  const tagged = getAcquisitionSource(window.location.href);
  const source = tagged === 'unknown' ? getReferrerSource(document.referrer) : tagged;
  try {
    const saved = sessionStorage.getItem('gling.entry-source');
    if (saved !== 'unknown' && (ACQUISITION_SOURCES as readonly string[]).includes(saved ?? '')) return saved as AcquisitionSource;
    if (source !== 'unknown') sessionStorage.setItem('gling.entry-source', source);
  } catch { /* Private mode: fall back to this page's link. */ }
  return source;
}

// A tab left open sent a row every 30 seconds for days, so counting stops after this long without a scroll or click.
const IDLE_AFTER_MS = 5 * 60 * 1000;

export function useReaderAnalytics(screen: string, viewKey: string, ready = true) {
  useEffect(() => {
    const source = webEntrySource();
    configureBehavior(async ({ session, events }) => {
      // Dedicated telemetry transport; public content client remains read-only.
      const response = await fetch(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/rest/v1/rpc/record_behavior_events`, {
        method: 'POST', credentials: 'omit', keepalive: true,
        headers: { 'Content-Type': 'application/json', apikey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY! },
        body: JSON.stringify({ p_session: session, p_events: events, p_platform: 'web', p_source: source }),
      });
      // INVALID_BEHAVIOR never succeeds on retry; resending it from the queue front would block every later event.
      return response.ok || (await response.json().catch(() => null))?.message === 'INVALID_BEHAVIOR';
    });
    return () => { void flushBehavior(); configureBehavior(null); };
  }, []);
  useEffect(() => {
    if (!ready) return;
    behaviorScreen(screen);
    let reached = 0;
    let started = document.hidden ? 0 : Date.now();
    let active = Date.now();
    const measure = () => {
      if (!started) return;
      const now = Date.now();
      if (now - active < IDLE_AFTER_MS) behavior('dwell', 'screen', Math.min(60000, now - started));
      started = now;
    };
    const visibility = () => {
      measure();
      started = document.hidden ? 0 : Date.now();
      if (!document.hidden) active = Date.now();
      void flushBehavior();
    };
    const scroll = () => {
      active = Date.now();
      for (const value of scrollThresholds(window.scrollY, window.innerHeight, document.documentElement.scrollHeight, reached)) {
        reached = value; behavior('scroll', 'web_page', value);
      }
    };
    const click = (event: MouseEvent) => {
      active = Date.now();
      const target = event.target instanceof Element ? event.target.closest('[data-analytics]') : null;
      const id = target?.getAttribute('data-analytics');
      if (id) { behavior('press', id); void flushBehavior(); }
    };
    const leave = () => { measure(); started = 0; void flushBehavior(); };
    const interval = setInterval(() => { measure(); void flushBehavior(); }, 30000);
    document.addEventListener('visibilitychange', visibility);
    document.addEventListener('click', click);
    window.addEventListener('scroll', scroll, { passive: true });
    window.addEventListener('pagehide', leave);
    return () => {
      leave(); clearInterval(interval);
      document.removeEventListener('visibilitychange', visibility); document.removeEventListener('click', click);
      window.removeEventListener('scroll', scroll); window.removeEventListener('pagehide', leave);
    };
  }, [screen, viewKey, ready]);
}
