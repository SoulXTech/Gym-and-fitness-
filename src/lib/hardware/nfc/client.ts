"use client";

export type NfcSource = "web_nfc" | "usb_hid" | "network_reader" | "simulator";

export interface NfcTapReading {
  uid: string;
  source: NfcSource;
  timestamp: string;
}

export function isWebNfcSupported(): boolean {
  return typeof window !== "undefined" && "NDEFReader" in window;
}

export async function startWebNfcScan(
  onTag: (reading: NfcTapReading) => void,
  onError: (msg: string) => void
): Promise<() => void> {
  if (!isWebNfcSupported()) {
    onError(
      "Web NFC is only available on supported browsers (mainly Chrome on Android). Use a USB reader, Network reader, or Demo Simulator below."
    );
    return () => {};
  }

  const controller = new AbortController();
  try {
    const NDEFReaderCtor = (
      window as unknown as {
        NDEFReader: new () => {
          scan: (opts: { signal: AbortSignal }) => Promise<void>;
          onreading: ((ev: { serialNumber?: string }) => void) | null;
          onreadingerror: (() => void) | null;
        };
      }
    ).NDEFReader;
    const ndef = new NDEFReaderCtor();
    await ndef.scan({ signal: controller.signal });
    ndef.onreading = (event) => {
      const uid = (event.serialNumber || "").trim().toUpperCase();
      if (uid) {
        onTag({
          uid,
          source: "web_nfc",
          timestamp: new Date().toISOString(),
        });
      }
    };
    ndef.onreadingerror = () => {
      onError("Could not read NFC tag. Hold card steady near reader.");
    };
  } catch (err) {
    onError(err instanceof Error ? err.message : "Failed to start Web NFC scan.");
  }

  return () => controller.abort();
}

export function attachUsbHidWedgeListener(
  onTag: (reading: NfcTapReading) => void
): () => void {
  let buffer = "";
  let lastKeyAt = 0;

  const handleKeyDown = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) {
      return;
    }

    const now = Date.now();
    if (now - lastKeyAt > 90) {
      buffer = "";
    }
    lastKeyAt = now;

    if (e.key === "Enter") {
      const uid = buffer.trim().toUpperCase();
      buffer = "";
      if (uid.length >= 6) {
        onTag({
          uid,
          source: "usb_hid",
          timestamp: new Date().toISOString(),
        });
      }
      return;
    }

    if (e.key.length === 1) {
      buffer += e.key;
    }
  };

  window.addEventListener("keydown", handleKeyDown);
  return () => window.removeEventListener("keydown", handleKeyDown);
}
