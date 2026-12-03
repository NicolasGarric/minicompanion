import { useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { k, useT } from '../../core/i18n';
import { Icon, IconButton } from '../../core/ui/ui';
import { isRefRow } from '../../core/lib/refLinks';
import { chipsOf, convertSection, isNote, NOTE_ABOVE, NOTE_BELOW, shapeOf, tableCells, tableColumns, tableValue, LABEL_MAX, MAX_LINES, STAT_SHAPES, TEXT_MAX, type BlockOptions, type InfoLine, type SectionKind, type StatShape } from '../hobby/cards';
import { BLOCK_KINDS, blankBlock, copyBlock, fromBlocks, moveItem, pasteEntries, pasteRows, pasteValues, tierLabel, tierParts, toBlocks, typedValue, type Block } from '../hobby/blocks';
import { moduleSize } from '../hobby/modules';
import { templateBlocks, type BlockTitles } from '../hobby/template';
import { useMyTemplates, useTemplateUse } from '../hobby/templatesApi';
import { TemplateCard } from './TemplateCard';
import { InfoEditor, useIsCost } from './UnitCard';

/**
 * Block editor of a unit card (owner request 2026-12-02, "like the block editor of a CMS"): the card is
 * a list of blocks (characteristics, tables, abilities, keywords, costs, units it can lead…). Each block
 * folds, moves by drag and drop or arrows, duplicates, and opens a form made for its kind. "Add a block"
 * offers empty blocks and the blocks of the player's other cards (full copy or structure only). The old
 * row editor stays available as the advanced mode. Rows are stored as before (no migration).
 */

const KIND_ICON: Record<SectionKind, string> = { stats: 'chart', table: 'grid', text: 'book', chips: 'label', costs: 'star', leads: 'link' };
const SHAPE_ICON: Record<StatShape, string> = { box: '▢', shield: '⛉', round: '◯', diamond: '◇', hex: '⬡', star: '☆', heart: '♡' };

/* ---------- Drag and drop (pointer events: mouse and touch, no dependency) ---------- */

function useReorder(onMove: (from: number, to: number) => void) {
  const box = useRef<HTMLDivElement>(null);
  const state = useRef<{ from: number; over: number } | null>(null);
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null);
  const items = () => [...(box.current?.querySelectorAll(':scope > [data-drag]') ?? [])] as HTMLElement[];
  const handle = (i: number) => ({
    'data-handle': true,
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      document.body.classList.add('dragging-now');
      state.current = { from: i, over: i };
      setDrag(state.current);
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      if (!state.current) return;
      const list = items();
      let over = list.length;
      for (let n = 0; n < list.length; n++) {
        const r = list[n].getBoundingClientRect();
        if (e.clientY < r.top + r.height / 2) {
          over = n;
          break;
        }
      }
      if (over !== state.current.over) {
        state.current = { ...state.current, over };
        setDrag(state.current);
      }
    },
    onPointerUp: () => {
      document.body.classList.remove('dragging-now');
      const s = state.current;
      state.current = null;
      setDrag(null);
      if (!s) return;
      const to = s.over > s.from ? s.over - 1 : s.over;
      if (to !== s.from) onMove(s.from, to);
    },
    onPointerCancel: () => {
      document.body.classList.remove('dragging-now');
      state.current = null;
      setDrag(null);
    },
  });
  const itemClass = (i: number) => (drag ? `${drag.from === i ? 'dragging' : ''} ${drag.over === i && drag.over !== drag.from && drag.over !== drag.from + 1 ? 'drop-before' : ''}` : '');
  const endClass = drag && drag.over === items().length && drag.from !== items().length - 1 ? 'drop-end' : '';
  return { box, handle, itemClass, endClass };
}

function DragHandle(props: ReturnType<ReturnType<typeof useReorder>['handle']> & { label: string }) {
  const { label, ...rest } = props;
  return <span className="drag-handle" role="button" tabIndex={-1} aria-label={label} title={label} {...rest}>⠿</span>;
}

/* ---------- Chips typed with Enter or a comma ---------- */

function ChipInput({ value, onChange, list, placeholder }: { value: string; onChange: (v: string) => void; list?: string; placeholder: string }) {
  const t = useT();
  const [draft, setDraft] = useState('');
  const chips = chipsOf(value);
  const add = (raw: string) => {
    const more = chipsOf(raw);
    if (!more.length) return;
    onChange([...chips, ...more.filter((c) => !chips.includes(c))].join(', '));
    setDraft('');
  };
  return (
    <div className="chip-input">
      {chips.map((c, i) => (
        <span key={`${c}${i}`} className="chip small on">
          {c}
          <button type="button" aria-label={t('common.delete')} onClick={() => onChange(chips.filter((_, j) => j !== i).join(', '))}>×</button>
        </span>
      ))}
      <input className="text-input" value={draft} list={list} placeholder={placeholder} maxLength={80}
        onChange={(e) => (/[,;]$/.test(e.target.value) ? add(e.target.value) : setDraft(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            add(draft);
          } else if (e.key === 'Backspace' && !draft && chips.length) onChange(chips.slice(0, -1).join(', '));
        }}
        onBlur={() => add(draft)} />
    </div>
  );
}

/* ---------- Editors by kind ---------- */

function RowTools({ i, n, onMove, onRemove, onCopy, handle }: { i: number; n: number; onMove: (from: number, to: number) => void; onRemove: () => void; onCopy?: () => void; handle: ReturnType<ReturnType<typeof useReorder>['handle']> }) {
  const t = useT();
  return (
    <span className="blk-row-tools">
      <DragHandle {...handle} label={t('blocks.drag')} />
      <IconButton icon="up" size={13} label={t('colours.layerUp')} disabled={i === 0} onClick={() => onMove(i, i - 1)} />
      <IconButton icon="down" size={13} label={t('colours.layerDown')} disabled={i === n - 1} onClick={() => onMove(i, i + 1)} />
      {onCopy && <IconButton icon="copy" size={13} label={t('blocks.copyRow')} onClick={onCopy} />}
      <IconButton icon="trash" size={13} label={t('blocks.removeRow')} onClick={onRemove} />
    </span>
  );
}

/** A quick entry box: paste or type several values / lines, then one click fills the block. */
function PasteBox({ label, hint, multiline, onApply }: { label: string; hint: string; multiline?: boolean; onApply: (text: string) => void }) {
  const t = useT();
  const [text, setText] = useState('');
  const apply = () => {
    if (!text.trim()) return;
    onApply(text);
    setText('');
  };
  return (
    <details className="blk-paste">
      <summary><Icon name="copy" size={13} /> {label}</summary>
      <p className="hint small">{hint}</p>
      <div className="blk-paste-row">
        {multiline ? (
          <textarea className="text-input mono" rows={4} value={text} onChange={(e) => setText(e.target.value)} />
        ) : (
          <input className="text-input mono" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), apply())} />
        )}
        <button type="button" className="btn small" disabled={!text.trim()} onClick={apply}>{t('blocks.fill')}</button>
      </div>
    </details>
  );
}

function StatsEditor({ b, setBlock }: { b: Block; setBlock: (b: Block) => void }) {
  const t = useT();
  const move = (from: number, to: number) => setBlock({ ...b, rows: moveItem(b.rows, from, to) });
  const r = useReorder(move);
  const setRow = (i: number, x: InfoLine) => setBlock({ ...b, rows: b.rows.map((y, j) => (j === i ? x : y)) });
  return (
    <>
      <div className="blk-stats" ref={r.box}>
        {b.rows.map((x, i) => (
          <div key={i} data-drag className={`blk-stat ${r.itemClass(i)}`}>
            <input className="text-input blk-stat-label" value={x.l} maxLength={LABEL_MAX} aria-label={t('blocks.label')} placeholder={t('blocks.label')}
              onChange={(e) => {
                const old = x.l.trim().toLowerCase();
                const shapes = { ...b.shapes };
                if (old in shapes) {
                  shapes[e.target.value.trim().toLowerCase()] = shapes[old];
                  delete shapes[old];
                }
                setBlock({ ...b, shapes, rows: b.rows.map((y, j) => (j === i ? { ...x, l: e.target.value } : y)) });
              }} />
            <input className="text-input blk-stat-value" value={String(x.v)} maxLength={20} aria-label={t('blocks.value')} placeholder="—"
              onChange={(e) => setRow(i, typedValue(x.l, e.target.value))} />
            <span className="blk-stat-tools">
              <DragHandle {...r.handle(i)} label={t('blocks.drag')} />
              <select className="select blk-shape" value={shapeOf(b.shapes, x.l)} aria-label={t('cards.shape')} title={t('cards.shape')}
                onChange={(e) => setBlock({ ...b, shapes: { ...b.shapes, [x.l.trim().toLowerCase()]: e.target.value as StatShape } })}>
                {STAT_SHAPES.map((sh) => <option key={sh} value={sh}>{SHAPE_ICON[sh]} {t(k(`cards.shape.${sh}`))}</option>)}
              </select>
              <IconButton icon="trash" size={13} label={t('blocks.removeRow')} onClick={() => setBlock({ ...b, rows: b.rows.filter((_, j) => j !== i) })} />
            </span>
          </div>
        ))}
        <div className={`blk-end ${r.endClass}`} />
      </div>
      <div className="blk-actions">
        <button type="button" className="btn small" onClick={() => setBlock({ ...b, rows: [...b.rows, { l: `#${b.rows.length + 1}`, t: 't', v: '' }] })}>
          <Icon name="plus" size={13} /> {t('blocks.addStat')}
        </button>
      </div>
      <PasteBox label={t('blocks.pasteValues')} hint={t('blocks.pasteValuesHint')} onApply={(text) => {
        const values = pasteValues(text);
        const rows = values.map((v, i) => typedValue(b.rows[i]?.l ?? `#${i + 1}`, v));
        setBlock({ ...b, rows: [...rows, ...b.rows.slice(values.length)] });
      }} />
    </>
  );
}

function TableEditor({ b, setBlock }: { b: Block; setBlock: (b: Block) => void }) {
  const t = useT();
  const rows = b.rows.filter((x) => x.t === 't' && !isNote(x));
  const n = Math.max(b.cols.length, ...rows.map((x) => tableCells(x.v).cells.length), 1);
  const cols = [...b.cols, ...Array.from({ length: Math.max(0, n - b.cols.length) }, () => '')];
  const setCols = (change: Parameters<typeof tableColumns>[2]) => {
    const out = tableColumns(b.rows, cols, change);
    setBlock({ ...b, cols: out.cols, rows: out.rows });
  };
  const tail = (x: InfoLine) => String(x.v).split('\n').slice(1).join(' ');
  const setCell = (i: number, j: number, v: string) => {
    const x = b.rows[i];
    const c = tableCells(x.v).cells;
    const cells = Array.from({ length: n }, (_, m) => (m === j ? v : c[m] ?? ''));
    setBlock({ ...b, rows: b.rows.map((y, m) => (m === i ? { ...x, v: tableValue(cells) + (tail(x) ? `\n${tail(x)}` : '') } : y)) });
  };
  const move = (from: number, to: number) => setBlock({ ...b, rows: moveItem(b.rows, from, to) });
  const r = useReorder(move);
  return (
    <>
      <div className="blk-cols" role="group" aria-label={t('cards.cols')}>
        <span className="blk-cols-title">{t('cards.cols')}</span>
        {cols.map((c, j) => (
          <span key={j} className="blk-col">
            <input className="text-input" value={c} maxLength={20} placeholder={`#${j + 1}`} aria-label={t('cards.colName', { n: j + 1 })}
              onChange={(e) => setBlock({ ...b, cols: cols.map((y, m) => (m === j ? e.target.value : y)) })} />
            <span className="blk-col-tools">
              <button type="button" className="icon-btn tiny" disabled={j === 0} aria-label={t('cards.colLeft')} onClick={() => setCols({ move: j, to: j - 1 })}>‹</button>
              <button type="button" className="icon-btn tiny" disabled={j === n - 1} aria-label={t('cards.colRight')} onClick={() => setCols({ move: j, to: j + 1 })}>›</button>
              <button type="button" className="icon-btn tiny" disabled={n <= 1} aria-label={t('cards.colRemove')} onClick={() => setCols({ remove: j })}>×</button>
            </span>
          </span>
        ))}
        <button type="button" className="btn small ghost" disabled={n >= 12} onClick={() => setCols({ add: '' })}><Icon name="plus" size={13} /> {t('cards.colAdd')}</button>
      </div>
      <div className="blk-table-wrap">
        <div className="blk-table" style={{ ['--cols' as string]: n }}>
          <div className="blk-thead">
            <span className="blk-th-name">{t('blocks.name')}</span>
            {cols.map((c, j) => <span key={j} className="blk-th">{c || `#${j + 1}`}</span>)}
            <span className="blk-th-abil">{t('blocks.abilities')}</span>
            <span />
          </div>
          <div className="blk-tbody" ref={r.box}>
            {b.rows.map((x, i) => {
              if (x.t !== 't' || isNote(x)) return null;
              const c = tableCells(x.v).cells;
              return (
                <div key={i} data-drag className={`blk-tr ${r.itemClass(i)}`}>
                  <input className="text-input blk-td-name" value={x.l} maxLength={LABEL_MAX} placeholder={t('cards.itemName')} aria-label={t('blocks.name')}
                    onChange={(e) => setBlock({ ...b, rows: b.rows.map((y, m) => (m === i ? { ...x, l: e.target.value } : y)) })} />
                  {Array.from({ length: n }, (_, j) => (
                    <input key={j} className="text-input blk-td" value={c[j] ?? ''} maxLength={20} aria-label={cols[j] || `#${j + 1}`}
                      onChange={(e) => setCell(i, j, e.target.value)} />
                  ))}
                  <input className="text-input blk-td-abil" value={tail(x)} placeholder={t('cards.chipsPlaceholder')} aria-label={t('blocks.abilities')}
                    onChange={(e) => setBlock({ ...b, rows: b.rows.map((y, m) => (m === i ? { ...x, v: tableValue(Array.from({ length: n }, (_, q) => c[q] ?? '')) + (e.target.value ? `\n${e.target.value}` : '') } : y)) })} />
                  <RowTools i={i} n={b.rows.length} onMove={move} onRemove={() => setBlock({ ...b, rows: b.rows.filter((_, m) => m !== i) })}
                    onCopy={() => setBlock({ ...b, rows: [...b.rows.slice(0, i + 1), { ...x }, ...b.rows.slice(i + 1)] })} handle={r.handle(i)} />
                </div>
              );
            })}
            <div className={`blk-end ${r.endClass}`} />
          </div>
        </div>
      </div>
      <div className="blk-actions">
        <button type="button" className="btn small" onClick={() => setBlock({ ...b, rows: [...b.rows, { l: '', t: 't', v: tableValue(cols.map(() => '')) }] })}>
          <Icon name="plus" size={13} /> {t('blocks.addRow')}
        </button>
      </div>
      <PasteBox multiline label={t('blocks.pasteRows')} hint={t('blocks.pasteRowsHint', { n })} onApply={(text) => {
        const added = pasteRows(text, n).map((p): InfoLine => ({ l: p.name.slice(0, LABEL_MAX) || '—', t: 't', v: tableValue(Array.from({ length: n }, (_, j) => p.cells[j] ?? '')) + (p.chips.length ? `\n${p.chips.join(' ')}` : '') }));
        // Empty rows (a module's placeholder) give way to the pasted ones
        setBlock({ ...b, rows: [...b.rows.filter((y) => isNote(y) || tableCells(y.v).cells.some((c) => c.trim()) || tableCells(y.v).chips.length), ...added] });
      }} />
    </>
  );
}

function ListEditor({ b, setBlock, render, addRow, addLabel, paste }: {
  b: Block; setBlock: (b: Block) => void; addLabel: string; addRow: () => InfoLine;
  render: (x: InfoLine, set: (x: InfoLine) => void) => ReactNode;
  /** Quick entry of several rows at once */
  paste?: { label: string; hint: string; rows: (text: string) => InfoLine[] };
}) {
  const move = (from: number, to: number) => setBlock({ ...b, rows: moveItem(b.rows, from, to) });
  const r = useReorder(move);
  return (
    <>
      <div className="blk-list" ref={r.box}>
        {b.rows.map((x, i) => (
          <div key={i} data-drag className={`blk-item ${r.itemClass(i)}`}>
            <div className="blk-item-body">{render(x, (y) => setBlock({ ...b, rows: b.rows.map((z, j) => (j === i ? y : z)) }))}</div>
            <RowTools i={i} n={b.rows.length} onMove={move} onRemove={() => setBlock({ ...b, rows: b.rows.filter((_, j) => j !== i) })}
              onCopy={() => setBlock({ ...b, rows: [...b.rows.slice(0, i + 1), { ...x }, ...b.rows.slice(i + 1)] })} handle={r.handle(i)} />
          </div>
        ))}
        <div className={`blk-end ${r.endClass}`} />
      </div>
      <div className="blk-actions">
        <button type="button" className="btn small" onClick={() => setBlock({ ...b, rows: [...b.rows, addRow()] })}><Icon name="plus" size={13} /> {addLabel}</button>
      </div>
      {paste && <PasteBox multiline label={paste.label} hint={paste.hint} onApply={(text) => setBlock({ ...b, rows: [...b.rows.filter((y) => String(y.v).trim()), ...paste.rows(text)] })} />}
    </>
  );
}

const TONES: NonNullable<BlockOptions['tone'] | 'army'>[] = ['army', 'ink', 'pink', 'yellow', 'alert'];

/** Display options of a block (owner request 2026-12-02: more ways to shape each element). */
function BlockOptionsEditor({ b, setBlock }: { b: Block; setBlock: (b: Block) => void }) {
  const t = useT();
  const o = b.opts ?? {};
  const set = (patch: BlockOptions) => {
    const next = { ...o, ...patch };
    for (const key of Object.keys(next) as (keyof BlockOptions)[]) if (next[key] === undefined || next[key] === false) delete next[key];
    setBlock({ ...b, opts: next });
  };
  const note = (where: typeof NOTE_ABOVE | typeof NOTE_BELOW) => b.rows.filter((x) => x.l === where).map((x) => String(x.v)).join('\n');
  const setNote = (where: typeof NOTE_ABOVE | typeof NOTE_BELOW, text: string) => {
    const rest = b.rows.filter((x) => x.l !== where);
    const row: InfoLine[] = text.trim() ? [{ l: where, t: 't', v: text.slice(0, TEXT_MAX) }] : [];
    setBlock({ ...b, rows: where === NOTE_ABOVE ? [...row, ...rest] : [...rest, ...row] });
  };
  const toggle = (key: 'hideTitle' | 'noHeader' | 'compact' | 'filled', label: string) => (
    <label className="check"><input type="checkbox" checked={!!o[key]} onChange={(e) => set({ [key]: e.target.checked })} /> {label}</label>
  );
  const active = [o.tone && t(k(`blocks.tone.${o.tone}`)), o.hideTitle && t('blocks.opt.hideTitle'), o.layout === 'stack' && t('blocks.opt.stack'), o.noHeader && t('blocks.opt.noHeader'),
    o.compact && t('blocks.opt.compact'), o.text && t(k(`blocks.opt.text.${o.text}`)), o.filled && t('blocks.opt.filled'), (note(NOTE_ABOVE) || note(NOTE_BELOW)) && t('blocks.opt.notes')].filter(Boolean);
  return (
    <details className="blk-options">
      <summary><Icon name="palette" size={14} /> {t('blocks.options')}{active.length ? <small> · {active.join(' · ')}</small> : null}</summary>
      <div className="blk-options-body">
        <div className="field">
          <span>{t('blocks.opt.tone')}</span>
          <div className="blk-tones" role="radiogroup" aria-label={t('blocks.opt.tone')}>
            {TONES.map((tone) => (
              <button key={tone} type="button" role="radio" aria-checked={(o.tone ?? 'army') === tone} className={`blk-tone tone-${tone} ${(o.tone ?? 'army') === tone ? 'on' : ''}`}
                onClick={() => set({ tone: tone === 'army' ? undefined : tone })}>{t(k(`blocks.tone.${tone}`))}</button>
            ))}
          </div>
        </div>
        <div className="blk-options-toggles">
          {toggle('hideTitle', t('blocks.opt.hideTitle'))}
          {(b.kind === 'table' || b.kind === 'stats') && toggle('compact', t('blocks.opt.compact'))}
          {b.kind === 'table' && toggle('noHeader', t('blocks.opt.noHeader'))}
          {(b.kind === 'chips') && toggle('filled', t('blocks.opt.filled'))}
        </div>
        {b.kind === 'table' && (
          <>
            <div className="field">
              <span>{t('blocks.opt.layout')}</span>
              <div className="segmented view-switch">
                <button type="button" className={o.layout !== 'stack' ? 'on' : ''} onClick={() => set({ layout: undefined })}>{t('blocks.opt.side')}</button>
                <button type="button" className={o.layout === 'stack' ? 'on' : ''} onClick={() => set({ layout: 'stack' })}>{t('blocks.opt.stack')}</button>
              </div>
            </div>
            <label className="field"><span>{t('blocks.opt.above')}</span>
              <textarea className="text-input" rows={2} value={note(NOTE_ABOVE)} onChange={(e) => setNote(NOTE_ABOVE, e.target.value)} /></label>
            <label className="field"><span>{t('blocks.opt.below')}</span>
              <textarea className="text-input" rows={2} value={note(NOTE_BELOW)} onChange={(e) => setNote(NOTE_BELOW, e.target.value)} /></label>
          </>
        )}
        {b.kind === 'text' && (
          <div className="field">
            <span>{t('blocks.opt.textStyle')}</span>
            <div className="segmented view-switch">
              <button type="button" className={!o.text ? 'on' : ''} onClick={() => set({ text: undefined })}>{t('blocks.opt.text.auto')}</button>
              <button type="button" className={o.text === 'bars' ? 'on' : ''} onClick={() => set({ text: 'bars' })}>{t('blocks.opt.text.bars')}</button>
              <button type="button" className={o.text === 'inline' ? 'on' : ''} onClick={() => set({ text: 'inline' })}>{t('blocks.opt.text.inline')}</button>
            </div>
          </div>
        )}
      </div>
    </details>
  );
}

function BlockBody({ b, setBlock, unitNames, listId }: { b: Block; setBlock: (b: Block) => void; unitNames: string[]; listId: string }) {
  const t = useT();
  if (b.kind === 'stats') return <StatsEditor b={b} setBlock={setBlock} />;
  if (b.kind === 'table') return <TableEditor b={b} setBlock={setBlock} />;
  if (b.kind === 'chips') {
    return (
      <ListEditor b={b} setBlock={setBlock} addLabel={t('blocks.addLine')} addRow={() => ({ l: t('cards.sec.keywords'), t: 't', v: '' })}
        render={(x, set) => (
          <>
            <input className="text-input blk-item-label" value={x.l} maxLength={LABEL_MAX} aria-label={t('blocks.label')} onChange={(e) => set({ ...x, l: e.target.value })} />
            <ChipInput value={String(x.v)} onChange={(v) => set({ ...x, t: 't', v })} placeholder={t('blocks.chipHint')} />
          </>
        )} />
    );
  }
  if (b.kind === 'leads') {
    return (
      <ListEditor b={b} setBlock={setBlock} addLabel={t('blocks.addLine')} addRow={() => ({ l: t('sheet.leader'), t: 't', v: '' })}
        render={(x, set) => (
          <>
            <select className="select blk-item-label" value={/support|soutien/i.test(x.l) ? 'support' : 'leader'} aria-label={t('blocks.role')}
              onChange={(e) => set({ ...x, l: t(e.target.value === 'support' ? 'sheet.support' : 'sheet.leader') })}>
              <option value="leader">{t('sheet.leader')}</option>
              <option value="support">{t('sheet.support')}</option>
            </select>
            <ChipInput value={String(x.v)} onChange={(v) => set({ ...x, t: 't', v })} list={listId} placeholder={t('blocks.unitHint')} />
            <datalist id={listId}>{unitNames.map((u) => <option key={u} value={u} />)}</datalist>
          </>
        )} />
    );
  }
  if (b.kind === 'costs') {
    return (
      <ListEditor b={b} setBlock={setBlock} addLabel={t('blocks.addTier')} addRow={() => ({ l: t('blocks.tierDefault'), t: 'n', v: 0 })}
        render={(x, set) => {
          const [name, from] = tierParts(x.l);
          return (
            <div className="blk-cost">
              <label><small>{t('blocks.size')}</small>
                <input className="text-input" value={name} maxLength={40} onChange={(e) => set({ ...x, l: tierLabel(e.target.value, from) })} /></label>
              <label><small>{t('blocks.fromCopy')}</small>
                <input className="num-input" type="number" min={1} max={9} value={from} onChange={(e) => set({ ...x, l: tierLabel(name, Math.max(1, +e.target.value || 1)) })} /></label>
              <label><small>{t('blocks.cost')}</small>
                <input className="num-input" type="number" min={0} value={Number(x.v) || 0} onChange={(e) => set({ ...x, t: 'n', v: Math.max(0, +e.target.value || 0) })} /></label>
            </div>
          );
        }} />
    );
  }
  return (
    <ListEditor b={b} setBlock={setBlock} addLabel={t('blocks.addEntry')} addRow={() => ({ l: t('cards.rule'), t: 't', v: '' })}
      paste={{ label: t('blocks.pasteEntries'), hint: t('blocks.pasteEntriesHint'), rows: (text) => pasteEntries(text).map(([l, v]) => ({ l: l.slice(0, LABEL_MAX), t: 't' as const, v: v.slice(0, TEXT_MAX) })) }}
      render={(x, set) => (
        <>
          <input className="text-input blk-item-label" value={x.l} maxLength={LABEL_MAX} placeholder={t('blocks.name')} aria-label={t('blocks.name')} onChange={(e) => set({ ...x, l: e.target.value })} />
          {x.t === 'n' ? (
            <input className="num-input" type="number" step="any" value={Number(x.v) || 0} aria-label={t('blocks.value')} onChange={(e) => set({ ...x, v: Number(e.target.value) || 0 })} />
          ) : (
            <textarea className="text-input" rows={2} value={String(x.v)} maxLength={TEXT_MAX} placeholder={t('cards.textPlaceholder')} aria-label={t('blocks.text')}
              onChange={(e) => set({ ...x, v: e.target.value })} />
          )}
        </>
      )} />
  );
}

/* ---------- Add a block: modules (patterns), empty blocks, blocks of my other cards ---------- */

/** Labels of the modules' content in the player's language. */
export function useModuleLabel() {
  const t = useT();
  return (key: string) => t(k(key));
}

/**
 * Add a block (owner request 2026-12-03: "much simpler than the whole sheets"): the player's own card
 * templates first (picking one prepares the blocks it shows and, for a saved unit, uses it for its
 * card), then empty blocks, then blocks of their other cards.
 */
export function AddBlock({ onAdd, templates, onClose, room = MAX_LINES, rows = [], unitName = '', unitId }: {
  onAdd: (b: Block[]) => void; templates: { unit: string; block: Block }[]; onClose: () => void;
  /** Rows still free on the card */
  room?: number;
  /** The card as it is (to add only the blocks a template still needs), its unit */
  rows?: InfoLine[];
  unitName?: string;
  unitId?: string;
}) {
  const t = useT();
  const mine = useMyTemplates();
  const useTpl = useTemplateUse((s) => s.set);
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<'tpl' | 'empty' | 'mine'>('tpl');
  const labels = { leader: t('sheet.leader'), keywords: t('cards.sec.keywords'), rule: t('cards.rule'), tier: t('blocks.tierDefault') };
  const titles: BlockTitles = {
    profile: t('cards.sec.profile'), ranged: t('tpl.field.ranged'), melee: t('tpl.field.melee'), abilities: t('tpl.field.abilities'),
    keywords: t('cards.sec.keywords'), composition: t('tpl.field.composition'), costs: t('tpl.field.cost'), rule: t('cards.rule'),
    tier: t('blocks.tierDefault'), range: t('tpl.col.range'), attacks: 'A', skillRanged: t('tpl.col.bs'), skillMelee: t('tpl.col.ws'),
  };
  const words = q.trim().toLowerCase();
  const shown = templates.filter((x) => !words || `${x.unit} ${x.block.title}`.toLowerCase().includes(words));
  const data = { name: unitName || '—', army: '', role: '', models: 1, painted: 0, rows };
  return (
    <div className="blk-add-panel" role="dialog" aria-label={t('blocks.add')}>
      <div className="blk-add-head">
        <strong>{t('blocks.add')}</strong>
        <IconButton icon="x" label={t('common.close')} onClick={onClose} />
      </div>
      <div className="segmented view-switch blk-add-tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'tpl'} className={tab === 'tpl' ? 'on' : ''} onClick={() => setTab('tpl')}>{t('blocks.tabTemplates')}</button>
        <button role="tab" aria-selected={tab === 'empty'} className={tab === 'empty' ? 'on' : ''} onClick={() => setTab('empty')}>{t('blocks.emptyBlocks')}</button>
        {templates.length > 0 && <button role="tab" aria-selected={tab === 'mine'} className={tab === 'mine' ? 'on' : ''} onClick={() => setTab('mine')}>{t('blocks.fromCards')}</button>}
      </div>
      {tab === 'tpl' && (
        mine === null ? <span className="spinner" /> : !mine.length ? (
          <p className="hint">{t('blocks.noTemplates')} <a href="/play/templates">{t('nav.minis.templates')}</a></p>
        ) : (
          <>
            <div className="blk-tpls">
              {mine.map((x) => {
                const add = templateBlocks(x.template, rows, titles);
                const tooBig = moduleSize(add) > room;
                return (
                  <button key={x.id} type="button" className="blk-tpl" disabled={tooBig} title={tooBig ? t('blocks.full') : undefined} onClick={() => {
                    if (unitId) useTpl([unitId], x.id);
                    if (add.length) onAdd(add);
                    else onClose();
                  }}>
                    <span className="blk-tpl-preview" aria-hidden><TemplateCard template={x.template} data={data} labels={{}} /></span>
                    <b>{x.template.name}</b>
                    <small className="muted">{add.length ? t('blocks.tplAdds', { n: add.length }) : t('blocks.tplReady')}</small>
                  </button>
                );
              })}
            </div>
            <p className="hint small">{t(unitId ? 'blocks.tplHint' : 'blocks.tplHintNew')} <a href="/play/templates">{t('nav.minis.templates')}</a></p>
          </>
        )
      )}
      {tab === 'mine' && <input type="search" className="text-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('blocks.search')} aria-label={t('blocks.search')} />}
      {tab === 'empty' && (
        <div className="blk-kinds">
          {BLOCK_KINDS.map((kind) => (
            <button key={kind} type="button" className="blk-kind" onClick={() => onAdd([blankBlock(kind, t(k(`blocks.title.${kind}`)), labels)])}>
              <Icon name={KIND_ICON[kind]} size={18} />
              <b>{t(k(`cards.kind.${kind}`))}</b>
              <small>{t(k(`blocks.desc.${kind}`))}</small>
            </button>
          ))}
        </div>
      )}
      {tab === 'mine' && (
        <ul className="blk-templates">
          {shown.slice(0, 40).map((x, i) => (
            <li key={i}>
              <Icon name={KIND_ICON[x.block.kind]} size={15} />
              <span><b>{x.block.title}</b> <small className="muted">{x.unit} · {t(k(`cards.kind.${x.block.kind}`))}{x.block.kind === 'table' && x.block.cols.length ? ` · ${x.block.cols.filter(Boolean).join(' ')}` : ''}</small></span>
              <button type="button" className="btn small ghost" onClick={() => onAdd([copyBlock(x.block, false)])}>{t('blocks.structure')}</button>
              <button type="button" className="btn small" onClick={() => onAdd([copyBlock(x.block, true)])}>{t('blocks.copy')}</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------- The editor ---------- */

export function CardBlocksEditor({ lines, onChange, unitName = '', templates = [], unitNames = [], unitId }: {
  lines: InfoLine[]; onChange: (l: InfoLine[]) => void; unitName?: string;
  /** Saved unit: a template picked in "Add a block" becomes the template of its card */
  unitId?: string;
  /** Blocks of the player's other cards */
  templates?: { unit: string; block: Block }[];
  /** Names of the player's units, suggested in "can lead" blocks */
  unitNames?: string[];
}) {
  const t = useT();
  const isCost = useIsCost();
  const [advanced, setAdvanced] = useState(false);
  const [open, setOpen] = useState<Set<number>>(() => new Set());
  // An empty card opens on the module library: the quickest start
  const [adding, setAdding] = useState<number | null>(() => (lines.some((x) => !isRefRow(x) && x.t === 't' && String(x.v).startsWith('§section')) || lines.length > 1 ? null : 0));
  const listId = useMemo(() => `units-${Math.random().toString(36).slice(2, 8)}`, []);
  const { lead, blocks } = toBlocks(lines, (x) => isCost(x) || isRefRow(x), { stats: t('cards.sec.profile'), texts: t('cards.sec.rules') });
  const total = lines.length;
  const save = (next: Block[]) => onChange(fromBlocks(lead, next));
  const setBlock = (i: number, b: Block) => save(blocks.map((x, j) => (j === i ? b : x)));
  const move = (from: number, to: number) => {
    save(moveItem(blocks, from, to));
    setOpen(new Set([...open].map((n) => (n === from ? to : n === to ? from : n))));
  };
  const r = useReorder(move);
  const toggle = (i: number) => setOpen((o) => {
    const n = new Set(o);
    if (n.has(i)) n.delete(i);
    else n.add(i);
    return n;
  });
  const insert = (at: number, add: Block[]) => {
    if (!add.length || total + moduleSize(add) > MAX_LINES) return;
    save([...blocks.slice(0, at), ...add, ...blocks.slice(at)]);
    // The new blocks open (a whole sheet: only the first one)
    setOpen(new Set([...[...open].map((n) => (n >= at ? n + add.length : n)), at]));
    setAdding(null);
  };
  const changeKind = (i: number, kind: SectionKind) => {
    const b = blocks[i];
    const c = convertSection(b.rows, b.kind, kind, b.cols, unitName);
    setBlock(i, { ...b, kind, cols: kind === 'table' ? (c.cols.length ? c.cols : ['', '', '']) : [], shapes: kind === 'stats' ? b.shapes : {}, rows: c.rows.filter((x) => kind === 'table' || !isNote(x)) });
  };
  const summary = (b: Block) => t('blocks.rowsN', { n: b.rows.length });

  if (advanced) {
    return (
      <div className="blocks-editor">
        <button type="button" className="link-button" onClick={() => setAdvanced(false)}>← {t('blocks.simple')}</button>
        <InfoEditor lines={lines} onChange={onChange} unitName={unitName} knownCols={templates.filter((x) => x.block.kind === 'table').map((x) => x.block.cols)} />
      </div>
    );
  }
  return (
    <div className="blocks-editor">
      {blocks.length === 0 && <p className="hint">{t('blocks.none')}</p>}
      {blocks.length > 1 && (
        <div className="info-fold-all">
          <button type="button" className="btn small ghost" onClick={() => setOpen(new Set())}>{t('cards.foldAll')}</button>
          <button type="button" className="btn small ghost" onClick={() => setOpen(new Set(blocks.map((_, i) => i)))}>{t('cards.unfoldAll')}</button>
        </div>
      )}
      <div className="blk-blocks" ref={r.box}>
        {blocks.map((b, i) => (
          <section key={i} data-drag className={`blk ${open.has(i) ? 'open' : ''} ${r.itemClass(i)}`}>
            <header className="blk-head">
              <DragHandle {...r.handle(i)} label={t('blocks.drag')} />
              <button type="button" className="blk-toggle" aria-expanded={open.has(i)} onClick={() => toggle(i)}>
                <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6-6 6" /></svg>
                <Icon name={KIND_ICON[b.kind]} size={15} />
                <b>{b.title || '—'}</b>
                <small>{t(k(`cards.kind.${b.kind}`))} · {summary(b)}</small>
              </button>
              <span className="blk-tools">
                <IconButton icon="up" size={14} label={t('colours.layerUp')} disabled={i === 0} onClick={() => move(i, i - 1)} />
                <IconButton icon="down" size={14} label={t('colours.layerDown')} disabled={i === blocks.length - 1} onClick={() => move(i, i + 1)} />
                <IconButton icon="copy" size={14} label={t('blocks.duplicate')} onClick={() => insert(i + 1, [copyBlock(b, true)])} />
                <IconButton icon="trash" size={14} label={t('blocks.delete')} onClick={() => save(blocks.filter((_, j) => j !== i))} />
              </span>
            </header>
            {open.has(i) && (
              <div className="blk-body">
                <div className="blk-settings">
                  <label className="field"><span>{t('blocks.titleLabel')}</span>
                    <input className="text-input" value={b.title} maxLength={LABEL_MAX} onChange={(e) => setBlock(i, { ...b, title: e.target.value })} /></label>
                  <label className="field"><span>{t('cards.kind')}</span>
                    <select className="select" value={b.kind} onChange={(e) => changeKind(i, e.target.value as SectionKind)}>
                      {BLOCK_KINDS.map((kind) => <option key={kind} value={kind}>{t(k(`cards.kind.${kind}`))}</option>)}
                    </select></label>
                </div>
                <BlockOptionsEditor b={b} setBlock={(x) => setBlock(i, x)} />
                <BlockBody b={b} setBlock={(x) => setBlock(i, x)} unitNames={unitNames} listId={`${listId}-${i}`} />
              </div>
            )}
            {i < blocks.length - 1 && adding === i + 1 && <AddBlock templates={templates} rows={lines} unitName={unitName} unitId={unitId} room={MAX_LINES - total} onAdd={(x) => insert(i + 1, x)} onClose={() => setAdding(null)} />}
            {i < blocks.length - 1 && (
              <button type="button" className="blk-insert" onClick={() => setAdding(adding === i + 1 ? null : i + 1)} aria-label={t('blocks.insertHere')} title={t('blocks.insertHere')}>
                <Icon name="plus" size={12} /> <span>{t('blocks.insertHere')}</span>
              </button>
            )}
          </section>
        ))}
        <div className={`blk-end ${r.endClass}`} />
      </div>
      {adding === blocks.length && blocks.length === 0 ? <AddBlock templates={templates} rows={lines} unitName={unitName} unitId={unitId} room={MAX_LINES - total} onAdd={(x) => insert(0, x)} onClose={() => setAdding(null)} /> : null}
      <div className="field-row wrap">
        <button type="button" className="btn primary" disabled={total >= MAX_LINES} onClick={() => setAdding(adding === blocks.length ? null : blocks.length)}>
          <Icon name="plus" size={15} /> {t('blocks.add')}
        </button>
        <button type="button" className="link-button" onClick={() => setAdvanced(true)}>{t('blocks.advanced')}</button>
      </div>
      {adding === blocks.length && blocks.length > 0 && <AddBlock templates={templates} rows={lines} unitName={unitName} unitId={unitId} room={MAX_LINES - total} onAdd={(x) => insert(blocks.length, x)} onClose={() => setAdding(null)} />}
    </div>
  );
}
