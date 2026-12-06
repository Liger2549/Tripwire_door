// Types shared by the NETPIE client (netpie.ts) and the mock board (mock.ts).
// Board-side topics and fields: docs/protocol.md. How the page uses them: docs/web_app.md.

export type BoardState = 'DISARMED' | 'ARMED' | 'ALARM';
export type Cause = 'BEAM' | 'DOOR';
export type Bit = 0 | 1;

/** The board as this page knows it. */
export interface Status {
  online: boolean;            // false after 15 s without a status; the other fields are then the last known values
  updated_at: string | null;  // when this page last heard from the board
  state: BoardState;
  beam: Bit;
  door: Bit;
  laser: Bit;
  muted: Bit;
  ldr: number;
  silenced: Bit;              // buzzer silenced while in ALARM
  cause: Cause | null;        // from the last TRIP event; null when not in ALARM or the trip happened while the page was closed
  cal?: Bit;
  base?: number;
  trip?: number;
  clear?: number;
  stream?: Bit;
  log?: Bit;
}

export type EventType =
  | 'READY' | 'ONLINE' | 'ARMED' | 'DISARMED' | 'TRIP' | 'SILENCED' | 'BOARD_OFFLINE' | 'BOARD_ONLINE';

export interface BoardEvent {
  id: string;
  at: string;
  type: EventType;
  cause?: Cause;
}

export interface LdrPoint { at: string; ldr: number }

export type Command =
  | 'GET_STATUS' | 'ARM' | 'DISARM' | 'SILENCE' | 'LASER' | 'MUTE' | 'BEEP'
  | 'CALIBRATE' | 'LASER_TEST' | 'STREAM' | 'LOG';

export type CommandError =
  | 'DOOR_OPEN' | 'BEAM_BLOCKED' | 'NOT_IN_ALARM' | 'NOT_DISARMED' | 'BAD_AIM'
  | 'BAD_ARG' | 'UNKNOWN_CMD' | 'BAD_JSON' | 'BAD_REQUEST' | 'BOARD_OFFLINE' | 'TIMEOUT' | 'NOT_CONNECTED';

export type CommandResult =
  | ({ ok: true; status: Status } & Record<string, unknown>)
  | { ok: false; error: CommandError; status?: Status };

/**
 * The page's own connection to the NETPIE cloud (not the board):
 * connecting | online | conflict (another screen uses the same NETPIE key) | unconfigured (no keys on this site).
 */
export type Link = 'connecting' | 'online' | 'conflict' | 'unconfigured';

export type LiveMessage =
  | { type: 'link'; link: Link }
  | { type: 'status'; data: Status }
  | { type: 'event'; data: BoardEvent }
  | { type: 'log'; lines: string[] };

export interface Api {
  /** Sends one command to the board and waits up to 3 s for its reply. */
  command(cmd: Command, on?: Bit): Promise<CommandResult>;
  /** Starts the live feed. Returns a stop function. */
  subscribe(onMessage: (m: LiveMessage) => void): () => void;
}
