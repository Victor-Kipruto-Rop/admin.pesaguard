import {
  Activity,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  CircleAlert,
  GitCompareArrows,
  RefreshCw,
  ShieldCheck,
  TriangleAlert,
  WalletCards,
  type LucideIcon,
} from "lucide-react";
import { formatClockTime, formatMoney, formatStatus } from "./format";
import type { AdminPage, Overview, PageResult, ServiceHealth } from "./types";

type OverviewDashboardProps = {
  data: Overview;
  activity: PageResult<Record<string, unknown>> | null;
  activityLoading: boolean;
  activityError?: string;
  services: ServiceHealth | null;
  onNavigate: (page: AdminPage) => void;
  onRefresh: () => void;
};

type TrendPoint = NonNullable<Overview["transactions"]["trend"]>[number];

function formatCount(value: number): string {
  return value.toLocaleString("en-KE");
}

function compactCount(value: number): string {
  return new Intl.NumberFormat("en-KE", { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

function Sparkline({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return null;
  const width = 112;
  const height = 50;
  const max = Math.max(...values, 1);
  const path = values.map((value, index) => {
    const x = (index / (values.length - 1)) * width;
    const y = height - (value / max) * (height - 5) - 2;
    return `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(" ");

  return (
    <svg className="overview-sparkline" viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <path d={path} fill="none" stroke={color} strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" />
    </svg>
  );
}

function MetricCard({
  label,
  value,
  hint,
  tone,
  icon: Icon,
  sparkline,
  onClick,
}: {
  label: string;
  value: string;
  hint: string;
  tone: string;
  icon: LucideIcon;
  sparkline?: number[];
  onClick: () => void;
}) {
  const color = `var(--overview-${tone})`;
  return (
    <button className={`overview-metric overview-metric--${tone}`} type="button" onClick={onClick}>
      <span className="overview-metric__icon"><Icon size={20} aria-hidden="true" /></span>
      <span className="overview-metric__content">
        <span className="overview-metric__label">{label}</span>
        <strong className="overview-metric__value">{value}</strong>
        <span className="overview-metric__hint">{hint}</span>
      </span>
      {sparkline && <Sparkline values={sparkline} color={color} />}
    </button>
  );
}

function chartCoordinates(points: TrendPoint[], key: "successful" | "failed", width: number, height: number, ceiling: number) {
  const x = (index: number) => points.length < 2 ? width / 2 : (index / (points.length - 1)) * width;
  const y = (value: number) => height - (value / ceiling) * height;
  return points.map((point, index) => [x(index), y(point[key])] as const);
}

function pathFor(points: readonly (readonly [number, number])[]): string {
  return points.map(([x, y], index) => `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
}

function scaleCeiling(value: number): number {
  if (value <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const normalized = value / magnitude;
  const step = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return step * magnitude;
}

function shortDate(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-KE", { month: "short", day: "numeric", timeZone: "UTC" }).format(date);
}

function TrendChart({ points }: { points: TrendPoint[] }) {
  if (points.length < 2) {
    return <p className="overview-empty">A transaction trend is not available for this overview.</p>;
  }
  if (points.every(point => point.successful === 0 && point.failed === 0 && point.pending === 0)) {
    return <div className="overview-chart-empty"><Activity size={28} aria-hidden="true" /><h3>No transaction activity yet</h3><p>Daily reconciliation and failure trends will appear here when records arrive.</p></div>;
  }

  const width = 720;
  const height = 176;
  const max = Math.max(...points.flatMap((point) => [point.successful, point.failed]), 1);
  const ceiling = scaleCeiling(max);
  const successful = chartCoordinates(points, "successful", width, height, ceiling);
  const failed = chartCoordinates(points, "failed", width, height, ceiling);
  const successfulPath = pathFor(successful);
  const failedPath = pathFor(failed);
  const successfulArea = `${successfulPath} L${width} ${height} L0 ${height} Z`;
  const tickIndexes = [...new Set([0, Math.round((points.length - 1) / 2), points.length - 1])];
  const lastSuccessful = successful[successful.length - 1];
  const lastFailed = failed[failed.length - 1];

  return (
    <div className="overview-chart">
      <div className="overview-chart__legend" aria-label="Chart series">
        <span><i className="overview-chart__key overview-chart__key--success" />Reconciled</span>
        <span><i className="overview-chart__key overview-chart__key--failed" />Failed</span>
      </div>
      <svg className="overview-chart__svg" viewBox="0 0 760 226" role="img" aria-labelledby="transaction-chart-title transaction-chart-description" preserveAspectRatio="none">
        <title id="transaction-chart-title">Reconciled and failed transactions over the last 30 days</title>
        <desc id="transaction-chart-description">
          The chart plots {points.length} daily counts. Reconciled records are green; failed or rejected records are blue. These are processing outcomes, not settlement confirmation.
        </desc>
        <g className="overview-chart__plot" transform="translate(44 12)">
          {[0, 1, 2, 3].map((tick) => {
            const y = height - (tick / 3) * height;
            return (
              <g key={tick}>
                <line x1="0" x2={width} y1={y} y2={y} className="overview-chart__gridline" />
                <text x="-10" y={y + 4} textAnchor="end" className="overview-chart__axis-label">
                  {formatCount(Math.round((ceiling * tick) / 3))}
                </text>
              </g>
            );
          })}
          <path d={successfulArea} className="overview-chart__area" />
          <path d={successfulPath} className="overview-chart__line overview-chart__line--success" />
          <path d={failedPath} className="overview-chart__line overview-chart__line--failed" />
          {[lastSuccessful, lastFailed].map(([x, y], index) => (
            <circle
              key={index}
              cx={x}
              cy={y}
              r="4"
              className={index === 0 ? "overview-chart__point--success" : "overview-chart__point--failed"}
            />
          ))}
          {tickIndexes.map((index) => (
            <text key={index} x={successful[index][0]} y={height + 23} textAnchor="middle" className="overview-chart__axis-label">
              {shortDate(points[index].timestamp)}
            </text>
          ))}
        </g>
      </svg>
    </div>
  );
}

function PaymentMethods({ methods }: { methods?: Record<string, number> }) {
  const colors = ["#13a56d", "#2788e9", "#f2a12d", "#8453dc", "#e36c61"];
  const entries = Object.entries(methods ?? {})
    .filter(([name, count]) => Boolean(name.trim()) && Number.isSafeInteger(count) && count >= 0);
  const total = entries.reduce((sum, [, count]) => sum + count, 0);

  if (!total) {
    return <p className="overview-empty">No transactions were received in the last 30 days.</p>;
  }

  const radius = 47;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  const slices = entries.map(([name, count], index) => {
    const length = (count / total) * circumference;
    const slice = { name, count, length, offset, percent: (count / total) * 100, color: colors[index % colors.length] };
    offset += length;
    return slice;
  });

  return (
    <div className="overview-methods">
      <div className="overview-donut">
        <svg viewBox="0 0 120 120" role="img" aria-label={`Transaction sources across ${formatCount(total)} transactions`}>
          <circle cx="60" cy="60" r={radius} className="overview-donut__track" />
          <g transform="rotate(-90 60 60)">
            {slices.map((slice) => (
              <circle
                key={slice.name}
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                stroke={slice.color}
                strokeWidth="17"
                strokeDasharray={`${slice.length} ${circumference - slice.length}`}
                strokeDashoffset={-slice.offset}
              />
            ))}
          </g>
        </svg>
        <div className="overview-donut__center">
          <strong>{compactCount(total)}</strong>
          <span>total</span>
        </div>
      </div>
      <ul className="overview-methods__legend">
        {slices.map((slice) => (
          <li key={slice.name}>
            <span className="overview-methods__name">
              <i style={{ backgroundColor: slice.color }} />
              {slice.name}
            </span>
            <span className="overview-methods__value">
              {slice.percent.toFixed(1)}% <small>({formatCount(slice.count)})</small>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ActivityTimeline({
  items,
  loading,
  error,
  onViewAll,
}: {
  items: Record<string, unknown>[];
  loading: boolean;
  error?: string;
  onViewAll: () => void;
}) {
  return (
    <section className="overview-panel overview-panel--activity" aria-labelledby="recent-activity-title">
      <header className="overview-panel__heading">
        <div>
          <Activity size={21} aria-hidden="true" />
          <h2 id="recent-activity-title">Recent activity</h2>
        </div>
        <button type="button" className="overview-view-link" onClick={onViewAll}>
          View all <ArrowUpRight size={16} aria-hidden="true" />
        </button>
      </header>
      {error ? <p className="overview-empty overview-empty--error">{error}</p> : null}
      {loading ? <p className="overview-empty">Loading recent activity…</p> : null}
      {!loading && !error && !items.length ? <p className="overview-empty">No recent activity is available.</p> : null}
      {!loading && !error && items.length > 0 && (
        <ol className="overview-timeline">
          {items.slice(0, 4).map((item, index) => (
            <li className="overview-timeline__item" key={String(item.id ?? item.created_at ?? index)}>
              <span className="overview-timeline__marker" aria-hidden="true" />
              <time dateTime={typeof item.created_at === "string" ? item.created_at : undefined}>
                {formatClockTime(item.created_at)}
              </time>
              <div>
                <strong>{formatStatus(item.event_type)}</strong>
                <span>
                  {typeof item.actor === "string" ? `${item.actor} · ` : ""}
                  {String(item.resource_type ?? "Activity")} {String(item.resource_id ?? "")}
                </span>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export default function OverviewDashboard({
  data,
  activity,
  activityLoading,
  activityError,
  services,
  onNavigate,
  onRefresh,
}: OverviewDashboardProps) {
  const trend = data.transactions.trend ?? [];
  const isPreview = data.data_source === "development_preview_samples";
  const totalTrend = trend.map((point) => point.successful + point.pending + point.failed);
  const successfulTrend = trend.map((point) => point.successful);
  const failedTrend = trend.map((point) => point.failed);
  const kpis = [
    {
      label: "Total transactions",
      value: formatCount(data.transactions.total),
      hint: data.transactions.recent_30_days === undefined ? "Across all tenants" : `${formatCount(data.transactions.recent_30_days)} in the last 30 days`,
      tone: "green",
      icon: WalletCards,
      sparkline: totalTrend,
      page: "transactions" as const,
    },
    {
      label: "Reconciled transactions",
      value: data.transactions.successful_total === undefined ? "—" : formatCount(data.transactions.successful_total),
      hint: data.transactions.successful_total === undefined ? "Not reported by the overview API" : "Records in reconciled state",
      tone: "blue",
      icon: CheckCircle2,
      sparkline: successfulTrend,
      page: "transactions" as const,
    },
    {
      label: "Failed transactions",
      value: data.transactions.failed_total === undefined ? "—" : formatCount(data.transactions.failed_total),
      hint: data.transactions.failed_total === undefined ? "Not reported by the overview API" : "Failed or rejected",
      tone: "orange",
      icon: CircleAlert,
      sparkline: failedTrend,
      page: "transactions-failed" as const,
    },
    {
      label: "Transaction value",
      value: data.transactions.amount_by_currency?.KES
        ? formatMoney(data.transactions.amount_by_currency.KES, "KES")
        : "—",
      hint: data.transactions.amount_by_currency?.KES
        ? "All recorded KES transaction amounts"
        : "Not reported by the overview API",
      tone: "purple",
      icon: WalletCards,
      page: "transactions" as const,
    },
  ];

  const status = services?.status ?? "unknown";
  const isHealthy = ["ok", "healthy"].includes(status.toLowerCase());
  const isDegraded = ["degraded", "warning"].includes(status.toLowerCase());
  const isUnhealthy = ["failed", "unhealthy", "critical"].includes(status.toLowerCase());
  const statusLabel = isHealthy
    ? "All checked services operational"
    : isDegraded ? "Some services degraded" : isUnhealthy ? "Service disruption" : "Health status unknown";
  const activityItems = activity?.items ?? [];

  const actions: Array<{ label: string; icon: LucideIcon; tone: string; page: AdminPage }> = [
    { label: "View transactions", icon: ArrowUpRight, tone: "green", page: "transactions" },
    { label: "Reconcile transactions", icon: GitCompareArrows, tone: "blue", page: "reconciliation" },
    { label: "Review exceptions", icon: TriangleAlert, tone: "purple", page: "exceptions" },
    { label: "View tenants", icon: Building2, tone: "orange", page: "organizations" },
  ];
  const StatusIcon = isHealthy ? CheckCircle2 : isUnhealthy ? TriangleAlert : ShieldCheck;

  return (
    <div className="overview-dashboard">
      <header className="overview-welcome">
        <div>
          <h1>Platform overview</h1>
          <p>
            {isPreview
              ? "Here’s what’s happening in the PesaGuard platform."
              : "Here’s what’s happening across the PesaGuard platform."}
          </p>
        </div>
        <div className={`overview-health${isHealthy ? " overview-health--good" : isDegraded ? " overview-health--warning" : isUnhealthy ? " overview-health--danger" : ""}`}>
          <StatusIcon size={18} aria-hidden="true" />
          <span>{isPreview ? "Health check not run" : statusLabel}</span>
          <i aria-hidden="true" />
          <button type="button" className="overview-refresh" onClick={onRefresh} aria-label="Refresh overview data">
            <RefreshCw size={15} aria-hidden="true" />
          </button>
        </div>
      </header>

      <section className="overview-priorities" aria-label="Operational review queues">
        <div className="overview-priorities__intro"><ShieldCheck size={22} aria-hidden="true" /><div><h2>Your review queues</h2><p>Open the work that needs an operator.</p></div></div>
        {([
          { label: "Applications pending", count: data.organizations.pending_onboarding, page: "onboarding" },
          { label: "Open exceptions", count: data.exceptions.open, page: "exceptions" },
          { label: "Failed imports", count: data.ingestion.failed_jobs, page: "ingestion" },
        ] as const).map(queue => <button type="button" key={queue.page} onClick={() => onNavigate(queue.page)}><span>{queue.label}</span><strong>{formatCount(queue.count)}</strong><ArrowUpRight size={17} aria-hidden="true" /></button>)}
      </section>

      <section className="overview-kpis" aria-label="Platform summary">
        {kpis.map((kpi) => (
          <MetricCard
            key={kpi.label}
            label={kpi.label}
            value={kpi.value}
            hint={kpi.hint}
            tone={kpi.tone}
            icon={kpi.icon}
            sparkline={kpi.sparkline}
            onClick={() => onNavigate(kpi.page)}
          />
        ))}
      </section>

      <section className="overview-analytics" aria-label="Transaction analytics">
        <article className="overview-panel overview-panel--chart">
          <header className="overview-panel__heading">
            <div>
              <Activity size={21} aria-hidden="true" />
              <h2>Transaction overview</h2>
            </div>
            <span className="overview-period">Last 30 days</span>
          </header>
          {trend.length ? <TrendChart points={trend} /> : (
            <p className="overview-empty">Transaction trend data is not available from the platform overview API.</p>
          )}
        </article>
        <article className="overview-panel overview-panel--methods">
          <header className="overview-panel__heading">
            <div>
              <GitCompareArrows size={21} aria-hidden="true" />
              <h2>Transaction sources</h2>
            </div>
          </header>
          <PaymentMethods methods={data.transactions.payment_methods} />
        </article>
      </section>

      <section className="overview-lower overview-lower--reference">
        <article className="overview-panel overview-panel--actions">
          <header className="overview-panel__heading">
            <div>
              <ArrowUpRight size={21} aria-hidden="true" />
              <h2>Quick actions</h2>
            </div>
          </header>
          <div className="overview-actions">
            {actions.map(({ label, icon: Icon, tone, page }) => (
              <button
                key={label}
                className={`overview-action overview-action--${tone}`}
                type="button"
                onClick={() => onNavigate(page)}
              >
                <Icon size={24} aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </article>
        <ActivityTimeline
          items={activityItems}
          loading={activityLoading}
          error={activityError}
          onViewAll={() => onNavigate("activity")}
        />
      </section>

    </div>
  );
}
