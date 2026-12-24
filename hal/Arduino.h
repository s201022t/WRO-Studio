#pragma once
#include <atomic>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <algorithm>
using std::abs;
constexpr double PI=3.141592653589793;
#define constrain(x,a,b) ((x)<(a)?(a):((x)>(b)?(b):(x)))
uint32_t micros();
void delay(unsigned long);
void delayMicroseconds(unsigned long);
int analogRead(int);
