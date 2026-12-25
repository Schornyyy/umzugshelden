"use client";

import { getSeoPageKeywordsAction, previewSeoKeywordResearchAction, runSeoKeywordResearchAction } from "@/actions/seoHistoryActions";
import type { PageKeywords } from "@/types/seo/SeoKeywordResearch";
import { LoaderCircle, Search } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Card } from "../SeoUi";
import { authInput, button, day, num, place } from "./historyUi";

const INTENT = { money: "Kaufabsicht", info: "Information", brand: "Marke" } as const;

export default function PageKeywordsCard({ pageId, userId }: { pageId: string; userId: string }) {
  const [data, setData] = useState<PageKeywords | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    const result = await getSeoPageKeywordsAction({ ...(await authInput()), pageId });
    if (result.success) setData(result.data);
    else setMessage(result.error);
  }, [pageId]);

  useEffect(() => {
    void load().catch((caught) => setMessage(String(caught)));
  }, [load]);

  async function research(withIdeas: boolean) {
    setBusy(true);
    setMessage("");
    try {
      const preview = await previewSeoKeywordResearchAction({ ...(await authInput()), pageId, withIdeas });
      if (!preview.success) return setMessage(preview.error);
      const { keywords, estimate, spent, budget, allowed } = preview.data;
      if (!allowed) return setMessage(`Monatsbudget erreicht: ${spent.toFixed(2)} $ von ${budget.toFixed(2)} $ verbraucht. Es wird nichts abgefragt.`);
      if (!window.confirm(`${keywords.length} Keywords abfragen? Kosten: etwa ${estimate.toFixed(2)} $ (diesen Monat bisher ${spent.toFixed(2)} $ von ${budget.toFixed(2)} $).`)) return;
      const result = await runSeoKeywordResearchAction({ ...(await authInput()), pageId, withIdeas });
      setMessage(result.success ? `${result.data.keywords} Keywords gespeichert, Kosten ${result.data.cost.toFixed(2)} $.` : result.error);
      if (result.success) await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title='Keywords dieser Seite'>
      <div className='flex flex-wrap gap-2'>
        <button type='button' disabled={busy} onClick={() => void research(false)} className={button}>
          {busy ? <LoaderCircle className='h-4 w-4 animate-spin' /> : <Search className='h-4 w-4' />} Suchvolumen abfragen
        </button>
        <button type='button' disabled={busy} onClick={() => void research(true)} className={button}>Abfragen mit neuen Vorschlägen</button>
      </div>
      <p className='mt-2 text-xs text-slate-500'>
        Die Kosten werden vor dem Start angezeigt. {data?.lastRunAt ? `Zuletzt am ${day(data.lastRunAt)} (${data.lastCost?.toFixed(2)} $).` : data?.monthlyResearchAt ? `Stand der monatlichen Recherche: ${day(data.monthlyResearchAt)}.` : ""}
      </p>
      {message && <p role='status' className='mt-2 rounded-md bg-slate-100 p-2'>{message}</p>}
      {data && !!data.rows.length && (
        <div className='mt-3 max-h-96 overflow-auto'>
          <table className='w-full min-w-[36rem] text-left text-sm'>
            <thead className='sticky top-0 bg-white text-xs text-slate-500'><tr><th className='py-1'>Keyword</th><th>Suchen/Monat</th><th>Art</th><th>Platz</th><th>Gehört zu</th></tr></thead>
            <tbody>
              {data.rows.slice(0, 60).map((row) => (
                <tr key={row.keyword} className='border-t border-slate-100'>
                  <td className='py-1.5 pr-2'>{row.keyword}</td>
                  <td>{row.volume === null ? "unter 10 / offen" : num(row.volume)}</td>
                  <td>{INTENT[row.intent]}</td>
                  <td>{place(row.position)}</td>
                  <td className='break-all text-xs'>
                    {!row.ownerPageId ? "keine Seite (Lücke)" : row.ownerPageId === pageId ? "dieser Seite" : <Link className='text-blue-800 hover:underline' href={`/admin/${encodeURIComponent(userId)}/seo/${row.ownerPageId}`}>{row.ownerPath}</Link>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && !!data.doubles.length && (
        <div className='mt-3'>
          <p className='font-medium text-slate-900'>Um dasselbe Keyword bemühen sich mehrere Seiten:</p>
          <ul className='text-xs text-slate-600'>
            {data.doubles.filter((entry) => data.rows.some((row) => row.keyword === entry.keyword)).slice(0, 10).map((entry) => (
              <li key={entry.keyword} className='break-all'>„{entry.keyword}“: {entry.paths.join(" · ")}</li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
