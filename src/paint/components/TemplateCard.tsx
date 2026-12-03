import type { CSSProperties, ReactNode } from 'react';
import { fieldValue, type CardTemplate, type FieldValue, type NodeStyle, type SymbolShape, type TNode, type Tone, type UnitData } from '../hobby/template';

/**
 * A card drawn from a template (Template Builder, 2026-12-03): blocks nested in blocks, styled with the
 * app's tones (the army's ink follows the unit) or any colour; field blocks show the unit's data.
 */
const TONE: Record<string, string> = {
  army: 'var(--tpl-army)', ink: 'var(--ink2)', pink: 'var(--ink1)', yellow: 'var(--ink3)', paper: 'var(--paper)', surface: 'var(--surface)',
  white: '#ffffff', black: '#151515', alert: 'var(--danger)', ok: 'var(--ok)',
};
export const toneCss = (t?: Tone) => (t ? TONE[t] ?? t : undefined);
const SPACE = ['0', '0.25rem', '0.5rem', '0.9rem'];
const RADIUS = ['0', '0.25rem', '0.6rem', '999px'];
const SIZE = { xs: '0.7rem', s: '0.82rem', m: '0.95rem', l: '1.2rem', xl: '1.6rem' } as const;
const FONT = { body: 'var(--font)', display: 'var(--display)', condensed: 'var(--condensed)' } as const;
const JUSTIFY = { start: 'flex-start', center: 'center', end: 'flex-end', between: 'space-between' } as const;

function css(s: NodeStyle = {}, kind: TNode['kind']): CSSProperties {
  const o: CSSProperties = {};
  if (s.bg) o.background = toneCss(s.bg);
  if (s.color) o.color = toneCss(s.color);
  if (s.border && s.border !== 'none') o.border = `${s.border === 'thick' ? 3 : 1}px solid ${toneCss(s.borderColor) ?? 'currentColor'}`;
  if (s.radius != null) o.borderRadius = RADIUS[s.radius];
  if (s.pad != null) o.padding = SPACE[s.pad];
  if (s.gap != null) o.gap = SPACE[s.gap];
  if (s.size) o.fontSize = SIZE[s.size];
  if (s.weight) o.fontWeight = s.weight === 'bold' ? 700 : 400;
  if (s.font) o.fontFamily = FONT[s.font];
  if (s.upper) o.textTransform = 'uppercase';
  if (s.italic) o.fontStyle = 'italic';
  if (s.grow) o.flex = `${s.grow} 1 0`;
  if (s.align) {
    if (kind === 'row' || kind === 'col' || kind === 'box' || kind === 'grid') o.alignItems = s.align === 'stretch' ? 'stretch' : s.align === 'start' ? 'flex-start' : s.align === 'end' ? 'flex-end' : 'center';
    else o.textAlign = s.align === 'stretch' ? 'justify' : s.align;
  }
  if (s.justify) o.justifyContent = JUSTIFY[s.justify];
  return o;
}

const SHAPES: Record<SymbolShape, string> = {
  box: 'M4 4h40v40H4z',
  round: 'M24 3a21 21 0 1 0 0.01 0z',
  shield: 'M24 3l19 6v14c0 12-8 19-19 23C13 42 5 35 5 23V9z',
  diamond: 'M24 2l22 22-22 22L2 24z',
  hex: 'M13 4h22l11 20-11 20H13L2 24z',
  star: 'M24 2l6.5 14 15 1.6-11.3 10 3.3 15L24 35l-13.5 7.6 3.3-15L2.5 17.6l15-1.6z',
  heart: 'M24 44S3 31 3 16A10.5 10.5 0 0 1 24 11a10.5 10.5 0 0 1 21 5c0 15-21 28-21 28z',
};

export function SymbolIcon({ shape, label, value, style }: { shape: SymbolShape; label: string; value: string; style?: NodeStyle }) {
  return (
    <span className="tpl-symbol" style={{ color: toneCss(style?.color) }}>
      <svg viewBox="0 0 48 48" aria-hidden>
        <path d={SHAPES[shape]} fill={toneCss(style?.bg) ?? 'var(--tpl-army)'} stroke={toneCss(style?.borderColor) ?? 'var(--ink2)'} strokeWidth="2.5" />
      </svg>
      <b>{value || '–'}</b>
      {label && <small>{label}</small>}
    </span>
  );
}

function FieldView({ v, bare }: { v: FieldValue; bare?: boolean }) {
  const label = !bare && v.label ? <span className="tpl-field-label">{v.label}</span> : null;
  if (v.type === 'text') return <>{label}<span className="tpl-field-text">{v.text}</span></>;
  if (v.type === 'stats') {
    return <>{label}<span className="tpl-stats">{v.stats.map(([l, x]) => <span key={l}><small>{l}</small><b>{x}</b></span>)}</span></>;
  }
  if (v.type === 'list') {
    return <>{label}<dl className="tpl-list">{v.items.map((it, i) => <div key={i}><dt>{it.name}</dt><dd>{it.text}</dd></div>)}</dl></>;
  }
  return (
    <>{label}
      <div className="tpl-table-wrap">
        <table className="tpl-table">
          <thead><tr>{v.head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
          <tbody>{v.rows.map((r, i) => <tr key={i}>{r.map((c, j) => (j === 0 ? <th key={j} scope="row">{c}</th> : <td key={j}>{c}</td>))}</tr>)}</tbody>
        </table>
      </div>
    </>
  );
}

export interface TemplateRenderOpts {
  data: UnitData;
  photo?: string;
  labels: Record<string, string>;
  /** Builder: highlight and pick blocks */
  selected?: string | null;
  onPick?: (id: string) => void;
}

function NodeView({ n, o }: { n: TNode; o: TemplateRenderOpts }) {
  const style = css(n.style, n.kind);
  const pick = o.onPick ? (e: React.MouseEvent) => { e.stopPropagation(); o.onPick!(n.id); } : undefined;
  const cls = `tpl-node tpl-k-${n.kind} ${o.selected === n.id ? 'tpl-selected' : ''}`;
  let body: ReactNode = null;
  switch (n.kind) {
    case 'box': case 'row': case 'col':
      body = n.children?.map((c) => <NodeView key={c.id} n={c} o={o} />);
      if (!n.children?.length && o.onPick) body = <span className="tpl-empty">+</span>;
      break;
    case 'grid':
      style.gridTemplateColumns = `repeat(${n.cols ?? 2}, minmax(0, 1fr))`;
      body = n.children?.map((c) => <NodeView key={c.id} n={c} o={o} />);
      if (!n.children?.length && o.onPick) body = <span className="tpl-empty">+</span>;
      break;
    case 'text':
      body = n.text || (o.onPick ? <span className="tpl-empty">Aa</span> : null);
      break;
    case 'field': {
      const v = n.field ? fieldValue(n.field, o.data, o.labels) : null;
      body = v ? <FieldView v={v} bare={n.bare} /> : <span className="tpl-empty">{o.onPick ? `{${n.field}}` : ''}</span>;
      break;
    }
    case 'table': {
      const v = n.field ? fieldValue(n.field, o.data, o.labels) : null;
      if (v) body = <FieldView v={v} bare />;
      else {
        const [h, ...rows] = n.cells ?? [['']];
        body = (
          <div className="tpl-table-wrap">
            <table className="tpl-table">
              <thead><tr>{h.map((c, i) => <th key={i}>{c}</th>)}</tr></thead>
              <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
            </table>
          </div>
        );
      }
      break;
    }
    case 'symbol': {
      const v = n.field ? fieldValue(n.field, o.data, o.labels) : null;
      body = <SymbolIcon shape={n.symbol ?? 'box'} label={n.text ?? ''} value={v?.type === 'text' ? v.text : n.value ?? ''} style={n.style} />;
      break;
    }
    case 'photo':
      body = o.photo ? <img src={o.photo} alt="" /> : <span className="tpl-photo-empty" aria-hidden>▦</span>;
      break;
    case 'divider': case 'spacer':
      break;
  }
  if (n.kind === 'symbol') {
    // The symbol draws its own colours
    delete style.background;
    delete style.color;
    delete style.border;
  }
  return <div className={cls} style={style} onClick={pick}>{body}</div>;
}

/** The card: one template, one unit. */
export function TemplateCard({ template, army = '#1d2a5b', ...o }: TemplateRenderOpts & { template: CardTemplate; army?: string }) {
  return (
    <div className={`tpl-card tpl-ratio-${template.ratio}`} style={{ ['--tpl-army' as string]: army }}>
      <NodeView n={template.root} o={o} />
    </div>
  );
}
