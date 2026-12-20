import { cn } from '@/components/ui';
import { type Tag } from '@/core/types';
import { hexToRgba } from '@/core/utils';

export function TagChip({
  tag,
  fullPath = false,
  className,
  muted = false,
  onRemove,
}: {
  tag: Pick<Tag, 'name' | 'path' | 'color'>;
  fullPath?: boolean;
  className?: string;
  muted?: boolean;
  onRemove?: () => void;
}) {
  const color = tag.color ?? '#6b7280';
  return (
    <span
      title={tag.path}
      className={cn('tag-chip max-w-full', muted && 'opacity-75', className)}
      style={{
        backgroundColor: muted ? 'rgba(107,114,128,0.08)' : hexToRgba(color, 0.12),
        color: muted ? '#7b8190' : color,
      }}
    >
      <span
        aria-hidden
        className="h-1.5 w-1.5 shrink-0 rounded-full"
        style={{ backgroundColor: color }}
      />
      <span className="truncate">{fullPath ? tag.path : tag.name}</span>
      {onRemove ? (
        <button
          type="button"
          aria-label={`移除标签 ${tag.path}`}
          onClick={onRemove}
          className="-mr-1 ml-0.5 rounded-full p-0.5 opacity-60 transition-opacity hover:bg-black/[0.06] hover:opacity-100"
        >
          <span aria-hidden className="block text-[11px] leading-none">
            ×
          </span>
        </button>
      ) : null}
    </span>
  );
}
