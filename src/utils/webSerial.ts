export interface SerialPortInfoLike {
  usbVendorId?: number;
  usbProductId?: number;
}

export interface SerialPortLike {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  setSignals?(signals: { dataTerminalReady?: boolean; requestToSend?: boolean }): Promise<void>;
  getInfo?(): SerialPortInfoLike;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
}

interface NavigatorWithSerial extends Navigator {
  serial?: {
    requestPort(): Promise<SerialPortLike>;
  };
}

export function isWebSerialSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  return 'serial' in navigator && typeof (navigator as NavigatorWithSerial).serial?.requestPort === 'function';
}

export function formatSerialPortLabel(port: SerialPortLike): string {
  const info = port.getInfo?.();
  if (info?.usbVendorId && info?.usbProductId) {
    const vid = info.usbVendorId.toString(16).toUpperCase().padStart(4, '0');
    const pid = info.usbProductId.toString(16).toUpperCase().padStart(4, '0');
    return `USB (${vid}:${pid})`;
  }
  return 'USB Serial (115200)';
}

export class WebSerialClient {
  private port: SerialPortLike | null = null;
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
  private reading = false;
  private encoder = new TextEncoder();

  async connect(handlers: {
    onLine: (line: string) => void;
    onDisconnect: (reason?: string) => void;
  }): Promise<string> {
    if (!isWebSerialSupported()) {
      throw new Error('Web Serial API requires Chrome or Edge desktop over HTTPS/localhost.');
    }
    const navSerial = (navigator as NavigatorWithSerial).serial!;
    const port = await navSerial.requestPort();
    await port.open({ baudRate: 115200 });
    // Match Python GUI: dtr = False, rts = False so ESP32 does not reset on connect
    if (typeof port.setSignals === 'function') {
      try {
        await port.setSignals({ dataTerminalReady: false, requestToSend: false });
      } catch {
        // Some USB-UART drivers ignore signal toggles; continue safely
      }
    }

    this.port = port;
    this.reading = true;
    if (port.writable) {
      this.writer = port.writable.getWriter();
    }

    void this.readLoop(handlers);
    return formatSerialPortLabel(port);
  }

  private async readLoop(handlers: {
    onLine: (line: string) => void;
    onDisconnect: (reason?: string) => void;
  }): Promise<void> {
    if (!this.port?.readable) {
      handlers.onDisconnect('Serial port stream unavailable.');
      return;
    }

    const decoder = new TextDecoder('utf-8', { fatal: false });
    let buffer = '';
    this.reader = this.port.readable.getReader();

    try {
      while (this.reading) {
        const { value, done } = await this.reader.read();
        if (done) break;
        if (value) {
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? '';
          for (const rawLine of lines) {
            const trimmed = rawLine.trim();
            if (trimmed) {
              handlers.onLine(trimmed);
            }
          }
        }
      }
    } catch (err) {
      if (this.reading) {
        const msg = err instanceof Error ? err.message : 'Serial read error';
        handlers.onDisconnect(msg);
      }
    } finally {
      try {
        this.reader?.releaseLock();
      } catch {
        // Ignore
      }
      this.reader = null;
      if (this.reading) {
        this.reading = false;
        handlers.onDisconnect();
      }
    }
  }

  async writeLine(command: string): Promise<void> {
    if (!this.writer) {
      throw new Error('Serial port is not connected.');
    }
    const clean = command.trim();
    if (!clean) return;
    await this.writer.write(this.encoder.encode(`${clean}\n`));
  }

  async disconnect(): Promise<void> {
    this.reading = false;
    try {
      await this.reader?.cancel();
    } catch {
      // Ignore
    }
    try {
      this.reader?.releaseLock();
    } catch {
      // Ignore
    }
    try {
      this.writer?.releaseLock();
    } catch {
      // Ignore
    }
    this.reader = null;
    this.writer = null;
    try {
      await this.port?.close();
    } catch {
      // Ignore
    }
    this.port = null;
  }
}
