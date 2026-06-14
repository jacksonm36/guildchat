"use client";

import { HoverHint } from "./hover-hint";
import { useRnnoiseFilter, useInCallMicMonitor } from "./use-rnnoise-filter";

export function VoiceInCallAdvancedSettings() {
  const { supported, enabled, pending, error, setEnabled } = useRnnoiseFilter();
  const { audioRef, enabled: monitorEnabled, setEnabled: setMonitorEnabled } =
    useInCallMicMonitor();

  return (
    <>
      <audio ref={audioRef} className="hidden" aria-hidden />
      {supported ? (
        <HoverHint
          label="AI noise removal"
          description="RNNoise filters background noise during voice calls"
          block
        >
          <label className="flex cursor-pointer items-center gap-2 text-sm text-[#dbdee1]">
            <input
              type="checkbox"
              checked={enabled}
              disabled={pending}
              onChange={(event) => setEnabled(event.target.checked)}
            />
            <span>
              <span className="font-medium">AI noise removal</span>
              <span className="ml-1 text-xs text-[#949ba4]">(RNNoise)</span>
            </span>
          </label>
        </HoverHint>
      ) : (
        <p className="text-xs text-[#949ba4]">
          Enhanced noise removal is not supported in this browser.
        </p>
      )}

      <HoverHint
        label="Monitor my mic in call"
        description="Hear what others receive — use headphones to avoid echo"
        block
      >
        <label className="mt-3 flex cursor-pointer items-start gap-2 text-sm text-[#dbdee1]">
          <input
            type="checkbox"
            checked={monitorEnabled}
            onChange={(event) => setMonitorEnabled(event.target.checked)}
            className="mt-1"
          />
          <span>
            <span className="font-medium">Monitor my mic in call</span>
            <span className="mt-0.5 block text-xs text-[#949ba4]">
              Hear what others receive. Use headphones to avoid echo.
            </span>
          </span>
        </label>
      </HoverHint>

      {error && <p className="mt-2 text-xs text-[#da373c]">{error}</p>}
    </>
  );
}
