import type { FormEvent, ReactNode } from "react";
import { Button } from "@/client/components/ui/button";
import { Label } from "@/client/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/client/components/ui/dialog";

/** A dialog holding one small form; `onSave` returns true when it may close. */
export function FormDialog({
  open,
  onOpenChange,
  title,
  description,
  saveLabel = "Save",
  saveDisabled,
  destructive,
  onSave,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  saveLabel?: string;
  saveDisabled?: boolean;
  destructive?: boolean;
  onSave: () => Promise<boolean | undefined | void>;
  children?: ReactNode;
}) {
  async function submit(event: FormEvent) {
    event.preventDefault();
    if ((await onSave()) !== false) onOpenChange(false);
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {description ? <DialogDescription>{description}</DialogDescription> : null}
          </DialogHeader>
          {children}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              data-testid="dialog-save"
              variant={destructive ? "destructive" : "default"}
              disabled={saveDisabled}
            >
              {saveLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** A label above its control. */
export function FormField({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}
