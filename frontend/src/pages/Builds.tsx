import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { api, ContestRow, Job, watchJob } from "../api";
import { MODEL_DEFAULT, ShapeAllocation, SPLIT_DEFAULT,
  SplitAllocation } from "../components/ShapeAllocation";
import { SkeletonBrowser } from "../components/SkeletonBrowser";
import { Badge, Btn, Field, num, Progress } from "../ui";

interface SetRow {
  id: number; kind: string; label: string; status: string; n_lineups: number;
  n_eff: number | null; n_eff_flag: boolean; created_at: string; stale_pool: boolean;
}

export default function Builds() {
  const { slateId } = useParams();
  const qc = useQueryClient();
  const slate = useQuery({ queryKey: ["slate", slateId], queryFn: () => api.get<any>(`/api/slates/${slateId}`) });
  const sets = useQuery({ queryKey: ["sets", slateId], queryFn: () => api.get<SetRow[]>(`/api/slates/${slateId}/sets`) });
  const [cfg, setCfg] = useState({
    n_lineups: 150, n_candidates: 900, sim_block: 30, max_overlap: 6,
    global_max_exposure: 0.5, max_repeat_qb: 25, min_projection: 4, label: "",
  });
  const [job, setJob] = useState<Job | null>(null);
  const [shapes, setShapes] = useState<Record<string, number>>({ ...MODEL_DEFAULT });
  const [dstWithQb, setDstWithQb] = useState(0.25);
  const [posLimits, setPosLimits] = useState<Record<string, number | "">>({
    RB: "", WR: "", TE: "",
  });
  const [contestId, setContestId] = useState<number | null>(null);
  const showdown = slate.data?.slate_type === "showdown";
  // Showdown: a 6-man roster from one game. Max overlap 5 = unique lineups
  // only; no exposure cap by default (a one-game pool's chalk QBs sit in most
  // candidates, so a 0.5-0.6 cap starves Stage B); the repeat cap is per captain.
  useEffect(() => {
    if (!showdown) return;
    setCfg((c) => ({ ...c, max_overlap: 5, global_max_exposure: 1,
                     max_repeat_qb: 30, min_projection: 1 }));
    setShapes({ ...SPLIT_DEFAULT });
  }, [showdown]);
  const [sweepJob, setSweepJob] = useState<Job | null>(null);
  const [sweepBlocks, setSweepBlocks] = useState("10,20,30,50,80");
  const [gameWeights, setGameWeights] = useState<Record<string, number>>({});
  const [excluded, setExcluded] = useState<string[]>([]);
  const contests = useQuery({
    queryKey: ["contests", slateId],
    queryFn: () => api.get<ContestRow[]>(`/api/slates/${slateId}/contests`),
  });

  const pv = slate.data?.pool_versions?.find((v: any) => v.is_current);

  const run = async () => {
    const { job_id } = await api.post<{ job_id: number }>(`/api/slates/${slateId}/build`, {
      pool_version_id: pv.id,
      config: {
        ...cfg,
        label: cfg.label || `Build x${cfg.n_lineups}`,
        shape_allocation: shapes,
        dst_with_qb_weight: dstWithQb,
        contest_id: contestId,
        game_weights: Object.fromEntries(
          Object.entries(gameWeights).filter(([, v]) => v !== 1)),
        skeleton_exclude: excluded,
        position_limits: showdown ? {} : Object.fromEntries(
          Object.entries(posLimits).filter(([, v]) => v !== "" && Number(v) > 0)),
      },
    });
    watchJob(job_id, (j) => {
      setJob(j);
      if (j.status === "done") qc.invalidateQueries({ queryKey: ["sets", slateId] });
    });
  };

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setCfg({ ...cfg, [k]: e.target.type === "number" ? Number(e.target.value) : e.target.value });

  const runSweep = async () => {
    const widths = sweepBlocks.split(",").map((s) => Number(s.trim())).filter((n) => n > 0);
    const { job_id } = await api.post<{ job_id: number }>(`/api/slates/${slateId}/block-sweep`, {
      pool_version_id: pv.id,
      config: {
        n_lineups: Math.min(cfg.n_lineups, 50),
        n_candidates: Math.min(cfg.n_candidates, 300),
        max_overlap: cfg.max_overlap,
        min_projection: cfg.min_projection,
        seed: 7,
        sweep_blocks: widths,
        shape_allocation: shapes,
        dst_with_qb_weight: dstWithQb,
        contest_id: contestId,
        game_weights: Object.fromEntries(
          Object.entries(gameWeights).filter(([, v]) => v !== 1)),
        skeleton_exclude: excluded,
      },
    });
    watchJob(job_id, setSweepJob);
  };

  return (
    <div className="space-y-6">
      <section className="panel p-3 md:p-4 space-y-3">
        <h2 className="eyebrow">New build — Stage A skeleton-seeded, Stage B top-N unique</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-3 items-end [&_input]:w-full">
          <Field label="Lineups"><input type="number" value={cfg.n_lineups} onChange={set("n_lineups")} /></Field>
          <Field label="Candidates"><input type="number" value={cfg.n_candidates} onChange={set("n_candidates")} /></Field>
          <Field label="Sim block"><input type="number" value={cfg.sim_block} onChange={set("sim_block")} /></Field>
          <Field label="Max overlap"><input type="number" value={cfg.max_overlap} onChange={set("max_overlap")} /></Field>
          <Field label="Max exposure"><input type="number" step={0.05} value={cfg.global_max_exposure} onChange={set("global_max_exposure")} /></Field>
          <Field label={showdown ? "Max repeat CPT" : "Max repeat QB"}>
            <input type="number" value={cfg.max_repeat_qb} onChange={set("max_repeat_qb")} />
          </Field>
          <Field label="Min proj"><input type="number" value={cfg.min_projection} onChange={set("min_projection")} /></Field>
        </div>
        <div className="border-t hairline pt-3">
          {showdown
            ? <SplitAllocation value={shapes} onChange={setShapes} />
            : <ShapeAllocation value={shapes} onChange={setShapes} />}
          {!showdown && (
          <div className="mt-3 flex items-end gap-4 flex-wrap">
            <div className="flex items-end gap-2 max-md:flex-wrap">
              <span className="eyebrow pb-1 max-md:w-full">Max per position</span>
              {(["RB", "WR", "TE"] as const).map((p) => (
                <label key={p} className="flex flex-col gap-0.5">
                  <span className="text-mini text-[var(--dim)] text-center">{p}</span>
                  <input type="number" min={1} max={5} className="w-14 text-right"
                    value={posLimits[p]} placeholder="—"
                    onChange={(e) => setPosLimits({ ...posLimits, [p]: e.target.value === "" ? "" : Number(e.target.value) })} />
                </label>
              ))}
              <span className="text-mini text-[var(--dim)] pb-1 max-w-xs">
                caps the FLEX. TE=1 forbids a TE in FLEX; blank leaves the slot open
              </span>
            </div>
          </div>
          )}
          <div className="mt-2 flex items-center gap-2 max-md:flex-wrap">
            {!showdown && (<>
            <span className="eyebrow">DST with QB</span>
            <input type="number" step={0.05} min={0} className="w-20"
              value={dstWithQb} onChange={(e) => setDstWithQb(Number(e.target.value))} />
            <span className="text-mini text-[var(--dim)] max-md:flex-1 max-md:min-w-[12rem]">
              multiplier applied when the DST is the QB's own team — 0 excludes it
            </span>
            </>)}
            <span className="ml-auto flex items-center gap-2 max-md:w-full min-w-0">
              <span className="eyebrow">Contest</span>
              <select value={contestId ?? ""}
                onChange={(e) => setContestId(e.target.value ? Number(e.target.value) : null)}
                className="px-1 py-0.5 text-small max-md:flex-1 min-w-0">
                <option value="">— none (tail-mass basis) —</option>
                {contests.data?.filter((c) => c.has_payout_curve).map((c) => (
                  <option key={c.id} value={c.id}>{c.name || c.contest_key}</option>
                ))}
              </select>
            </span>
          </div>
        </div>
        <div className="border-t hairline pt-3">
          <SkeletonBrowser
            slateId={slateId!} enabled={Boolean(pv?.has_sims)}
            nLineups={cfg.n_lineups} contestId={contestId}
            shapes={shapes} dstWithQb={dstWithQb}
            gameWeights={gameWeights} onGameWeights={setGameWeights}
            excluded={excluded} onExcluded={setExcluded}
          />
        </div>

        <div className="flex items-end gap-3 max-md:flex-wrap">
          <Field label="Label"><input value={cfg.label} onChange={set("label")}
            placeholder={showdown ? "Monday showdown 150-max" : "Sunday main 150-max"} className="w-64 max-w-full" /></Field>
          <Btn kind="primary" onClick={run} disabled={!pv?.has_sims || (job !== null && job.status === "running")}>
            Run build
          </Btn>
          {!pv?.has_sims && <span className="text-small text-[var(--amber)]">Sims matrix required — see Overview.</span>}
        </div>
        <div className="border-t hairline pt-3 space-y-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="eyebrow">Block sweep</span>
            <span className="text-mini text-[var(--dim)]">
              the 1g tradeoff, measured — same build at several sim-block widths; wider blocks
              sharpen the objective but narrow structural spread
            </span>
            <input className="w-36 text-small" value={sweepBlocks}
              onChange={(e) => setSweepBlocks(e.target.value)} />
            <Btn onClick={runSweep}
              disabled={!pv?.has_sims || (sweepJob !== null && sweepJob.status === "running")}>
              Run sweep
            </Btn>
          </div>
          {sweepJob && sweepJob.status !== "done" && (
            <Progress value={sweepJob.progress} message={`${sweepJob.status} — ${sweepJob.message}`} />
          )}
          {sweepJob?.status === "done" && Array.isArray(sweepJob.result.widths) && (
            <div className="overflow-x-auto"><table className="text-small">
              <thead>
                <tr className="text-micro uppercase tracking-wider text-[var(--dim)]">
                  {["block", "candidates", "N eff", "random", "ratio", "pool N eff",
                    sweepJob.result.selection_basis === "expected_payout" ? "EV$/lineup" : "mean pts"]
                    .map((h) => <th key={h} className="px-2 py-1 text-right first:text-left">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {(sweepJob.result.widths as any[]).map((r) => (
                  <tr key={r.block} className="border-t hairline num">
                    <td className="px-2 py-0.5">{r.block}</td>
                    <td className="px-2 py-0.5 text-right">{r.n_candidates ?? "—"}</td>
                    <td className="px-2 py-0.5 text-right">{r.n_eff ?? "—"}</td>
                    <td className="px-2 py-0.5 text-right text-[var(--dim)]">{r.n_eff_random ?? "—"}</td>
                    <td className="px-2 py-0.5 text-right">{r.n_eff_ratio ?? "—"}</td>
                    <td className="px-2 py-0.5 text-right text-[var(--dim)]">{r.n_eff_pool ?? "—"}</td>
                    <td className="px-2 py-0.5 text-right">{r.expected_mean ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
        </div>

        {job && job.status !== "done" && <Progress value={job.progress} message={`${job.status} — ${job.message}`} />}
        {job?.status === "done" && (
          <div className="space-y-1">
            <div className="text-xs">
              Built {String(job.result.n_lineups)} lineups from {String(job.result.n_candidates)} candidates ·
              N<sub>eff</sub> {String(job.result.n_eff)}
              <span className="text-[var(--dim)]"> / {String(job.result.n_eff_random)} random baseline</span>
              {job.result.weight_basis != null && (
                <span className="text-[var(--dim)]"> · {String(job.result.weight_basis)} basis</span>
              )}
              {job.result.portfolio_expected_payout != null && (
                <span> · portfolio EV ${String(job.result.portfolio_expected_payout)}
                  {job.result.portfolio_roi != null &&
                    ` · ROI ${(Number(job.result.portfolio_roi) * 100).toFixed(0)}%`}</span>
              )}
            </div>
            {job.result.shape_mix != null && (
              <div className="text-small text-[var(--dim)]">
                delivered:{" "}
                {Object.entries(job.result.shape_mix as Record<string, number>)
                  .sort((a, b) => b[1] - a[1])
                  .map(([k, v]) => `${k} ${v}`).join(" · ")}
              </div>
            )}
          </div>
        )}
      </section>

      <section>
        <h2 className="eyebrow mb-2">Lineup sets</h2>
        <div className="panel divide-y divide-[var(--line)]">
          {sets.data?.map((s) => (
            <Link key={s.id} to={`/slate/${slateId}/sets/${s.id}`}
              className="flex items-center gap-3 max-md:flex-wrap max-md:gap-y-1 px-4 py-2.5 hover:bg-[var(--raised)]">
              <span className="num text-[var(--dim)]">#{s.id}</span>
              <span className="font-medium">{s.label || s.kind}</span>
              <Badge>{s.kind}</Badge>
              <span className="num text-[var(--dim)]">{s.n_lineups} lineups</span>
              {s.n_eff !== null && (
                <span className="num">
                  N<sub>eff</sub> <span className={s.n_eff_flag ? "text-[var(--down)]" : "text-[var(--up)]"}>{num(s.n_eff)}</span>
                </span>
              )}
              {s.n_eff_flag && <Badge tone="down">lookalikes</Badge>}
              {s.stale_pool && <Badge tone="amber">built on data that has since changed</Badge>}
              <span className="ml-auto text-small text-[var(--dim)]">{s.created_at.slice(0, 19)}</span>
            </Link>
          ))}
          {sets.data?.length === 0 && <div className="px-4 py-6 text-[var(--dim)]">No lineup sets yet.</div>}
        </div>
      </section>
    </div>
  );
}
