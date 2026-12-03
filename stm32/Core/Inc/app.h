/**
 * app.h - Tripwire application layer (Nucleo-F411RE)
 *
 * Called from main.c (inside the USER CODE blocks so CubeMX won't erase it):
 *   App_Init();   in  USER CODE BEGIN 2
 *   App_Loop();   in  USER CODE BEGIN 3   (inside while(1))
 */
#ifndef APP_H
#define APP_H

#include "main.h"

void App_Init(void);
void App_Loop(void);

#endif /* APP_H */
