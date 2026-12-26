"use client";

import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { defaultToleranceTiers, maxToleranceTiers, type ToleranceTier } from "@/lib/special-question-tolerance";

interface Props {
  initialEnabled?: boolean;
  initialTiers?: readonly ToleranceTier[];
  error?: string;
}

export function ToleranceTierFields({ initialEnabled = false, initialTiers = defaultToleranceTiers, error }: Props) {
  const id = useId();
  const nextRowId = useRef(initialTiers.length);
  const [enabled, setEnabled] = useState(initialEnabled);
  const [rows, setRows] = useState(() => initialTiers.map((tier, rowId) => ({
    rowId,
    maxDeviationPercent: String(tier.maxDeviationPercent),
    pointsPercent: String(tier.pointsPercent),
  })));

  return (
    <fieldset className="space-y-2">
      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          id={id}
          name="usePercentageTolerance"
          aria-controls={`${id}-tiers`}
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
        />
        <Label htmlFor={id}>Prozentuale Teilpunkte</Label>
      </div>
      {enabled && (
        <div id={`${id}-tiers`} className="space-y-2">
          <p className="text-xs text-muted-foreground">
            Es zählt die kleinste passende Stufe. Bei exakter Antwort gibt es volle Punkte.
          </p>
          {rows.map((row, index) => (
            <div key={row.rowId} className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
              {([
                ["maxDeviationPercent", "Bis % Abweichung", undefined],
                ["pointsPercent", "% der Punkte", 100],
              ] as const).map(([field, label, max]) => {
                const fieldId = `${id}-${field}-${row.rowId}`;
                return (
                  <div key={field} className="space-y-1">
                    <Label htmlFor={fieldId} className="text-xs">{label}</Label>
                    <Input
                      id={fieldId}
                      name={field}
                      aria-label={`${label}, Stufe ${index + 1}`}
                      type="number" inputMode="decimal" min={0} max={max} step="any" required
                      className="max-md:h-11"
                      value={row[field]}
                      onChange={(event) => {
                        const value = event.target.value;
                        setRows((prev) => prev.map((item) => item.rowId === row.rowId ? { ...item, [field]: value } : item));
                      }}
                    />
                  </div>
                );
              })}
              <Button
                type="button" size="sm" variant="ghost" className="justify-self-start"
                aria-label={`Stufe ${index + 1} entfernen`}
                onClick={() => setRows((prev) => prev.filter((item) => item.rowId !== row.rowId))}
              >
                Entfernen
              </Button>
            </div>
          ))}
          <Button type="button" size="sm" variant="outline" disabled={rows.length >= maxToleranceTiers} onClick={() => {
            const rowId = nextRowId.current++;
            setRows((prev) => [...prev, { rowId, maxDeviationPercent: "", pointsPercent: "" }]);
          }}>
            Stufe hinzufügen
          </Button>
          {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        </div>
      )}
    </fieldset>
  );
}
