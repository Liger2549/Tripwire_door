// All UI copy from the spec doc ("UI copy" table). Change words here, not in components.
import type { BoardEvent, CommandError } from './api';

export const time = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour12: false });

export const armError: Partial<Record<CommandError, string>> = {
  DOOR_OPEN: "Can't arm: the door is open. Close it and try again.",
  BEAM_BLOCKED: "Can't arm: the laser beam is blocked. Clear the path and try again.",
};

export const errorToast = (e: CommandError): { tone: 'error' | 'timeout'; title: string; body: string } => {
  switch (e) {
    case 'NOT_CONNECTED': return { tone: 'timeout', title: 'Not connected', body: 'Check your internet connection and try again.' };
    case 'TIMEOUT': return { tone: 'timeout', title: "Board didn't respond", body: 'Check the connection and try again.' };
    case 'BOARD_OFFLINE': return { tone: 'timeout', title: 'Board is offline', body: 'Controls are paused until it reconnects.' };
    case 'BAD_AIM': return { tone: 'error', title: 'Laser test failed', body: 'Aim the laser at the light sensor and retry.' };
    case 'NOT_DISARMED': return { tone: 'error', title: 'Disarm first', body: 'This tool works only while the system is disarmed.' };
    case 'NOT_IN_ALARM': return { tone: 'error', title: 'Nothing to silence', body: 'The alarm is not sounding.' };
    default: return { tone: 'error', title: 'Something went wrong', body: 'Try again.' };
  }
};

export const eventText = (e: BoardEvent): string => {
  switch (e.type) {
    case 'ARMED': return 'Armed';
    case 'DISARMED': return 'Disarmed';
    case 'TRIP': return e.cause === 'BEAM' ? 'Alarm — laser beam broken' : e.cause === 'DOOR' ? 'Alarm — door opened' : 'Alarm';
    case 'SILENCED': return 'Buzzer silenced';
    case 'READY': return 'Board started';
    case 'ONLINE': return 'Board connected to the cloud';
    case 'BOARD_OFFLINE': return 'Board went offline';
    case 'BOARD_ONLINE': return 'Board back online';
  }
};

export const causeText = (cause: 'BEAM' | 'DOOR' | null, at?: string) =>
  cause === 'DOOR' ? `Door opened${at ? ' at ' + time(at) : ''}`
    : cause === 'BEAM' ? `Laser beam broken${at ? ' at ' + time(at) : ''}`
      : 'Cause unknown: the alarm went off while this page was closed.';
