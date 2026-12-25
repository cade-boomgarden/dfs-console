// Thin typed client. Regenerate richer types from /openapi.json when the
// contract grows: npx openapi-typescript http://localhost:8000/openapi.json

async function req<T>(method: string, url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, {
    method,
    credentials: "include",
    headers: body instanceof FormData ? undefined : { "Content-Type": "application/json" },
    body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 401) { window.dispatchEvent(new Event("dfs:unauth")); throw new Error("unauthorized"); }
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail ?? r.statusText);
  const ct = r.headers.get("content-type") ?? "";
  return (ct.includes("json") ? r.json() : r.text()) as Promise<T>;
}

export const api = {
  get: <T>(u: string) => req<T>("GET", u),
  post: <T>(u: string, b?: unknown) => req<T>("POST", u, b),
  del: <T>(u: string) => req<T>("DELETE", u),
};

export interface PoolPlayer {
  player_id: number; name: string; position: string; team: string; opponent: string;
  game_key: string; salary: number; status: string | null; dvp_rank: number | null;
  projection: number; floor: number; ceiling: number; stddev: number;
  ownership: number; implied_opp_total: number | null; value: number;
  /** Showdown only: captain salary (1.5x) and captain ownership. */
  cpt_salary: number | null; cpt_ownership: number | null;
  adjustments: Record<string, number | boolean>;
}
export interface ProfileFeature { value: number; pct: number | null; n: number | null }
/** Hover-card stats: this season to date, unweighted. `features` is null
 *  for a snapshot imported before season stats existed. */
export interface PlayerProfile {
  season: number; week: number; label: string; games: number;
  min_games: number | null;
  features: Record<string, ProfileFeature> | null;
}
export interface PlayerWeek {
  draft_group_id: number; season: number | null; week: number | null; slate_date: string | null;
  salary: number; team: string; opponent: string; status: string | null; source: string;
  projection: number | null; ownership: number | null;
  /** realised ownership, large-field MME contests only (mean when several) */
  actual_own: number | null;
  /** share of those contests' captured top lineups with the player, % */
  top_rate?: number | null;
  /** "observed", or "not_captured": the slate has a large-field MME
   *  contest but the player is in none of its captured lineups */
  own_status?: "observed" | "not_captured";
  lf_contests?: number;
  contests?: PlayerContestOwn[];
  dk_points: number | null; slate_id?: number;
}
export interface PlayerContestOwn {
  contest_id: number; contest_key: string; name: string; slate_type: string | null;
  total_entries: number | null; max_entries_per_user: number | null; lf_mme: boolean;
  drafted_pct: number | null; observed: boolean; top_n: number | null; top_rate: number | null;
}
export interface PlayerGame {
  season: number; week: number; team: string; opponent: string; dk_points: number;
  box: Record<string, number>; usage: Record<string, number>;
}
export interface PlayerDetailDTO {
  player: { player_id: number; name: string; position: string; team: string;
    gsis_id: string | null; player_dk_id: number | null };
  /** which slate type the weekly rows come from; the two never mix */
  slate_type: "classic" | "showdown";
  current: { salary: number; projection: number; floor: number; ceiling: number;
    ownership: number; team: string; opponent: string; status: string | null;
    implied_opp_total: number | null; value: number } | null;
  weeks: PlayerWeek[];
  /** FantasyPros projection for every week pulled, slate or not */
  fp_weeks: { season: number; week: number; team: string; projection: number }[];
  games: PlayerGame[];
  profile: PlayerProfile | null;
  pct_trend: Record<string, { week: number; value: number; pct: number | null }[]>;
}
export interface ProfileStatus {
  season: number | null; week: number | null; profiles: number; updated_at: string | null;
}
export interface SlateSummary {
  id: number; name: string; draft_group_id: number; season: number | null;
  week: number | null; start_time: string | null; game_count: number;
  slate_type: SlateType;
  pool_version_id: number | null; has_sims: boolean;
}
export type SlateType = "classic" | "showdown";
export interface Evaluation {
  projection: number; salary: number; salary_remaining: number;
  floor: number; median: number; ceiling: number; p95: number; stddev: number;
  histogram: number[]; hist_edges: number[];
  cumulative_ownership: number; product_ownership: number; lineup_type: string;
  marginal: Record<string, number>;
}
export interface Job {
  id: number; kind: string; status: string; progress: number;
  message: string; result: Record<string, unknown>; created_at: string;
}
export interface LineupDTO {
  id: number; ordinal: number; slots: { slot: string; player_id: number | null; name: string | null }[];
  salary: number; projection: number; ceiling: number; ownership: number;
  lineup_type: string; skeleton_key: string;
  evaluation: { floor?: number; median?: number; ceiling?: number; histogram?: number[]; hist_edges?: number[];
                neff_delta?: number | null; expected_payout?: number; roi?: number; p_cash?: number };
  is_draft: boolean;
}

export interface SkeletonStat {
  /** Showdown rows also carry cpt_team / n_own / n_opp / shape_key. */
  showdown?: boolean; cpt_team?: string; n_own?: number; n_opp?: number; shape_key?: string;
  qb_team: string; opponent: string; game_id: string;
  n_teammates: number; n_bringback: number; dst_with_qb: boolean;
  key: string; display: string; feasible: boolean; salary: number;
  mean: number; ceiling: number; ownership: number;
  teammate_pool: number; bringback_pool: number;
  implied_total: number | null; default_weight: number;
}
export interface SkeletonGame {
  game_id: string; home: string; away: string;
  home_implied: number | null; away_implied: number | null; total: number | null;
}
export interface SkeletonStatsResponse {
  pool_version_id: number; basis: "payout" | "tail"; n_sims_used: number;
  games: SkeletonGame[]; skeletons: SkeletonStat[];
}
export interface SkeletonNeff {
  n_eff: number; n_active: number; basis: string;
  counts: Record<string, number>; contributions: Record<string, number>;
  by_game: Record<string, number>; by_shape: Record<string, number>;
}
export interface ContestRow {
  id: number; contest_key: string; name: string; entry_fee: number | null;
  field_size: number | null; max_entries_per_user: number | null;
  n_entries: number; has_payout_curve: boolean;
}

export function watchJob(id: number, onUpdate: (j: Job) => void): () => void {
  const es = new EventSource(`/api/jobs/${id}/events`);
  es.onmessage = (e) => {
    const j: Job = JSON.parse(e.data);
    onUpdate(j);
    if (["done", "failed", "cancelled"].includes(j.status)) es.close();
  };
  es.onerror = () => es.close();
  return () => es.close();
}
