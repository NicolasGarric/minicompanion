import { useEffect, useMemo, useRef, useState } from 'react';
import { k, useT } from '../../core/i18n';
import { setPageMeta } from '../../core/seo';
import { useSession } from '../../core/auth/session';
import { Icon, IconButton } from '../../core/ui/ui';
import { cardPhotoOf, unitCost, useHobby, type Army, type Unit } from '../../paint/hobby/store';
import { useInfoOf, usePhotoUrls } from '../../paint/components/UnitCard';
import { SymbolIcon, TemplateCard, toneCss } from '../../paint/components/TemplateCard';
import {
  addChild, cloneNode, CONTAINERS, countNodes, duplicateNode, FIELDS, findNode, indentNode, isContainer, moveNode, newNode, NODE_KINDS, outdentNode,
  parentOf, presetTemplate, PRESETS, removeNode, setStyle, SYMBOLS, tableEdit, TEMPLATE_MAX, TONES, updateNode, wrapNode,
  type CardTemplate, type FieldKey, type NodeKind, type NodeStyle, type PresetId, type TNode, type Tone, type UnitData,
} from '../../paint/hobby/template';
import { createTemplate, deleteTemplate, listTemplates, saveTemplate, useTemplatesOnDevice, useTemplateUse, type StoredTemplate } from '../../paint/hobby/templatesApi';
import { statsRow, sectionRow, type InfoLine } from '../../paint/hobby/cards';

/**
 * My minies › Template Builder (owner decisions 2026-12-03, replaces the cards lab): one free kind of
 * card. Blocks go in blocks (boxes, rows, columns, grids) with texts, unit fields, spreadsheets, stat
 * symbols, the photo, and colours; a template is copied to make the next one (10 per account). Applied
 * to units, its fields fill themselves from each unit's card.
 */

const T = (l: string, v: string): InfoLine => ({ l, t: 't', v });
const N = (l: string, v: number): InfoLine => ({ l, t: 'n', v });
/** Invented example unit, used until the pile has units */
const DEMO: UnitData = {
  name: 'Gardien de la Brume', army: 'Fog Wardens', role: 'leader', cost: 75, models: 1, painted: 1,
  rows: [
    N('Points', 75),
    statsRow('Profile', {}), T('M', '6"'), N('T', 4), T('SV', '3+'), N('W', 5), T('LD', '6+'), N('OC', 1),
    sectionRow('Ranged weapons', 'table', ['Range', 'A', 'BS', 'S', 'AP', 'D']), T('Lance-éclair', '24" | 3 | 2+ | 6 | -2 | 2'),
    sectionRow('Melee weapons', 'table', ['Range', 'A', 'WS', 'S', 'AP', 'D']), T('Hallebarde du phare', 'Melee | 5 | 2+ | 6 | -2 | 2'),
    sectionRow('Abilities'), T('Voile de brume', 'While this model leads a unit, that unit is hidden beyond 12".'),
    sectionRow('Wargear & composition'), T('Composition', '1 Gardien'),
    sectionRow('Keywords', 'chips'), T('Keywords', 'Infantry, Character, Guardian'),
  ],
};

const KIND_ICON: Record<NodeKind, string> = {
  box: 'layers', row: 'split', col: 'menu', grid: 'grid', text: 'label', field: 'link', table: 'chart', symbol: 'star', photo: 'image', divider: 'minus', spacer: 'fit',
};

export function TemplateBuilder() {
  const t = useT();
  const signedIn = useSession((s) => !!s.session);
  const ready = useSession((s) => s.ready);
  const fallback = useTemplatesOnDevice((s) => s.fallback);
  const [list, setList] = useState<StoredTemplate[] | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [draft, setDraft] = useState<CardTemplate | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<'saved' | 'saving' | 'dirty'>('saved');
  const timer = useRef<number>();
  useEffect(() => setPageMeta({ title: t('nav.minis.templates'), description: t('tpl.lead'), noindex: true }), [t]);

  const load = async (pick?: string) => {
    try {
      const l = await listTemplates(signedIn);
      setList(l);
      const id = pick ?? current ?? l[0]?.id ?? null;
      const x = l.find((y) => y.id === id) ?? l[0];
      setCurrent(x?.id ?? null);
      setDraft(x?.template ?? null);
      setSelected(x?.template.root.id ?? null);
    } catch (e) {
      setError((e as { message?: string }).message ?? 'error');
      setList([]);
    }
  };
  useEffect(() => {
    if (ready) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, signedIn]);

  /** Every edit is saved 0.8 s after the last one. */
  const edit = (next: CardTemplate) => {
    setDraft(next);
    setSaved('dirty');
    clearTimeout(timer.current);
    const id = current;
    timer.current = window.setTimeout(async () => {
      if (!id) return;
      setSaved('saving');
      try {
        await saveTemplate(id, next);
        setList((l) => l?.map((x) => (x.id === id ? { ...x, template: next } : x)) ?? l);
        setSaved('saved');
      } catch (e) {
        setError((e as { message?: string }).message ?? 'error');
      }
    }, 800);
  };
  const editRoot = (root: TNode) => draft && edit({ ...draft, root });

  const create = async (tpl: CardTemplate) => {
    setError(null);
    try {
      const id = await createTemplate(tpl, signedIn);
      await load(id);
    } catch (e) {
      const m = (e as { message?: string }).message ?? 'error';
      setError(m.includes('too_many_templates') ? t('games.error.too_many_templates') : m);
    }
  };
  const full = (list?.length ?? 0) >= TEMPLATE_MAX.templates;
  const node = draft && selected ? findNode(draft.root, selected) : null;

  return (
    <div className="tpl-page">
      <div className="page-head">
        <div>
          <h1>{t('nav.minis.templates')}</h1>
          <p className="lead">{t('tpl.lead')}</p>
        </div>
        <span className="tag">{t('tpl.count', { n: list?.length ?? 0, max: TEMPLATE_MAX.templates })}</span>
      </div>
      {!signedIn && <p className="hint small">{t('tpl.deviceOnly')}</p>}
      {signedIn && fallback && <p className="notice small">{t('tpl.notInstalled')}</p>}
      {error && <p className="error" role="alert">{error}</p>}

      <div className="tpl-bar">
        <div className="tpl-picks" role="tablist">
          {list?.map((x) => (
            <button key={x.id} role="tab" aria-selected={x.id === current} className={`chip ${x.id === current ? 'on' : ''}`}
              onClick={() => { setCurrent(x.id); setDraft(x.template); setSelected(x.template.root.id); }}>{x.template.name}</button>
          ))}
        </div>
        <NewTemplate disabled={full} onCreate={(p) => create(presetTemplate(p, t(k(`tpl.preset.${p}`))))} />
        {full && <span className="hint small">{t('games.error.too_many_templates')}</span>}
      </div>

      {list === null ? <span className="spinner" /> : !draft || !current ? (
        <p className="hint">{t('tpl.none')}</p>
      ) : (
        <>
          <div className="field-row wrap tpl-head">
            <label className="field"><span>{t('tpl.name')}</span>
              <input className="text-input" value={draft.name} maxLength={TEMPLATE_MAX.name} onChange={(e) => edit({ ...draft, name: e.target.value })} /></label>
            <label className="field"><span>{t('tpl.ratio')}</span>
              <select className="select" value={draft.ratio} onChange={(e) => edit({ ...draft, ratio: e.target.value as CardTemplate['ratio'] })}>
                {(['card', 'square', 'wide', 'free'] as const).map((r) => <option key={r} value={r}>{t(k(`tpl.ratio.${r}`))}</option>)}
              </select></label>
            <button type="button" className="btn small" disabled={full} onClick={() => create({ ...draft, name: t('tpl.copyOf', { name: draft.name }).slice(0, TEMPLATE_MAX.name), root: cloneNode(draft.root) })}>
              <Icon name="copy" size={14} /> {t('tpl.copy')}
            </button>
            <button type="button" className="btn small danger-ghost" onClick={async () => {
              if (!confirm(t('tpl.deleteConfirm', { name: draft.name }))) return;
              await deleteTemplate(current).catch((e) => setError(String(e?.message ?? e)));
              setCurrent(null);
              await load('');
            }}><Icon name="trash" size={14} /> {t('tpl.delete')}</button>
            <span className="hint small" role="status">{t(k(`tpl.save.${saved}`))}</span>
          </div>

          <div className="tpl-panes">
            <section className="card tpl-tree-pane">
              <h2>{t('tpl.structure')}</h2>
              <Tree root={draft.root} selected={selected} onPick={setSelected} />
              <AddBlock root={draft.root} selected={selected} onAdd={(root, id) => { editRoot(root); setSelected(id); }} />
              {node && <NodeTools root={draft.root} node={node} onChange={editRoot} onSelect={setSelected} />}
            </section>
            <section className="tpl-preview-pane">
              <h2>{t('tpl.preview')}</h2>
              <Preview template={draft} selected={selected} onPick={setSelected} />
            </section>
            <section className="card tpl-inspector">
              <h2>{node ? t(k(`tpl.kind.${node.kind}`)) : t('tpl.inspector')}</h2>
              {node ? <Inspector node={node} onChange={(patch) => editRoot(updateNode(draft.root, node.id, patch))} onStyle={(p) => editRoot(setStyle(draft.root, node.id, p))} /> : <p className="hint">{t('tpl.pickBlock')}</p>}
            </section>
          </div>
          <ApplyPanel templateId={current} template={draft} />
        </>
      )}
    </div>
  );
}

function NewTemplate({ disabled, onCreate }: { disabled: boolean; onCreate: (p: PresetId) => void }) {
  const t = useT();
  const [p, setP] = useState<PresetId>('character');
  return (
    <span className="field-row tpl-new">
      <select className="select" value={p} onChange={(e) => setP(e.target.value as PresetId)} aria-label={t('tpl.startFrom')}>
        {PRESETS.map((x) => <option key={x} value={x}>{t(k(`tpl.preset.${x}`))}</option>)}
      </select>
      <button type="button" className="btn small primary" disabled={disabled} onClick={() => onCreate(p)}><Icon name="plus" size={14} /> {t('tpl.new')}</button>
    </span>
  );
}

/** The blocks as an indented tree; a click selects one. */
function Tree({ root, selected, onPick }: { root: TNode; selected: string | null; onPick: (id: string) => void }) {
  const t = useT();
  const label = (n: TNode) => {
    if (n.kind === 'text') return n.text?.slice(0, 24) || '…';
    if (n.kind === 'field' || (n.kind === 'table' && n.field)) return `{${n.field}}`;
    if (n.kind === 'symbol') return `${n.text ?? ''} ${n.field ? `{${n.field}}` : n.value ?? ''}`;
    if (n.kind === 'grid') return `${n.cols} ×`;
    return n.children ? `${n.children.length}` : '';
  };
  const Item = ({ n, depth }: { n: TNode; depth: number }) => (
    <li>
      <button type="button" className={`tpl-tree-item ${selected === n.id ? 'on' : ''}`} style={{ paddingLeft: `${0.4 + depth * 0.9}rem` }} onClick={() => onPick(n.id)}>
        <Icon name={KIND_ICON[n.kind]} size={13} /> <b>{t(k(`tpl.kind.${n.kind}`))}</b> <small className="muted">{label(n)}</small>
        {n.style?.bg && <i className="tpl-swatch" style={{ background: toneCss(n.style.bg) }} />}
      </button>
      {n.children && n.children.length > 0 && <ul>{n.children.map((c) => <Item key={c.id} n={c} depth={depth + 1} />)}</ul>}
    </li>
  );
  return <ul className="tpl-tree" style={{ ['--tpl-army' as string]: '#c8693a' }}><Item n={root} depth={0} /></ul>;
}

/** Adds a block inside the selected container, or right after the selected block. */
function AddBlock({ root, selected, onAdd }: { root: TNode; selected: string | null; onAdd: (root: TNode, id: string) => void }) {
  const t = useT();
  const sel = selected ? findNode(root, selected) : null;
  const inside = sel && isContainer(sel.kind);
  const full = countNodes(root) >= TEMPLATE_MAX.nodes;
  const add = (kind: NodeKind) => {
    const n = newNode(kind, kind === 'text' ? { text: t('tpl.newText') } : {});
    if (inside) return onAdd(addChild(root, sel!.id, n), n.id);
    const p = sel ? parentOf(root, sel.id) : null;
    onAdd(p ? addChild(root, p.parent.id, n, p.index + 1) : addChild(root, root.id, n), n.id);
  };
  return (
    <div className="tpl-add">
      <span className="hint small">{t(inside ? 'tpl.addInside' : 'tpl.addAfter')}</span>
      <div className="tpl-add-grid">
        {NODE_KINDS.map((kind) => (
          <button key={kind} type="button" className="btn small ghost" disabled={full} onClick={() => add(kind)} title={t(k(`tpl.kindHint.${kind}`))}>
            <Icon name={KIND_ICON[kind]} size={13} /> {t(k(`tpl.kind.${kind}`))}
          </button>
        ))}
      </div>
    </div>
  );
}

function NodeTools({ root, node, onChange, onSelect }: { root: TNode; node: TNode; onChange: (r: TNode) => void; onSelect: (id: string | null) => void }) {
  const t = useT();
  const isRoot = node.id === root.id;
  return (
    <div className="tpl-tools">
      <IconButton icon="up" label={t('tpl.up')} size={15} disabled={isRoot} onClick={() => onChange(moveNode(root, node.id, -1))} />
      <IconButton icon="down" label={t('tpl.down')} size={15} disabled={isRoot} onClick={() => onChange(moveNode(root, node.id, 1))} />
      <IconButton icon="undo" label={t('tpl.outdent')} size={15} disabled={isRoot} onClick={() => onChange(outdentNode(root, node.id))} />
      <IconButton icon="redo" label={t('tpl.indent')} size={15} disabled={isRoot} onClick={() => onChange(indentNode(root, node.id))} />
      <IconButton icon="copy" label={t('tpl.duplicate')} size={15} disabled={isRoot} onClick={() => onChange(duplicateNode(root, node.id))} />
      {(['row', 'col', 'box'] as const).map((w) => (
        <button key={w} type="button" className="btn small ghost" onClick={() => onChange(wrapNode(root, node.id, w))}>{t(k(`tpl.wrap.${w}`))}</button>
      ))}
      <IconButton icon="trash" label={t('tpl.remove')} size={15} disabled={isRoot} onClick={() => { const p = parentOf(root, node.id); onChange(removeNode(root, node.id)); onSelect(p?.parent.id ?? null); }} />
    </div>
  );
}

/** The card with a unit of the pile (or the example unit). */
function Preview({ template, selected, onPick }: { template: CardTemplate; selected: string | null; onPick: (id: string) => void }) {
  const t = useT();
  const armies = useHobby((s) => s.armies);
  const units = useMemo(() => armies.flatMap((a) => a.units.map((u) => ({ a, u }))), [armies]);
  const [pick, setPick] = useState('');
  const x = units.find((y) => y.u.id === pick) ?? units[0];
  const { data, photo, army } = useUnitData(x?.a, x?.u);
  const labels = useFieldLabels();
  return (
    <>
      <label className="field"><span>{t('tpl.sample')}</span>
        <select className="select" value={x?.u.id ?? ''} onChange={(e) => setPick(e.target.value)}>
          {!units.length && <option value="">{DEMO.name}</option>}
          {units.map((y) => <option key={y.u.id} value={y.u.id}>{y.a.name} · {y.u.name}</option>)}
        </select></label>
      <div className="tpl-stage">
        <TemplateCard template={template} data={data} photo={photo} army={army} labels={labels} selected={selected} onPick={onPick} />
      </div>
    </>
  );
}

/** Unit data for the fields (cost, models, card rows) and its photo. */
export function useUnitData(a?: Army, u?: Unit): { data: UnitData; photo?: string; army: string } {
  const infoOf = useInfoOf();
  const t = useT();
  const ph = u ? cardPhotoOf(u) : undefined;
  const urls = usePhotoUrls(ph ? [ph] : []);
  if (!a || !u) return { data: DEMO, army: '#5b3a8c' };
  return {
    data: { name: u.name, army: a.name, role: t(k(`role.${u.role}`)), cost: unitCost(u, [a.costLabel ?? '', 'points', 'pts']), models: u.count, painted: u.painted, note: u.note, rows: infoOf(u) },
    photo: ph ? urls.get(ph.id) : undefined,
    army: a.colour,
  };
}

export function useFieldLabels(): Record<string, string> {
  const t = useT();
  return Object.fromEntries(FIELDS.map((f) => [f, t(k(`tpl.field.${f}`))]));
}

function ToneSelect({ label, value, onChange }: { label: string; value?: Tone; onChange: (v?: Tone) => void }) {
  const t = useT();
  const custom = value?.startsWith('#');
  return (
    <label className="field tpl-tone"><span>{label}</span>
      <span className="field-row">
        <select className="select" value={custom ? 'custom' : value ?? ''} onChange={(e) => onChange(e.target.value === 'custom' ? '#1d2a5b' : (e.target.value || undefined) as Tone | undefined)}>
          <option value="">—</option>
          {TONES.map((x) => <option key={x} value={x}>{t(k(`tpl.tone.${x}`))}</option>)}
          <option value="custom">{t('tpl.tone.custom')}</option>
        </select>
        {custom && <input type="color" value={value} onChange={(e) => onChange(e.target.value as Tone)} aria-label={label} />}
        {value && !custom && <i className="tpl-swatch big" style={{ background: toneCss(value), ['--tpl-army' as string]: '#c8693a' }} />}
      </span>
    </label>
  );
}

function Seg<T extends string | number>({ label, value, options, names, onChange }: { label: string; value?: T; options: readonly T[]; names?: (v: T) => string; onChange: (v?: T) => void }) {
  return (
    <div className="field tpl-seg"><span>{label}</span>
      <div className="segmented small">
        {options.map((o) => (
          <button key={String(o)} type="button" className={value === o ? 'on' : ''} onClick={() => onChange(value === o ? undefined : o)}>{names ? names(o) : String(o)}</button>
        ))}
      </div>
    </div>
  );
}

function Inspector({ node, onChange, onStyle }: { node: TNode; onChange: (p: Partial<TNode>) => void; onStyle: (p: Partial<NodeStyle>) => void }) {
  const t = useT();
  const s = node.style ?? {};
  const fieldOptions = (allowTables: boolean) => FIELDS.filter((f) => allowTables || !['ranged', 'melee', 'abilities', 'profile'].includes(f));
  const FieldPick = ({ value, onPick, tables = true, none = false }: { value?: FieldKey; onPick: (f?: FieldKey) => void; tables?: boolean; none?: boolean }) => {
    const known = value && (FIELDS as readonly string[]).includes(value);
    const [kind, ...rest] = (!known && value ? value : '').split(':');
    return (
      <div className="field-col">
        <label className="field"><span>{t('tpl.field')}</span>
          <select className="select" value={known ? value : value ? kind : ''} onChange={(e) => {
            const v = e.target.value;
            onPick(!v ? undefined : ['section', 'stat', 'row'].includes(v) ? (`${v}:${rest.join(':') || (v === 'stat' ? 'M' : '')}` as FieldKey) : (v as FieldKey));
          }}>
            {none && <option value="">{t('tpl.noField')}</option>}
            {fieldOptions(tables).map((f) => <option key={f} value={f}>{t(k(`tpl.field.${f}`))}</option>)}
            <option value="stat">{t('tpl.field.stat')}</option>
            {tables && <option value="section">{t('tpl.field.section')}</option>}
            <option value="row">{t('tpl.field.row')}</option>
          </select></label>
        {!known && value && (
          <label className="field"><span>{t(k(`tpl.field.${kind}Name`))}</span>
            <input className="text-input" value={rest.join(':')} maxLength={80} onChange={(e) => onPick(`${kind}:${e.target.value}` as FieldKey)} /></label>
        )}
      </div>
    );
  };
  return (
    <div className="field-col tpl-inspect">
      {node.kind === 'grid' && (
        <Seg label={t('tpl.cols')} value={node.cols} options={[1, 2, 3, 4, 5, 6] as const} onChange={(v) => onChange({ cols: v ?? 2 })} />
      )}
      {node.kind === 'text' && (
        <label className="field"><span>{t('tpl.text')}</span>
          <textarea className="text-input" rows={3} maxLength={TEMPLATE_MAX.text} value={node.text ?? ''} onChange={(e) => onChange({ text: e.target.value })} /></label>
      )}
      {node.kind === 'field' && (
        <>
          <FieldPick value={node.field} onPick={(f) => onChange({ field: f ?? 'name' })} />
          <label className="check"><input type="checkbox" checked={!!node.bare} onChange={(e) => onChange({ bare: e.target.checked || undefined })} /> {t('tpl.bare')}</label>
        </>
      )}
      {node.kind === 'table' && (
        <>
          <FieldPick value={node.field} onPick={(f) => onChange({ field: f })} none />
          {!node.field && <SheetEditor cells={node.cells ?? [['']]} onChange={(cells) => onChange({ cells })} />}
        </>
      )}
      {node.kind === 'symbol' && (
        <>
          <div className="field"><span>{t('tpl.symbol')}</span>
            <div className="tpl-symbols">
              {SYMBOLS.map((sh) => (
                <button key={sh} type="button" className={`tpl-symbol-pick ${node.symbol === sh ? 'on' : ''}`} onClick={() => onChange({ symbol: sh })} aria-label={sh}>
                  <SymbolIcon shape={sh} label="" value="" style={{ bg: node.style?.bg ?? 'army' }} />
                </button>
              ))}
            </div>
          </div>
          <label className="field"><span>{t('tpl.symbolLabel')}</span><input className="text-input" maxLength={20} value={node.text ?? ''} onChange={(e) => onChange({ text: e.target.value })} /></label>
          <FieldPick value={node.field} onPick={(f) => onChange({ field: f })} tables={false} none />
          {!node.field && <label className="field"><span>{t('tpl.symbolValue')}</span><input className="text-input" maxLength={20} value={node.value ?? ''} onChange={(e) => onChange({ value: e.target.value })} /></label>}
        </>
      )}

      <h3>{t('tpl.colours')}</h3>
      <ToneSelect label={t(node.kind === 'symbol' ? 'tpl.fill' : 'tpl.bg')} value={s.bg} onChange={(v) => onStyle({ bg: v })} />
      <ToneSelect label={t('tpl.color')} value={s.color} onChange={(v) => onStyle({ color: v })} />
      <Seg label={t('tpl.border')} value={s.border} options={['none', 'thin', 'thick'] as const} names={(v) => t(k(`tpl.border.${v}`))} onChange={(v) => onStyle({ border: v })} />
      {(s.border && s.border !== 'none') || node.kind === 'symbol' ? <ToneSelect label={t('tpl.borderColor')} value={s.borderColor} onChange={(v) => onStyle({ borderColor: v })} /> : null}

      <h3>{t('tpl.layout')}</h3>
      <Seg label={t('tpl.pad')} value={s.pad} options={[0, 1, 2, 3] as const} onChange={(v) => onStyle({ pad: v })} />
      {CONTAINERS.includes(node.kind) && <Seg label={t('tpl.gap')} value={s.gap} options={[0, 1, 2, 3] as const} onChange={(v) => onStyle({ gap: v })} />}
      <Seg label={t('tpl.radius')} value={s.radius} options={[0, 1, 2, 3] as const} onChange={(v) => onStyle({ radius: v })} />
      <Seg label={t('tpl.align')} value={s.align} options={['start', 'center', 'end', 'stretch'] as const} names={(v) => t(k(`tpl.align.${v}`))} onChange={(v) => onStyle({ align: v })} />
      {(node.kind === 'row' || node.kind === 'col' || node.kind === 'box') && (
        <Seg label={t('tpl.justify')} value={s.justify} options={['start', 'center', 'end', 'between'] as const} names={(v) => t(k(`tpl.justify.${v}`))} onChange={(v) => onStyle({ justify: v })} />
      )}
      <Seg label={t('tpl.grow')} value={s.grow} options={[1, 2, 3, 4, 6, 8, 12] as const} onChange={(v) => onStyle({ grow: v })} />

      <h3>{t('tpl.textStyle')}</h3>
      <Seg label={t('tpl.size')} value={s.size} options={['xs', 's', 'm', 'l', 'xl'] as const} names={(v) => v.toUpperCase()} onChange={(v) => onStyle({ size: v })} />
      <Seg label={t('tpl.font')} value={s.font} options={['body', 'display', 'condensed'] as const} names={(v) => t(k(`tpl.font.${v}`))} onChange={(v) => onStyle({ font: v })} />
      <div className="field-row wrap">
        <label className="check"><input type="checkbox" checked={s.weight === 'bold'} onChange={(e) => onStyle({ weight: e.target.checked ? 'bold' : undefined })} /> {t('tpl.bold')}</label>
        <label className="check"><input type="checkbox" checked={!!s.italic} onChange={(e) => onStyle({ italic: e.target.checked || undefined })} /> {t('tpl.italic')}</label>
        <label className="check"><input type="checkbox" checked={!!s.upper} onChange={(e) => onStyle({ upper: e.target.checked || undefined })} /> {t('tpl.upper')}</label>
      </div>
    </div>
  );
}

/** A small spreadsheet: edit the cells, add or remove rows and columns. */
function SheetEditor({ cells, onChange }: { cells: string[][]; onChange: (c: string[][]) => void }) {
  const t = useT();
  const w = Math.max(1, ...cells.map((r) => r.length));
  return (
    <div className="tpl-sheet">
      <div className="tpl-sheet-scroll">
        <table>
          <tbody>
            {cells.map((r, i) => (
              <tr key={i}>
                {Array.from({ length: w }, (_, j) => (
                  <td key={j}><input className={`text-input ${i === 0 ? 'head' : ''}`} value={r[j] ?? ''} maxLength={TEMPLATE_MAX.cellText} aria-label={`${i + 1}:${j + 1}`}
                    onChange={(e) => onChange(tableEdit(cells, { set: [i, j, e.target.value] }))} /></td>
                ))}
                <td><IconButton icon="x" label={t('tpl.delRow')} size={12} disabled={cells.length < 2} onClick={() => onChange(tableEdit(cells, { delRow: i }))} /></td>
              </tr>
            ))}
            <tr>
              {Array.from({ length: w }, (_, j) => (
                <td key={j}><IconButton icon="x" label={t('tpl.delCol')} size={12} disabled={w < 2} onClick={() => onChange(tableEdit(cells, { delCol: j }))} /></td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <div className="field-row">
        <button type="button" className="btn small ghost" onClick={() => onChange(tableEdit(cells, { addRow: true }))}><Icon name="plus" size={12} /> {t('tpl.addRow')}</button>
        <button type="button" className="btn small ghost" onClick={() => onChange(tableEdit(cells, { addCol: true }))}><Icon name="plus" size={12} /> {t('tpl.addCol')}</button>
      </div>
      <p className="hint small">{t('tpl.sheetHint')}</p>
    </div>
  );
}

/** Use this template for units of an army (their cards in My miniatures follow it). */
function ApplyPanel({ templateId, template }: { templateId: string; template: CardTemplate }) {
  const t = useT();
  const armies = useHobby((s) => s.armies);
  const { use, set } = useTemplateUse();
  const [army, setArmy] = useState(armies[0]?.id ?? '');
  const a = armies.find((x) => x.id === army);
  if (!armies.length) return <p className="hint">{t('tpl.applyNoArmy')}</p>;
  const units = a?.units ?? [];
  const using = units.filter((u) => use[u.id] === templateId);
  return (
    <section className="card tpl-apply">
      <h2>{t('tpl.apply', { name: template.name })}</h2>
      <div className="field-row wrap">
        <select className="select" value={army} onChange={(e) => setArmy(e.target.value)} aria-label={t('pile.armyName')}>
          {armies.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
        <button type="button" className="btn small" onClick={() => set(units.map((u) => u.id), templateId)}>{t('tpl.applyAll')}</button>
        <button type="button" className="btn small ghost" disabled={!using.length} onClick={() => set(using.map((u) => u.id), null)}>{t('tpl.applyNone')}</button>
        <span className="hint small">{t('tpl.applyCount', { n: using.length, all: units.length })}</span>
      </div>
      <ul className="tpl-apply-units">
        {units.map((u) => (
          <li key={u.id}>
            <label className="check"><input type="checkbox" checked={use[u.id] === templateId} onChange={(e) => set([u.id], e.target.checked ? templateId : null)} /> {u.name}</label>
          </li>
        ))}
      </ul>
      <p className="hint small">{t('tpl.applyHint')}</p>
    </section>
  );
}
