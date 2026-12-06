// Types from docs/web_api.md. Keep in sync with the Rust backend.

export type BoardState = 'DISARMED' | 'ARMED' | 'ALARM';
export type Cause = 'BEAM' | 'DOOR';
export type Bit = 0 | 1;

export interface Status {
  online: boolean;
  updated_at: string | null;
  state: BoardState;
  beam: Bit;
  door: Bit;
  laser: Bit;
  muted: Bit;
  ldr: number;
  silenced: Bit;
  cause: Cause | null;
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
  id: number;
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
  | 'BAD_ARG' | 'UNKNOWN_CMD' | 'BAD_JSON' | 'BAD_REQUEST' | 'BOARD_OFFLINE' | 'TIMEOUT';

export type CommandResult =
  | ({ ok: true; status: Status } & Record<string, unknown>)
  | { ok: false; error: CommandError; status?: Status };

export type ServerMessage =
  | { type: 'status'; data: Status }
  | { type: 'event'; data: BoardEvent }
  | { type: 'log'; lines: string[] };

export interface Api {
  login(username: string, password: string): Promise<{ username: string } | null>;
  logout(): Promise<void>;
  me(): Promise<{ username: string } | null>;
  events(limit?: number): Promise<BoardEvent[]>;
  ldr(): Promise<LdrPoint[]>;
  command(cmd: Command, on?: Bit): Promise<CommandResult>;
  /** Opens the live feed. Calls onOpenChange(false) while disconnected. Returns a close function. */
  subscribe(onMessage: (m: ServerMessage) => void, onOpenChange: (open: boolean) => void): () => void;
}
