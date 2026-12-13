import { CupSoda, Croissant, Package, Pencil, SprayCan, Sparkles, Wheat, type LucideIcon } from "lucide-react";

const ICONS: [RegExp, LucideIcon][] = [
  [/bever|drink|juice|water|soda|tea|coffee/i, CupSoda],
  [/dairy|bakery|bread|milk/i, Croissant],
  [/household|clean|home|detergent/i, SprayCan],
  [/personal|care|beauty|soap|hygiene/i, Sparkles],
  [/school|station|book|pen/i, Pencil],
  [/staple|grain|flour|rice|cereal|food|grocer/i, Wheat],
];

export function CategoryIcon({ name, className }: { name: string; className?: string }) {
  const Icon = ICONS.find(([pattern]) => pattern.test(name))?.[1] ?? Package;
  return <Icon className={className} aria-hidden strokeWidth={1.75} />;
}
