import { useEffect, useMemo, useState } from 'react';
import { k, localeOf, useLang, useT } from '../../core/i18n';
import { setPageMeta } from '../../core/seo';
import { Icon, IconButton } from '../../core/ui/ui';
import { useHobby, type Unit } from '../hobby/store';
import { dayOf, GOAL_STAGES, goalProgress, monthGrid, sortGoals, stageReached, type Goal, type GoalStage } from '../hobby/planner';
import { usePlanner } from '../hobby/plannerStore';
import { db } from '../storage/db';
import type { ProjectMeta } from '../types';
import { useStore } from '../store';
import { navigate } from '../../core/router';

/**
 * PAINT › To Do list (owner decisions 2026-12-03, replaces "My projects"): painting goals tied to the
 * pile of shame, placed on a calendar and validated as the painting goes. Validating a goal moves its
 * unit to the goal's stage. The colour schemes (former projects) are below, and a goal can use one.
 */
export function Todo() {
  const t = useT();
  const lang = useLang((s) => s.lang);
  const armies = useHobby((s) => s.armies);
  const { goals, addGoal, updateGoal, removeGoal } = usePlanner();
  const today = dayOf(new Date());
  const [month, setMonth] = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; });
  const [picked, setPicked] = useState<string>(today);
  const [projects, setProjects] = useState<ProjectMeta[]>([]);
  useEffect(() => setPageMeta({ title: t('nav.paint.todo'), description: t('todo.lead') }), [t]);
  useEffect(() => {
    db.listProjects().then(setProjects, () => setProjects([]));
  }, []);

  const units = useMemo(() => armies.flatMap((a) => a.units.map((u) => ({ army: a, unit: u }))), [armies]);
  const unitOf = (g: Goal) => units.find((x) => x.unit.id === g.unitId);
  const grid = monthGrid(month.y, month.m);
  const byDay = useMemo(() => {
    const m = new Map<string, Goal[]>();
    for (const g of goals) m.set(g.day, [...(m.get(g.day) ?? []), g]);
    return m;
  }, [goals]);
  const sorted = sortGoals(goals, today);
  const first = dayOf(new Date(month.y, month.m, 1));
  const last = dayOf(new Date(month.y, month.m + 1, 0));
  const prog = goalProgress(goals, first, last);
  const monthName = new Intl.DateTimeFormat(localeOf(lang), { month: 'long', year: 'numeric' }).format(new Date(month.y, month.m, 1));
  const weekdays = Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(localeOf(lang), { weekday: 'narrow' }).format(new Date(2026, 10, 30 + i)));
  const fmt = (d: string) => new Intl.DateTimeFormat(localeOf(lang), { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(`${d}T12:00:00`));

  /** Validating a goal moves its unit forward (never back). */
  const validate = (g: Goal, done: boolean) => {
    updateGoal(g.id, { doneAt: done ? Date.now() : undefined });
    const x = unitOf(g);
    if (done && x && g.stage && !stageReached(x.unit.stage, g.stage)) {
      const painted = g.stage === 'painted' || g.stage === 'based' ? x.unit.count : x.unit.painted;
      useHobby.getState().updateUnit(x.army.id, x.unit.id, { stage: g.stage, painted, ...(painted === x.unit.count && !x.unit.doneAt ? { doneAt: Date.now() } : null) });
    }
  };

  const GoalRow = ({ g }: { g: Goal }) => {
    const x = unitOf(g);
    const proj = projects.find((p) => p.id === g.projectId);
    return (
      <li className={`todo-goal ${g.doneAt ? 'done' : g.day < today ? 'late' : ''}`} style={x ? { ['--army' as string]: x.army.colour } : undefined}>
        <label className="check">
          <input type="checkbox" checked={!!g.doneAt} onChange={(e) => validate(g, e.target.checked)} aria-label={t('todo.validate')} />
        </label>
        <span className="todo-what">
          <strong>{g.title || x?.unit.name || '—'}</strong>
          <small className="muted">
            {[fmt(g.day), x ? `${x.army.name} · ${x.unit.name}` : null, g.stage ? t(k(`stage.${g.stage}`)) : null].filter(Boolean).join(' · ')}
          </small>
          {proj && (
            <button type="button" className="link small" onClick={async () => { if (await useStore.getState().openProject(proj.id)) navigate('paint/editor'); }}>
              <Icon name="palette" size={12} /> {proj.name}
            </button>
          )}
        </span>
        <IconButton icon="trash" label={t('todo.remove')} size={14} onClick={() => removeGoal(g.id)} />
      </li>
    );
  };

  return (
    <div className="narrow todo">
      <div className="page-head">
        <div>
          <h1>{t('nav.paint.todo')}</h1>
          <p className="lead">{t('todo.lead')}</p>
        </div>
        <div className="pile-total">
          <span className="big">{sorted.late.length + sorted.next.length}</span>
          <span>{t('todo.open')}</span>
        </div>
      </div>

      <div className="todo-layout">
        <section className="card todo-cal" aria-label={monthName}>
          <div className="todo-cal-head">
            <IconButton icon="undo" label={t('todo.prevMonth')} size={15} onClick={() => setMonth(month.m ? { y: month.y, m: month.m - 1 } : { y: month.y - 1, m: 11 })} />
            <strong>{monthName}</strong>
            <IconButton icon="redo" label={t('todo.nextMonth')} size={15} onClick={() => setMonth(month.m < 11 ? { y: month.y, m: month.m + 1 } : { y: month.y + 1, m: 0 })} />
          </div>
          <div className="todo-grid" role="grid">
            {weekdays.map((w, i) => <span key={i} className="todo-wd" role="columnheader">{w}</span>)}
            {grid.flat().map((d, i) => {
              const list = d ? byDay.get(d) ?? [] : [];
              return d ? (
                <button key={d} type="button" role="gridcell" aria-selected={picked === d}
                  className={`todo-day ${d === today ? 'today' : ''} ${picked === d ? 'on' : ''} ${list.length ? 'has' : ''}`} onClick={() => setPicked(d)}>
                  <span>{Number(d.slice(8))}</span>
                  {list.length > 0 && (
                    <span className="todo-dots">
                      {list.slice(0, 4).map((g) => <i key={g.id} className={g.doneAt ? 'ok' : g.day < today ? 'late' : ''} style={unitOf(g) ? { background: unitOf(g)!.army.colour } : undefined} />)}
                    </span>
                  )}
                </button>
              ) : <span key={`x${i}`} className="todo-day empty" />;
            })}
          </div>
          <p className="hint small">{t('todo.monthProgress', { done: prog.done, all: prog.all })}</p>
          <div className="gauge-bar" role="progressbar" aria-valuenow={prog.all ? Math.round((prog.done / prog.all) * 100) : 0} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${prog.all ? (prog.done / prog.all) * 100 : 0}%` }} />
          </div>
        </section>

        <section className="card todo-add">
          <h2>{t('todo.add', { day: fmt(picked) })}</h2>
          <GoalForm day={picked} units={units.filter((x) => x.unit.stage !== 'based')} projects={projects} onAdd={addGoal} />
        </section>
      </div>

      {sorted.late.length > 0 && (
        <section>
          <h2 className="section-title late">{t('todo.late')}</h2>
          <ul className="todo-list">{sorted.late.map((g) => <GoalRow key={g.id} g={g} />)}</ul>
        </section>
      )}
      <section>
        <h2 className="section-title">{t('todo.next')}</h2>
        {sorted.next.length ? <ul className="todo-list">{sorted.next.map((g) => <GoalRow key={g.id} g={g} />)}</ul> : <p className="hint">{t('todo.none')}</p>}
      </section>
      {sorted.done.length > 0 && (
        <details className="todo-done">
          <summary>{t('todo.done', { n: sorted.done.length })}</summary>
          <ul className="todo-list">{sorted.done.map((g) => <GoalRow key={g.id} g={g} />)}</ul>
        </details>
      )}

      <section className="todo-schemes">
        <h2 className="section-title">{t('todo.schemes')}</h2>
        <p className="hint">{t('todo.schemesLead')}</p>
        <a className="btn primary" href="/paint/sandbox"><Icon name="palette" size={15} /> {t('sandbox.open')}</a>
      </section>
    </div>
  );
}

function GoalForm({ day, units, projects, onAdd }: {
  day: string; units: { army: { id: string; name: string }; unit: Unit }[]; projects: ProjectMeta[]; onAdd: (g: Omit<Goal, 'id' | 'createdAt'>) => void;
}) {
  const t = useT();
  const [f, setF] = useState({ unit: '', stage: 'painted' as GoalStage, title: '', project: '' });
  const pick = units.find((x) => x.unit.id === f.unit);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pick && !f.title.trim()) return;
    onAdd({
      day, title: f.title.trim().slice(0, 120), stage: f.stage,
      ...(pick ? { unitId: pick.unit.id, armyId: pick.army.id } : null),
      ...(f.project ? { projectId: f.project } : null),
    });
    setF({ ...f, title: '', unit: '' });
  };
  return (
    <form className="field-col" onSubmit={submit}>
      <label className="field"><span>{t('todo.unit')}</span>
        <select className="select" value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })}>
          <option value="">{t('todo.noUnit')}</option>
          {units.map((x) => <option key={x.unit.id} value={x.unit.id}>{x.army.name} · {x.unit.name} ({t(k(`stage.${x.unit.stage}`))})</option>)}
        </select></label>
      <div className="field-grid">
        <label className="field"><span>{t('todo.stage')}</span>
          <select className="select" value={f.stage} onChange={(e) => setF({ ...f, stage: e.target.value as GoalStage })}>
            {GOAL_STAGES.map((s) => <option key={s} value={s}>{t(k(`stage.${s}`))}</option>)}
          </select></label>
        <label className="field"><span>{t('todo.scheme')}</span>
          <select className="select" value={f.project} onChange={(e) => setF({ ...f, project: e.target.value })}>
            <option value="">—</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select></label>
      </div>
      <label className="field"><span>{t('todo.title')}</span>
        <input className="text-input" maxLength={120} value={f.title} placeholder={pick ? pick.unit.name : t('todo.titlePlaceholder')} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
      <button className="btn primary" disabled={!pick && !f.title.trim()}><Icon name="plus" size={15} /> {t('todo.addCta')}</button>
    </form>
  );
}
