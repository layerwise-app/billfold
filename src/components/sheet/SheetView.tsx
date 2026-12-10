import { memo } from 'react';
import { config } from '~/billfold.config';
import type { Op, Sheet, SheetPage } from '~/invoice/sheet-types';
import { cn } from '~/lib/utils';

const family = (font: keyof typeof config.fonts.invoice) => config.fonts.invoice[font].family;

function OpEl({ op }: { op: Op }) {
  switch (op.t) {
    case 'text':
      return (
        <text
          x={op.x}
          y={op.y}
          fontFamily={family(op.font)}
          fontSize={op.size}
          fill={op.color}
          style={op.ls ? { letterSpacing: `${op.ls}px` } : undefined}
        >
          {op.text}
        </text>
      );
    case 'line':
      return <line x1={op.x1} y1={op.y1} x2={op.x2} y2={op.y2} stroke={op.color} strokeWidth={op.w} />;
    case 'rect':
      return (
        <rect
          x={op.x}
          y={op.y}
          width={op.w}
          height={op.h}
          fill={op.fill ?? 'none'}
          stroke={op.stroke}
          strokeWidth={op.sw}
        />
      );
    case 'image':
      return <image href={op.href} x={op.x} y={op.y} width={op.w} height={op.h} preserveAspectRatio='xMidYMid meet' />;
  }
}

const Page = memo(function Page({
  page,
  index,
  count,
  interactive,
  activeField
}: {
  page: SheetPage;
  index: number;
  count: number;
  interactive: boolean;
  activeField: string | null;
}) {
  return (
    <div
      className='sheet-page relative bg-white'
      style={{ width: `${page.width}pt`, maxWidth: '100%', aspectRatio: `${page.width} / ${page.height}` }}
    >
      <svg
        className='sheet-svg block h-full w-full'
        viewBox={`0 0 ${page.width} ${page.height}`}
        role='img'
        aria-label={`Page ${index + 1} of ${count}`}
      >
        {page.ops.map((op, i) => (
          <OpEl key={i} op={op} />
        ))}
        {interactive &&
          page.fields.map((f, i) => (
            <rect
              key={`f${i}`}
              className='sheet-field'
              data-field={f.field}
              data-active={activeField !== null && fieldMatches(f.field, activeField) ? 'true' : undefined}
              x={f.x}
              y={f.y}
              width={f.w}
              height={f.h}
              rx={1.5}
            />
          ))}
      </svg>
    </div>
  );
});

/** Whether a sheet field corresponds to the focused form input. */
function fieldMatches(sheetField: string, formField: string) {
  if (sheetField === formField) return true;
  // item:<id>:rate also covers the amount column; quantity covers unit.
  const [a, id, part] = sheetField.split(':');
  const [b, id2, part2] = formField.split(':');
  return a === 'item' && b === 'item' && id === id2 && (part === part2 || (part === 'quantity' && part2 === 'unit'));
}

export function SheetView({
  sheet,
  interactive = true,
  activeField = null,
  onFieldClick,
  className
}: {
  sheet: Sheet;
  interactive?: boolean;
  activeField?: string | null;
  onFieldClick?: (field: string) => void;
  className?: string;
}) {
  const paper = config.papers[sheet.paper] ?? config.papers.letter;
  return (
    // Clicking the sheet is a pointer shortcut to the form, which holds every
    // field and is fully keyboard operable.
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <div
      className={cn('sheet-stack flex flex-col items-center gap-8', className)}
      onClick={(e) => {
        const el = (e.target as Element).closest('[data-field]');
        const field = el?.getAttribute('data-field');
        if (field && onFieldClick) onFieldClick(field);
      }}
    >
      <style>{`@page { size: ${paper.css}; margin: 0; }`}</style>
      {sheet.pages.map((page, i) => (
        <Page
          key={i}
          page={page}
          index={i}
          count={sheet.pages.length}
          interactive={interactive}
          activeField={activeField}
        />
      ))}
    </div>
  );
}
