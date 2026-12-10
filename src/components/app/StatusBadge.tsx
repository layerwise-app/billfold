import { STATUS_LABELS } from '~/lib/status';
import type { DisplayStatus } from '~/lib/types';
import { cn } from '~/lib/utils';

const tone: Record<DisplayStatus, string> = {
  draft: 'bg-[#efece7] text-[#55514b] ring-[#dcd7cf]',
  sent: 'bg-[#e9eef6] text-[#2b4470] ring-[#cfd9e8]',
  partial: 'bg-[#f6efdf] text-[#6e4f12] ring-[#e7d8b4]',
  paid: 'bg-[#e6f0ea] text-[#25573a] ring-[#c7dccf]',
  void: 'bg-[#f1efeb] text-[#6a665f] ring-[#dedad3] line-through decoration-[#6a665f]/50',
  overdue: 'bg-[#f8e7e6] text-[#8d2621] ring-[#ebc9c6]',
  accepted: 'bg-[#e6f0ea] text-[#25573a] ring-[#c7dccf]',
  declined: 'bg-[#f1efeb] text-[#6a665f] ring-[#dedad3]'
};

const dot: Record<DisplayStatus, string> = {
  draft: 'bg-[#9a948a]',
  sent: 'bg-[#3d5a8c]',
  partial: 'bg-[#b8862a]',
  paid: 'bg-[#2f7a4e]',
  void: 'bg-[#a9a398]',
  overdue: 'bg-[#b8322b]',
  accepted: 'bg-[#2f7a4e]',
  declined: 'bg-[#a9a398]'
};

export function StatusBadge({ status, className }: { status: DisplayStatus; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-[22px] items-center gap-1.5 rounded-full px-2 text-[12px] font-medium whitespace-nowrap ring-1 ring-inset',
        tone[status],
        className
      )}
    >
      <span className={cn('size-1.5 rounded-full', dot[status])} aria-hidden />
      {STATUS_LABELS[status]}
    </span>
  );
}
