#pragma once
enum class CSDetectedColor { UNKNOWN, RED, GREEN, BLUE, YELLOW, WHITE };
struct CS { CSDetectedColor colorRead(){ throw "COLOR_UNAVAILABLE"; } };
