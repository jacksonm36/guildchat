"use client";

/** @deprecated Device setup moved to VoiceSettingsMenu (gear icon). Join is automatic on voice channel click. */
export function VoiceJoinBar() {
  return null;
}

/** @deprecated Use VoiceJoinBar */
export function VoiceChannelPanel() {
  return null;
}

export { VoiceDeviceSettings, VoiceSettingsMenu } from "./voice-settings-menu";
