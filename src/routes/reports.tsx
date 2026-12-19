import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Download } from "lucide-react";
import type { ReactNode } from "react";
import { FormField } from "@/client/components/FormDialog";
import { PageHeader } from "@/client/components/PageHeader";
import { Panel, Section } from "@/client/components/Panel";
import { StaffShell } from "@/client/components/StaffShell";
import { buttonVariants } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/client/components/ui/table";
import { METHOD_LABEL } from "@/client/lib/labels";
import { formatMoney, formatRate } from "@/lib/money";
import { getReport } from "@/serverFunctions/back";

export const Route = createFileRoute("/reports")({
  validateSearch: (search: Record<string, unknown>): { from?: string; to?: string } => ({
    from: typeof search.from === "string" ? search.from : undefined,
    to: typeof search.to === "string" ? search.to : undefined,
  }),
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => getReport({ data: deps }),
  head: () => ({ meta: [{ title: "Reports · Restaurant Till" }] }),
  component: ReportsPage,
});

function ReportsPage() {
  const report = Route.useLoaderData();
  const navigate = useNavigate({ from: "/reports" });
  const { kpis, range, currency } = report;
  const money = (cents: number) => formatMoney(cents, currency);
  const hourMax = Math.max(1, ...report.byHour.map((h) => h.cents));
  const dayMax = Math.max(1, ...report.byDay.map((d) => d.cents));
  const setRange = (next: { from?: string; to?: string }) => {
    const from = next.from ?? range.from;
    const to = next.to ?? range.to;
    if (from && to) void navigate({ search: { from, to: to < from ? from : to } });
  };

  return (
    <StaffShell>
      <PageHeader
        title="Reports"
        description={`Compared with ${report.previous.from} to ${report.previous.to}`}
        actions={
          <a
            data-testid="export-csv"
            href={`/reports/export.csv?from=${range.from}&to=${range.to}`}
            className={buttonVariants({ variant: "outline" })}
          >
            <Download />
            CSV
          </a>
        }
      />
      <div className="flex flex-wrap gap-3">
        <FormField label="From" htmlFor="report-from">
          <Input id="report-from" data-testid="report-from" type="date" value={range.from} onChange={(e) => setRange({ from: e.target.value })} />
        </FormField>
        <FormField label="To" htmlFor="report-to">
          <Input id="report-to" data-testid="report-to" type="date" value={range.to} onChange={(e) => setRange({ to: e.target.value })} />
        </FormField>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi testId="kpi-revenue" label="Revenue" value={money(kpis.revenueCents)} change={kpis.change.revenue} />
        <Kpi testId="kpi-net" label="Excl. VAT" value={money(kpis.netCents)} change={kpis.change.net} />
        <Kpi testId="kpi-tickets" label="Tickets" value={String(kpis.ticketCount)} change={kpis.change.tickets} />
        <Kpi testId="kpi-average" label="Average ticket" value={money(kpis.averageCents)} change={kpis.change.average} />
        <Kpi testId="kpi-covers" label="Covers" value={String(kpis.covers)} change={kpis.change.covers} />
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Kpi testId="kpi-discounts" label="Discounts" value={money(kpis.discountCents)} />
        <Kpi testId="kpi-voids" label="Voided orders" value={String(kpis.voidCount)} />
        <Kpi testId="kpi-refunds" label="Refunds" value={`${money(kpis.refundCents)} · ${kpis.refundCount}`} />
      </div>

      <div className="grid gap-8 lg:grid-cols-2">
        <Section title="By hour">
          <Bars rows={report.byHour.map((h) => ({ key: `${String(h.hour).padStart(2, "0")}:00`, cents: h.cents }))} max={hourMax} money={money} testId="hour-row" />
        </Section>
        <Section title="By day">
          <Bars rows={report.byDay.map((d) => ({ key: d.date, cents: d.cents }))} max={dayMax} money={money} testId="day-row" />
        </Section>
        <Section title="By payment method">
          <SimpleTable rows={report.byMethod.map((m) => ({ key: m.key, cells: [METHOD_LABEL[m.key] ?? m.key, money(m.cents)] }))} head={["Method", "Amount"]} testId="method-row" />
        </Section>
        <Section title="By category">
          <SimpleTable rows={report.byCategory.map((c) => ({ key: c.key, cells: [c.key, money(c.cents)] }))} head={["Category", "Revenue"]} testId="category-row" />
        </Section>
        <Section title="Top items">
          <SimpleTable rows={report.topItems.map((i) => ({ key: i.name, cells: [i.name, String(i.qty), money(i.revenueCents)] }))} head={["Item", "Sold", "Revenue"]} testId="top-item-row" />
        </Section>
        <Section title="VAT">
          <SimpleTable
            rows={report.vat.map((v) => ({ key: String(v.rateBp), cells: [formatRate(v.rateBp), money(v.netCents), money(v.vatCents), money(v.totalCents)] }))}
            head={["Rate", "Excl.", "VAT", "Incl."]}
            testId="vat-summary-row"
          />
        </Section>
      </div>

      <Section title="Closed days">
        <SimpleTable
          rows={report.zs.map((z) => ({
            key: String(z.id),
            cells: [`Z ${z.zNumber}`, z.openedOn, String(z.totals?.ticketCount ?? 0), money(z.totals?.totalCents ?? 0)],
          }))}
          head={["Z", "Day", "Tickets", "Revenue"]}
          testId="z-row"
          empty="No day has been closed yet."
        />
      </Section>
    </StaffShell>
  );
}

function Kpi({ testId, label, value, change }: { testId: string; label: string; value: string; change?: number | null }) {
  return (
    <Panel data-testid={testId} className="space-y-1 px-4 py-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-xl font-semibold tabular-nums">{value}</div>
      {change !== undefined ? (
        <div
          data-testid={`${testId}-change`}
          className={`text-xs ${change === null ? "text-muted-foreground" : change >= 0 ? "text-success" : "text-destructive"}`}
        >
          {change === null ? "No earlier sales" : `${change >= 0 ? "+" : ""}${change}%`}
        </div>
      ) : null}
    </Panel>
  );
}

function Bars({ rows, max, money, testId }: { rows: { key: string; cents: number }[]; max: number; money: (c: number) => string; testId: string }) {
  if (rows.length === 0) return <Nothing />;
  return (
    <Panel className="space-y-2 px-4 py-3 text-sm">
      {rows.map((r) => (
        <div key={r.key} data-testid={testId} className="grid grid-cols-[5.5rem_1fr_5.5rem] items-center gap-2">
          <span className="text-muted-foreground tabular-nums">{r.key}</span>
          <div className="h-2 rounded-full bg-muted">
            <div className="h-2 rounded-full bg-primary" style={{ width: `${Math.max(2, (Math.max(0, r.cents) / max) * 100)}%` }} />
          </div>
          <span className="text-right tabular-nums">{money(r.cents)}</span>
        </div>
      ))}
    </Panel>
  );
}

function SimpleTable({ head, rows, testId, empty }: { head: string[]; rows: { key: string; cells: ReactNode[] }[]; testId: string; empty?: string }) {
  if (rows.length === 0) return empty ? <p className="text-sm text-muted-foreground">{empty}</p> : <Nothing />;
  return (
    <Panel>
      <Table>
        <TableHeader>
          <TableRow>
            {head.map((h, i) => (
              <TableHead key={h} className={i > 0 ? "text-right" : ""}>
                {h}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.key} data-testid={testId}>
              {r.cells.map((c, i) => (
                <TableCell key={i} className={i > 0 ? "text-right tabular-nums" : ""}>
                  {c}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Panel>
  );
}

function Nothing() {
  return <p className="text-sm text-muted-foreground">No sales in this period.</p>;
}
