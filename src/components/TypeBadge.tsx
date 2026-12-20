import { cn } from '@/components/ui';
import { type CardType } from '@/core/types';
import { hexToRgba } from '@/core/utils';

export function TypeBadge({
  type,
  className,
  compact = false,
}: {
  type: Pick<CardType, 'name' | 'icon' | 'color'>;
  className?: string;
  compact?: boolean;
}) {
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 rounded-full font-medium',
        compact ? 'px-2 py-0.5 text-[10.5px]' : 'px-2.5 py-1 text-[11.5px]',
        className,
      )}
      style={{ backgroundColor: hexToRgba(type.color, 0.1), color: type.color }}
    >
      <span aria-hidden className={compact ? 'text-[12px]' : 'text-[13px]'}>
        {type.icon}
      </span>
      <span className="truncate">{type.name}</span>
    </span>
  );
}
