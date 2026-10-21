import { subscriptionLockedAsset } from '../assets/illustrations/subscription-locked';
import { pageNotFoundAsset } from '../assets/illustrations/page-not-found';
import { SvgAsset } from './svg-asset';
import { useReducedMotion } from './use-reduced-motion';
import type { SvgAssetSource } from '../assets/types';

const motion = `<style>
@keyframes gate-ring { 0%,100% { transform:rotate(0deg) } 25% { transform:rotate(-7deg) } 50% { transform:rotate(5deg) } 75% { transform:rotate(-2deg) } }
@keyframes gate-nudge { 0%,100% { transform:translateX(0) } 30% { transform:translateX(-1.4px) } 65% { transform:translateX(1px) } }
@keyframes gate-open { from { transform:scaleX(1.06) } to { transform:scaleX(1) } }
@keyframes gate-light-in { from { opacity:0 } to { opacity:1 } }
@media (prefers-reduced-motion:no-preference) {
#gate-bell { transform-origin:3941px 745px; animation:gate-ring 650ms 220ms both; }
#gate-lock { animation:gate-nudge 500ms 300ms both; }
#gate-door { transform-origin:142px 40px; animation:gate-open 650ms ease-out both; }
#gate-light { animation:gate-light-in 700ms ease-out both; }
}
</style>`;
function animated(source: SvgAssetSource): SvgAssetSource {
  const xml = source.xml.replace('</svg>', `${motion}</svg>`);
  return { ...source, xml, uri: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml) };
}
const locked = animated(subscriptionLockedAsset);
const missing = animated(pageNotFoundAsset);
export function GateArtwork({ kind }: { kind: 'subscription' | 'not-found' }) {
  const reduced = useReducedMotion();
  const asset =
    kind === 'subscription' ? (reduced ? subscriptionLockedAsset : locked) : reduced ? pageNotFoundAsset : missing;
  return <SvgAsset asset={asset} width="100%" />;
}
