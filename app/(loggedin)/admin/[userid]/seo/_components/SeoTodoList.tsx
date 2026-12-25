"use client";

import { seoPageName } from "@/lib/seoCenterLabels";
import type { PageTask } from "@/lib/seoTasks";
import type { HistoryOverviewView, OverviewRow } from "@/types/seo/SeoHistory";
import type { SeoOpportunity } from "@/types/seo/SeoOpportunity";
import { CheckCircle2, ChevronDown, ChevronUp, ExternalLink } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import TaskAction from "./history/TaskAction";
import { EvidenceTable, OpportunityAction, OpportunityKindBadge, type OpportunityHandlers } from "./SeoOpportunity";
import { applyConfirmText, formatClicks, RunState } from "./SeoUi";

type TaskRow = OverviewRow & { task: PageTask };

/** Eine Aufgabe: die nächste Aufgabe einer Seite (Verlauf) oder eine Chance ohne eigene Seite. */
export type SeoTodo = { id: string; type: "task"; impact: number; row: TaskRow } | { id: string; type: "chance"; impact: number; opportunity: SeoOpportunity };

/**
 * Eine Liste statt zwei: Die Aufgaben je Seite kommen aus dem Verlauf (Search Console, Ursachen),
 * dazu Chancen ohne eigene Seite (neue Themen, Anfragen ohne Seite). Seiten-Chancen nur, solange
 * der Verlauf die Seite noch nicht kennt. Sortiert nach möglichen Mehr-Klicks.
 */
export function buildTodos(view: HistoryOverviewView | null, opportunities: SeoOpportunity[]): SeoTodo[] {
  const covered = new Set((view?.overview?.rows ?? []).map((row) => row.pageId));
  const todos: SeoTodo[] = (view?.tasks ?? []).map((row) => ({ id: `task:${row.pageId}`, type: "task", impact: row.task.impact, row }));
  opportunities.forEach((opportunity) => {
    if (opportunity.pageId && covered.has(opportunity.pageId)) return;
    todos.push({ id: opportunity.id, type: "chance", impact: opportunity.potentialClicks, opportunity });
  });
  return todos.sort((left, right) => right.impact - left.impact);
}

const IMPACT_HINT = "Geschätzte zusätzliche Klicks pro Monat, wenn die Seite in die Top 3 kommt";

/** Mögliche Mehr-Klicks: rechts neben der Aufgabe, auf dem Handy als Zeile unter dem Titel. */
function Impact({ value, inline = false }: { value: number; inline?: boolean }) {
  if (value < 0.1) return null;
  if (inline) return <p className='text-sm font-semibold text-emerald-700 sm:hidden' title={IMPACT_HINT}>+{formatClicks(value)} Klicks/Monat möglich</p>;
  return (
    <div className='hidden shrink-0 text-right sm:block' title={IMPACT_HINT}>
      <p className='text-lg font-bold text-emerald-700'>+{formatClicks(value)}</p>
      <p className='text-xs text-slate-500'>Klicks/Monat</p>
    </div>
  );
}

function Rank({ value }: { value: number }) {
  return <span className='flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-900 text-sm font-bold text-white'>{value}</span>;
}

function TaskItem({ row, rank, handlers, onReload }: { row: TaskRow; rank: number; handlers: OpportunityHandlers; onReload: () => void }) {
  const page = handlers.pages.find((entry) => entry.id === row.pageId);
  const canImprove = Boolean(page?.editable && page.keyword);
  return (
    <li className='rounded-xl border border-slate-200 bg-white p-4 shadow-sm'>
      <div className='flex items-start gap-3'>
        <Rank value={rank} />
        <div className='min-w-0 flex-1'>
          <p className='font-semibold text-slate-950'>{row.task.title}</p>
          <p className='flex flex-wrap items-center gap-x-2 text-sm'>
            <Link href={`/admin/${encodeURIComponent(handlers.userId)}/seo/${row.pageId}`} className='font-medium text-blue-700 hover:underline' title={row.path}>
              {seoPageName(row)}
            </Link>
            <a href={row.path} target='_blank' rel='noreferrer' className='text-slate-400 hover:text-slate-700' title='Seite öffnen'>
              <ExternalLink className='h-3.5 w-3.5' />
            </a>
            <RunState run={handlers.run} requested={handlers.requested} pageId={row.pageId} userId={handlers.userId} />
          </p>
          <Impact value={row.task.impact} inline />
          <p className='mt-1 text-sm text-slate-700'>{row.task.reason}</p>
          <div className='mt-3'>
            <TaskAction
              task={row.task}
              pageId={row.pageId}
              userId={handlers.userId}
              onDone={onReload}
              showDetailLink
              improveDisabled={handlers.improveDisabled}
              onImprove={canImprove && page ? () => window.confirm(applyConfirmText([page], true, `Anlass: ${row.task.reason}`)) && handlers.onImprove([row.pageId]) : undefined}
            />
          </div>
        </div>
        <Impact value={row.task.impact} />
      </div>
    </li>
  );
}

function ChanceItem({ opportunity, rank, handlers }: { opportunity: SeoOpportunity; rank: number; handlers: OpportunityHandlers }) {
  const [open, setOpen] = useState(false);
  const title = opportunity.pageId && opportunity.path ? seoPageName({ keyword: opportunity.title, path: opportunity.path }) : opportunity.title;
  return (
    <li className='rounded-xl border border-slate-200 bg-white p-4 shadow-sm'>
      <div className='flex items-start gap-3'>
        <Rank value={rank} />
        <div className='min-w-0 flex-1'>
          <div className='flex flex-wrap items-center gap-2'>
            <OpportunityKindBadge kind={opportunity.kind} />
            {opportunity.pageId ? (
              <Link href={`/admin/${encodeURIComponent(handlers.userId)}/seo/${opportunity.pageId}`} className='font-semibold text-blue-700 hover:underline' title={opportunity.path ?? undefined}>
                {title}
              </Link>
            ) : (
              <p className='font-semibold text-slate-950'>{title}</p>
            )}
          </div>
          <Impact value={opportunity.potentialClicks} inline />
          <p className='mt-1 text-sm text-slate-700'>{opportunity.summary}</p>
          <div className='mt-3'>
            <OpportunityAction opportunity={opportunity} handlers={handlers} />
          </div>
          {opportunity.evidence.length > 0 && (
            <>
              <button type='button' onClick={() => setOpen((value) => !value)} className='mt-2 inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800'>
                {open ? <ChevronUp className='h-3.5 w-3.5' /> : <ChevronDown className='h-3.5 w-3.5' />}
                {open ? "Daten ausblenden" : `Daten zu ${opportunity.evidence.length} Keywords`}
              </button>
              {open && <EvidenceTable opportunity={opportunity} />}
            </>
          )}
        </div>
        <Impact value={opportunity.potentialClicks} />
      </div>
    </li>
  );
}

/** Weitere Aufgaben je Klick – alle auf einmal wären bei vielen Seiten unübersichtlich. */
const MORE_STEP = 20;

/** „Heute wichtig“: die wichtigsten Aufgaben, auf Wunsch schrittweise mehr. */
export default function SeoTodoList({ todos, handlers, onReload, limit = 5 }: { todos: SeoTodo[]; handlers: OpportunityHandlers; onReload: () => void; limit?: number }) {
  const [count, setCount] = useState(limit);
  if (!todos.length) {
    return (
      <p className='flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-900'>
        <CheckCircle2 className='h-5 w-5' /> Gerade ist nichts zu tun. Neue Aufgaben erscheinen, sobald sich bei Google etwas verändert.
      </p>
    );
  }
  const shown = todos.slice(0, count);
  const rest = todos.length - shown.length;
  return (
    <div className='space-y-3'>
      <ol className='space-y-3'>
        {shown.map((todo, index) =>
          todo.type === "task" ? (
            <TaskItem key={todo.id} row={todo.row} rank={index + 1} handlers={handlers} onReload={onReload} />
          ) : (
            <ChanceItem key={todo.id} opportunity={todo.opportunity} rank={index + 1} handlers={handlers} />
          ),
        )}
      </ol>
      <div className='flex flex-wrap gap-4'>
        {rest > 0 && (
          <button type='button' onClick={() => setCount(count + MORE_STEP)} className='inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline'>
            <ChevronDown className='h-4 w-4' /> {Math.min(rest, MORE_STEP)} weitere anzeigen <span className='font-normal text-slate-500'>(noch {rest} offen)</span>
          </button>
        )}
        {count > limit && (
          <button type='button' onClick={() => setCount(limit)} className='inline-flex items-center gap-1 text-sm font-semibold text-slate-600 hover:underline'>
            <ChevronUp className='h-4 w-4' /> Nur die wichtigsten {limit} zeigen
          </button>
        )}
      </div>
    </div>
  );
}
