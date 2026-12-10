// Keep identifiers, OAuth parameters, searches and private text out of analytics.
export function analyticsScreen(pathname: string): string | null {
  const path = pathname.split(/[?#]/)[0].replace(/^\/gling(?=\/|$)/, '').replace(/\/$/, '');
  if (/^\/post\/[^/]+$/.test(path)) return 'post';
  if (/^\/events\/[^/]+$/.test(path)) return 'event-detail';
  if (/^\/places\/[^/]+$/.test(path)) return 'place-detail';
  if (/^\/service\/[^/]+$/.test(path)) return 'service-detail';
  const screens: Record<string, string> = {
    '': 'feed', '/map': 'discovery', '/discover': 'discovery', '/events': 'events', '/places': 'places', '/meetups': 'meetups', '/compose': 'write', '/chat': 'chat',
    '/post': 'post', '/meetup-create': 'meetup-create', '/meetup-join': 'meetup-join',
    '/meetup-profile': 'meetup-profile', '/meetup-application': 'meetup-application',
    '/profile/inbox': 'inbox', '/profile/notifications': 'notification-settings',
    '/profile/promotions': 'promotions', '/profile/guidelines': 'guidelines',
    '/notifications': 'notifications', '/profile': 'profile',
    '/profile/membership': 'membership', '/profile/settings': 'settings',
  };
  return screens[path] ?? null;
}
