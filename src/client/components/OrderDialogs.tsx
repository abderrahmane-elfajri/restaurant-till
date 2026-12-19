import { useState } from "react";
import { FormDialog, FormField } from "@/client/components/FormDialog";
import { Choice } from "@/client/components/Panel";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/client/components/ui/select";
import { Textarea } from "@/client/components/ui/textarea";
import { parseAmount } from "@/lib/money";

interface Line {
  name: string;
  note: string;
}

export function NoteDialog({ line, onClose, onSave }: { line: Line; onClose: () => void; onSave: (note: string) => Promise<unknown> }) {
  const [note, setNote] = useState(line.note);
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={line.name} onSave={async () => (await onSave(note)) !== null}>
      <FormField label="Note" htmlFor="line-note">
        <Textarea id="line-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
      </FormField>
    </FormDialog>
  );
}

export function DiscountDialog({
  line,
  onClose,
  onApply,
}: {
  line?: Line;
  onClose: () => void;
  onApply: (kind: "percent" | "amount" | null, value: number, offered?: boolean) => Promise<unknown>;
}) {
  const [kind, setKind] = useState<"percent" | "amount">("percent");
  const [value, setValue] = useState("");
  const cents = kind === "percent" ? Math.round(Number(value.replace(",", ".")) * 100) : parseAmount(value);
  const valid = cents !== null && Number.isFinite(cents) && cents >= 0;
  return (
    <FormDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={line ? `Discount on ${line.name}` : "Order discount"}
      saveLabel="Apply"
      saveDisabled={!valid || value === ""}
      onSave={async () => (await onApply(cents === 0 ? null : kind, cents ?? 0)) !== null}
    >
      <Choice
        testIdPrefix="discount"
        options={[
          { value: "percent", label: "Percent" },
          { value: "amount", label: "Amount" },
        ]}
        value={kind}
        onChange={setKind}
      />
      <FormField label="Discount" htmlFor="discount-value">
        <Input id="discount-value" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder={kind === "percent" ? "%" : "0.00"} />
      </FormField>
      {line ? (
        <Button
          type="button"
          variant="outline"
          data-testid="offer-line"
          onClick={async () => {
            if ((await onApply(null, 0, true)) !== null) onClose();
          }}
        >
          Offer it
        </Button>
      ) : null}
    </FormDialog>
  );
}

export function TablePickDialog({
  title,
  testId,
  tables,
  saveLabel,
  onClose,
  onSave,
}: {
  title: string;
  testId: string;
  tables: { id: number; name: string }[];
  saveLabel: string;
  onClose: () => void;
  onSave: (tableId: number) => Promise<unknown>;
}) {
  const [tableId, setTableId] = useState<string | null>(null);
  return (
    <FormDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={title}
      saveLabel={saveLabel}
      saveDisabled={!tableId}
      onSave={async () => (await onSave(Number(tableId))) !== null}
    >
      {tables.length === 0 ? (
        <p className="text-sm text-muted-foreground">No table is available.</p>
      ) : (
        <TableSelect testId={testId} tables={tables} value={tableId} onChange={setTableId} />
      )}
    </FormDialog>
  );
}

export function TableSelect({
  testId,
  tables,
  value,
  onChange,
}: {
  testId: string;
  tables: { id: number; name: string }[];
  value: string | null;
  onChange: (value: string) => void;
}) {
  return (
    <Select
      value={value}
      onValueChange={(v) => onChange(String(v))}
      items={tables.map((t) => ({ value: String(t.id), label: t.name }))}
    >
      <SelectTrigger data-testid={testId} aria-label="Table" className="w-full">
        <SelectValue placeholder="Pick a table" />
      </SelectTrigger>
      <SelectContent>
        {tables.map((t) => (
          <SelectItem key={t.id} value={String(t.id)}>
            {t.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function SplitDialog({ onClose, onSave }: { onClose: () => void; onSave: (parts: number) => Promise<unknown> }) {
  const [parts, setParts] = useState("2");
  const n = Number(parts);
  return (
    <FormDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Split evenly"
      saveDisabled={!Number.isInteger(n) || n < 2 || n > 30}
      onSave={async () => (await onSave(n)) !== null}
    >
      <FormField label="Parts" htmlFor="split-parts">
        <Input id="split-parts" type="number" min={2} max={30} value={parts} onChange={(e) => setParts(e.target.value)} />
      </FormField>
    </FormDialog>
  );
}

export function ReasonDialog({
  title,
  description,
  saveLabel,
  onClose,
  onSave,
}: {
  title: string;
  description?: string;
  saveLabel: string;
  onClose: () => void;
  onSave: (reason: string) => Promise<unknown>;
}) {
  const [reason, setReason] = useState("");
  return (
    <FormDialog
      open
      destructive
      onOpenChange={(o) => !o && onClose()}
      title={title}
      description={description}
      saveLabel={saveLabel}
      saveDisabled={reason.trim() === ""}
      onSave={async () => (await onSave(reason.trim())) !== null}
    >
      <FormField label="Reason" htmlFor="reason">
        <Textarea id="reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
      </FormField>
    </FormDialog>
  );
}
