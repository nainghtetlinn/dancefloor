"use client";

import { ChevronLeft, Eye, Redo2, Save, Undo2 } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface EditorHeaderProps {
  framesCount: number;
  durationSec: string;
  keyPosesCount: number;
  canUndo: boolean;
  canRedo: boolean;
  isDirty: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onSave: () => void;
  onPreview: () => void;
  onDiscard: () => void;
}

export const EditorHeader = ({
  framesCount,
  durationSec,
  keyPosesCount,
  canUndo,
  canRedo,
  isDirty,
  onUndo,
  onRedo,
  onSave,
  onPreview,
  onDiscard,
}: EditorHeaderProps) => {
  const [confirmOpen, setConfirmOpen] = useState(false);

  const handleBackClick = () => {
    if (isDirty) {
      setConfirmOpen(true);
      return;
    }
    onDiscard();
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Left: Back/discard + Take metadata */}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="icon"
            onClick={handleBackClick}
            title="Discard take and re-record"
            aria-label="Discard take and re-record"
          >
            <ChevronLeft className="size-4" />
          </Button>

          <Badge variant="secondary" className="font-mono text-xs tabular-nums">
            {framesCount} {framesCount === 1 ? "frame" : "frames"}
          </Badge>
          <Badge variant="outline" className="font-mono text-xs tabular-nums">
            {durationSec}s
          </Badge>
          <Badge variant="default" className="font-mono text-xs tabular-nums">
            {keyPosesCount} key {keyPosesCount === 1 ? "pose" : "poses"}
          </Badge>
        </div>

        {/* Right: History controls + Save Changes */}
        <div className="flex items-center gap-2">
          {isDirty && (
            <span className="text-muted-foreground text-xs italic">
              Unsaved edits
            </span>
          )}

          <Button
            variant="outline"
            size="icon"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            aria-label="Undo skeleton edit"
          >
            <Undo2 className="size-4" />
          </Button>

          <Button
            variant="outline"
            size="icon"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (Ctrl+Shift+Z)"
            aria-label="Redo skeleton edit"
          >
            <Redo2 className="size-4" />
          </Button>

          <Button variant="outline" onClick={onSave} disabled={!isDirty}>
            <Save className="size-4" />
            Save Changes
          </Button>

          <Button onClick={onPreview} disabled={framesCount === 0}>
            <Eye className="size-4" />
            Preview &amp; Upload
          </Button>
        </div>
      </div>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Discard unsaved edits?</DialogTitle>
            <DialogDescription>
              Going back to re-record will discard your unsaved keypoint edits
              for this take.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setConfirmOpen(false);
                onDiscard();
              }}
            >
              Discard &amp; Re-record
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};
