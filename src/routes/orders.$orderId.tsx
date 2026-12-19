import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ChevronLeft, Minus, Plus, StickyNote, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { FormField } from "@/client/components/FormDialog";
import { DiscountDialog, NoteDialog, ReasonDialog, SplitDialog, TablePickDialog } from "@/client/components/OrderDialogs";
import { PageHeader } from "@/client/components/PageHeader";
import { Choice, Panel, Section } from "@/client/components/Panel";
import { StaffShell } from "@/client/components/StaffShell";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import { Checkbox } from "@/client/components/ui/checkbox";
import { Input } from "@/client/components/ui/input";
import { useAct } from "@/client/lib/act";
import { useLiveRefresh } from "@/client/lib/live";
import {
  COURSE_PLURAL,
  LINE_STATUS,
  LINE_STATUS_VARIANT,
  METHOD_LABEL,
  ORDER_STATUS,
} from "@/client/lib/labels";
import { formatMoney, formatRate, parseAmount } from "@/lib/money";
import {
  addLine,
  addPayment,
  applyDiscount,
  closeOrder,
  getOrder,
  markServed,
  moveLines,
  removeLine,
  removePayment,
  sendNextCourse,
  setHeld,
  splitEqual,
  transferOrder,
  updateLine,
  voidOrder,
} from "@/serverFunctions/orders";

export const Route = createFileRoute("/orders/$orderId")({
  loader: ({ params }) => getOrder({ data: { id: Number(params.orderId) } }),
  head: () => ({ meta: [{ title: "Order · Restaurant Till" }] }),
  component: OrderPage,
});

type Detail = Awaited<ReturnType<typeof getOrder>>;
type Line = Detail["lines"][number];

const METHODS = ["cash", "card", "cheque", "meal_voucher", "gift_voucher", "other"] as const;

function OrderPage() {
  const detail = Route.useLoaderData();
  useLiveRefresh();
  const { order, lines, totals, payments, parts, menu, admin, currency } = detail;
  const navigate = useNavigate();
  const { act, busy } = useAct();
  const money = (cents: number) => formatMoney(cents, currency);
  const open = order.status === "open";
  const active = open || order.status === "held";
  const [selected, setSelected] = useState<number[]>([]);
  const [category, setCategory] = useState<string>("all");
  const [dialog, setDialog] = useState<
    | null
    | { kind: "note"; line: Line }
    | { kind: "discount"; line?: Line }
    | { kind: "transfer" }
    | { kind: "move" }
    | { kind: "split" }
    | { kind: "void" }
  >(null);
  const [method, setMethod] = useState<(typeof METHODS)[number]>("card");
  const [amount, setAmount] = useState("");
  const [payFor, setPayFor] = useState<{ part?: string; lineIds?: number[] }>({});
  const [change, setChange] = useState<number | null>(null);

  useEffect(() => {
    setAmount(totals.dueCents > 0 ? (totals.dueCents / 100).toFixed(2) : "");
    setPayFor({});
  }, [totals.dueCents]);
  useEffect(() => {
    setSelected((ids) => ids.filter((id) => lines.some((l) => l.id === id)));
  }, [lines]);

  const title = order.tableName
    ? `Table ${order.tableName}`
    : order.guestName
      ? `Counter · ${order.guestName}`
      : `Counter order #${order.id}`;
  const categories = useMemo(
    () => [...new Map(menu.map((m) => [String(m.categoryId), m.categoryName])).entries()],
    [menu],
  );
  const shownItems = category === "all" ? menu : menu.filter((m) => String(m.categoryId) === category);
  const sendLabel = detail.nextCourse
    ? detail.anySent
      ? "Send next course"
      : `Send ${COURSE_PLURAL[detail.nextCourse]}`
    : "Send next course";
  const discountsLocked = payments.length > 0;
  const selectedUnpaid = lines.filter((l) => selected.includes(l.id) && !l.paid);

  return (
    <StaffShell>
      <PageHeader
        backLink={
          <Link to="/" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ChevronLeft className="size-4" aria-hidden />
            Floor
          </Link>
        }
        title={title}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Badge data-testid="order-status" variant={open ? "info" : order.status === "held" ? "warning" : "secondary"}>
              {ORDER_STATUS[order.status]}
            </Badge>
            {order.kind === "table" ? <span data-testid="order-covers">{order.covers} covers</span> : null}
            {detail.tickets.map((t) => (
              <Link key={t.id} to="/tickets/$ticketId" params={{ ticketId: String(t.id) }} className="text-primary hover:underline">
                {t.kind === "credit" ? "Credit" : "Ticket"} {t.number}
              </Link>
            ))}
          </span>
        }
        actions={
          active ? (
            <>
              <Button data-testid="send-course" disabled={!open || !detail.nextCourse || busy} onClick={() => act(() => sendNextCourse({ data: { id: order.id } }))}>
                {sendLabel}
              </Button>
              {open ? (
                <Button variant="outline" data-testid="hold-order" onClick={() => act(() => setHeld({ data: { id: order.id, held: true } }))}>
                  Hold
                </Button>
              ) : (
                <Button variant="outline" data-testid="resume-order" onClick={() => act(() => setHeld({ data: { id: order.id, held: false } }))}>
                  Resume
                </Button>
              )}
              <Button variant="outline" data-testid="transfer-order" disabled={!open} onClick={() => setDialog({ kind: "transfer" })}>
                Change table
              </Button>
              {admin ? (
                <Button variant="destructive" data-testid="void-order" disabled={payments.length > 0} onClick={() => setDialog({ kind: "void" })}>
                  Void
                </Button>
              ) : null}
            </>
          ) : null
        }
      />

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <Section title="Add items">
          <Choice
            testIdPrefix="category"
            options={[{ value: "all", label: "All" }, ...categories.map(([value, label]) => ({ value, label }))]}
            value={category}
            onChange={setCategory}
          />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {shownItems.map((item) => (
              <Button
                key={item.id}
                variant="outline"
                data-testid="pick-item"
                disabled={!open}
                className="h-auto flex-col items-start gap-0.5 py-2 text-left whitespace-normal"
                onClick={() => act(() => addLine({ data: { orderId: order.id, itemId: item.id } }))}
              >
                <span>{item.name}</span>
                <span className="text-xs text-muted-foreground">{money(item.priceCents)}</span>
              </Button>
            ))}
          </div>
        </Section>

        <div className="space-y-8">
          <Section
            title="Order"
            actions={
              open ? (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" data-testid="move-lines" disabled={selectedUnpaid.length === 0 || discountsLocked} onClick={() => setDialog({ kind: "move" })}>
                    Move selected
                  </Button>
                  <Button size="sm" variant="outline" data-testid="order-discount" disabled={discountsLocked || lines.length === 0} onClick={() => setDialog({ kind: "discount" })}>
                    Order discount
                  </Button>
                </div>
              ) : null
            }
          >
            <Panel className="divide-y divide-border">
              {lines.length === 0 ? (
                <p className="px-4 py-6 text-center text-sm text-muted-foreground">No items yet.</p>
              ) : (
                lines.map((line) => {
                  const unsent = line.status === "new" && !line.paid && open;
                  return (
                    <div key={line.id} data-testid="order-line" className="flex items-start gap-3 px-4 py-3">
                      {open && !line.paid ? (
                        <Checkbox
                          data-testid="select-line"
                          aria-label={`Select ${line.name}`}
                          className="mt-1"
                          checked={selected.includes(line.id)}
                          onCheckedChange={(checked) =>
                            setSelected((ids) => (checked ? [...ids, line.id] : ids.filter((id) => id !== line.id)))
                          }
                        />
                      ) : null}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{line.name}</span>
                          <Badge data-testid="line-status" variant={LINE_STATUS_VARIANT[line.status]}>
                            {LINE_STATUS[line.status]}
                          </Badge>
                          {line.paid ? <Badge variant="success">Paid</Badge> : null}
                          {line.offered ? <Badge variant="soft">Offered</Badge> : null}
                          {line.discountKind ? (
                            <Badge variant="soft">
                              −{line.discountKind === "percent" ? formatRate(line.discountValue) : money(line.discountValue)}
                            </Badge>
                          ) : null}
                        </div>
                        {line.note ? <p className="text-sm text-muted-foreground">{line.note}</p> : null}
                        <div className="flex flex-wrap items-center gap-1">
                          {unsent ? (
                            <Button size="icon-xs" variant="outline" data-testid="qty-dec" aria-label="One less" disabled={line.qty <= 1} onClick={() => act(() => updateLine({ data: { id: line.id, qty: line.qty - 1 } }))}>
                              <Minus />
                            </Button>
                          ) : null}
                          <span className="min-w-6 text-center text-sm tabular-nums">
                            <span data-testid="line-qty">{line.qty}</span>
                          </span>
                          {unsent ? (
                            <>
                              <Button size="icon-xs" variant="outline" data-testid="qty-inc" aria-label="One more" onClick={() => act(() => updateLine({ data: { id: line.id, qty: line.qty + 1 } }))}>
                                <Plus />
                              </Button>
                              <Button size="icon-xs" variant="ghost" data-testid="line-note" aria-label="Note" onClick={() => setDialog({ kind: "note", line })}>
                                <StickyNote />
                              </Button>
                              <Button size="icon-xs" variant="ghost" data-testid="remove-line" aria-label="Remove" onClick={() => act(() => removeLine({ data: { id: line.id } }))}>
                                <Trash2 />
                              </Button>
                            </>
                          ) : null}
                          <span className="text-xs text-muted-foreground">× {money(line.priceCents)}</span>
                          {open && !line.paid && !discountsLocked ? (
                            <Button size="xs" variant="ghost" data-testid="line-discount" onClick={() => setDialog({ kind: "discount", line })}>
                              Discount
                            </Button>
                          ) : null}
                          {line.status === "ready" ? (
                            <Button size="xs" variant="outline" data-testid="mark-served" onClick={() => act(() => markServed({ data: { id: line.id } }))}>
                              Served
                            </Button>
                          ) : null}
                        </div>
                      </div>
                      <span className="text-sm font-medium tabular-nums">{money(line.totalCents)}</span>
                    </div>
                  );
                })
              )}
            </Panel>
            <Panel className="space-y-1.5 px-4 py-3 text-sm">
              {totals.orderDiscountCents > 0 ? (
                <>
                  <Row label="Subtotal" value={money(totals.subtotalCents)} />
                  <Row label="Order discount" value={`−${money(totals.orderDiscountCents)}`} />
                </>
              ) : null}
              <div className="flex items-center justify-between text-base font-semibold">
                <span>Total</span>
                <span data-testid="order-total" className="tabular-nums">{money(totals.totalCents)}</span>
              </div>
              {totals.vat.map((v) => (
                <Row key={v.rateBp} label={`VAT ${formatRate(v.rateBp)} on ${money(v.totalCents)}`} value={money(v.vatCents)} muted />
              ))}
              <div className="flex items-center justify-between text-muted-foreground">
                <span>VAT included</span>
                <span data-testid="order-vat" className="tabular-nums">{money(totals.vatCents)}</span>
              </div>
            </Panel>
          </Section>

          {active || payments.length > 0 ? (
            <Section
              title="Payment"
              actions={
                open ? (
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" data-testid="pay-selected" disabled={selectedUnpaid.length === 0} onClick={() => {
                      const cents = selectedUnpaid.reduce((a, l) => a + l.netCents, 0);
                      setAmount((cents / 100).toFixed(2));
                      setPayFor({ lineIds: selectedUnpaid.map((l) => l.id) });
                    }}>
                      Pay selected
                    </Button>
                    <Button size="sm" variant="outline" data-testid="split-equal" disabled={discountsLocked || totals.totalCents === 0} onClick={() => setDialog({ kind: "split" })}>
                      Split evenly
                    </Button>
                  </div>
                ) : null
              }
            >
              {parts.length > 0 ? (
                <Panel className="divide-y divide-border">
                  {parts.map((part) => (
                    <div key={part.label} data-testid="split-part" className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                      <span>Part {part.label}</span>
                      <span className="flex items-center gap-3">
                        <span className="tabular-nums">{money(part.amountCents)}</span>
                        {part.paid ? (
                          <Badge variant="success">Paid</Badge>
                        ) : (
                          <Button size="xs" variant="outline" data-testid="pay-part" disabled={!open} onClick={() => {
                            setAmount((Math.min(part.amountCents, totals.dueCents) / 100).toFixed(2));
                            setPayFor({ part: part.label });
                          }}>
                            Pay
                          </Button>
                        )}
                      </span>
                    </div>
                  ))}
                </Panel>
              ) : null}

              <Panel className="space-y-1.5 px-4 py-3 text-sm">
                {payments.map((p) => (
                  <div key={p.id} data-testid="payment-row" className="flex items-center justify-between gap-2">
                    <span>
                      {METHOD_LABEL[p.method]}
                      {p.part ? <span className="text-muted-foreground"> · {p.part}</span> : null}
                      {p.changeCents > 0 ? <span className="text-muted-foreground"> · {money(p.tenderedCents)} given</span> : null}
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="tabular-nums">{money(p.amountCents)}</span>
                      {open ? (
                        <Button size="icon-xs" variant="ghost" data-testid="remove-payment" aria-label="Remove payment" onClick={() => act(() => removePayment({ data: { id: p.id } }))}>
                          <Trash2 />
                        </Button>
                      ) : null}
                    </span>
                  </div>
                ))}
                <div className="flex items-center justify-between font-semibold">
                  <span>Left to pay</span>
                  <span data-testid="order-due" className="tabular-nums">{money(totals.dueCents)}</span>
                </div>
                {change !== null && change > 0 ? (
                  <div className="flex items-center justify-between font-semibold text-success">
                    <span>Change</span>
                    <span data-testid="change-due" className="tabular-nums">{money(change)}</span>
                  </div>
                ) : null}
              </Panel>

              {open ? (
                <form
                  className="space-y-3"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    const cents = parseAmount(amount);
                    if (cents === null || cents === 0) return;
                    const result = await act(() =>
                      addPayment({ data: { orderId: order.id, method, amountCents: cents, ...payFor } }),
                    );
                    if (result) setChange(result.value.changeCents);
                  }}
                >
                  <Choice testIdPrefix="method" options={METHODS.map((m) => ({ value: m, label: METHOD_LABEL[m]! }))} value={method} onChange={setMethod} />
                  <div className="flex items-end gap-2">
                    <FormField label="Amount" htmlFor="pay-amount">
                      <Input id="pay-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
                    </FormField>
                    <Button type="submit" data-testid="add-payment" disabled={busy || totals.dueCents <= 0}>
                      Add payment
                    </Button>
                  </div>
                  <Button
                    type="button"
                    className="w-full"
                    data-testid="close-order"
                    disabled={busy || totals.dueCents !== 0 || lines.length === 0}
                    onClick={async () => {
                      const ticketId = await act(() => closeOrder({ data: { id: order.id } }));
                      if (ticketId)
                        await navigate({ to: "/tickets/$ticketId", params: { ticketId: String(ticketId.value) } });
                    }}
                  >
                    Close and print ticket
                  </Button>
                </form>
              ) : null}
            </Section>
          ) : null}

          {detail.events.length > 0 ? (
            <Section title="Log">
              <Panel className="divide-y divide-border text-sm">
                {detail.events.map((e) => (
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
      </div>

      {dialog?.kind === "note" ? (
        <NoteDialog line={dialog.line} onClose={() => setDialog(null)} onSave={(note) => act(() => updateLine({ data: { id: dialog.line.id, note } }))} />
      ) : null}
      {dialog?.kind === "discount" ? (
        <DiscountDialog
          line={dialog.line}
          onClose={() => setDialog(null)}
          onApply={(kind, value, offered) =>
            act(() => applyDiscount({ data: { orderId: order.id, lineId: dialog.line?.id, kind, value, offered } }))
          }
        />
      ) : null}
      {dialog?.kind === "transfer" ? (
        <TablePickDialog
          title="Change table"
          testId="transfer-table"
          tables={detail.freeTables}
          saveLabel="Move order"
          onClose={() => setDialog(null)}
          onSave={(tableId) => act(() => transferOrder({ data: { orderId: order.id, tableId } }))}
        />
      ) : null}
      {dialog?.kind === "move" ? (
        <TablePickDialog
          title={`Move ${selectedUnpaid.length} ${selectedUnpaid.length === 1 ? "line" : "lines"}`}
          testId="move-target"
          tables={detail.otherTables}
          saveLabel="Move"
          onClose={() => setDialog(null)}
          onSave={(tableId) =>
            act(() => moveLines({ data: { orderId: order.id, lineIds: selectedUnpaid.map((l) => l.id), tableId } }))
          }
        />
      ) : null}
      {dialog?.kind === "split" ? (
        <SplitDialog onClose={() => setDialog(null)} onSave={(parts) => act(() => splitEqual({ data: { id: order.id, parts } }))} />
      ) : null}
      {dialog?.kind === "void" ? (
        <ReasonDialog
          title="Void this order"
          saveLabel="Void order"
          onClose={() => setDialog(null)}
          onSave={(reason) => act(() => voidOrder({ data: { id: order.id, reason } }))}
        />
      ) : null}
    </StaffShell>
  );
}

function Row({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className={`flex items-center justify-between ${muted ? "text-muted-foreground" : ""}`}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

