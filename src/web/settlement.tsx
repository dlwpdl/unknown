import { publicMetadata } from '@/components/public-web/metadata';
import { PUBLIC_SITE, publicSettlementMeta } from '@/lib/public-seo';

export { default } from '@/components/public-web/settlement';

export function generateMetadata() {
  return publicMetadata(publicSettlementMeta.title, publicSettlementMeta.description, `${PUBLIC_SITE}/settlement`);
}
