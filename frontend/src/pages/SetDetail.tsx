import { Fragment, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import { api, LineupDTO } from "../api";
import { Badge, Btn, DistStrip, distDomain, distMaxDensity, money, num } from "../ui";
import { BoxTap, nameInput, useMedia, usePhone } from "../touch";

interface Exposure {
  player_id: number; name: string; position: string; team: string;
  opponent: string; salary: number | null; projection: number | null;
  ceiling: number | null; ownership: number | null; value: number | null;
  implied_total: number | null; count: number; exposure: number;
  cpt_count?: number | null; cpt_exposure?: number | null; cpt_ownership?: number | null;
}
interface TeamExposure {
  team: string; implied_total: number | null; lineups: number;
  lineup_pct: number; slots: number; slots_per_lineup: number;
}
interface Detail {
  id: number; kind: string; label: string; n_eff: number | null; n_eff_flag: boolean;
  showdown?: boolean;
  lineups: LineupDTO[]; exposures: Exposure[]; team_exposures: TeamExposure[];
  diagnostics: { n_eff_random_baseline?: number; n_candidates?: number;
                 selection_basis?: string; weight_basis?: string };
  overlap_hist: number[]; type_counts: Record<string, number>;
  edits: { deleted: number } | null;
}

const POSITIONS = ["ALL", "QB", "RB", "WR", "TE", "DST"] as const;
const SD_POSITIONS = ["ALL", "QB", "RB", "WR", "TE", "K", "DST"] as const;
type SortKey = "exposure" | "projection" | "value" | "salary" | "ownership";
type LineupSortKey = "ordinal" | "projection" | "ceiling" | "salary" | "ownership"
  | "median" | "ev" | "neff_delta";

interface ExpCol { h: string; k?: SortKey; right?: boolean; cls?: string; cell: (e: Exposure) => React.ReactNode }
const EXP_COLS: ExpCol[] = [
  { h: "Player", cls: "pin whitespace-nowrap touch:py-2", cell: (e) => e.name },
  { h: "Pos", cls: "text-[var(--dim)]", cell: (e) => e.position },
  { h: "Tm", cls: "text-[var(--dim)]", cell: (e) => e.team },
  { h: "Salary", k: "salary", right: true, cell: (e) => money(e.salary) },
  { h: "Proj", k: "projection", right: true, cell: (e) => num(e.projection) },
  { h: "Val", k: "value", right: true, cell: (e) => num(e.value, 2) },
  { h: "Own%", k: "ownership", right: true, cls: "text-[var(--dim)]", cell: (e) => num(e.ownership) },
  { h: "Impl", right: true, cls: "text-[var(--dim)]", cell: (e) => num(e.implied_total) },
  { h: "Exposure", k: "exposure", right: true, cls: "whitespace-nowrap", cell: (e) => (
    <>
      <Bar pct={e.exposure} />
      <span className="ml-2">{(e.exposure * 100).toFixed(0)}%</span>
      <span className="ml-1 text-[var(--mute)]">({e.count})</span>
    </>
  ) },
];
const EXP_CPT: ExpCol[] = [
  { h: "CPT", right: true, cls: "whitespace-nowrap", cell: (e) => (e.cpt_count ? (
    <>{((e.cpt_exposure ?? 0) * 100).toFixed(0)}%<span className="ml-1 text-[var(--mute)]">({e.cpt_count})</span></>
  ) : "—") },
  { h: "CPT own%", right: true, cls: "text-[var(--dim)]", cell: (e) => num(e.cpt_ownership) },
];
/** Phone: what this report is for comes first, the rest is a swipe away. */
const PHONE_LEAD = ["Player", "Exposure", "CPT"];

function Bar({ pct }: { pct: number }) {
  return (
    <div className="w-14 h-1.5 bg-[var(--raised)] rounded inline-block align-middle">
      <div className="h-full bg-[var(--ink)] rounded" style={{ width: `${Math.min(pct * 100, 100)}%` }} />
    </div>
  );
}

const lineupNames = (lu: LineupDTO) =>
  lu.slots.map((sl) => (sl.slot === "CPT" ? `${sl.name} (CPT)` : sl.name)).join(" · ");

export default function SetDetail() {
  const { slateId, setId } = useParams();
  const d = useQuery({ queryKey: ["set", setId],
    queryFn: () => api.get<Detail>(`/api/slates/${slateId}/sets/${setId}`) });
  const [pos, setPos] = useState<string>("ALL");
  const [sort, setSort] = useState<SortKey>("exposure");
  const [luSort, setLuSort] = useState<LineupSortKey>("ordinal");
  const [luDesc, setLuDesc] = useState(false);
  const [luType, setLuType] = useState("ALL");
  const [luQuery, setLuQuery] = useState("");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [armed, setArmed] = useState<number | "bulk" | null>(null);
  const phone = usePhone();
  // Below lg the lineup table drops its three wide columns onto a line of
  // their own above each lineup's numbers.
  const stacked = useMedia("(max-width: 1023.98px)");

  const qc = useQueryClient();
  const del = useMutation({
    mutationFn: (ids: number[]) =>
      api.post<{ deleted: number; n_lineups: number; n_eff: number | null }>(
        `/api/slates/${slateId}/sets/${setId}/lineups/delete`, { lineup_ids: ids }),
    onSuccess: (_r, ids) => {
      setSelected((prev) => { const n = new Set(prev); ids.forEach((i) => n.delete(i)); return n; });
      setArmed(null);
      qc.invalidateQueries({ queryKey: ["set", setId] });
      qc.invalidateQueries({ queryKey: ["sets", slateId] });
    },
  });
  const toggle = (id: number) => {
    setArmed(null);
    setSelected((prev) => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  };

  const rows = useMemo(() => {
    const list = (d.data?.exposures ?? []).filter((e) => pos === "ALL" || e.position === pos);
    return [...list].sort((a, b) => (Number(b[sort] ?? -Infinity) - Number(a[sort] ?? -Infinity)));
  }, [d.data, pos, sort]);

  const lineupRows = useMemo(() => {
    const list = (d.data?.lineups ?? []).filter((lu) => {
      if (luType !== "ALL" && lu.lineup_type !== luType) return false;
      if (!luQuery) return true;
      const q = luQuery.toLowerCase();
      return lu.slots.some((sl) => (sl.name ?? "").toLowerCase().includes(q));
    });
    const val = (lu: LineupDTO) =>
      luSort === "median" ? (lu.evaluation.median ?? 0)
        : luSort === "ev" ? (lu.evaluation.expected_payout ?? 0)
        : luSort === "neff_delta" ? (lu.evaluation.neff_delta ?? 0)
        : luSort === "ordinal" ? lu.ordinal
        : (lu[luSort] as number ?? 0);
    return [...list].sort((a, b) => (luDesc ? val(b) - val(a) : val(a) - val(b)));
  }, [d.data, luSort, luDesc, luType, luQuery]);

  const domain = useMemo(() => distDomain(d.data?.lineups ?? []), [d.data]);
  const yMax = useMemo(() => distMaxDensity(d.data?.lineups ?? []), [d.data]);

  if (!d.data) return null;
  const s = d.data;
  const maxOv = Math.max(...s.overlap_hist, 1);
  const baseline = s.diagnostics?.n_eff_random_baseline;
  const hasEv = s.lineups.some((lu) => lu.evaluation.expected_payout != null);
  const hasDelta = s.lineups.some((lu) => lu.evaluation.neff_delta != null);
  const visibleIds = lineupRows.map((lu) => lu.id);
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selected.has(id));
  const toggleAllVisible = () => {
    setArmed(null);
    setSelected((prev) => {
      const n = new Set(prev);
      allVisibleSelected ? visibleIds.forEach((id) => n.delete(id)) : visibleIds.forEach((id) => n.add(id));
      return n;
    });
  };

  const allCols = [...EXP_COLS, ...(s.showdown ? EXP_CPT : [])];
  const expCols = phone
    ? [...allCols.filter((c) => PHONE_LEAD.includes(c.h)), ...allCols.filter((c) => !PHONE_LEAD.includes(c.h))]
    : allCols;

  /** Two taps: ✕ arms, "Delete?" deletes. */
  const deleteBtn = (lu: LineupDTO) => (armed === lu.id ? (
    <button disabled={del.isPending} onClick={() => del.mutate([lu.id])}
      className="text-small font-bold text-[var(--accent)] underline">
      Delete?
    </button>
  ) : (
    <button onClick={() => setArmed(lu.id)} title="Delete this lineup"
      aria-label={`Delete lineup ${lu.ordinal + 1}`}
      className="text-[var(--mute)] hover:text-[var(--ink)] px-1">
      ✕
    </button>
  ));

  const Th = ({ k, children, right, pin }: { k?: SortKey; children: React.ReactNode; right?: boolean; pin?: boolean }) => (
    <th onClick={k ? () => setSort(k) : undefined}
      className={`px-2 py-1.5 ${k ? "touch:py-3" : ""} text-mini uppercase tracking-wider text-[var(--dim)] whitespace-nowrap ${pin ? "pin" : ""}
        ${right ? "text-right" : "text-left"} ${k ? "cursor-pointer select-none" : ""}`}>
      {children}{k && sort === k ? " ↓" : ""}
    </th>
  );

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3 flex-wrap">
        <h1 className="text-lg font-bold">{s.label}</h1>
        <Badge>{s.kind}</Badge>
        <span className="num text-[var(--dim)]">{s.lineups.length} lineups</span>
        {s.n_eff !== null && (
          <span className="num" title="Effective number of independent lineups, from the eigenvalues of the score covariance">
            N<sub>eff</sub> <span className="text-[var(--ink)]">{num(s.n_eff)}</span>
            {baseline != null && (
              <span className="text-[var(--dim)]"> / {num(baseline)} random</span>
            )}
          </span>
        )}
        {s.n_eff_flag && <Badge>below your calibrated floor</Badge>}
        {s.edits?.deleted ? <Badge>{s.edits.deleted} deleted by hand</Badge> : null}
        {s.diagnostics?.selection_basis && (
          <span className="text-mini text-[var(--dim)]">
            selected by {s.diagnostics.selection_basis === "expected_payout"
              ? "expected payout vs sampled field" : "expected score"}
          </span>
        )}
      </div>

      {/* ---------------- exposure report ---------------- */}
      <section className="grid lg:grid-cols-[minmax(0,1fr)_360px] gap-4 items-start">
        <div className="panel min-w-0">
          <div className="flex items-center gap-2 max-sm:flex-wrap px-3 py-2 border-b hairline">
            <span className="eyebrow">Player exposure</span>
            <div className="ml-auto flex gap-1 max-sm:w-full">
              {(d.data?.showdown ? SD_POSITIONS : POSITIONS).map((p) => (
                <button key={p} onClick={() => setPos(p)}
                  className={`px-2 py-0.5 max-sm:flex-1 rounded text-xs ${pos === p ? "bg-[var(--raised)] text-[var(--ink)]" : "text-[var(--dim)] hover:text-[var(--ink)]"}`}>
                  {p}
                </button>
              ))}
            </div>
          </div>
          <div className="overflow-auto max-h-[62dvh]">
            <table className="w-full">
              <thead className="sticky top-0 z-[2] bg-[var(--panel)]">
                <tr className="border-b hairline">
                  {expCols.map((c) => <Th key={c.h} k={c.k} right={c.right} pin={c.h === "Player"}>{c.h}</Th>)}
                </tr>
              </thead>
              <tbody>
                {rows.map((e) => (
                  <tr key={e.player_id} className="border-b hairline hover:bg-[var(--raised)]">
                    {expCols.map((c) => (
                      <td key={c.h} className={`px-2 py-1 ${c.right ? "text-right num" : ""} ${c.cls ?? ""}`}>{c.cell(e)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-3 py-1.5 text-mini text-[var(--dim)] border-t hairline">
            {rows.length} players · Val = projected points per $1,000 · Impl = team implied total
            {d.data?.showdown && " · Exposure counts either slot; CPT is the share at captain"}
          </div>
        </div>

        {/* tablet portrait: team exposure beside the two small charts */}
        <div className="grid gap-4 content-start items-start min-w-0 md:max-lg:grid-cols-2 md:max-lg:grid-rows-[auto_1fr]">
          <div className="panel min-w-0 md:max-lg:row-span-2">
            <div className="px-3 py-2 border-b hairline eyebrow">Team exposure</div>
            <div className="overflow-auto max-h-[38dvh]">
              <table className="w-full">
                <thead className="sticky top-0 z-[2] bg-[var(--panel)]">
                  <tr className="border-b hairline">
                    <Th>Team</Th><Th right>Impl</Th><Th right>Slots/LU</Th><Th right>In lineups</Th>
                  </tr>
                </thead>
                <tbody>
                  {s.team_exposures.map((t) => (
                    <tr key={t.team} className="border-b hairline hover:bg-[var(--raised)]">
                      <td className="px-2 py-1">{t.team}</td>
                      <td className="px-2 py-1 text-right num">{num(t.implied_total)}</td>
                      <td className="px-2 py-1 text-right num">{num(t.slots_per_lineup, 2)}</td>
                      <td className="px-2 py-1 text-right num whitespace-nowrap">
                        <Bar pct={t.lineup_pct} />
                        <span className="ml-2">{(t.lineup_pct * 100).toFixed(0)}%</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-3 py-1.5 text-mini text-[var(--dim)] border-t hairline">
              Slots/LU = average players from that team per lineup
            </div>
          </div>

          <div className="panel p-3">
            <div className="eyebrow mb-2">Pairwise overlap</div>
            <div className="flex items-end gap-0.5 h-14">
              {s.overlap_hist.map((c, i) => (
                <div key={i} className="flex-1 h-full flex flex-col items-center gap-0.5" title={`${c} pairs share ${i}`}>
                  <div className="flex-1 w-full flex items-end">
                    <div className="w-full bg-[var(--chart)]" style={{ height: `${(c / maxOv) * 100}%` }} />
                  </div>
                  <span className="text-micro text-[var(--dim)] num">{i}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="panel p-3">
            <div className="eyebrow mb-2">Lineup types</div>
            {Object.entries(s.type_counts).sort((a, b) => b[1] - a[1]).map(([t, c]) => (
              <div key={t} className="flex justify-between text-small num">
                <span className="text-[var(--dim)]">{t}</span><span>{c}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------- lineups ---------------- */}
      <section className="panel">
        <div className="flex items-center gap-2 px-3 py-2 border-b hairline flex-wrap">
          <span className="eyebrow">Lineups</span>
          <span className="num text-[var(--dim)]">{lineupRows.length} of {s.lineups.length}</span>
          <select value={luType} onChange={(e) => setLuType(e.target.value)} className="ml-auto min-w-0 max-md:w-full" aria-label="Lineup type">
            <option value="ALL">All types</option>
            {Object.keys(s.type_counts).sort().map((t) => (
              <option key={t} value={t}>{t} ({s.type_counts[t]})</option>
            ))}
          </select>
          <input {...nameInput} placeholder="Contains player…" value={luQuery}
            onChange={(e) => setLuQuery(e.target.value)} className="w-52 max-md:w-full" />
          {selected.size > 0 && (
            armed === "bulk" ? (
              <>
                <Btn kind="primary" disabled={del.isPending}
                  onClick={() => del.mutate([...selected])}>
                  Delete {selected.size} lineup{selected.size === 1 ? "" : "s"}
                </Btn>
                <Btn kind="ghost" onClick={() => setArmed(null)}>Cancel</Btn>
              </>
            ) : (
              <>
                <Btn kind="danger" onClick={() => setArmed("bulk")}>Delete selected ({selected.size})</Btn>
                <Btn kind="ghost" onClick={() => setSelected(new Set())}>Clear</Btn>
              </>
            )
          )}
        </div>
        {del.isError && (
          <div className="px-3 py-1.5 text-small border-b hairline">
            Delete failed: {(del.error as Error).message}
          </div>
        )}
        {stacked && domain && (
          <div className="px-3 py-1.5 text-mini text-[var(--dim)] border-b hairline">
            Distribution strips share one axis, {domain[0].toFixed(0)}–{domain[1].toFixed(0)} points
          </div>
        )}
        <div className="overflow-auto max-h-[60dvh] max-md:max-h-[75dvh]">
        <table className="w-full">
          <thead className="sticky top-0 z-[2] bg-[var(--panel)]">
            <tr className="border-b hairline">
              <th className="px-2 touch:px-0.5 py-1.5 w-6">
                <BoxTap><input type="checkbox" checked={allVisibleSelected} onChange={toggleAllVisible}
                  title="Select all lineups shown" aria-label="Select all lineups shown" /></BoxTap>
              </th>
              {([["ordinal", "#"], ...(stacked ? [] : [[null, `Distribution ${domain ? `(${domain[0].toFixed(0)}–${domain[1].toFixed(0)})` : ""}`]]), ["median", "Med"],
                 ["projection", "Proj"], ["ceiling", "Ceil"], ["salary", "Sal"],
                 ["ownership", "Own"],
                 ...(hasEv ? [["ev", "EV$"], [null, "ROI"]] : []),
                 ...(hasDelta ? [["neff_delta", "ΔNeff"]] : []),
                 ...(stacked ? [] : [[null, "Type"], [null, "Lineup"], [null, ""]])] as
                 [LineupSortKey | null, string][]).map(([k, h]) => (
                <th key={h || "actions"}
                  onClick={k ? () => { luSort === k ? setLuDesc(!luDesc) : setLuSort(k); } : undefined}
                  className={`px-2 max-md:px-1.5 py-1.5 max-lg:whitespace-nowrap text-left text-mini uppercase tracking-wider text-[var(--dim)] ${k ? "cursor-pointer select-none" : ""}`}>
                  {h}{k && luSort === k ? (luDesc ? " ↓" : " ↑") : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lineupRows.map((lu) => (
              <Fragment key={lu.id}>
              {stacked && (
                <tr className={selected.has(lu.id) ? "bg-[var(--raised)]" : ""}>
                  <td colSpan={20} className="px-2 pt-2">
                    <div className="sticky left-2 w-[calc(100vw-3rem)] md:w-[calc(100vw-4rem)] space-y-1">
                      <div className="flex items-start gap-2 text-small">
                        <div className="flex-1">
                          <span className="text-[var(--ink)]">{lu.lineup_type}</span>{" "}
                          <span className="text-[var(--dim)]">{lineupNames(lu)}</span>
                        </div>
                        <div className="shrink-0 touch:-mt-2">{deleteBtn(lu)}</div>
                      </div>
                      <DistStrip histogram={lu.evaluation.histogram} edges={lu.evaluation.hist_edges}
                        floor={lu.evaluation.floor} median={lu.evaluation.median}
                        ceiling={lu.evaluation.ceiling} domain={domain} yMax={yMax} className="w-full" />
                    </div>
                  </td>
                </tr>
              )}
              <tr className={`border-b hairline hover:bg-[var(--raised)] align-top max-lg:align-middle ${selected.has(lu.id) ? "bg-[var(--raised)]" : ""}`}>
                <td className="px-2 touch:px-0.5 py-1.5 touch:py-0">
                  <BoxTap><input type="checkbox" checked={selected.has(lu.id)} onChange={() => toggle(lu.id)}
                    aria-label={`Select lineup ${lu.ordinal + 1}`} /></BoxTap>
                </td>
                <td className="px-2 max-md:px-1.5 py-1.5 num text-[var(--dim)]">{lu.ordinal + 1}</td>
                {!stacked && <td className="px-2 py-1.5">
                  <DistStrip histogram={lu.evaluation.histogram} edges={lu.evaluation.hist_edges}
                    floor={lu.evaluation.floor} median={lu.evaluation.median}
                    ceiling={lu.evaluation.ceiling} domain={domain} yMax={yMax} />
                </td>}
                <td className="px-2 max-md:px-1.5 py-1.5 num">{num(lu.evaluation.median)}</td>
                <td className="px-2 max-md:px-1.5 py-1.5 num">{num(lu.projection)}</td>
                <td className="px-2 max-md:px-1.5 py-1.5 num">{num(lu.ceiling)}</td>
                <td className="px-2 max-md:px-1.5 py-1.5 num">{money(lu.salary)}</td>
                <td className="px-2 max-md:px-1.5 py-1.5 num">{num(lu.ownership, 0)}%</td>
                {hasEv && (
                  <>
                    <td className="px-2 max-md:px-1.5 py-1.5 num">{num(lu.evaluation.expected_payout, 2)}</td>
                    <td className="px-2 max-md:px-1.5 py-1.5 num">
                      {lu.evaluation.roi != null ? `${(lu.evaluation.roi * 100).toFixed(0)}%` : "—"}
                    </td>
                  </>
                )}
                {hasDelta && (
                  <td className="px-2 max-md:px-1.5 py-1.5 num"
                    title="Leave-one-out N_eff delta — near zero means this entry adds EV but no new bet">
                    <span className={(lu.evaluation.neff_delta ?? 1) < 0.05 ? "text-[var(--down)]" : ""}>
                      {num(lu.evaluation.neff_delta, 2)}
                    </span>
                  </td>
                )}
                {!stacked && <>
                  <td className="px-2 py-1.5 text-small">{lu.lineup_type}</td>
                  <td className="px-2 py-1.5 text-small text-[var(--dim)] max-w-[420px]">{lineupNames(lu)}</td>
                </>}
                {!stacked && <td className="px-2 touch:px-0 py-1.5 touch:py-0 text-right whitespace-nowrap">{deleteBtn(lu)}</td>}
              </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
        </div>
      </section>
    </div>
  );
}
