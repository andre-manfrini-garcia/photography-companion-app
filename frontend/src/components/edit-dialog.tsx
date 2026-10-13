import { useState, type ReactNode } from "react";
import { Copy, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ErrorNote, errMsg } from "@/components/lab";

/** Edit form in a dialog: Save / Delete, or Duplicate for a read-only shared item. */
export function EditDialog({
  title,
  open,
  onClose,
  onSave,
  onDelete,
  readOnly,
  onDuplicate,
  children,
}: {
  title: string;
  open: boolean;
  onClose: () => void;
  onSave: () => Promise<void>;
  onDelete?: () => Promise<void>;
  readOnly?: boolean;
  onDuplicate?: () => void;
  children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onClose();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <fieldset disabled={readOnly} className="grid gap-4">
          {children}
        </fieldset>
        <ErrorNote>{error}</ErrorNote>
        <DialogFooter className="gap-2">
          {readOnly ? (
            <>
              {onDuplicate && (
                <Button className="h-12" onClick={onDuplicate}>
                  <Copy /> Duplicate to edit
                </Button>
              )}
            </>
          ) : (
            <>
              {onDelete && (
                <Button variant="destructive" className="h-12" disabled={busy} onClick={() => void run(onDelete)}>
                  <Trash2 /> Delete
                </Button>
              )}
              <Button className="h-12" disabled={busy} onClick={() => void run(onSave)}>
                Save
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
