/**
 * app.c - Tripwire, Phase 0 bring-up firmware (Nucleo-F411RE)
 *
 * Wiring (see docs/wiring.md):
 *   KY-018 LDR    S -> PA0  (A0)  ADC1_IN0
 *   KY-021 Reed   S -> PB5  (D4)  GPIO input, pull-up
 *   KY-008 Laser  S <- PA8  (D7)  GPIO output
 *   KY-012 Buzzer S <- PB10 (D6)  GPIO output
 *   ESP32-S3       <-> USART1  PA9 (D8, TX) / PA10 (D2, RX)
 *   PC (ST-Link USB) <-> USART2 : printf output + keyboard commands
 *
 * Behaviour:
 *   - Laser is ON all the time (it never turns itself off).
 *   - Buzzer sounds whenever the beam is blocked, no arming needed ("chime").
 *   - D arms the real alarm: beam broken OR door opened -> alarm keeps
 *     beeping until you disarm (even after the beam comes back).
 *
 * Keys (type in a serial terminal, 115200 baud):
 *   L laser on/off   B beep   S status stream on/off   C calibrate
 *   T laser alignment test   D arm/disarm (also the blue button)
 *   M mute/unmute buzzer (for quiet testing)   H help
 */
#include "app.h"
#include <stdio.h>
#include <string.h>

extern ADC_HandleTypeDef  hadc1;
extern UART_HandleTypeDef huart1;   /* to ESP32-S3              */
extern UART_HandleTypeDef huart2;   /* to PC via ST-Link USB    */

/* ------------------------------------------------------------------ */
/* Pin map - must match the .ioc configuration                        */
/* ------------------------------------------------------------------ */
#define LASER_PORT   GPIOA
#define LASER_PIN    GPIO_PIN_8     /* D7  */
#define BUZZER_PORT  GPIOB
#define BUZZER_PIN   GPIO_PIN_10    /* D6  */
#define REED_PORT    GPIOB
#define REED_PIN     GPIO_PIN_5     /* D4  */
#define LED_PORT     GPIOA
#define LED_PIN      GPIO_PIN_5     /* D13, green LED LD2 */
#define BTN_PORT     GPIOC
#define BTN_PIN      GPIO_PIN_13    /* blue user button B1, reads LOW when pressed */

/* Level the reed pin reads when the magnet is NEAR (door closed).
 * If "door" shows the opposite of reality, change to GPIO_PIN_SET. */
#define REED_CLOSED_LEVEL  GPIO_PIN_RESET

/* KY-012 beeps when S is HIGH. If yours beeps when LOW, swap these two. */
#define BUZZER_ON_LEVEL    GPIO_PIN_SET
#define BUZZER_OFF_LEVEL   GPIO_PIN_RESET

/* ------------------------------------------------------------------ */
/* Tuning                                                             */
/* ------------------------------------------------------------------ */
#define SAMPLE_PERIOD_MS     10    /* read sensors every 10 ms                     */
#define BEAM_DEBOUNCE_N       3    /* 3 x 10 ms = beam must be blocked 30 ms       */
#define DOOR_DEBOUNCE_N       5    /* 5 x 10 ms = door state stable for 50 ms      */
#define TRIP_DELTA_DEFAULT  300    /* |ldr - baseline| above this -> beam BROKEN   */
#define OK_DELTA_DEFAULT    200    /* below this -> beam OK again (hysteresis gap) */
#define MIN_SPAN            150    /* T test: min ADC difference laser ON vs OFF   */
#define STATUS_PERIOD_MS    200    /* status line to PC                            */
#define ESP_STAT_PERIOD_MS 1000    /* STAT line to ESP32                           */

/* ------------------------------------------------------------------ */
/* State                                                              */
/* ------------------------------------------------------------------ */
typedef enum { ST_DISARMED = 0, ST_ARMED, ST_ALARM } AppState;
static const char *const STATE_NAME[] = { "DISARMED", "ARMED", "ALARM" };

static AppState state = ST_DISARMED;
static uint8_t  laserOn, streamOn, silenced;
static uint8_t  muted;              /* 1 = buzzer never sounds (quiet testing, M key) */

static int      ldrBase;            /* LDR reading with the beam clear (baseline)  */
static uint8_t  calibrated;
static int      tripDelta = TRIP_DELTA_DEFAULT;
static int      okDelta   = OK_DELTA_DEFAULT;

static int      ldrRaw;             /* latest averaged ADC reading (0..4095)       */
static uint8_t  beamBroken, doorOpen;   /* debounced results                      */
static uint8_t  beamCnt, doorCnt;       /* debounce counters                      */

static uint32_t beepUntil, tSample, tStatus, tEsp;

static char     espLine[64];        /* line buffer for data coming from ESP32     */
static uint8_t  espLen;

/* ------------------------------------------------------------------ */
/* printf -> USART2 (ST-Link virtual COM port)                        */
/* CubeIDE's syscalls.c calls __io_putchar() for every printed char.  */
/* ------------------------------------------------------------------ */
int __io_putchar(int ch)
{
    uint8_t c = (uint8_t)ch;
    HAL_UART_Transmit(&huart2, &c, 1, 10);
    return ch;
}

/* ------------------------------------------------------------------ */
/* Low-level helpers                                                  */
/* ------------------------------------------------------------------ */
static void Laser_Set(uint8_t on)
{
    laserOn = on;
    HAL_GPIO_WritePin(LASER_PORT, LASER_PIN, on ? GPIO_PIN_SET : GPIO_PIN_RESET);
}

static void Buzzer_Set(uint8_t on)
{
    HAL_GPIO_WritePin(BUZZER_PORT, BUZZER_PIN, on ? BUZZER_ON_LEVEL : BUZZER_OFF_LEVEL);
}

static uint8_t Reed_ReadOpen(void)
{
    return HAL_GPIO_ReadPin(REED_PORT, REED_PIN) != REED_CLOSED_LEVEL;
}

static int Ldr_ReadOnce(void)
{
    int v = 0;
    HAL_ADC_Start(&hadc1);
    if (HAL_ADC_PollForConversion(&hadc1, 5) == HAL_OK)
        v = (int)HAL_ADC_GetValue(&hadc1);
    HAL_ADC_Stop(&hadc1);
    return v;
}

static int Ldr_ReadAvg(int n)          /* average n samples to reduce noise */
{
    int sum = 0;
    for (int i = 0; i < n; i++) sum += Ldr_ReadOnce();
    return sum / n;
}

/* How far the reading moved away from the "beam clear" baseline.
 * Uses the absolute value, so it works whether the module's voltage
 * goes up or down when the beam is blocked. */
static int Ldr_Deviation(int raw)
{
    int d = raw - ldrBase;
    return d < 0 ? -d : d;
}

static void Esp_Send(const char *s)
{
    HAL_UART_Transmit(&huart1, (uint8_t *)s, (uint16_t)strlen(s), 50);
    HAL_UART_Transmit(&huart1, (uint8_t *)"\n", 1, 10);
}

static void Print_Help(void)
{
    printf("Keys:  L laser on/off   B beep   S status stream on/off   C calibrate\r\n"
           "       T laser alignment test   D arm/disarm (or blue button)\r\n"
           "       M mute/unmute buzzer     H help\r\n");
}

/* ------------------------------------------------------------------ */
/* Calibration (laser stays ON): remember the reading with beam clear */
/* ------------------------------------------------------------------ */
static void Calibrate(void)
{
    if (!laserOn) { Laser_Set(1); HAL_Delay(250); }
    ldrBase    = Ldr_ReadAvg(16);
    calibrated = 1;
    beamBroken = 0;
    beamCnt    = 0;
    printf("Calibrated: baseline ldr = %d (beam clear). Trip when it moves > %d.\r\n",
           ldrBase, tripDelta);
}

/* Alignment test - the ONLY time the laser turns off, and only when you press T.
 * Measures laser ON vs OFF and sets the thresholds from the real difference. */
static void Laser_Test(void)
{
    printf("Alignment test: laser blinks off for a moment...\r\n");
    Laser_Set(1);  HAL_Delay(250);  int on  = Ldr_ReadAvg(16);
    Laser_Set(0);  HAL_Delay(400);  int off = Ldr_ReadAvg(16);   /* LDRs react slowly to darkness */
    Laser_Set(1);  HAL_Delay(250);

    int span = on - off;
    if (span < 0) span = -span;
    printf("  laser ON -> %d, laser OFF -> %d, difference = %d\r\n", on, off, span);

    if (span < MIN_SPAN) {
        printf("  BAD: laser is not hitting the LDR well enough.\r\n"
               "  -> Aim the laser at the LDR (a small paper tube around the LDR\r\n"
               "     blocks room light), then press T again.\r\n");
        return;
    }
    tripDelta  = span * 6 / 10;     /* blocked = moved more than 60 % toward "dark" */
    okDelta    = span * 4 / 10;     /* clear again = back within 40 %               */
    ldrBase    = on;
    calibrated = 1;
    beamBroken = 0;
    beamCnt    = 0;
    printf("  GOOD. Thresholds set: trip > %d, clear < %d\r\n", tripDelta, okDelta);
}

/* ------------------------------------------------------------------ */
/* Alarm state machine: DISARMED -> ARMED -> ALARM                    */
/* ------------------------------------------------------------------ */
static void Arm(void)
{
    if (state != ST_DISARMED) return;
    if (doorOpen) {
        printf("Not armed: door is OPEN - put the magnet next to the reed switch.\r\n");
        return;
    }
    if (beamBroken) {
        printf("Not armed: beam is blocked - clear the path (or aim the laser and press C).\r\n");
        return;
    }
    Calibrate();                    /* fresh baseline for the current room light */
    silenced = 0;
    state = ST_ARMED;
    printf(">>> ARMED - break the beam or open the door to trigger <<<\r\n");
    Esp_Send("EVT,ARMED");
}

static void Disarm(void)
{
    if (state == ST_DISARMED) return;
    state = ST_DISARMED;
    silenced = 0;
    printf(">>> DISARMED <<<\r\n");
    Esp_Send("EVT,DISARMED");
}

static void ToggleArm(void)
{
    if (state == ST_DISARMED) Arm();
    else                      Disarm();
}

static void Trip(const char *code, const char *text)
{
    char msg[24];
    state = ST_ALARM;
    printf("\r\n*** ALARM: %s ***  (press D or the blue button to disarm)\r\n", text);
    snprintf(msg, sizeof msg, "EVT,TRIP,%s", code);
    Esp_Send(msg);
}

/* ------------------------------------------------------------------ */
/* Sensors: read + hysteresis + debounce (the "processing" part)      */
/* ------------------------------------------------------------------ */
static void Sensors_Update(void)
{
    ldrRaw = Ldr_ReadAvg(4);

    /* Beam: only meaningful when calibrated and the laser is on */
    if (calibrated && laserOn) {
        int dev = Ldr_Deviation(ldrRaw);
        /* hysteresis: different thresholds for "becomes broken" and "becomes OK" */
        uint8_t want = beamBroken ? (dev > okDelta) : (dev > tripDelta);
        if (want != beamBroken) {
            if (++beamCnt >= BEAM_DEBOUNCE_N) {
                beamBroken = want;
                beamCnt = 0;
                if (state == ST_DISARMED)
                    printf("Beam %s\r\n", beamBroken ? "BLOCKED -> beep" : "clear");
            }
        } else {
            beamCnt = 0;
        }
    } else {
        beamBroken = 0;
        beamCnt = 0;
    }

    /* Door: debounce the reed switch */
    uint8_t open = Reed_ReadOpen();
    if (open != doorOpen) {
        if (++doorCnt >= DOOR_DEBOUNCE_N) { doorOpen = open; doorCnt = 0; }
    } else {
        doorCnt = 0;
    }
}

/* Buzzer + LED depend on state. Non-blocking (no HAL_Delay). */
static void Outputs_Update(uint32_t now)
{
    uint8_t beep = (int32_t)(beepUntil - now) > 0;   /* manual B beep still running? */
    uint8_t buzz = 0, led = 0;
    switch (state) {
    case ST_DISARMED: led = 0;               buzz = beep || beamBroken; break;  /* chime */
    case ST_ARMED:    led = 1;               buzz = beep;               break;
    case ST_ALARM:    led = (now / 100) % 2; buzz = !silenced && ((now / 250) % 2 == 0); break;
    }
    if (muted) buzz = 0;                             /* M key: everything works, just quiet */
    Buzzer_Set(buzz);
    HAL_GPIO_WritePin(LED_PORT, LED_PIN, led ? GPIO_PIN_SET : GPIO_PIN_RESET);
}

/* ------------------------------------------------------------------ */
/* Status output                                                      */
/* ------------------------------------------------------------------ */
static void Print_Status(void)
{
    uint8_t beamValid = calibrated && laserOn;
    printf("ldr=%4d base=%4d dev=%4d beam=%-6s door=%-6s(pin %d) laser=%-3s state=%s%s\r\n",
           ldrRaw, ldrBase, beamValid ? Ldr_Deviation(ldrRaw) : 0,
           beamValid ? (beamBroken ? "BROKEN" : "OK") : "--",
           doorOpen ? "OPEN" : "CLOSED",
           (int)HAL_GPIO_ReadPin(REED_PORT, REED_PIN),
           laserOn ? "ON" : "OFF",
           STATE_NAME[state],
           muted ? " MUTED" : "");
}

static void Esp_SendStat(void)
{
    char buf[80];
    snprintf(buf, sizeof buf, "STAT,ldr=%d,beam=%d,door=%d,laser=%d,state=%s",
             ldrRaw, beamBroken, doorOpen, laserOn, STATE_NAME[state]);
    Esp_Send(buf);
}

/* ------------------------------------------------------------------ */
/* Inputs: PC keys, ESP32 lines, blue button (all polled, no blocking) */
/* ------------------------------------------------------------------ */
static void Pc_PollKeys(void)
{
    if (!__HAL_UART_GET_FLAG(&huart2, UART_FLAG_RXNE)) return;   /* no new byte */
    char c = (char)(huart2.Instance->DR & 0xFF);                  /* read it     */

    switch (c) {
    case 'l': case 'L':
        if (state != ST_DISARMED) { printf("Disarm first (D) - laser off would trip the alarm.\r\n"); break; }
        Laser_Set(!laserOn);
        printf("Laser %s\r\n", laserOn ? "ON" : "OFF");
        break;
    case 'b': case 'B':
        beepUntil = HAL_GetTick() + 200;
        printf("Beep\r\n");
        break;
    case 's': case 'S':
        streamOn = !streamOn;
        printf("Status stream %s\r\n", streamOn ? "ON" : "OFF");
        break;
    case 'c': case 'C':
        if (state != ST_DISARMED) { printf("Disarm first (D).\r\n"); break; }
        Calibrate();
        break;
    case 't': case 'T':
        if (state != ST_DISARMED) { printf("Disarm first (D).\r\n"); break; }
        Laser_Test();
        break;
    case 'd': case 'D':
        ToggleArm();
        break;
    case 'm': case 'M':
        muted = !muted;
        printf("Buzzer %s\r\n", muted ? "MUTED (press M again to unmute)" : "unmuted");
        break;
    case 'h': case 'H': case '?':
        Print_Help();
        break;
    case '\r': case '\n': case ' ':
        break;                                  /* ignore line endings */
    default:
        printf("Unknown key '%c' - press H for help\r\n", c);
        break;
    }
}

static void Esp_HandleLine(const char *line)
{
    printf("[ESP32] %s\r\n", line);
    if      (strcmp(line, "CMD,ARM") == 0)    Arm();
    else if (strcmp(line, "CMD,DISARM") == 0) Disarm();
    else if (strcmp(line, "CMD,SILENCE") == 0) {
        if (state == ST_ALARM) { silenced = 1; printf("Buzzer silenced (still in ALARM).\r\n"); }
    }
}

static void Esp_PollRx(void)
{
    while (__HAL_UART_GET_FLAG(&huart1, UART_FLAG_RXNE)) {
        char c = (char)(huart1.Instance->DR & 0xFF);
        if (c == '\r') continue;
        if (c == '\n') {
            espLine[espLen] = '\0';
            if (espLen > 0) Esp_HandleLine(espLine);
            espLen = 0;
        } else if (espLen < sizeof(espLine) - 1) {
            espLine[espLen++] = c;
        }
    }
}

static void Button_Poll(uint32_t now)
{
    static uint8_t  last = 1, stable = 1;   /* 1 = released */
    static uint32_t tChange;
    uint8_t r = (HAL_GPIO_ReadPin(BTN_PORT, BTN_PIN) == GPIO_PIN_SET);

    if (r != last) { last = r; tChange = now; }
    if ((now - tChange) > 30 && r != stable) {      /* stable for 30 ms */
        stable = r;
        if (!stable) ToggleArm();                   /* on press */
    }
}

/* ------------------------------------------------------------------ */
/* Public                                                             */
/* ------------------------------------------------------------------ */
void App_Init(void)
{
    setvbuf(stdout, NULL, _IONBF, 0);   /* print immediately, no buffering */

    Buzzer_Set(0);
    Laser_Set(1);                       /* laser ON and it stays on */
    HAL_Delay(250);                     /* let the LDR settle */
    doorOpen = Reed_ReadOpen();

    printf("\r\n=== Tripwire Phase 0 - Nucleo-F411RE ===\r\n");
    Print_Help();
    Calibrate();
    printf("Tip: after aiming the laser at the LDR, press T once to test it\r\n"
           "     and set the thresholds. Blocking the beam now beeps.\r\n");
    Esp_Send("STM,READY");
}

void App_Loop(void)
{
    uint32_t now = HAL_GetTick();

    Pc_PollKeys();
    Esp_PollRx();
    Button_Poll(now);

    if (now - tSample >= SAMPLE_PERIOD_MS) {
        tSample = now;
        Sensors_Update();
        if (state == ST_ARMED) {
            if      (beamBroken) Trip("BEAM", "laser beam broken");
            else if (doorOpen)   Trip("DOOR", "door opened");
        }
    }

    Outputs_Update(now);

    if (streamOn && now - tStatus >= STATUS_PERIOD_MS) { tStatus = now; Print_Status(); }
    if (now - tEsp >= ESP_STAT_PERIOD_MS)              { tEsp = now;    Esp_SendStat(); }
}
