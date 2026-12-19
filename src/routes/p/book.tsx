import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { FormField } from "@/client/components/FormDialog";
import { GuestShell } from "@/client/components/GuestShell";
import { PageHeader } from "@/client/components/PageHeader";
import { Panel } from "@/client/components/Panel";
import { Alert, AlertDescription } from "@/client/components/ui/alert";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/client/components/ui/select";
import { Textarea } from "@/client/components/ui/textarea";
import { weekdayOf } from "@/lib/money";
import { getBookingForm } from "@/serverFunctions/public";

// Public (everyapp.config.ts): guests ask for a table. The form posts to
// /p/book/submit, which checks everything again.
export const Route = createFileRoute("/p/book")({
  loader: () => getBookingForm(),
  head: ({ loaderData }) => ({ meta: [{ title: loaderData ? `${loaderData.restaurantName} · Book a table` : "Book a table" }] }),
  component: BookingPage,
});

function BookingPage() {
  const form = Route.useLoaderData();
  const [values, setValues] = useState({ name: "", phone: "", email: "", partySize: "2", date: form.today, time: null as string | null, note: "" });
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<"pending" | "confirmed" | null>(null);
  const [sending, setSending] = useState(false);
  const closed = values.date ? form.closedDays.includes(weekdayOf(values.date)) : false;
  const set = (key: keyof typeof values) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setValues((v) => ({ ...v, [key]: e.target.value }));

  if (result) {
    return (
      <GuestShell>
        <PageHeader title={form.restaurantName} />
        <Panel data-testid="booking-result" className="space-y-1 px-5 py-5">
          <div className="text-lg font-semibold">{result === "confirmed" ? "Confirmed" : "Waiting for confirmation"}</div>
          <p className="text-sm text-muted-foreground">
            {values.date} at {values.time}, {values.partySize} people, for {values.name}.
            {result === "pending" ? " The restaurant will get back to you." : ""}
          </p>
        </Panel>
      </GuestShell>
    );
  }

  return (
    <GuestShell>
      <PageHeader title={form.restaurantName} description="Book a table" />
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          setSending(true);
          try {
            const response = await fetch("/p/book/submit", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ ...values, partySize: Number(values.partySize) }),
            });
            const body = (await response.json()) as { status?: "pending" | "confirmed"; error?: string };
            if (response.ok && body.status) setResult(body.status);
            else setError(body.error ?? "That didn't work. Try again.");
          } catch {
            setError("That didn't work. Try again.");
          } finally {
            setSending(false);
          }
        }}
      >
        <Panel className="grid gap-4 px-4 py-4 sm:grid-cols-2">
          <FormField label="Name" htmlFor="book-name">
            <Input id="book-name" value={values.name} onChange={set("name")} required autoComplete="name" />
          </FormField>
          <FormField label="Phone" htmlFor="book-phone">
            <Input id="book-phone" type="tel" value={values.phone} onChange={set("phone")} required autoComplete="tel" />
          </FormField>
          <FormField label="Email" htmlFor="book-email">
            <Input id="book-email" type="email" value={values.email} onChange={set("email")} required autoComplete="email" />
          </FormField>
          <FormField label="Party size" htmlFor="book-party">
            <Input id="book-party" type="number" min={form.minParty} max={form.maxParty} value={values.partySize} onChange={set("partySize")} required />
          </FormField>
          <FormField label="Date" htmlFor="book-date">
            <Input id="book-date" type="date" min={form.today} value={values.date} onChange={set("date")} required />
          </FormField>
          <FormField label="Time" htmlFor="book-time">
            <Select value={values.time} onValueChange={(time) => setValues((v) => ({ ...v, time: String(time) }))} items={form.slots.map((s) => ({ value: s, label: s }))}>
              <SelectTrigger id="book-time" data-testid="book-time" className="w-full" disabled={closed}>
                <SelectValue placeholder={closed ? "Closed that day" : "Pick a time"} />
              </SelectTrigger>
              <SelectContent>
                {form.slots.map((slot) => (
                  <SelectItem key={slot} value={slot}>
                    {slot}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <div className="sm:col-span-2">
            <FormField label="Note" htmlFor="book-note">
              <Textarea id="book-note" value={values.note} onChange={set("note")} maxLength={500} />
            </FormField>
          </div>
        </Panel>
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        <Button type="submit" data-testid="book-submit" disabled={sending || !values.time || closed}>
          Request a table
        </Button>
      </form>
    </GuestShell>
  );
}
