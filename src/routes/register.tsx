import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { FormDialog, FormField } from "@/client/components/FormDialog";
import { PageHeader } from "@/client/components/PageHeader";
import { Choice, Panel, Section } from "@/client/components/Panel";
import { StaffShell } from "@/client/components/StaffShell";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import { useAct } from "@/client/lib/act";
import { METHOD_LABEL } from "@/client/lib/labels";
import { formatMoney, parseAmount } from "@/lib/money";
import { addCashMove, closeDay, closeSession, getRegister, openSession } from "@/serverFunctions/back";

export const Route = createFileRoute("/register")({
  loader: () => getRegister(),
  head: () => ({ meta: [{ title: "Register · Restaurant Till" }] }),
  component: RegisterPage,
});

type View = Awaited<ReturnType<typeof getRegister>>;
type Mine = NonNullable<View["mine"]>;

function RegisterPage() {
  const view = Route.useLoaderData();
  const { mine, others, closed, zs, admin, currency } = view;
  const money = (cents: number) => formatMoney(cents, currency);
  const { act, busy } = useAct();
  const [float, setFloat] = useState("");
  const [closing, setClosing] = useState<{ id: number; expectedCents: number } | null>(null);
  const [closingDay, setClosingDay] = useState(false);

  return (
    <StaffShell>
      <PageHeader
        title="Register"
        description={view.day ? `Business day opened ${view.day.openedOn}` : "No business day open"}
        actions={
          admin ? (
            <Button variant="outline" data-testid="close-day" onClick={() => setClosingDay(true)}>
              Close the day (Z)
            </Button>
          ) : null
        }
      />

      {mine ? (
        <SessionCard session={mine} money={money} onClose={() => setClosing({ id: mine.id, expectedCents: mine.expectedCents })} />
      ) : (
        <Section title="Open the register">
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const cents = parseAmount(float || "0");
              if (cents === null) return;
              if (await act(() => openSession({ data: { floatCents: cents } }))) setFloat("");
            }}
          >
            <FormField label="Opening float" htmlFor="opening-float">
              <Input id="opening-float" inputMode="decimal" value={float} onChange={(e) => setFloat(e.target.value)} placeholder="0.00" />
            </FormField>
            <Button type="submit" data-testid="open-session" disabled={busy}>
              Open session
            </Button>
          </form>
        </Section>
      )}

      {others.length > 0 ? (
        <Section title="Other open sessions">
          <div className="grid gap-3 sm:grid-cols-2">
            {others.map((s) => (
              <Panel key={s.id} data-testid="other-session" className="space-y-2 px-4 py-3 text-sm">
                <div className="font-medium">{s.openedByEmail}</div>
                <div className="text-muted-foreground">Float {money(s.openingFloatCents)}</div>
                {s.expectedCents !== null ? (
                  <div className="flex items-center justify-between">
                    <span>Expected cash {money(s.expectedCents)}</span>
                    <Button size="sm" variant="outline" data-testid="close-session" onClick={() => setClosing({ id: s.id, expectedCents: s.expectedCents ?? 0 })}>
                      Count and close
                    </Button>
                  </div>
                ) : null}
              </Panel>
            ))}
          </div>
        </Section>
      ) : null}

      {closed.length > 0 ? (
        <Section title="Closed sessions">
          <Panel className="divide-y divide-border text-sm">
            {closed.map((s) => (
              <div key={s.id} data-testid="closed-session" className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
                <span>{s.openedByEmail}</span>
                <span className="text-muted-foreground">
                  Expected {money(s.expectedCents)} · Counted {money(s.countedCents)} · Difference{" "}
                  <span className={s.countedCents - s.expectedCents === 0 ? "" : "font-medium text-destructive"}>
                    {money(s.countedCents - s.expectedCents)}
                  </span>
                </span>
              </div>
            ))}
          </Panel>
        </Section>
      ) : null}

      <Section title="Closed days">
        {zs.length === 0 ? (
          <p className="text-sm text-muted-foreground">No day has been closed yet.</p>
        ) : (
          <Panel className="divide-y divide-border text-sm">
            {zs.map((z) => (
              <div key={z.id} data-testid="z-row" className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
                <span className="font-medium">Z {z.zNumber}</span>
                <span className="text-muted-foreground">{z.openedOn}</span>
                <span>{z.totals ? `${z.totals.ticketCount} tickets` : ""}</span>
                <span className="tabular-nums">{z.totals ? money(z.totals.totalCents) : ""}</span>
              </div>
            ))}
          </Panel>
        )}
      </Section>

      {closing ? (
        <CountDialog
          expectedCents={closing.expectedCents}
          denominations={view.denominations}
          money={money}
          onClose={() => setClosing(null)}
          onSave={(counts) => act(() => closeSession({ data: { sessionId: closing.id, counts } }))}
        />
      ) : null}
      <FormDialog
        open={closingDay}
        onOpenChange={setClosingDay}
        title="Close the business day"
        description={`Freezes today's totals under the next Z number. Nothing can be added to the day afterwards. ${view.openOrders} open orders, ${view.openSessions} open sessions.`}
        saveLabel="Close the day"
        destructive
        onSave={async () => (await act(() => closeDay())) !== null}
      />
    </StaffShell>
  );
}

function SessionCard({ session, money, onClose }: { session: Mine; money: (c: number) => string; onClose: () => void }) {
  const { act, busy } = useAct();
  const [kind, setKind] = useState<"in" | "out">("in");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [showX, setShowX] = useState(false);
  return (
    <Section
      title="Your session"
      actions={
        <div className="flex gap-2">
          <Button variant="outline" data-testid="x-reading" onClick={() => setShowX((v) => !v)}>
            X reading
          </Button>
          <Button data-testid="close-session" onClick={onClose}>
            Count and close
          </Button>
        </div>
      }
    >
      <Panel data-testid="session-card" className="space-y-4 px-4 py-4 text-sm">
        <div className="flex flex-wrap gap-x-6 gap-y-1">
          <span>Float {money(session.openingFloatCents)}</span>
          <span>Cash in {money(session.cashIn)}</span>
          <span>Cash out {money(session.cashOut)}</span>
          <span>Taken {money(session.takenCents)}</span>
        </div>
        {showX ? (
          <div className="space-y-1 rounded-lg border border-border p-3">
            {Object.entries(session.byMethod).map(([method, cents]) => (
              <div key={method} className="flex justify-between">
                <span>{METHOD_LABEL[method] ?? method}</span>
                <span className="tabular-nums">{money(cents)}</span>
              </div>
            ))}
            <div className="flex justify-between font-semibold">
              <span>Expected cash in drawer</span>
              <span data-testid="expected-cash" className="tabular-nums">{money(session.expectedCents)}</span>
            </div>
          </div>
        ) : null}
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const cents = parseAmount(amount);
            if (!cents) return;
            if (await act(() => addCashMove({ data: { sessionId: session.id, kind, amountCents: cents, reason } }))) {
              setAmount("");
              setReason("");
            }
          }}
        >
          <Choice
            testIdPrefix="move"
            options={[
              { value: "in", label: "Cash in" },
              { value: "out", label: "Cash out" },
            ]}
            value={kind}
            onChange={setKind}
          />
          <FormField label="Cash amount" htmlFor="move-amount">
            <Input id="move-amount" inputMode="decimal" className="w-28" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </FormField>
          <FormField label="Reason" htmlFor="move-reason">
            <Input id="move-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
          </FormField>
          <Button type="submit" variant="outline" data-testid="add-move" disabled={busy || !reason.trim()}>
            Record
          </Button>
        </form>
        {session.moves.length > 0 ? (
          <div className="divide-y divide-border">
            {session.moves.map((m) => (
              <div key={m.id} data-testid="cash-move" className="flex justify-between py-1.5">
                <span>{m.reason}</span>
                <span className="tabular-nums">{money(m.kind === "in" ? m.amountCents : -m.amountCents)}</span>
              </div>
            ))}
          </div>
        ) : null}
      </Panel>
    </Section>
  );
}

function CountDialog({
  expectedCents,
  denominations,
  money,
  onClose,
  onSave,
}: {
  expectedCents: number;
  denominations: number[];
  money: (c: number) => string;
  onClose: () => void;
  onSave: (counts: Record<string, number>) => Promise<unknown>;
}) {
  const [counts, setCounts] = useState<Record<string, string>>({});
  const parsed = Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, Math.max(0, Math.floor(Number(v) || 0))]));
  const counted = Object.entries(parsed).reduce((a, [k, n]) => a + Number(k) * n, 0);
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title="Count the drawer" saveLabel="Close session" onSave={async () => (await onSave(parsed)) !== null}>
      <div className="grid grid-cols-3 gap-2">
        {denominations.map((d) => (
          <FormField key={d} label={money(d)} htmlFor={`count-${d}`}>
            <Input
              id={`count-${d}`}
              data-testid={`count-${d}`}
              type="number"
              min={0}
              inputMode="numeric"
              value={counts[d] ?? ""}
              onChange={(e) => setCounts((c) => ({ ...c, [d]: e.target.value }))}
            />
          </FormField>
        ))}
      </div>
      <div className="space-y-1 text-sm">
        <div className="flex justify-between">
          <span>Expected</span>
          <span data-testid="count-expected">{money(expectedCents)}</span>
        </div>
        <div className="flex justify-between">
          <span>Counted</span>
          <span data-testid="count-counted">{money(counted)}</span>
        </div>
        <div className="flex justify-between font-semibold">
          <span>Difference</span>
          <span data-testid="count-difference">{money(counted - expectedCents)}</span>
        </div>
      </div>
    </FormDialog>
  );
}
