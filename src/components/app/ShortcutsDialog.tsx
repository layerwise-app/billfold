import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '~/components/ui/dialog';
import { useUi } from '~/lib/ui';

const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

export function ShortcutsDialog() {
  const open = useUi((s) => s.shortcutsOpen);
  const mod = isMac() ? '⌘' : 'Ctrl';
  const rows: [string[], string][] = [
    [['N'], 'New invoice'],
    [['E'], 'New estimate'],
    [[mod, 'S'], 'Save now'],
    [[mod, 'P'], 'Print the invoice'],
    [[mod, 'Shift', 'D'], 'Download PDF'],
    [['/'], 'Search invoices'],
    [['?'], 'Show these shortcuts'],
    [['Enter'], 'Add a line (in line items)'],
    [['/'], 'Pick a saved service (in a description)'],
    [['Alt', '↑ ↓'], 'Move a line up or down'],
    [[mod, 'Shift', '⌫'], 'Remove a line'],
    [['Alt', '1–3'], 'Turn a tax on or off for a line']
  ];
  return (
    <Dialog open={open} onOpenChange={(shortcutsOpen) => useUi.setState({ shortcutsOpen })}>
      <DialogContent className='sm:max-w-[420px]'>
        <DialogHeader>
          <DialogTitle className='font-serif-display text-[24px] tracking-tight'>Keyboard shortcuts</DialogTitle>
          <DialogDescription>Letter shortcuts work when you’re not typing in a field.</DialogDescription>
        </DialogHeader>
        <dl className='grid grid-cols-[1fr_auto] gap-x-6 gap-y-2.5 text-[13.5px]'>
          {rows.map(([keys, label]) => (
            <div key={label} className='contents'>
              <dt>{label}</dt>
              <dd className='flex justify-end gap-1'>
                {keys.map((k) => (
                  <kbd
                    key={k}
                    className='inline-flex h-6 min-w-6 items-center justify-center rounded-[4px] border border-input bg-white px-1.5 font-sans text-[12px] font-medium shadow-[0_1px_0_#d5d0c8]'
                  >
                    {k}
                  </kbd>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
