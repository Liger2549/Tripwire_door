# STM32 (Nucleo-F411RE): Project Setup

The CubeIDE project lives in [`stm32/`](../stm32). Open it with **File → Import →
General → Existing Projects into Workspace** and select the `stm32` folder.
Our code is in [`Core/Src/app.c`](../stm32/Core/Src/app.c) and
[`Core/Inc/app.h`](../stm32/Core/Inc/app.h). CubeMX never touches these files.

## CubeMX configuration (`Tripwire_door.ioc`)
| Pin / peripheral | Setting | Used for |
|---|---|---|
| PA0 | `ADC1_IN0`, Rank 1 Sampling Time = **480 Cycles** | LDR (KY-018) |
| PB5 | `GPIO_Input`, **Pull-up** | Reed switch (KY-021) |
| PA8 | `GPIO_Output` | Laser (KY-008) |
| PB10 | `GPIO_Output` | Buzzer (KY-012) |
| PA5 | `GPIO_Output` | Green LED LD2 |
| PC13 | blue button B1 (board default) | Button |
| USART2 (PA2/PA3) | Asynchronous 115200 | printf + keys to the PC over ST-Link USB |
| USART1 (PA9/PA10) | Asynchronous 115200 | Link to the ESP32 (next step) |
| SYS → Debug | Serial Wire | Flashing / debugging |

After changing the `.ioc`: **Ctrl+S → Generate code: Yes**.

## main.c hooks
Only these lines are ours, all inside `USER CODE` blocks (CubeMX deletes anything outside them):
```c
/* USER CODE BEGIN Includes */
#include "app.h"
/* USER CODE END Includes */

  /* USER CODE BEGIN 2 */
  App_Init();
  /* USER CODE END 2 */

    /* USER CODE BEGIN 3 */
    App_Loop();
  }
  /* USER CODE END 3 */
```

## Build, flash, and the serial terminal
1. Build (🔨) → Run (▶).
2. Open a serial terminal on **STMicroelectronics STLink Virtual COM Port (COMx)** at **115200** baud. PuTTY, Tera Term, or the Arduino IDE Serial Monitor all work.
3. Press the black **RESET** button to see the start banner.

## Keys
| Key | Does |
|---|---|
| `L` | laser on/off |
| `B` | 200 ms beep |
| `S` | live status line every 200 ms |
| `C` | calibrate: remember the "beam clear" reading (laser stays on) |
| `T` | laser alignment test: laser blinks off once, measures ON vs OFF, sets the thresholds |
| `D` / blue button | arm / disarm |
| `M` | mute / unmute the buzzer (everything else keeps working; status line shows `MUTED`) |
| `H` | help |

## Settings you may need to flip (top of `app.c`)
- `REED_CLOSED_LEVEL`: if `door=` shows the opposite of reality
- `BUZZER_ON_LEVEL` / `BUZZER_OFF_LEVEL`: if the buzzer is on when it should be off
- `MIN_SPAN`: minimum laser ON/OFF difference for the `T` test to say GOOD
