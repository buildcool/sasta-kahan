import { ICON_PATHS } from './icons.gen.ts';

export type IconName = keyof typeof ICON_PATHS;

/** One icon of the app's set, in the text colour. Decorative: the button or row next to it says what it does. */
export function Icon({ name, size = 24, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 256 256" fill="currentColor" aria-hidden="true">
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}
