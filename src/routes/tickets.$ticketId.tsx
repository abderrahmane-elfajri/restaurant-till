import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ChevronLeft, Printer } from "lucide-react";
import { useState } from "react";
import { ReasonDialog } from "@/client/components/OrderDialogs";
import { PageHeader } from "@/client/components/PageHeader";
import { Panel, Section } from "@/client/components/Panel";
import { StaffShell } from "@/client/components/StaffShell";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import { useAct } from "@/client/lib/act";
import { METHOD_LABEL } from "@/client/lib/labels";
import { formatMoney, formatRate } from "@/lib/money";
import { getTicket, refundTicket } from "@/serverFunctions/orders";

export const Route = createFileRoute("/tickets/$ticketId")({
  loader: ({ params }) => getTicket({ data: { id: Number(params.ticketId) } }),
  head: ({ loaderData }) => ({ meta: [{ title: loaderData ? `Ticket ${loaderData.number}` : "Ticket" }] }),
  component: TicketPage,
});

function TicketPage() {
  const t = Route.useLoaderData();
  const navigate = useNavigate();
  const { act } = useAct();
  const [refunding, setRefunding] = useState(false);
  const money = (cents: number) => formatMoney(cents, t.currency);
  const canRefund = t.admin && t.kind === "sale" && t.orderStatus === "paid";

  return (
    <StaffShell>
      <div className="print:hidden">
        <PageHeader
          backLink={
            <Link to="/orders/$orderId" params={{ orderId: String(t.orderId) }} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
              <ChevronLeft className="size-4" aria-hidden />
              Order
            </Link>
          }
          title={t.kind === "credit" ? `Credit ${t.number}` : `Ticket ${t.number}`}
          actions={
            <>
              <Button data-testid="print-receipt" onClick={() => window.print()}>
                <Printer />
                Print
              </Button>
              {canRefund ? (
                <Button variant="destructive" data-testid="refund-ticket" onClick={() => setRefunding(true)}>
                  Refund
                </Button>
              ) : null}
            </>
          }
        />
      </div>

      <Panel data-testid="receipt" className="mx-auto w-full max-w-sm space-y-4 px-6 py-6 font-mono text-sm">
        <div className="text-center">
          <div className="text-base font-semibold">{t.restaurantName}</div>
          <div data-testid="ticket-number">Ticket {t.number}</div>
          <div className="text-xs text-muted-foreground">{new Date(t.createdAt).toLocaleString()}</div>
          <div className="text-xs text-muted-foreground">
            {t.where}
            {t.covers ? ` · ${t.covers} covers` : ""}
          </div>
          {t.kind === "credit" ? (
            <div className="mt-2">
              <Badge variant="destructive">Credit for ticket {t.refersToNumber}</Badge>
              {t.reason ? <div className="mt-1 text-xs">{t.reason}</div> : null}
            </div>
          ) : null}
        </div>
        <div className="space-y-1 border-t border-dashed border-border pt-3">
          {t.lines.map((l, i) => (
            <div key={i} className="flex justify-between gap-2">
              <span>
                {l.qty} × {l.name}
                {l.offered ? " (offered)" : ""}
              </span>
              <span className="tabular-nums">{money(l.totalCents)}</span>
            </div>
          ))}
        </div>
        <div className="space-y-1 border-t border-dashed border-border pt-3">
          {t.discountCents !== 0 ? (
            <div className="flex justify-between">
              <span>Discounts</span>
              <span>{money(-t.discountCents)}</span>
            </div>
          ) : null}
          <div className="flex justify-between text-base font-semibold">
            <span>Total</span>
            <span className="tabular-nums">{money(t.totalCents)}</span>
          </div>
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>Excl. VAT</span>
            <span>{money(t.netCents)}</span>
          </div>
        </div>
        <table className="w-full text-xs">
          <thead className="text-muted-foreground">
            <tr>
              <th className="text-left font-normal">VAT</th>
              <th className="text-right font-normal">Excl.</th>
              <th className="text-right font-normal">VAT</th>
              <th className="text-right font-normal">Incl.</th>
            </tr>
          </thead>
          <tbody>
            {t.vat.map((v) => (
              <tr key={v.rateBp} data-testid="vat-row">
                <td>{formatRate(v.rateBp)}</td>
                <td className="text-right">{money(v.netCents)}</td>
                <td className="text-right">{money(v.vatCents)}</td>
                <td className="text-right">{money(v.totalCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="space-y-1 border-t border-dashed border-border pt-3">
          {t.payments.map((p, i) => (
            <div key={i} className="flex justify-between">
              <span>{METHOD_LABEL[p.method] ?? p.method}</span>
              <span>{money(p.amountCents)}</span>
            </div>
          ))}
          {t.payments.filter((p) => p.changeCents > 0).map((p, i) => (
            <div key={`c${i}`} className="flex justify-between text-muted-foreground">
              <span>Change given</span>
              <span>{money(p.changeCents)}</span>
            </div>
          ))}
        </div>
        <div className="border-t border-dashed border-border pt-3 text-[10px] break-all text-muted-foreground">
          <span data-testid="ticket-hash">{t.hash}</span>
        </div>
      </Panel>

      <div className="space-y-6 print:hidden">
        {t.credit ? (
          <p className="text-sm">
            Refunded by{" "}
            <Link to="/tickets/$ticketId" params={{ ticketId: String(t.credit.id) }} className="text-primary hover:underline">
              credit {t.credit.number}
            </Link>
            .
          </p>
        ) : null}
        {t.events.length > 0 ? (
          <Section title="Log">
            <Panel className="divide-y divide-border text-sm">
              {t.events.map((e) => (
                <div key={e.id} data-testid="event-row" className="px-4 py-2">
                  <span className="font-medium">{e.action === "void" ? "Voided" : "Refunded"}</span> · {e.reason}
                  <div className="text-xs text-muted-foreground">
                    {e.userEmail} · {new Date(e.createdAt).toLocaleString()}
                  </div>
                </div>
              ))}
            </Panel>
          </Section>
        ) : null}
      </div>

      {refunding ? (
        <ReasonDialog
          title={`Refund ticket ${t.number}`}
          description="Creates a credit ticket for the full amount, paid back by the same methods."
          saveLabel="Refund"
          onClose={() => setRefunding(false)}
          onSave={async (reason) => {
            const result = await act(() => refundTicket({ data: { id: t.id, reason } }));
            if (result) await navigate({ to: "/tickets/$ticketId", params: { ticketId: String(result.value) } });
            return result;
          }}
        />
      ) : null}
    </StaffShell>
  );
}
